import { mouthDriver } from '../mascot/mouthDriver';
import type { MascotState } from '../mascot/types';
import { MASCOT_STATES } from '../mascot/types';
import type { Correction } from '../state/types';
import { createAudioIO, pcm16ToBase64, type AudioIO } from './audioIO';
import { COACH_TOOLS, instructionsFor, type CoachMode } from '../prompts/coach';

export type VoiceStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speaking'
  | 'error';

export interface IeltsFeedbackEstimate {
  fluency: string;
  lexical: string;
  grammar: string;
  pronunciation: string;
  overall: string;
  notes: string;
}

export interface VoiceRealtimeHandlers {
  onStatus?: (status: VoiceStatus, detail?: string) => void;
  onUserTranscript?: (text: string) => void;
  onAssistantTranscript?: (text: string) => void;
  onCorrection?: (correction: Correction) => void;
  onMascotState?: (state: MascotState) => void;
  onIeltsFeedback?: (feedback: IeltsFeedbackEstimate) => void;
  onError?: (message: string) => void;
  onBalance?: (balanceSeconds: number) => void;
  onAllowanceExpired?: () => void;
}

export interface VoiceConnectOptions {
  voice?: string;
  /** Extra instruction context (e.g. current IELTS question card). */
  context?: string;
}

export interface VoiceSessionHandle {
  connect(mode: CoachMode, options?: VoiceConnectOptions): Promise<void>;
  disconnect(): void;
  askCoachToStart(prompt?: string): void;
  /** Soft interrupt: cancel current assistant response and clear playback. */
  interrupt(): void;
}

interface SessionResponse {
  clientSecret: string;
  realtimeUrl: string;
  voice: string;
  mode: CoachMode;
  voiceSessionId?: string | null;
  balanceSeconds?: number | null;
  tickSeconds?: number | null;
  maxSeconds?: number | null;
  error?: string;
  message?: string;
}

function isMascotState(v: unknown): v is MascotState {
  return typeof v === 'string' && (MASCOT_STATES as readonly string[]).includes(v);
}

export function createVoiceRealtime(handlers: VoiceRealtimeHandlers = {}): VoiceSessionHandle {
  let ws: WebSocket | null = null;
  let audio: AudioIO | null = null;
  let outputSampleRate = 24000;
  let assistantBuf = '';
  let closed = true;
  let voiceSessionId: string | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let tickIndex = 0;

  const setStatus = (s: VoiceStatus, detail?: string) => handlers.onStatus?.(s, detail);

  const stopMeter = () => {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (voiceSessionId) {
      void fetch('/api/voice/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ voiceSessionId }),
      }).catch(() => undefined);
      voiceSessionId = null;
    }
  };

  const startMeter = (sessionId: string, tickSeconds: number) => {
    voiceSessionId = sessionId;
    tickIndex = 0;
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (!voiceSessionId || closed) return;
      const nextIndex = tickIndex + 1;
      void fetch('/api/voice/tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ voiceSessionId, tickIndex: nextIndex }),
      })
        .then(async (r) => {
          if (r.ok) tickIndex = nextIndex;
          return r;
        })
        .then(async (r) => {
          const data = (await r.json()) as {
            balanceSeconds?: number;
            terminate?: boolean;
          };
          if (typeof data.balanceSeconds === 'number') {
            handlers.onBalance?.(data.balanceSeconds);
          }
          if (data.terminate) {
            handlers.onAllowanceExpired?.();
            handlers.onError?.('Voice minutes used up — session ended.');
            handle.disconnect();
          }
        })
        .catch(() => undefined);
    }, Math.max(5, tickSeconds) * 1000);
  };

  const send = (obj: unknown) => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  };

  const handleFunctionCall = (event: {
    name?: string;
    call_id?: string;
    arguments?: string;
  }) => {
    const name = event.name || '';
    const callId = event.call_id || '';
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(event.arguments || '{}') as Record<string, unknown>;
    } catch {
      args = {};
    }

    let output: unknown = { ok: true };

    if (name === 'emit_correction') {
      const correction: Correction = {
        id: `live-${Date.now()}`,
        original: String(args.original || ''),
        corrected: String(args.corrected || ''),
        explanation: String(args.explanation || ''),
      };
      handlers.onCorrection?.(correction);
      handlers.onMascotState?.('correcting');
      output = { recorded: true };
    } else if (name === 'set_coach_state') {
      if (isMascotState(args.state)) handlers.onMascotState?.(args.state);
      output = { applied: true };
    } else if (name === 'emit_ielts_feedback') {
      handlers.onIeltsFeedback?.({
        fluency: String(args.fluency || '—'),
        lexical: String(args.lexical || '—'),
        grammar: String(args.grammar || '—'),
        pronunciation: String(args.pronunciation || '—'),
        overall: String(args.overall || '—'),
        notes: String(args.notes || ''),
      });
      output = { recorded: true };
    } else {
      output = { error: `unknown_function:${name}` };
    }

    send({
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: callId,
        output: JSON.stringify(output),
      },
    });
    send({ type: 'response.create' });
  };

  const onServerEvent = (event: Record<string, unknown>) => {
    const type = String(event.type || '');

    if (type === 'input_audio_buffer.speech_started') {
      audio?.clearPlayback();
      mouthDriver.setMouthOpenness(0);
      mouthDriver.detachAnalyser();
      send({ type: 'response.cancel' });
      setStatus('listening');
      handlers.onMascotState?.('listening');
      return;
    }

    if (type === 'input_audio_buffer.speech_stopped') {
      handlers.onMascotState?.('thinking');
      setStatus('listening');
      return;
    }

    if (type === 'response.output_audio.delta' || type === 'response.audio.delta') {
      const delta = String(event.delta || '');
      if (delta) {
        setStatus('speaking');
        handlers.onMascotState?.('speaking');
        const a = audio?.getAnalyser();
        if (a) mouthDriver.attachAnalyser(a);
        audio?.playPcm16(delta, outputSampleRate);
      }
      return;
    }

    if (
      type === 'response.output_audio_transcript.delta' ||
      type === 'response.audio_transcript.delta'
    ) {
      assistantBuf += String(event.delta || '');
      handlers.onAssistantTranscript?.(assistantBuf);
      return;
    }

    if (
      type === 'response.output_audio_transcript.done' ||
      type === 'response.audio_transcript.done'
    ) {
      const finalText = String(event.transcript || assistantBuf);
      if (finalText) handlers.onAssistantTranscript?.(finalText);
      assistantBuf = '';
      return;
    }

    if (type === 'conversation.item.input_audio_transcription.updated') {
      const transcript = String(event.transcript || '');
      if (transcript) handlers.onUserTranscript?.(transcript);
      return;
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      const transcript = String(event.transcript || '');
      if (transcript) handlers.onUserTranscript?.(transcript);
      return;
    }

    if (type === 'response.function_call_arguments.done') {
      handleFunctionCall(event as { name?: string; call_id?: string; arguments?: string });
      return;
    }

    if (type === 'response.done') {
      mouthDriver.detachAnalyser();
      mouthDriver.setMouthOpenness(0);
      setStatus('connected');
      handlers.onMascotState?.('listening');
      return;
    }

    if (type === 'error') {
      const msg =
        (event.error as { message?: string } | undefined)?.message ||
        String(event.message || 'Realtime error');
      handlers.onError?.(msg);
      setStatus('error', msg);
    }
  };

  const handle: VoiceSessionHandle = {
    async connect(mode, options = {}) {
      handle.disconnect();
      closed = false;
      const voice = options.voice || 'eve';
      setStatus('connecting');

      const res = await fetch('/api/voice/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ mode, voice }),
      });
      const data = (await res.json()) as SessionResponse;
      if (!res.ok) {
        const msg = data.message || data.error || 'Failed to mint voice session';
        setStatus('error', msg);
        handlers.onError?.(msg);
        throw new Error(msg);
      }

      if (typeof data.balanceSeconds === 'number') {
        handlers.onBalance?.(data.balanceSeconds);
      }
      if (data.voiceSessionId) {
        startMeter(data.voiceSessionId, data.tickSeconds || 15);
      }

      audio = createAudioIO();

      const baseInstructions = instructionsFor(mode);
      const instructions = options.context
        ? `${baseInstructions}\n\n# Current practice context\n${options.context}`
        : baseInstructions;

      await new Promise<void>((resolve, reject) => {
        const proto = `xai-client-secret.${data.clientSecret}`;
        ws = new WebSocket(data.realtimeUrl, [proto]);

        ws.onopen = () => {
          send({
            type: 'session.update',
            session: {
              voice: data.voice || voice,
              instructions,
              tools: COACH_TOOLS,
              turn_detection: {
                type: 'server_vad',
                idle_timeout_ms: 12000,
              },
              audio: {
                input: {
                  format: { type: 'audio/pcm', rate: 24000 },
                  transcription: {
                    language_hint: 'en',
                    keyterms: [
                      'IELTS',
                      'TeachHub',
                      'Free Talk',
                      'fluency',
                      'lexical resource',
                    ],
                  },
                },
                output: {
                  format: { type: 'audio/pcm', rate: 24000 },
                },
              },
            },
          });
          resolve();
        };
        ws.onerror = () => reject(new Error('WebSocket connection failed'));
        ws.onclose = () => {
          if (!closed) {
            setStatus('error', 'Voice connection closed');
          }
        };
        ws.onmessage = (msg) => {
          try {
            const event = JSON.parse(String(msg.data)) as Record<string, unknown>;
            onServerEvent(event);
          } catch {
            /* ignore non-JSON */
          }
        };
      });

      await audio.startMic((pcm) => {
        if (closed) return;
        send({
          type: 'input_audio_buffer.append',
          audio: pcm16ToBase64(pcm),
        });
      });

      setStatus('connected');
      handlers.onMascotState?.('listening');
      setStatus('listening');
    },

    disconnect() {
      closed = true;
      stopMeter();
      audio?.dispose();
      audio = null;
      mouthDriver.detachAnalyser();
      mouthDriver.setMouthOpenness(0);
      if (ws) {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
      ws = null;
      setStatus('idle');
    },

    interrupt() {
      audio?.clearPlayback();
      mouthDriver.detachAnalyser();
      mouthDriver.setMouthOpenness(0);
      send({ type: 'response.cancel' });
      setStatus('listening');
      handlers.onMascotState?.('listening');
    },

    askCoachToStart(prompt) {
      send({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text:
                prompt ||
                'You start. Choose an original, engaging conversation topic and begin speaking with me.',
            },
          ],
        },
      });
      send({ type: 'response.create' });
      handlers.onMascotState?.('thinking');
    },
  };

  return handle;
}

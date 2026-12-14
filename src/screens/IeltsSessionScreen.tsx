import { useEffect, useRef, useState } from 'react';
import { CorrectionCard } from '../components/CorrectionCard';
import { MicIndicator } from '../components/MicIndicator';
import { TimerDisplay } from '../components/TimerDisplay';
import { Mascot } from '../mascot/Mascot';
import { PREP_SECONDS, SPEAKING_SECONDS, useApp } from '../state/AppContext';
import { fetchVoiceHealth } from '../services/voiceHealth';
import {
  createVoiceRealtime,
  type VoiceSessionHandle,
  type VoiceStatus,
} from '../services/voiceRealtime';
import './SessionScreen.css';
import './ConversationLayout.css';

export function IeltsSessionScreen() {
  const app = useApp();
  const mascotState = app.mascotOverride ?? app.mascotState;
  const voiceRef = useRef<VoiceSessionHandle | null>(null);
  const appRef = useRef(app);

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceDetail, setVoiceDetail] = useState('');
  const [userLine, setUserLine] = useState('');
  const [assistantLine, setAssistantLine] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [voiceReady, setVoiceReady] = useState<boolean | null>(null);

  useEffect(() => {
    appRef.current = app;
  }, [app]);

  useEffect(() => {
    let cancelled = false;
    void fetchVoiceHealth().then((h) => {
      if (!cancelled) setVoiceReady(h.voiceConfigured);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const voice = createVoiceRealtime({
      onStatus: (status, detail) => {
        setVoiceStatus(status);
        if (detail) setVoiceDetail(detail);
        const a = appRef.current;
        if (status === 'listening') a.setMicStatus('listening');
        else if (status === 'speaking') a.setMicStatus('speaking');
        else if (status === 'error') a.setMicStatus('idle');
        else if (status !== 'connecting') a.setMicStatus('idle');
      },
      onUserTranscript: setUserLine,
      onAssistantTranscript: setAssistantLine,
      onCorrection: (c) => appRef.current.addCorrection(c),
      onMascotState: (s) => appRef.current.setMascotState(s),
      onIeltsFeedback: (fb) => {
        appRef.current.setIeltsEstimate({
          fluency: fb.fluency,
          lexical: fb.lexical,
          grammar: fb.grammar,
          pronunciation: fb.pronunciation,
          overall: fb.overall,
          disclaimer:
            'Unofficial coaching estimate only — not an official IELTS band score. ' +
            (fb.notes || ''),
        });
      },
      onError: (msg) => setVoiceDetail(msg),
    });
    voiceRef.current = voice;
    return () => {
      voice.disconnect();
      voiceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (app.ieltsPhase !== 'prep' || app.sessionPaused) return;
    const id = window.setInterval(() => app.tickPrep(), 1000);
    return () => window.clearInterval(id);
  }, [app.ieltsPhase, app.sessionPaused, app.tickPrep]);

  useEffect(() => {
    if (app.ieltsPhase !== 'speaking' || app.sessionPaused) return;
    const id = window.setInterval(() => app.tickSpeaking(), 1000);
    return () => window.clearInterval(id);
  }, [app.ieltsPhase, app.sessionPaused, app.tickSpeaking]);

  useEffect(() => {
    if (app.ieltsPhase === 'done') {
      voiceRef.current?.disconnect();
      app.endSession();
    }
  }, [app.ieltsPhase, app.endSession]);

  useEffect(() => {
    if (app.sessionPaused) {
      voiceRef.current?.disconnect();
      setVoiceStatus('idle');
    }
  }, [app.sessionPaused]);

  const q = app.ieltsQuestion;
  const live = voiceStatus === 'connected' || voiceStatus === 'listening' || voiceStatus === 'speaking';

  const connectVoice = async () => {
    setConnecting(true);
    setVoiceDetail('');
    const context = q
      ? `IELTS Speaking Part ${q.part}. Topic: ${q.topic}. Question card (practice / sample style — not a real Cambridge paper):\n"${q.text}"\nRun the practice conversationally. When speaking time ends or the candidate asks for feedback, call emit_ielts_feedback.`
      : 'IELTS Speaking practice — follow the candidate and keep Part timing appropriate.';
    try {
      await voiceRef.current?.connect('ielts', { voice: 'leo', context });
      if (app.ieltsPhase === 'prep') {
        voiceRef.current?.askCoachToStart(
          'Briefly greet me as an IELTS practice coach, remind me I have preparation time for this card, and invite me to start when ready. Do not ask the full question yet unless I say I am ready.',
        );
      } else if (app.ieltsPhase === 'speaking') {
        voiceRef.current?.askCoachToStart(
          'I am ready. Begin the speaking practice for the question card now.',
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not connect voice';
      const micFailed = /microphone|permission|getUserMedia|NotAllowedError|NotFoundError/i.test(message);
      app.setMicStatus(micFailed ? 'error' : 'idle');
      setVoiceDetail(
        micFailed
          ? 'Microphone permission was denied or no microphone is available.'
          : message,
      );
      if (!micFailed) setVoiceStatus('error');
    } finally {
      setConnecting(false);
    }
  };

  const end = () => {
    voiceRef.current?.disconnect();
    app.endSession();
  };

  return (
    <section className="conversation conversation--ielts">
      <header className="conversation__header">
        <div className="conversation__brand-block">
          <p className="conversation__brand">
            TEACH <span>HUB</span>
          </p>
          <h1 className="conversation__mode">IELTS Speaking · Part {q?.part ?? '—'}</h1>
        </div>
        <MicIndicator status={app.micStatus} />
      </header>

      <div className="conversation__body">
        <div className="conversation__stage">
          <div className="conversation__stage-space">
            <Mascot state={mascotState} size="conversation" framing="conversation" allowMouth />
          </div>
          {app.ieltsPhase === 'prep' && (
            <TimerDisplay
              label="Preparation"
              secondsLeft={app.prepSecondsLeft}
              totalSeconds={PREP_SECONDS}
              variant="prep"
            />
          )}
          {app.ieltsPhase === 'speaking' && (
            <TimerDisplay
              label="Speaking"
              secondsLeft={app.speakingSecondsLeft}
              totalSeconds={SPEAKING_SECONDS}
              variant="speaking"
            />
          )}
          <div className="conversation__status" aria-live="polite">
            {voiceStatus === 'connecting' && <span className="session__pill">Connecting voice…</span>}
            {voiceStatus === 'listening' && <span className="session__pill">Listening…</span>}
            {voiceStatus === 'speaking' && (
              <span className="session__pill session__pill--speak">Speaking…</span>
            )}
            {app.sessionPaused && <span className="session__pill session__pill--paused">Paused</span>}
            {voiceStatus === 'error' && (
              <span className="session__pill session__pill--paused">Voice error</span>
            )}
          </div>
          <div className="conversation__voice-actions">
            {!live ? (
              <button
                type="button"
                className="session__btn session__btn--primary"
                disabled={connecting || app.sessionPaused}
                onClick={() => void connectVoice()}
              >
                {connecting ? 'Connecting…' : 'Start voice practice'}
              </button>
            ) : (
              <button
                type="button"
                className="session__btn session__btn--secondary"
                onClick={() => {
                  voiceRef.current?.disconnect();
                  setVoiceStatus('idle');
                }}
              >
                Disconnect voice
              </button>
            )}
          </div>
          {voiceDetail && <p className="conversation__voice-detail">{voiceDetail}</p>}
        </div>

        <aside className="conversation__panel">
          {q && (
            <div className="session__question">
              <h2 className="session__section-label">Question card</h2>
              <article className="session__question-card">
                <div className="session__question-meta">
                  <span className="session__tag">Part {q.part}</span>
                  <span className="session__tag session__tag--muted">{q.topic}</span>
                  <span className="session__tag">Practice / sample style</span>
                </div>
                <p className="session__question-text">{q.text}</p>
              </article>
            </div>
          )}

          <div className="session__transcript">
            <h2 className="session__section-label">Live transcript</h2>
            <div className="session__transcript-box">
              {!live && !userLine && !assistantLine ? (
                <p className="session__transcript-placeholder">
                  {voiceReady === false ? (
                    <>
                      Live voice is not configured on this server yet. Timers and the question
                      card still work for practice flow.
                    </>
                  ) : (
                    <>
                      Start voice practice to speak with the coach. Server VAD handles turn-taking
                      — no push-to-talk.
                    </>
                  )}
                </p>
              ) : (
                <>
                  {userLine && (
                    <p className="session__line">
                      <span className="session__line-role">You</span> {userLine}
                    </p>
                  )}
                  {assistantLine && (
                    <p className="session__line">
                      <span className="session__line-role session__line-role--ai">Coach</span>{' '}
                      {assistantLine}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="session__corrections">
            <h2 className="session__section-label">Corrections</h2>
            {app.corrections.length === 0 ? (
              <p className="session__empty">Live corrections appear when the coach flags a useful fix.</p>
            ) : (
              <div className="session__correction-list">
                {app.corrections.map((c) => (
                  <CorrectionCard key={c.id} correction={c} sample={c.id.startsWith('sample')} />
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="conversation__footer">
        {app.ieltsPhase === 'prep' && (
          <button
            type="button"
            className="session__btn session__btn--primary"
            onClick={app.startIeltsSpeaking}
          >
            Skip to speaking
          </button>
        )}
        {app.sessionPaused ? (
          <button
            type="button"
            className="session__btn session__btn--secondary"
            onClick={app.resumeSession}
          >
            Resume
          </button>
        ) : (
          <button
            type="button"
            className="session__btn session__btn--secondary"
            onClick={() => {
              voiceRef.current?.disconnect();
              app.pauseSession();
            }}
          >
            Pause
          </button>
        )}
        <button type="button" className="session__btn session__btn--danger" onClick={end}>
          End
        </button>
      </footer>
    </section>
  );
}

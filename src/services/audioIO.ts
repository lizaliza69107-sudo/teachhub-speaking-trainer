/** Mic capture (PCM16) + PCM16 playback with AnalyserNode for mouth sync. */

export type PcmHandler = (pcm16: Int16Array) => void;

export interface AudioIO {
  startMic(onPcm: PcmHandler): Promise<void>;
  stopMic(): void;
  playPcm16(base64: string, sampleRate: number): void;
  clearPlayback(): void;
  getAnalyser(): AnalyserNode | null;
  dispose(): void;
}

function floatTo16BitPCM(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]!));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function createAudioIO(): AudioIO {
  let audioCtx: AudioContext | null = null;
  let micStream: MediaStream | null = null;
  let processor: ScriptProcessorNode | null = null;
  let micSource: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let nextPlayTime = 0;
  const activeSources: AudioBufferSourceNode[] = [];

  const ensureCtx = async () => {
    if (!audioCtx) {
      audioCtx = new AudioContext({ sampleRate: 24000 });
    }
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    if (!analyser) {
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.connect(audioCtx.destination);
    }
    return audioCtx;
  };

  return {
    async startMic(onPcm) {
      const ctx = await ensureCtx();
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micSource = ctx.createMediaStreamSource(micStream);
      // ScriptProcessor is deprecated but widely supported without AudioWorklet bundling.
      processor = ctx.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        // Resample roughly to 24k if context rate differs
        const rate = ctx.sampleRate;
        if (Math.abs(rate - 24000) < 50) {
          onPcm(floatTo16BitPCM(input));
          return;
        }
        const ratio = rate / 24000;
        const outLen = Math.floor(input.length / ratio);
        const resampled = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
          resampled[i] = input[Math.floor(i * ratio)] ?? 0;
        }
        onPcm(floatTo16BitPCM(resampled));
      };
      // Keep the graph alive without playing the mic into speakers (avoids feedback).
      const silent = ctx.createGain();
      silent.gain.value = 0;
      micSource.connect(processor);
      processor.connect(silent);
      silent.connect(ctx.destination);
    },

    stopMic() {
      processor?.disconnect();
      micSource?.disconnect();
      processor = null;
      micSource = null;
      micStream?.getTracks().forEach((t) => t.stop());
      micStream = null;
    },

    playPcm16(base64, sampleRate) {
      void (async () => {
        const ctx = await ensureCtx();
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const pcm16 = new Int16Array(bytes.buffer);
        const float32 = new Float32Array(pcm16.length);
        for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i]! / 32768;

        const buffer = ctx.createBuffer(1, float32.length, sampleRate);
        buffer.copyToChannel(float32, 0);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(analyser!);
        const startAt = Math.max(ctx.currentTime + 0.02, nextPlayTime);
        src.start(startAt);
        nextPlayTime = startAt + buffer.duration;
        activeSources.push(src);
        src.onended = () => {
          const idx = activeSources.indexOf(src);
          if (idx >= 0) activeSources.splice(idx, 1);
        };
      })();
    },

    clearPlayback() {
      for (const src of activeSources) {
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
      }
      activeSources.length = 0;
      nextPlayTime = audioCtx ? audioCtx.currentTime : 0;
    },

    getAnalyser() {
      return analyser;
    },

    dispose() {
      this.stopMic();
      this.clearPlayback();
      analyser?.disconnect();
      void audioCtx?.close();
      audioCtx = null;
      analyser = null;
    },
  };
}

export function pcm16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary);
}

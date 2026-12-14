/**
 * Mouth / jaw openness driver.
 * Voice playback attaches an AnalyserNode; debug tools can also set openness directly.
 */

export type MouthOpenness = number; // 0 closed … 1 fully open

export interface MouthDriver {
  setMouthOpenness(value: MouthOpenness): void;
  getMouthOpenness(): MouthOpenness;
  /** Optional: drive openness from a Web Audio AnalyserNode on TTS/realtime playback. */
  attachAnalyser(analyser: AnalyserNode): void;
  detachAnalyser(): void;
  subscribe(listener: (value: MouthOpenness) => void): () => void;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

export function createMouthDriver(): MouthDriver {
  let openness = 0;
  let analyser: AnalyserNode | null = null;
  let raf = 0;
  const listeners = new Set<(value: MouthOpenness) => void>();
  let data: Uint8Array<ArrayBuffer> | null = null;

  const emit = () => {
    for (const l of listeners) l(openness);
  };

  const tickAnalyser = () => {
    if (!analyser) return;
    if (!data || data.length !== analyser.fftSize) {
      data = new Uint8Array(analyser.fftSize);
    }
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i]! - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / data.length);
    // Map RMS → openness with light smoothing bias for speech.
    openness = clamp01(rms * 4.2);
    emit();
    raf = requestAnimationFrame(tickAnalyser);
  };

  return {
    setMouthOpenness(value) {
      openness = clamp01(value);
      emit();
    },
    getMouthOpenness() {
      return openness;
    },
    attachAnalyser(node) {
      this.detachAnalyser();
      analyser = node;
      raf = requestAnimationFrame(tickAnalyser);
    },
    detachAnalyser() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      analyser = null;
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(openness);
      return () => listeners.delete(listener);
    },
  };
}

/** Shared singleton — Phase 2 voice session and debug panel both use this. */
export const mouthDriver: MouthDriver = createMouthDriver();

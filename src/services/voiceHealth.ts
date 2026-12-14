/** Lightweight probe of /api/health — never exposes secrets. */

export interface VoiceHealth {
  ok: boolean;
  voiceConfigured: boolean;
}

export async function fetchVoiceHealth(): Promise<VoiceHealth> {
  try {
    const res = await fetch('/api/health');
    const data = (await res.json()) as Partial<VoiceHealth>;
    return {
      ok: Boolean(data.ok),
      voiceConfigured: Boolean(data.voiceConfigured),
    };
  } catch {
    return { ok: false, voiceConfigured: false };
  }
}

/**
 * Voice session facade — Phase 2 uses Grok Voice realtime (see voiceRealtime.ts).
 * No API keys in the frontend; minting goes through /api/voice/session.
 */

export {
  createVoiceRealtime,
  type VoiceRealtimeHandlers,
  type VoiceSessionHandle,
  type VoiceStatus,
  type VoiceConnectOptions,
  type IeltsFeedbackEstimate,
} from './voiceRealtime';

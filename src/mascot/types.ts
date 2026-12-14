/** Mascot emotional / conversational states. */
export type MascotState =
  | 'neutral'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'correcting'
  | 'laughing'
  | 'encouraging'
  | 'serious'
  | 'disappointed';

export const MASCOT_STATES: readonly MascotState[] = [
  'neutral',
  'listening',
  'thinking',
  'speaking',
  'correcting',
  'laughing',
  'encouraging',
  'serious',
  'disappointed',
] as const;

export const MASCOT_STATE_LABELS: Record<MascotState, string> = {
  neutral: 'Neutral',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  correcting: 'Correcting',
  laughing: 'Laughing',
  encouraging: 'Encouraging',
  serious: 'Serious',
  disappointed: 'Disappointed',
};

/**
 * Which states need separate hand/arm artwork to look real.
 * Feasible without artwork: CSS head/torso + canvas mouth warp only.
 */
export const GESTURE_ARTWORK_STATUS: Record<
  MascotState,
  { needsHandArt: boolean; note: string }
> = {
  neutral: { needsHandArt: false, note: 'Breathing + idle sway on original pose.' },
  listening: { needsHandArt: false, note: 'Head tilt / sway; eyes hidden so no blink.' },
  thinking: {
    needsHandArt: true,
    note: 'Pending: chin-rest / thinking-hand layer (current: head tilt + badge).',
  },
  speaking: {
    needsHandArt: false,
    note: 'Canvas jaw/mouth warp via setMouthOpenness; not whole-body pulse.',
  },
  correcting: {
    needsHandArt: true,
    note: 'Pending: raised-finger / stop-palm layer (current: badge only).',
  },
  laughing: {
    needsHandArt: true,
    note: 'Pending: laughing gesture layer; mouth warp can open slightly.',
  },
  encouraging: {
    needsHandArt: true,
    note: 'Pending: thumbs-up layer (current: warm glow + lift).',
  },
  serious: { needsHandArt: false, note: 'Still posture + cooler filter.' },
  disappointed: { needsHandArt: false, note: 'Down-shift + dim; no hand needed.' },
};

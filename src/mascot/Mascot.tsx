import { useEffect } from 'react';
import { MascotCanvas } from './MascotCanvas';
import { mouthDriver } from './mouthDriver';
import {
  GESTURE_ARTWORK_STATUS,
  MASCOT_STATE_LABELS,
  type MascotState,
} from './types';
import './Mascot.css';

export interface MascotProps {
  state: MascotState;
  size?: 'hero' | 'large' | 'medium' | 'conversation';
  framing?: 'conversation' | 'torso' | 'full' | 'hero';
  showLabel?: boolean;
  className?: string;
  /** When true (speaking state or debug), do not auto-zero mouth. */
  allowMouth?: boolean;
}

/**
 * Reusable mascot: original PNG + canvas jaw warp + CSS idle/state motion.
 * Typed state interface is what Phase 2 will drive from the conversation.
 */
export function Mascot({
  state,
  size = 'large',
  framing,
  showLabel = false,
  className = '',
  allowMouth,
}: MascotProps) {
  const resolvedFraming =
    framing ?? (size === 'conversation' ? 'conversation' : size === 'hero' ? 'hero' : 'torso');
  const art = GESTURE_ARTWORK_STATUS[state];
  const mouthEnabled = allowMouth ?? (state === 'speaking' || state === 'laughing');

  useEffect(() => {
    if (!mouthEnabled && mouthDriver.getMouthOpenness() > 0) {
      mouthDriver.setMouthOpenness(0);
    }
  }, [mouthEnabled, state]);

  return (
    <div
      className={`mascot mascot--${size} mascot--${state} mascot-frame--${resolvedFraming} ${className}`.trim()}
      role="img"
      aria-label={`TeachHub mascot — ${MASCOT_STATE_LABELS[state]}`}
      data-mascot-state={state}
      data-mouth-enabled={mouthEnabled || undefined}
      data-gesture-pending={art.needsHandArt || undefined}
    >
      <div className="mascot__glow" aria-hidden="true" />
      <div className="mascot__stage">
        <div className="mascot__figure">
          <div className="mascot__hat-layer" aria-hidden="true">
            <MascotCanvas
              className="mascot__canvas"
              src="/mascot-preview.png"
              framing={resolvedFraming}
            />
          </div>
        </div>

        {state === 'correcting' && (
          <span className="mascot__badge mascot__badge--correct" title={art.note}>
            ✎
            <span className="mascot__badge-note">Pending hand art</span>
          </span>
        )}
        {state === 'thinking' && (
          <span className="mascot__badge mascot__badge--think" title={art.note}>
            …
            <span className="mascot__badge-note">Pending hand art</span>
          </span>
        )}
        {state === 'encouraging' && (
          <span className="mascot__badge mascot__badge--encourage" title={art.note}>
            ↑
            <span className="mascot__badge-note">Pending thumbs-up</span>
          </span>
        )}
        {state === 'listening' && <span className="mascot__ring" aria-hidden="true" />}
      </div>
      {showLabel && <p className="mascot__state-label">{MASCOT_STATE_LABELS[state]}</p>}
    </div>
  );
}

export { mouthDriver };

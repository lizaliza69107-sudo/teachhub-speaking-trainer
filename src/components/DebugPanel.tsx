import { useEffect, useRef, useState } from 'react';
import {
  GESTURE_ARTWORK_STATUS,
  MASCOT_STATES,
  MASCOT_STATE_LABELS,
  type MascotState,
} from '../mascot/types';
import { mouthDriver } from '../mascot/mouthDriver';
import type { MicStatus } from '../state/types';
import { useApp } from '../state/AppContext';
import './DebugPanel.css';

const MIC_STATUSES: MicStatus[] = ['idle', 'listening', 'speaking', 'paused', 'error'];

function debugEnabledFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('debug') === '1';
}

/** Dev-only mascot / mic / mouth switcher. Visible with ?debug=1 or the toggle. */
export function DebugPanel() {
  const app = useApp();
  const [open, setOpen] = useState(debugEnabledFromUrl);
  const [mouth, setMouth] = useState(0);
  const [simTalk, setSimTalk] = useState(false);
  const simRef = useRef(0);

  useEffect(() => {
    if (debugEnabledFromUrl()) setOpen(true);
  }, []);

  useEffect(() => {
    return mouthDriver.subscribe((v) => setMouth(v));
  }, []);

  useEffect(() => {
    if (!simTalk) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      // Irregular speech-like openness (not a flat sine pulse of the whole body)
      const wave =
        0.35 +
        0.35 * Math.abs(Math.sin(t * 9.2)) +
        0.25 * Math.abs(Math.sin(t * 17.1)) *
          (Math.sin(t * 2.3) > 0 ? 1 : 0.15);
      mouthDriver.setMouthOpenness(Math.min(1, wave));
      if (app.mascotOverride !== 'speaking' && app.mascotOverride !== 'laughing') {
        app.setMascotOverride('speaking');
      }
      if (app.micStatus !== 'speaking') app.setMicStatus('speaking');
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    simRef.current = raf;
    return () => cancelAnimationFrame(raf);
  }, [simTalk, app]);

  const activeMascot: MascotState = app.mascotOverride ?? app.mascotState;

  return (
    <div className="debug-panel-root">
      <button
        type="button"
        className="debug-panel__toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? 'Hide debug' : 'Debug'}
      </button>
      {open && (
        <aside className="debug-panel" aria-label="Developer state switcher">
          <h2 className="debug-panel__title">Mascot states</h2>
          <div className="debug-panel__grid">
            {MASCOT_STATES.map((state) => (
              <button
                key={state}
                type="button"
                className={
                  activeMascot === state
                    ? 'debug-panel__chip debug-panel__chip--active'
                    : 'debug-panel__chip'
                }
                onClick={() => {
                  setSimTalk(false);
                  app.setMascotOverride(state);
                  if (state === 'listening') app.setMicStatus('listening');
                  if (state === 'speaking') app.setMicStatus('speaking');
                  if (state === 'neutral') app.setMicStatus('idle');
                }}
                title={GESTURE_ARTWORK_STATUS[state].note}
              >
                {MASCOT_STATE_LABELS[state]}
                {GESTURE_ARTWORK_STATUS[state].needsHandArt ? ' *' : ''}
              </button>
            ))}
          </div>
          <p className="debug-panel__hint">* = pending hand/arm artwork</p>
          <button
            type="button"
            className="debug-panel__clear"
            onClick={() => {
              setSimTalk(false);
              app.setMascotOverride(null);
              mouthDriver.setMouthOpenness(0);
            }}
          >
            Clear override (use app state)
          </button>

          <h2 className="debug-panel__title">Mouth openness (jaw warp)</h2>
          <label className="debug-panel__slider">
            <span>{mouth.toFixed(2)}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={mouth}
              disabled={simTalk}
              onChange={(e) => {
                const v = Number(e.target.value);
                mouthDriver.setMouthOpenness(v);
                if (v > 0.05) {
                  app.setMascotOverride('speaking');
                  app.setMicStatus('speaking');
                }
              }}
            />
          </label>
          <button
            type="button"
            className={
              simTalk ? 'debug-panel__chip debug-panel__chip--active' : 'debug-panel__chip'
            }
            onClick={() => setSimTalk((v) => !v)}
          >
            {simTalk ? 'Stop simulated talking' : 'Simulate talking'}
          </button>

          <h2 className="debug-panel__title">Mic status (mocked)</h2>
          <div className="debug-panel__grid">
            {MIC_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                className={
                  app.micStatus === status
                    ? 'debug-panel__chip debug-panel__chip--active'
                    : 'debug-panel__chip'
                }
                onClick={() => app.setMicStatus(status)}
              >
                {status}
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}

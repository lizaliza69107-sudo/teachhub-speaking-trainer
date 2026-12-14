import { useEffect, useRef, useState } from 'react';
import { mouthDriver } from '../mascot/mouthDriver';
import { useApp } from '../state/AppContext';
import './MascotAnimationTest.css';

/**
 * Temporary Phase 1.5 control: start/stop visible mouth animation without ?debug=1.
 */
export function MascotAnimationTest() {
  const app = useApp();
  const [running, setRunning] = useState(false);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!running) {
      cancelAnimationFrame(rafRef.current);
      return;
    }

    app.setMascotOverride('speaking');
    app.setMicStatus('speaking');

    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      // Slow, high-amplitude open/close so the jaw is easy to see
      const cycle = (Math.sin(t * 3.4) + 1) / 2; // 0..1
      const openness = 0.15 + cycle * 0.85;
      mouthDriver.setMouthOpenness(openness);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafRef.current);
  }, [running, app]);

  const toggle = () => {
    if (running) {
      setRunning(false);
      mouthDriver.setMouthOpenness(0);
      app.setMascotOverride(null);
      app.setMicStatus('idle');
    } else {
      setRunning(true);
    }
  };

  return (
    <div className="mascot-test">
      <button
        type="button"
        className={
          running ? 'mascot-test__btn mascot-test__btn--active' : 'mascot-test__btn'
        }
        onClick={toggle}
        aria-pressed={running}
      >
        {running ? 'Stop Mascot Animation' : 'Test Mascot Animation'}
      </button>
      <p className="mascot-test__hint">
        {running
          ? 'Watch the lower face (mouth / jaw under the hat) — temporary preview only.'
          : 'Click to open/close the mouth on the enlarged mascot (no ?debug=1 needed).'}
      </p>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Mascot } from '../mascot/Mascot';
import { useApp } from '../state/AppContext';
import './WelcomeScreen.css';

export function WelcomeScreen() {
  const app = useApp();
  const mascotState = app.mascotOverride ?? app.mascotState;
  const [adminConfigured, setAdminConfigured] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/health')
      .then((res) => res.json())
      .then((data: { adminConfigured?: boolean }) => {
        if (!cancelled) setAdminConfigured(Boolean(data.adminConfigured));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="welcome">
      <div className="welcome__atmosphere" aria-hidden="true" />
      <header className="welcome__brand">
        <p className="welcome__wordmark">
          TEACH <span>HUB</span>
        </p>
        <h1 className="welcome__title">Speaking AI</h1>
        <p className="welcome__tagline">
          Practise English conversation with calm, focused coaching — Free Talk or IELTS Speaking.
        </p>
      </header>

      <div className="welcome__mascot">
        <Mascot state={mascotState} size="hero" framing="torso" />
      </div>

      <div className="welcome__modes" role="group" aria-label="Choose a mode">
        <button
          type="button"
          className={
            app.mode === 'free-talk'
              ? 'welcome__mode welcome__mode--selected'
              : 'welcome__mode'
          }
          onClick={() => app.selectMode('free-talk')}
        >
          <span className="welcome__mode-name">Free Talk</span>
          <span className="welcome__mode-desc">Open conversation practice with live corrections.</span>
        </button>
        <button
          type="button"
          className={
            app.mode === 'ielts' ? 'welcome__mode welcome__mode--selected' : 'welcome__mode'
          }
          onClick={() => app.selectMode('ielts')}
        >
          <span className="welcome__mode-name">IELTS Speaking</span>
          <span className="welcome__mode-desc">Parts 1–3 with prep and speaking timers.</span>
        </button>
      </div>

      <button
        type="button"
        className="welcome__cta"
        disabled={!app.mode}
        onClick={app.startConversation}
      >
        Start Conversation
      </button>

      <div className="welcome__secondary">
        <button type="button" className="welcome__link" onClick={() => app.goScreen('account')}>
          Student account
        </button>
        <button type="button" className="welcome__link" onClick={() => app.goScreen('billing')}>
          Speak packages
        </button>
        {adminConfigured && (
          <button type="button" className="welcome__link" onClick={() => app.goScreen('admin')}>
            Admin
          </button>
        )}
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import './AccountScreen.css';

interface Me {
  email: string;
  displayName: string;
  balanceSeconds: number;
  balanceMinutes: number;
  freeTrialClaimed: boolean;
  lessonBonusClaimed: boolean;
  lessonBookingUrl: string;
  privacyPolicyUrl: string;
}

export function AccountScreen() {
  const app = useApp();
  const [mode, setMode] = useState<'login' | 'register' | 'verify'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [verifyToken, setVerifyToken] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshMe = async () => {
    const res = await fetch('/api/me', { credentials: 'include' });
    if (res.ok) setMe((await res.json()) as Me);
    else setMe(null);
  };

  useEffect(() => {
    void refreshMe();
  }, []);

  const register = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, displayName, privacyConsent: privacy }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Register failed');
      setMessage(data.message || 'Registered.');
      if (data.verificationToken) {
        setVerifyToken(data.verificationToken);
        setMode('verify');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Register failed');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verifyToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verify failed');
      setMessage(
        data.trial?.ok
          ? `Email verified. Free trial: ${data.trial.minutes} minutes added.`
          : 'Email verified.',
      );
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verify failed');
    } finally {
      setBusy(false);
    }
  };

  const login = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      await refreshMe();
      setMessage('Signed in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setMe(null);
  };

  return (
    <section className="account">
      <header className="account__header">
        <p className="session__brand">
          TEACH <span>HUB</span>
        </p>
        <h1>Student account</h1>
        <p className="account__lead">
          Verified accounts get a one-time 2-minute free voice trial. Free Talk and IELTS share one
          minute balance.
        </p>
      </header>

      {me ? (
        <div className="account__card">
          <p>
            <strong>{me.displayName || me.email}</strong>
          </p>
          <p className="account__balance">
            {me.balanceMinutes} min {me.balanceSeconds % 60}s remaining
          </p>
          <p className="account__meta">
            Free trial {me.freeTrialClaimed ? 'claimed' : 'available after verify'} · Lesson bonus{' '}
            {me.lessonBonusClaimed ? 'claimed' : 'pending admin/payment confirmation'}
          </p>
          <div className="account__actions">
            <button
              type="button"
              className="session__btn session__btn--primary"
              onClick={() => app.goScreen('billing')}
            >
              View packages
            </button>
            <a className="session__btn session__btn--secondary" href={me.lessonBookingUrl} target="_blank" rel="noreferrer">
              Book a human lesson
            </a>
            <button type="button" className="session__btn session__btn--secondary" onClick={() => void logout()}>
              Sign out
            </button>
            <button type="button" className="session__btn session__btn--secondary" onClick={app.goWelcome}>
              Back
            </button>
          </div>
          <p className="account__privacy">
            Data privacy: conversation summaries are stored only with your consent. You can request
            deletion from TeachHub support.
            {me.privacyPolicyUrl ? (
              <>
                {' '}
                <a href={me.privacyPolicyUrl} target="_blank" rel="noreferrer">
                  Privacy policy
                </a>
              </>
            ) : null}
          </p>
        </div>
      ) : (
        <div className="account__card">
          <div className="account__tabs">
            <button type="button" className={mode === 'register' ? 'is-active' : ''} onClick={() => setMode('register')}>
              Register
            </button>
            <button type="button" className={mode === 'login' ? 'is-active' : ''} onClick={() => setMode('login')}>
              Sign in
            </button>
            <button type="button" className={mode === 'verify' ? 'is-active' : ''} onClick={() => setMode('verify')}>
              Verify email
            </button>
          </div>

          {(mode === 'register' || mode === 'login') && (
            <>
              {mode === 'register' && (
                <label className="account__field">
                  Display name
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                </label>
              )}
              <label className="account__field">
                Email
                <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="account__field">
                Password (min 8)
                <input
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {mode === 'register' && (
                <label className="account__check">
                  <input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
                  I agree to privacy terms for learning data used to improve my practice.
                </label>
              )}
              <button
                type="button"
                className="session__btn session__btn--primary"
                disabled={busy}
                onClick={() => void (mode === 'register' ? register() : login())}
              >
                {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}
              </button>
            </>
          )}

          {mode === 'verify' && (
            <>
              <label className="account__field">
                Verification token
                <input value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} />
              </label>
              <button
                type="button"
                className="session__btn session__btn--primary"
                disabled={busy}
                onClick={() => void verify()}
              >
                Verify & claim 2 free minutes
              </button>
            </>
          )}

          {message && <p className="account__ok">{message}</p>}
          {error && <p className="account__err">{error}</p>}
          <button type="button" className="session__btn session__btn--secondary" onClick={app.goWelcome}>
            Back
          </button>
        </div>
      )}
    </section>
  );
}

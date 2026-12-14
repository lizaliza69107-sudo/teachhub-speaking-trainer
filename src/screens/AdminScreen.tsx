import { useState } from 'react';
import { useApp } from '../state/AppContext';
import './AccountScreen.css';

export function AdminScreen() {
  const app = useApp();
  const [password, setPassword] = useState('');
  const [students, setStudents] = useState<Record<string, unknown>[]>([]);
  const [purchases, setPurchases] = useState<Record<string, unknown>[]>([]);
  const [revenue, setRevenue] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [deltaMinutes, setDeltaMinutes] = useState('10');

  const headers = () => ({
    'Content-Type': 'application/json',
    'X-Admin-Password': password,
  });

  const load = async () => {
    setError('');
    const [sRes, pRes] = await Promise.all([
      fetch('/api/admin/students', { headers: headers() }),
      fetch('/api/admin/purchases', { headers: headers() }),
    ]);
    if (!sRes.ok || !pRes.ok) {
      const err = await sRes.json().catch(() => ({}));
      setError((err as { error?: string }).error || 'Admin auth failed');
      return;
    }
    const sData = await sRes.json();
    const pData = await pRes.json();
    setStudents(sData.students || []);
    setPurchases(pData.purchases || []);
    setRevenue((pData.revenueEurCents || 0) / 100);
    setMessage('Loaded.');
  };

  const adjust = async () => {
    const res = await fetch('/api/admin/minutes', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ studentId, deltaMinutes: Number(deltaMinutes), reason: 'admin_adjust' }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || 'Failed');
    else {
      setMessage(`Balance now ${data.balanceSeconds}s`);
      await load();
    }
  };

  const bonus = async () => {
    const res = await fetch('/api/admin/lesson-bonus', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ studentId }),
    });
    const data = await res.json();
    if (!res.ok || data.error) setError(data.error || 'Failed');
    else {
      setMessage(`Lesson bonus granted (+${data.minutes} min)`);
      await load();
    }
  };

  return (
    <section className="account" style={{ maxWidth: 720 }}>
      <header className="account__header">
        <p className="session__brand">
          TEACH <span>HUB</span>
        </p>
        <h1>Admin</h1>
        <p className="account__lead">
          Server-enforced balances. Set ADMIN_PASSWORD in the server environment. Customer payments
          stay off in this snapshot.
        </p>
      </header>

      <div className="account__card">
        <label className="account__field">
          Admin password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        <button type="button" className="session__btn session__btn--primary" onClick={() => void load()}>
          Load students & purchases
        </button>
        <p className="account__meta">Revenue (paid): €{revenue.toFixed(2)}</p>

        <label className="account__field">
          Student id
          <input value={studentId} onChange={(e) => setStudentId(e.target.value)} />
        </label>
        <label className="account__field">
          Delta minutes (+/−)
          <input value={deltaMinutes} onChange={(e) => setDeltaMinutes(e.target.value)} />
        </label>
        <div className="account__actions">
          <button type="button" className="session__btn session__btn--secondary" onClick={() => void adjust()}>
            Adjust minutes
          </button>
          <button type="button" className="session__btn session__btn--secondary" onClick={() => void bonus()}>
            Confirm 10-min lesson bonus
          </button>
        </div>

        {message && <p className="account__ok">{message}</p>}
        {error && <p className="account__err">{error}</p>}

        <h2>Students</h2>
        <ul className="account__meta">
          {students.map((s) => (
            <li key={String(s.id)}>
              {String(s.email)} · {Math.floor(Number(s.balance_seconds) / 60)}m ·{' '}
              <button type="button" className="session__link-btn" onClick={() => setStudentId(String(s.id))}>
                select
              </button>
            </li>
          ))}
        </ul>

        <h2>Purchases</h2>
        <ul className="account__meta">
          {purchases.slice(0, 20).map((p) => (
            <li key={String(p.id)}>
              {String(p.email)} · {String(p.package_id)} · {String(p.status)} · €
              {(Number(p.amount_eur_cents) / 100).toFixed(2)}
            </li>
          ))}
        </ul>

        <button type="button" className="session__btn session__btn--secondary" onClick={app.goWelcome}>
          Back
        </button>
      </div>
    </section>
  );
}

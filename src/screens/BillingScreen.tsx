import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import './AccountScreen.css';

interface PackageRow {
  id: string;
  name: string;
  priceEur: number;
  minutes: number;
  validityDays: number | null;
  featured: boolean;
  description: string;
}

export function BillingScreen() {
  const app = useApp();
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void fetch('/api/packages')
      .then((r) => r.json())
      .then((d) => setPackages(d.packages || []));
  }, []);

  const checkout = async (packageId: string) => {
    setError('');
    setMessage('');
    const res = await fetch('/api/payments/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ packageId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Checkout failed — sign in first.');
      return;
    }
    if (data.checkoutUrl) {
      window.location.href = data.checkoutUrl;
      return;
    }
    setMessage(data.message || 'Checkout prepared (payments not live yet).');
  };

  return (
    <section className="account">
      <header className="account__header">
        <p className="session__brand">
          TEACH <span>HUB</span>
        </p>
        <h1>Speak packages</h1>
        <p className="account__lead">
          Free Talk and IELTS share one balance. No unlimited plans. Card checkout is inactive
          in this snapshot.
        </p>
      </header>

      <div className="account__card">
        <p className="account__meta">
          Free trial: 2 minutes once after email verification · Student bonus: +10 minutes after
          first paid TeachHub lesson (admin-confirmed)
        </p>
        {packages.map((p) => (
          <article
            key={p.id}
            className="account__card"
            style={
              p.featured
                ? { borderColor: 'var(--th-orange)', boxShadow: '0 0 0 1px var(--th-orange)' }
                : undefined
            }
          >
            <h2 style={{ margin: 0 }}>
              {p.name}
              {p.featured ? ' · Featured' : ''}
            </h2>
            <p className="account__balance">
              €{p.priceEur} · {p.minutes} minutes
            </p>
            <p className="account__meta">{p.description}</p>
            {p.validityDays ? (
              <p className="account__meta">Valid {p.validityDays} days after purchase.</p>
            ) : null}
            <button
              type="button"
              className="session__btn session__btn--primary"
              onClick={() => void checkout(p.id)}
            >
              {p.featured ? 'Choose Speak Plus' : 'Select'}
            </button>
          </article>
        ))}
        {message && <p className="account__ok">{message}</p>}
        {error && <p className="account__err">{error}</p>}
        <button type="button" className="session__btn session__btn--secondary" onClick={() => app.goScreen('account')}>
          Account
        </button>
        <button type="button" className="session__btn session__btn--secondary" onClick={app.goWelcome}>
          Back
        </button>
      </div>
    </section>
  );
}

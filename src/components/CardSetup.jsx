import { useState, useEffect } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';

const STRIPE_PK = 'pk_live_Sr6iKN9vHmIiPh7vx2YWtCCf';
const BACKEND   = 'https://walking-buddys-backend.onrender.com';

const stripePromise = loadStripe(STRIPE_PK);

const CARD_STYLE = {
  style: {
    base: {
      fontSize: '16px',
      color: '#1a1a2e',
      fontFamily: "'Segoe UI', system-ui, sans-serif",
      '::placeholder': { color: '#aaa' },
    },
    invalid: { color: '#dc2626' },
  },
};

function CardForm({ user, onSuccess }) {
  const stripe   = useStripe();
  const elements = useElements();
  const [status, setStatus] = useState('idle'); // idle | loading | success | error
  const [msg, setMsg]       = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setStatus('loading');
    setMsg('');

    try {
      // 1. Get a SetupIntent from our backend
      const res = await fetch(`${BACKEND}/stripe/setup-intent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, name: `${user.first} ${user.last}` }),
      });
      const { clientSecret, error: backendErr } = await res.json();
      if (backendErr || !clientSecret) throw new Error(backendErr || 'Could not create setup intent');

      // 2. Confirm card setup with Stripe.js
      const { error: stripeErr } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: elements.getElement(CardElement),
          billing_details: {
            name: `${user.first} ${user.last}`,
            email: user.email,
          },
        },
      });

      if (stripeErr) throw new Error(stripeErr.message);
      setStatus('success');
      setMsg('✅ Card saved successfully!');
      onSuccess?.();
    } catch (err) {
      setStatus('error');
      setMsg(err.message);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card-form">
      <div className="card-element-wrap">
        <CardElement options={CARD_STYLE} />
      </div>
      {msg && (
        <div className={status === 'success' ? 'success-msg' : 'error-msg'}>{msg}</div>
      )}
      <button
        type="submit"
        className="btn-primary btn-wide"
        disabled={!stripe || status === 'loading'}
        style={{ marginTop: 16 }}
      >
        {status === 'loading' ? '🔄 Saving card...' : 'Save Card 💳'}
      </button>
    </form>
  );
}

function SavedCards({ email, refresh }) {
  const [cards, setCards]     = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!email) return;
    setLoading(true);
    fetch(`${BACKEND}/stripe/payment-methods?email=${encodeURIComponent(email)}`)
      .then(r => r.json())
      .then(d => { setCards(d.cards || []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [email, refresh]);

  const brandIcon = b => ({ visa:'💳', mastercard:'💳', amex:'💳', discover:'💳' }[b] || '💳');
  const brandColor = b => ({ visa:'#1a1f71', mastercard:'#eb001b', amex:'#007bc1', discover:'#e65c1e' }[b] || '#7c3aed');

  if (loading) return <div className="cards-loading">🔄 Loading saved cards...</div>;
  if (cards.length === 0) return <div className="cards-empty">No cards on file yet. Add one below.</div>;

  return (
    <div className="saved-cards">
      {cards.map(c => (
        <div key={c.id} className="saved-card">
          <div className="card-brand-icon" style={{ color: brandColor(c.brand) }}>
            {brandIcon(c.brand)}
          </div>
          <div className="card-details">
            <div className="card-brand">{c.brand?.charAt(0).toUpperCase() + c.brand?.slice(1)} ending in <strong>{c.last4}</strong></div>
            <div className="card-exp">Expires {c.expMonth}/{c.expYear}</div>
          </div>
          <div className="card-check">✅ Active</div>
        </div>
      ))}
    </div>
  );
}

export default function CardSetup({ user }) {
  const [refresh, setRefresh] = useState(0);
  const [showForm, setShowForm] = useState(false);

  function onSuccess() {
    setRefresh(r => r + 1);
    setShowForm(false);
  }

  return (
    <div className="card-setup-section">
      <SavedCards email={user?.email} refresh={refresh} />

      {showForm ? (
        <div className="add-card-panel">
          <h4 style={{ marginBottom: 14, color: '#1a1a2e' }}>Add New Card</h4>
          <Elements stripe={stripePromise}>
            <CardForm user={user} onSuccess={onSuccess} />
          </Elements>
          <button className="btn-ghost btn-wide" style={{ marginTop: 10 }} onClick={() => setShowForm(false)}>Cancel</button>
        </div>
      ) : (
        <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => setShowForm(true)}>
          + Add Credit Card 💳
        </button>
      )}

      <p className="stripe-secure-note">
        🔒 Payments secured by <strong>Stripe</strong>. We never store your card number.
      </p>
    </div>
  );
}

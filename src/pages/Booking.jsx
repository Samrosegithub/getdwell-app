import { useState } from 'react';
import { SERVICES } from '../constants/services';

export default function BookingPage() {
  const [selected, setSelected] = useState(null);

  const active = selected !== null ? SERVICES[selected] : null;
  const iframeSrc = active
    ? `https://app.acuityscheduling.com/schedule.php?owner=15437659&appointmentType=${active.id}`
    : null;

  return (
    <div className="booking-page">
      <div className="booking-header">
        <h2>Book a Walk 🐾</h2>
        <p>Choose your service, then pick a date and time</p>
      </div>

      <div className="service-cards">
        {SERVICES.map((s, i) => (
          <button
            key={i}
            className={`service-card${selected === i ? ' active' : ''}`}
            style={{ '--card-color': s.color }}
            onClick={() => setSelected(i)}
          >
            {s.popular && <div className="service-popular">Most Popular ⭐</div>}
            <div className="service-icon">{s.icon}</div>
            <div className="service-label">{s.label}</div>
            <div className="service-price">${s.price}<span>/{s.duration}</span></div>
            <ul className="service-features">
              {s.features.map(f => <li key={f}>✅ {f}</li>)}
            </ul>
            <div className={`service-btn${selected === i ? ' selected' : ''}`}>
              {selected === i ? '✅ Selected — Scroll to book' : 'Select'}
            </div>
          </button>
        ))}
      </div>

      {iframeSrc ? (
        <div className="booking-iframe-wrap">
          <div className="booking-iframe-header">
            <span>{active.icon} Booking: <strong>{active.label} {active.duration}</strong> — ${active.price}</span>
          </div>
          <iframe
            key={iframeSrc}
            src={iframeSrc}
            width="100%"
            height="800"
            frameBorder="0"
            allow="payment"
            title="Book a Walk"
            style={{ display: 'block' }}
          />
        </div>
      ) : (
        <div className="booking-cta">
          👆 Select a service above to see available times
        </div>
      )}
    </div>
  );
}

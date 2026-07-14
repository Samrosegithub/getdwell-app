import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from '../components/QRCode';

const REVIEWS = [
  { stars: 5, text: "Biscuit absolutely LOVES his walker! The GPS tracking gives me so much peace of mind.", name: "Sarah M.", dog: "Biscuit, Golden Retriever", avatar: "🐕" },
  { stars: 5, text: "We've tried 3 other services and nothing compares. Luna has never been happier.", name: "James T.", dog: "Luna, Border Collie", avatar: "🦮" },
  { stars: 5, text: "As a busy mom of twins AND a dog, GetDwell has been a lifesaver. Scheduling is so easy!", name: "Priya K.", dog: "Mochi, Shiba Inu", avatar: "🐩" },
  { stars: 5, text: "My senior dog Max needs extra care, and our walker handles him with such patience.", name: "David L.", dog: "Max, Labrador", avatar: "🐶" },
  { stars: 5, text: "The dog profile feature is SO cute. Rosie earned her '10 Walks' badge last week!", name: "Emma R.", dog: "Rosie, Dachshund", avatar: "🐕" },
  { stars: 4, text: "Really reliable service. Our walker sends the cutest photos mid-walk. Overall amazing.", name: "Carlos B.", dog: "Churro, Chihuahua", avatar: "🐩" },
];

function Calculator() {
  const [price, setPrice] = useState(28);
  const [wks, setWks] = useState(3);
  const [dogs, setDogs] = useState(1);

  const extra = dogs >= 2 ? 8 + (dogs >= 3 ? (dogs - 2) * 5 : 0) : 0;
  const weekly = (price + extra) * wks;
  const monthly = weekly * 4;

  return (
    <div className="calculator">
      <h3>🧮 Walk Cost Calculator</h3>
      <div className="calc-row">
        <label>Walk Type</label>
        <select value={price} onChange={e => setPrice(+e.target.value)}>
          <option value={18}>Starter (30 min) — $18</option>
          <option value={28}>Explorer (60 min) — $28</option>
          <option value={45}>Adventure (90 min) — $45</option>
        </select>
      </div>
      <div className="calc-row">
        <label>Walks per Week</label>
        <input type="number" value={wks} min={1} max={14} onChange={e => setWks(+e.target.value)} />
      </div>
      <div className="calc-row">
        <label>Number of Dogs</label>
        <input type="number" value={dogs} min={1} max={4} onChange={e => setDogs(+e.target.value)} />
        <small>(2nd dog +$8, 3rd+ +$5 each)</small>
      </div>
      <div className="calc-result">
        <div className="result-label">Estimated Weekly Cost</div>
        <div className="result-amount">${weekly}</div>
        <div className="result-monthly">~${monthly} / month</div>
      </div>
    </div>
  );
}

function ContactForm() {
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name:'', email:'', dog:'', msg:'' });

  function handleSubmit(e) {
    e.preventDefault();
    setSent(true);
    setForm({ name:'', email:'', dog:'', msg:'' });
    setTimeout(() => setSent(false), 4000);
  }

  return (
    <form className="contact-form" onSubmit={handleSubmit}>
      <div className="form-group">
        <label>Your Name</label>
        <input type="text" placeholder="Jane Smith" value={form.name} onChange={e => setForm({...form, name: e.target.value})} required />
      </div>
      <div className="form-group">
        <label>Email</label>
        <input type="email" placeholder="jane@email.com" value={form.email} onChange={e => setForm({...form, email: e.target.value})} required />
      </div>
      <div className="form-group">
        <label>Dog's Name</label>
        <input type="text" placeholder="Biscuit" value={form.dog} onChange={e => setForm({...form, dog: e.target.value})} />
      </div>
      <div className="form-group">
        <label>Message</label>
        <textarea rows={4} placeholder="Tell us about your pup..." value={form.msg} onChange={e => setForm({...form, msg: e.target.value})} />
      </div>
      <button type="submit" className="btn-primary btn-wide">Send Message 🐾</button>
      {sent && <div className="success-msg">✅ Message sent! We'll be in touch soon.</div>}
    </form>
  );
}

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div>
      {/* NAV */}
      <nav className="nav">
        <span className="nav-logo"><img src="https://getdwell.com/wp-content/uploads/2023/01/get-dwell-logo.svg" alt="GetDwell" style={{height:44,width:"auto"}} /></span>
        <div className="nav-links">
          <a href="#reviews-section">Reviews</a>
          <a href="#pricing-section">Pricing</a>
          <a href="#contact-section">Contact</a>
          <button className="btn-nav-login" onClick={() => navigate('/login')}>Login / Sign Up</button>
        </div>
      </nav>

      {/* HERO */}
      <section className="hero">
        <div className="hero-text">
          <div className="hero-badge">🐕 Professional Dog Walking</div>
          <h1>Your Dog Deserves the <span className="highlight">Best Walks</span></h1>
          <p>Trusted, fun, and tail-wagging adventures for your furry family member. Track every walk, read real reviews, and manage it all in one place.</p>
          <div className="hero-btns">
            <button className="btn-primary" onClick={() => navigate('/login')}>Get Started 🐾</button>
            <button className="btn-secondary" onClick={() => document.getElementById('pricing-section').scrollIntoView({behavior:'smooth'})}>See Pricing</button>
          </div>
          <div className="hero-stats">
            <div><span className="stat-num">2,400+</span><span className="stat-label">Happy Dogs</span></div>
            <div><span className="stat-num">18,000+</span><span className="stat-label">Walks Completed</span></div>
            <div><span className="stat-num">4.9★</span><span className="stat-label">Avg Rating</span></div>
          </div>
        </div>
        <div className="hero-art">
          <span className="hero-bubble bubble-1">🐕</span>
          <span className="hero-bubble bubble-2">🦮</span>
          <span className="hero-bubble bubble-3">🐩</span>
          <span className="hero-bubble bubble-4">🐈</span>
          <div className="hero-card-float">
            <div className="float-icon">🐾</div>
            <div className="float-text"><strong>Bella</strong> just finished her walk!</div>
            <div className="float-steps">3,200 steps · 1.4 miles</div>
          </div>
        </div>
      </section>

      {/* REVIEWS */}
      <section id="reviews-section" className="section">
        <h2 className="section-title">What Paw-rents Are Saying 🐶</h2>
        <p className="section-sub">Real reviews from real dog families</p>
        <div className="reviews-grid">
          {REVIEWS.map((r, i) => (
            <div className="review-card" key={i}>
              <div className="review-stars">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</div>
              <p className="review-text">"{r.text}"</p>
              <div className="review-author">
                <div className="review-avatar">{r.avatar}</div>
                <div>
                  <div className="review-name">{r.name}</div>
                  <div className="review-dog">🐾 {r.dog}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="reviews-summary">
          <div className="rating-big">4.9</div>
          <div className="stars-big">★★★★★</div>
          <div className="rating-label">Based on 312 reviews</div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing-section" className="section bg-alt">
        <h2 className="section-title">Simple, Transparent Pricing 💰</h2>
        <p className="section-sub">No hidden fees. Just happy dogs.</p>
        <div className="pricing-cards">
          {[
            { name:'Starter', price:18, dur:'30-minute walk', features:['GPS tracked route','Post-walk report card','Photo updates','Real-time notifications'] },
            { name:'Explorer', price:28, dur:'60-minute walk', popular:true, features:['Everything in Starter','Park & trail routes','Treats included','Priority scheduling'] },
            { name:'Adventure', price:45, dur:'90-minute walk', features:['Everything in Explorer','Group socialization','Training reinforcement','Monthly progress report'] },
          ].map(plan => (
            <div className={`pricing-card${plan.popular ? ' popular' : ''}`} key={plan.name}>
              {plan.popular && <div className="popular-tag">Most Popular ⭐</div>}
              <div className="plan-badge">{plan.name}</div>
              <div className="plan-price">${plan.price}<span>/walk</span></div>
              <div className="plan-duration">{plan.dur}</div>
              <ul className="plan-features">{plan.features.map(f => <li key={f}>✅ {f}</li>)}</ul>
              <button className="btn-plan" onClick={() => navigate('/login')}>Get Started</button>
            </div>
          ))}
        </div>
        <Calculator />
      </section>

      {/* CONTACT */}
      <section id="contact-section" className="section">
        <h2 className="section-title">Get in Touch 📬</h2>
        <p className="section-sub">Questions? We'd love to hear from you.</p>
        <div className="contact-layout">
          <ContactForm />
          <div className="qr-section">
            <h3>Scan to Download Our App</h3>
            <div className="qr-canvas-wrap"><QRCode /></div>
            <p className="qr-label">GetDwell Dog Walking</p>
            <div className="contact-info">
              {[
                '📞 (555) PAW-WALK',
                '📧 hello@getdwell.com',
                '🌐 www.getdwell.com/contact',
                '📍 123 Bark Ave, Dog City',
                '⏰ Mon–Sun 7am–8pm'
              ].map(r => (
                <div className="info-row" key={r}>
                  {r.startsWith('🌐') ? (
                    <a href="https://www.getdwell.com/contact" target="_blank" rel="noreferrer"
                      style={{color:'#7c3aed',fontWeight:600,textDecoration:'none'}}>
                      {r}
                    </a>
                  ) : r}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="footer-logo"><img src="https://getdwell.com/wp-content/uploads/2023/01/get-dwell-logo.svg" alt="GetDwell" style={{height:48,width:"auto",filter:"brightness(0) invert(1)"}} /></div>
        <p>Making tails wag since 2022 · All walks GPS tracked · Insured & Certified</p>
        <p style={{marginTop:8,fontSize:'.85rem'}}>
          <a href="https://www.getdwell.com/contact" target="_blank" rel="noreferrer" style={{color:'#a78bfa'}}>www.getdwell.com/contact</a>
          {' · '}hello@getdwell.com
        </p>
      </footer>
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CardSetup from '../components/CardSetup';
import BookingPage from './Booking';
import { SERVICES } from '../constants/services';

function AcuityBanner({ acuityLinked, acuityLoading, syncAcuity }) {
  if (acuityLoading) return (
    <div className="acuity-banner syncing">🔄 Syncing appointments from your booking history...</div>
  );
  if (acuityLinked) return (
    <div className="acuity-banner linked">
      ✅ Walk history synced from your GetDwell bookings &nbsp;
      <button className="acuity-sync-btn" onClick={syncAcuity}>Refresh</button>
    </div>
  );
  return (
    <div className="acuity-banner unlinked">
      📅 Have existing bookings?{' '}
      <button className="acuity-sync-btn" onClick={syncAcuity}>Sync from GetDwell scheduling</button>
      {' · '}
      <a href="https://app.acuityscheduling.com/schedule.php?owner=15437659&appointmentType=95709520" target="_blank" rel="noreferrer">Book a new walk</a>
    </div>
  );
}

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function planName(price) {
  const s = SERVICES.find(s => s.price === price);
  return s ? `${s.name} ${s.duration}` : `Walk ($${price})`;
}

function WalkItem({ walk }) {
  const d = new Date(walk.date);
  const dateStr = d.toLocaleDateString('en-US', { month:'short', day:'numeric' });
  return (
    <div className="walk-item">
      <div className={`walk-dot ${walk.status}`}>{walk.status === 'completed' ? '✅' : '📅'}</div>
      <div className="walk-info">
        <strong>{planName(walk.price)}</strong>
        <span>{dateStr} at {walk.time}{walk.miles ? ` · ${walk.miles} mi` : ''}</span>
      </div>
      <span className="walk-price">${walk.price}</span>
      <span className={`walk-status ${walk.status}`}>{walk.status}</span>
    </div>
  );
}

function OverviewTab({ walks, dog, user, addWalk }) {
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const emoji = hour < 12 ? '☀️' : hour < 17 ? '🌤️' : '🌙';

  const completed = walks.filter(w => w.status === 'completed');
  const thisMonth = completed.filter(w => { const d = new Date(w.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const miles = completed.reduce((s,w) => s + (w.miles||0), 0);
  const spent = completed.reduce((s,w) => s + w.price, 0);
  const recent = [...walks].sort((a,b) => new Date(b.date)-new Date(a.date)).slice(0,4);

  // heatmap
  const days = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
  const completedDates = new Set(completed.map(w => new Date(w.date).getDate()));

  const [bookDate, setBookDate] = useState(now.toISOString().split('T')[0]);
  const [bookTime, setBookTime] = useState('09:00');
  const [bookPlan, setBookPlan] = useState(50);
  const [bookMsg, setBookMsg]   = useState('');

  function bookWalk() {
    if (!bookDate) return;
    addWalk({ date: bookDate, time: bookTime, price: bookPlan, miles: 0, status: 'upcoming' });
    setBookMsg(`✅ Walk booked for ${new Date(bookDate+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})} at ${bookTime}!`);
    setTimeout(() => setBookMsg(''), 3000);
  }

  if (walks.length === 0) return (
    <div className="tab-content">
      <div className="dash-header">
        <div>
          <h1>{greeting}, {user?.first}! {emoji}</h1>
          <p>Welcome to Walking Buddy's — let's get your first walk booked!</p>
        </div>
        <div className="dog-avatar-dash">{dog?.avatar || '🐕'}</div>
      </div>
      <div className="empty-state">
        <div className="empty-icon">🐾</div>
        <h2>No walks yet</h2>
        <p>Book your first walk and it'll show up here automatically.</p>
        <div style={{display:'flex',gap:12,justifyContent:'center',flexWrap:'wrap',marginTop:16}}>
          {SERVICES.map(s => (
            <a key={s.name} className="btn-primary"
              href={`https://app.acuityscheduling.com/schedule.php?owner=15437659&appointmentType=${s.id}`}
              target="_blank" rel="noreferrer">
              {s.icon} Book {s.name} — ${s.price}
            </a>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="tab-content">
      <div className="dash-header">
        <div>
          <h1>{greeting}, {user?.first}! {emoji}</h1>
          <p>Here's how {dog?.name || 'your pup'} is doing</p>
        </div>
        <div className="dog-avatar-dash">
          {dog?.photoData ? <img src={dog.photoData} alt="Dog" /> : dog?.avatar || '🐕'}
        </div>
      </div>

      <div className="stats-grid">
        {[
          { color:'purple', icon:'🦮', val: completed.length, lbl:'Total Walks' },
          { color:'orange', icon:'📅', val: thisMonth.length, lbl:'This Month' },
          { color:'green',  icon:'🗺️', val: miles.toFixed(1), lbl:'Miles Walked' },
          { color:'blue',   icon:'💰', val: `$${spent}`, lbl:'Total Spent' },
        ].map(s => (
          <div key={s.lbl} className={`stat-card ${s.color}`}>
            <div className="stat-icon">{s.icon}</div>
            <div className="stat-val">{s.val}</div>
            <div className="stat-lbl">{s.lbl}</div>
          </div>
        ))}
      </div>

      <div className="dash-two-col">
        <div className="dash-panel">
          <h3>Recent Walks 🐾</h3>
          {recent.map(w => <WalkItem key={w.id} walk={w} />)}
        </div>
        <div className="dash-panel">
          <h3>Quick Book a Walk 📅</h3>
          <div className="form-group"><label>Date</label><input type="date" value={bookDate} onChange={e => setBookDate(e.target.value)} /></div>
          <div className="form-group"><label>Time</label><input type="time" value={bookTime} onChange={e => setBookTime(e.target.value)} /></div>
          <div className="form-group">
            <label>Plan</label>
            <select value={bookPlan} onChange={e => setBookPlan(+e.target.value)}>
              {SERVICES.map(s => <option key={s.name} value={s.price}>{s.name} {s.duration} — ${s.price}</option>)}
            </select>
          </div>
          <button className="btn-primary btn-wide" onClick={bookWalk}>Book Walk 🐕</button>
          {bookMsg && <div className="success-msg">{bookMsg}</div>}
        </div>
      </div>

      <div className="dash-panel full-panel">
        <h3>Walk Activity This Month 📊</h3>
        <div className="heatmap">
          {Array.from({length: days}, (_, i) => {
            const day = i + 1;
            return (
              <div key={day} className={`hm-day${completedDates.has(day) ? ' has-walk' : ''}${day === now.getDate() ? ' today' : ''}`} title={`${MONTHS[now.getMonth()]} ${day}`}>{day}</div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WalksTab({ walks }) {
  const [filter, setFilter] = useState('all');
  const completed = walks.filter(w => w.status === 'completed');
  const upcoming  = walks.filter(w => w.status === 'upcoming');
  const miles = completed.reduce((s,w) => s+(w.miles||0), 0);
  const filtered = filter === 'all' ? walks : walks.filter(w => w.status === filter);
  const sorted = [...filtered].sort((a,b) => new Date(b.date)-new Date(a.date));

  return (
    <div className="tab-content">
      <div className="tab-header">
        <h2>Walk History 🦮</h2>
        <div className="walk-filters">
          {['all','completed','upcoming'].map(f => (
            <button key={f} className={`filter-btn${filter === f ? ' active' : ''}`} onClick={() => setFilter(f)}>
              {f.charAt(0).toUpperCase()+f.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <div className="walk-tally-bar">
        <div className="tally-item"><span className="tally-num">{walks.length}</span><span className="tally-lbl">Total</span></div>
        <div className="tally-item"><span className="tally-num">{completed.length}</span><span className="tally-lbl">Completed</span></div>
        <div className="tally-item"><span className="tally-num">{upcoming.length}</span><span className="tally-lbl">Upcoming</span></div>
        <div className="tally-item"><span className="tally-num">{miles.toFixed(1)} mi</span><span className="tally-lbl">Miles</span></div>
      </div>
      <div className="walks-list">{sorted.map(w => <WalkItem key={w.id} walk={w} />)}</div>
    </div>
  );
}

function calcStreak(walks) {
  const now = new Date();
  let streak = 0;
  for (let w = 0; w < 8; w++) {
    const ws = new Date(now); ws.setDate(now.getDate() - w * 7);
    const we = new Date(ws); we.setDate(ws.getDate() - 7);
    if (walks.some(walk => { const d = new Date(walk.date); return d <= ws && d >= we && walk.status === 'completed'; })) streak++;
    else break;
  }
  return streak;
}

function ProfileTab({ dog, walks, navigate }) {
  const completed = walks.filter(w => w.status === 'completed');
  const miles = completed.reduce((s,w) => s+(w.miles||0), 0);
  const streak = calcStreak(walks);
  const badges = [];
  if (completed.length >= 1)  badges.push('🐾 First Walk');
  if (completed.length >= 5)  badges.push('🔟 Five Walks');
  if (completed.length >= 10) badges.push('🎯 Ten Walks');
  if (miles >= 5)  badges.push('🗺️ 5 Miles');
  if (miles >= 10) badges.push('🏃 10 Miles');
  if (streak >= 2) badges.push('🔥 On a Streak');
  badges.push('💛 GetDwell Member');

  const activity = completed.length > 10 ? 'High 🔥' : completed.length > 4 ? 'Medium ⚡' : 'Getting Started 🌱';

  return (
    <div className="tab-content">
      <div className="profile-hero">
        <div className="profile-photo-big">
          {dog?.photoData ? <img src={dog.photoData} alt="Dog" /> : dog?.avatar || '🐕'}
        </div>
        <div className="profile-info-hero">
          <h2>{dog?.name || 'Your Pup'}</h2>
          <div className="profile-tags">{(dog?.personality||[]).map(t => <span key={t} className="profile-tag">{t}</span>)}</div>
          <div className="profile-meta">{dog?.breed||'—'} · {dog?.age||'—'} yrs · {dog?.weight||'—'} lbs · {dog?.gender==='girl'?'♀️ Girl':'♂️ Boy'}</div>
        </div>
        <button className="btn-secondary" onClick={() => navigate('/onboarding')}>Edit Profile ✏️</button>
      </div>

      <div className="profile-stats-grid">
        {[
          {icon:'🏃', val: completed.length, lbl:'Total Walks'},
          {icon:'🗺️', val: miles.toFixed(1), lbl:'Miles Walked'},
          {icon:'🔥', val: streak, lbl:'Week Streak'},
          {icon:'⭐', val: '4.9 ⭐', lbl:'Walker Rating'},
        ].map(s => (
          <div key={s.lbl} className="pstat-card">
            <div className="pstat-icon">{s.icon}</div>
            <div className="pstat-val">{s.val}</div>
            <div className="pstat-label">{s.lbl}</div>
          </div>
        ))}
      </div>

      <div className="profile-sections">
        <div className="dash-panel">
          <h3>Health & Vitals 🩺</h3>
          <div className="vitals-grid">
            <div className="vital"><label>Weight</label><span>{dog?.weight||'—'} lbs</span></div>
            <div className="vital"><label>Age</label><span>{dog?.age||'—'} yrs</span></div>
            <div className="vital"><label>Breed</label><span>{dog?.breed||'—'}</span></div>
            <div className="vital"><label>Gender</label><span>{dog?.gender==='girl'?'♀️ Girl':'♂️ Boy'}</span></div>
            <div className="vital"><label>Activity Level</label><span>{activity}</span></div>
            <div className="vital"><label>Fav Route</label><span>Park Loop 🌳</span></div>
          </div>
        </div>
        <div className="dash-panel">
          <h3>Walker Notes 📝</h3>
          <div className="notes-display">{dog?.notes || 'No special notes yet.'}</div>
          <h3 style={{marginTop:20}}>Achievements 🏅</h3>
          <div className="achievements">{badges.map(b => <span key={b} className="achievement">{b}</span>)}</div>
        </div>
      </div>
    </div>
  );
}

function BillingTab({ walks, dog, user }) {
  const now = new Date();
  const completed = walks.filter(w => w.status === 'completed');
  const thisMonth = completed.filter(w => { const d = new Date(w.date); return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear(); });
  const total = completed.reduce((s,w) => s+w.price, 0);
  const month = thisMonth.reduce((s,w) => s+w.price, 0);
  const planLabel = dog?.plan===18?'Starter':dog?.plan===45?'Adventure':'Explorer';

  const months = Array.from({length:6}, (_,i) => {
    const d = new Date(now.getFullYear(), now.getMonth()-5+i, 1);
    const t = completed.filter(w => { const wd=new Date(w.date); return wd.getMonth()===d.getMonth()&&wd.getFullYear()===d.getFullYear(); }).reduce((s,w)=>s+w.price,0);
    return { label: MONTHS[d.getMonth()], total: t };
  });
  const maxSpend = Math.max(...months.map(m=>m.total), 1);

  return (
    <div className="tab-content">
      <h2 style={{marginBottom:24}}>Billing & Usage 💳</h2>
      <div className="billing-summary">
        {[
          {icon:'📊', val: completed.length, lbl:'Total Walks'},
          {icon:'💵', val: `$${total}`,      lbl:'Total Spent'},
          {icon:'📅', val: `$${month}`,      lbl:'This Month'},
          {icon:'🏷️', val: planLabel,        lbl:'Current Plan'},
        ].map(b => (
          <div key={b.lbl} className="bill-card">
            <div className="bill-icon">{b.icon}</div>
            <div className="bill-val">{b.val}</div>
            <div className="bill-lbl">{b.lbl}</div>
          </div>
        ))}
      </div>

      <div className="dash-panel full-panel">
        <h3>Invoice History</h3>
        <table className="invoice-table">
          <thead><tr><th>Date</th><th>Walk Type</th><th>Duration</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            {[...completed].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,10).map(w => (
              <tr key={w.id}>
                <td>{new Date(w.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</td>
                <td>{w.price===18?'Starter':w.price===28?'Explorer':'Adventure'}</td>
                <td>{w.price===18?'30 min':w.price===28?'60 min':'90 min'}</td>
                <td><strong>${w.price}</strong></td>
                <td><span className="paid-badge">Paid ✅</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dash-panel full-panel">
        <h3>Payment Method 💳</h3>
        <CardSetup user={user} />
      </div>

      <div className="dash-panel full-panel">
        <h3>Monthly Spend Chart 📈</h3>
        <div className="bar-chart">
          {months.map(m => (
            <div key={m.label} className="bar-wrap">
              {m.total > 0 && <div className="bar-val">${m.total}</div>}
              <div className="bar" style={{height:`${(m.total/maxSpend)*100}%`}} />
              <div className="bar-label">{m.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, dog, walks, addWalk, logout, acuityLinked, acuityLoading, syncAcuity } = useApp();
  const [tab, setTab] = useState('overview');

  if (!user) { navigate('/login'); return null; }

  function doLogout() { logout(); navigate('/'); }

  const tabs = [
    { id:'overview', label:'Overview' },
    { id:'walks',    label:'My Walks' },
    { id:'profile',  label:'Dog Profile' },
    { id:'booking',  label:'📅 Book a Walk' },
    { id:'billing',  label:'Billing' },
  ];

  return (
    <div>
      <AcuityBanner acuityLinked={acuityLinked} acuityLoading={acuityLoading} syncAcuity={syncAcuity} />
      <nav className="dash-nav">
        <span className="nav-logo"><img src="https://getdwell.com/wp-content/uploads/2023/01/get-dwell-logo.svg" alt="GetDwell" style={{height:40,width:"auto"}} /></span>
        <div className="dash-nav-links">
          {tabs.map(t => (
            <button key={t.id} className={`dash-tab${tab===t.id?' active':''}`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <span className="dash-user">Hi, {user.first}! 🐾</span>
        <button className="btn-ghost" onClick={doLogout}>Logout</button>
      </nav>

      {tab === 'overview' && <OverviewTab walks={walks} dog={dog} user={user} addWalk={addWalk} />}
      {tab === 'walks'    && <WalksTab walks={walks} />}
      {tab === 'profile'  && <ProfileTab dog={dog} walks={walks} navigate={navigate} />}
      {tab === 'booking'  && <BookingPage />}
      {tab === 'billing'  && <BillingTab walks={walks} dog={dog} user={user} />}
    </div>
  );
}

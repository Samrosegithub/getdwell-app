import { useState, useEffect } from 'react';

const BACKEND = 'https://walking-buddys-backend.onrender.com';
const ADMIN_KEY = 'wb-admin-2024';
const headers = { 'x-admin-key': ADMIN_KEY, 'Content-Type': 'application/json' };

function StatCard({ icon, label, value, color }) {
  return (
    <div style={{
      background: '#fff', borderRadius: 12, padding: '24px 20px', textAlign: 'center',
      borderTop: `4px solid ${color}`, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', flex: 1, minWidth: 140
    }}>
      <div style={{ fontSize: '2rem' }}>{icon}</div>
      <div style={{ fontSize: '2rem', fontWeight: 700, color, margin: '8px 0 4px' }}>{value}</div>
      <div style={{ fontSize: '0.8rem', color: '#888', letterSpacing: 1, textTransform: 'uppercase' }}>{label}</div>
    </div>
  );
}

function Toggle({ active, onChange }) {
  return (
    <div onClick={onChange} style={{
      width: 44, height: 24, borderRadius: 12, cursor: 'pointer', position: 'relative',
      background: active ? '#2D5A27' : '#ccc', transition: 'background 0.2s'
    }}>
      <div style={{
        position: 'absolute', top: 3, left: active ? 22 : 3, width: 18, height: 18,
        background: '#fff', borderRadius: '50%', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
      }} />
    </div>
  );
}

export default function Admin() {
  const [authed, setAuthed] = useState(false);
  const [pin, setPin] = useState('');
  const [stats, setStats] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [walks, setWalks] = useState([]);
  const [tab, setTab] = useState('customers');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showAddWalk, setShowAddWalk] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add walk form state
  const [wkCustomerId, setWkCustomerId] = useState('');
  const [wkDate, setWkDate] = useState('');
  const [wkTime, setWkTime] = useState('');
  const [wkDuration, setWkDuration] = useState('60 min');
  const [wkPrice, setWkPrice] = useState('50');
  const [wkNotes, setWkNotes] = useState('');
  const [wkStatus, setWkStatus] = useState('upcoming');

  function login() {
    if (pin === 'wb-admin-2024') setAuthed(true);
    else alert('Wrong password');
  }

  function loadData() {
    setLoading(true);
    Promise.all([
      fetch(`${BACKEND}/admin/stats`, { headers }).then(r => r.json()),
      fetch(`${BACKEND}/admin/customers`, { headers }).then(r => r.json()),
      fetch(`${BACKEND}/admin/walks`, { headers }).then(r => r.json()),
    ]).then(([s, c, w]) => {
      setStats(s);
      setCustomers(Array.isArray(c) ? c : []);
      setWalks(Array.isArray(w) ? w : []);
      setLoading(false);
    }).catch(() => setLoading(false));
  }

  useEffect(() => { if (authed) loadData(); }, [authed]);

  async function toggleSubscription(customer) {
    const updated = await fetch(`${BACKEND}/admin/customers/${customer.id}/subscription`, {
      method: 'PATCH', headers,
      body: JSON.stringify({ active: !customer.subscription_active }),
    }).then(r => r.json());
    setCustomers(prev => prev.map(c => c.id === customer.id ? { ...c, subscription_active: updated.subscription_active } : c));
  }

  async function updateWalkStatus(walkId, status) {
    await fetch(`${BACKEND}/admin/walks/${walkId}`, {
      method: 'PATCH', headers,
      body: JSON.stringify({ status }),
    });
    setWalks(prev => prev.map(w => w.id === walkId ? { ...w, status } : w));
  }

  async function addWalk(e) {
    e.preventDefault();
    if (!wkCustomerId || !wkDate) return alert('Customer and date are required.');
    setSaving(true);
    await fetch(`${BACKEND}/admin/walks`, {
      method: 'POST', headers,
      body: JSON.stringify({ customer_id: wkCustomerId, date: wkDate, time: wkTime, duration: wkDuration, price: wkPrice, notes: wkNotes, status: wkStatus }),
    });
    setSaving(false);
    setShowAddWalk(false);
    setWkCustomerId(''); setWkDate(''); setWkTime(''); setWkNotes('');
    loadData();
  }

  if (!authed) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f7f8fc' }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 40, width: 340, boxShadow: '0 4px 24px rgba(0,0,0,0.1)', textAlign: 'center' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>🐾</div>
        <h2 style={{ color: '#003087', marginBottom: 4 }}>Walking Buddy's</h2>
        <p style={{ color: '#888', marginBottom: 24, fontSize: '0.9rem' }}>Admin Access</p>
        <input type="password" placeholder="Admin password" value={pin}
          onChange={e => setPin(e.target.value)} onKeyDown={e => e.key === 'Enter' && login()}
          style={{ width: '100%', padding: '10px 14px', border: '1.5px solid #ddd', borderRadius: 8, fontSize: '1rem', marginBottom: 12, boxSizing: 'border-box' }} />
        <button onClick={login} style={{ width: '100%', padding: 11, background: '#003087', color: '#fff', border: 'none', borderRadius: 8, fontSize: '1rem', fontWeight: 600, cursor: 'pointer' }}>
          Login
        </button>
      </div>
    </div>
  );

  const filteredCustomers = customers.filter(c =>
    `${c.first_name} ${c.last_name} ${c.email}`.toLowerCase().includes(search.toLowerCase())
  );
  const filteredWalks = walks.filter(w =>
    `${w.first_name} ${w.last_name} ${w.email || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  const inputStyle = { padding: '8px 12px', border: '1.5px solid #ddd', borderRadius: 8, fontSize: '0.9rem', width: '100%', boxSizing: 'border-box' };
  const labelStyle = { fontSize: '0.78rem', color: '#666', fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', display: 'block', marginBottom: 4 };

  return (
    <div style={{ minHeight: '100vh', background: '#f7f8fc', fontFamily: 'Open Sans, sans-serif' }}>
      {/* Header */}
      <div style={{ background: '#003087', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ color: '#fff', fontWeight: 700, fontSize: '1.2rem' }}>🐾 Walking Buddy's Admin</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => setShowAddWalk(true)} style={{ background: '#e8911a', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 16px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}>
            + Add Walk
          </button>
          <button onClick={() => setAuthed(false)} style={{ background: 'transparent', color: '#aab8d8', border: '1px solid #334f7e', borderRadius: 6, padding: '6px 14px', cursor: 'pointer', fontSize: '0.85rem' }}>Logout</button>
        </div>
      </div>

      {/* Add Walk Modal */}
      {showAddWalk && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: 32, width: 480, maxWidth: '95vw', boxShadow: '0 8px 40px rgba(0,0,0,0.15)' }}>
            <h3 style={{ color: '#003087', marginTop: 0, marginBottom: 20 }}>🦮 Add Walk Manually</h3>
            <form onSubmit={addWalk}>
              <div style={{ marginBottom: 14 }}>
                <label style={labelStyle}>Customer *</label>
                <select value={wkCustomerId} onChange={e => setWkCustomerId(e.target.value)} required style={inputStyle}>
                  <option value="">— select customer —</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>{c.first_name} {c.last_name} ({c.email})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={labelStyle}>Date *</label>
                  <input type="date" value={wkDate} onChange={e => setWkDate(e.target.value)} required style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Time</label>
                  <input type="time" value={wkTime} onChange={e => setWkTime(e.target.value)} style={inputStyle} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 14 }}>
                <div>
                  <label style={labelStyle}>Duration</label>
                  <select value={wkDuration} onChange={e => setWkDuration(e.target.value)} style={inputStyle}>
                    <option>30 min</option>
                    <option>60 min</option>
                    <option>90 min</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>Price ($)</label>
                  <input type="number" value={wkPrice} onChange={e => setWkPrice(e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Status</label>
                  <select value={wkStatus} onChange={e => setWkStatus(e.target.value)} style={inputStyle}>
                    <option value="upcoming">Upcoming</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={labelStyle}>Notes</label>
                <textarea value={wkNotes} onChange={e => setWkNotes(e.target.value)} rows={2} placeholder="Any notes..." style={{ ...inputStyle, resize: 'vertical' }} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowAddWalk(false)} style={{ padding: '9px 20px', border: '1.5px solid #ddd', borderRadius: 8, background: '#fff', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
                <button type="submit" disabled={saving} style={{ padding: '9px 22px', background: '#003087', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer' }}>
                  {saving ? 'Saving...' : 'Save Walk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div style={{ maxWidth: 1160, margin: '0 auto', padding: '28px 20px' }}>

        {/* Notification setup banner */}
        <div style={{ background: '#fff8e8', border: '1px solid #f0c040', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: '0.85rem', color: '#7a5a00' }}>
          <strong>📱 SMS Notifications:</strong> Add <code>NOTIFY_PHONE=+18479222361</code>, <code>TWILIO_SID</code>, <code>TWILIO_AUTH</code>, <code>TWILIO_FROM</code> to Render env vars — then set up a free cron at{' '}
          <a href="https://cron-job.org" target="_blank" rel="noreferrer" style={{ color: '#7a5a00' }}>cron-job.org</a>{' '}
          to ping <code>GET https://walking-buddys-backend.onrender.com/cron/notify?key=wb-admin-2024</code> every 5 minutes.
        </div>

        {/* Stats */}
        {stats && (
          <div style={{ display: 'flex', gap: 16, marginBottom: 28, flexWrap: 'wrap' }}>
            <StatCard icon="👥" label="Total Customers" value={stats.total_customers} color="#003087" />
            <StatCard icon="🦮" label="Total Walks" value={stats.total_walks} color="#e8911a" />
            <StatCard icon="💰" label="Revenue" value={`$${parseFloat(stats.total_revenue).toFixed(0)}`} color="#2D5A27" />
            <StatCard icon="🐕" label="Active Dogs" value={customers.filter(c => c.dog).length} color="#1565c0" />
          </div>
        )}

        {/* Tabs + Search */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          {['customers', 'walks'].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '8px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem',
              background: tab === t ? '#003087' : '#fff', color: tab === t ? '#fff' : '#555',
              boxShadow: '0 1px 4px rgba(0,0,0,0.08)'
            }}>
              {t === 'customers' ? '👥 Customers' : '🦮 Walks'}
            </button>
          ))}
          <input placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)}
            style={{ marginLeft: 'auto', padding: '8px 14px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: '0.9rem', width: 220 }} />
        </div>

        {loading && <div style={{ textAlign: 'center', padding: 60, color: '#888' }}>Loading...</div>}

        {/* Customers Table */}
        {!loading && tab === 'customers' && (
          <div style={{ background: '#fff', borderRadius: 12, overflow: 'auto', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: 720 }}>
              <thead>
                <tr style={{ background: '#f0f4ff', color: '#003087' }}>
                  {['Customer', 'Email', 'Phone', 'Dog', 'Walks', 'Spent', 'Subscription', 'Joined'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, letterSpacing: '0.5px', fontSize: '0.78rem', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.length === 0 && (
                  <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: '#aaa' }}>No customers yet</td></tr>
                )}
                {filteredCustomers.map((c, i) => (
                  <tr key={c.id} style={{ borderTop: '1px solid #f0f0f0', background: i % 2 === 0 ? '#fff' : '#fafbff' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{c.first_name} {c.last_name}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{c.email}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{c.phone || '—'}</td>
                    <td style={{ padding: '12px 16px' }}>
                      {c.dog ? `${c.dog.avatar || '🐕'} ${c.dog.name}` : <span style={{ color: '#ccc' }}>—</span>}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      <span style={{ background: '#e8f0ff', color: '#003087', borderRadius: 20, padding: '2px 10px', fontWeight: 600, fontSize: '0.8rem' }}>{c.walk_count}</span>
                    </td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#2D5A27' }}>${parseFloat(c.total_spent || 0).toFixed(0)}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Toggle active={c.subscription_active !== false} onChange={() => toggleSubscription(c)} />
                        <span style={{ fontSize: '0.8rem', color: c.subscription_active !== false ? '#2D5A27' : '#999' }}>
                          {c.subscription_active !== false ? 'Active' : 'Paused'}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#999', fontSize: '0.8rem' }}>{new Date(c.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Walks Table */}
        {!loading && tab === 'walks' && (
          <div style={{ background: '#fff', borderRadius: 12, overflow: 'auto', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', minWidth: 700 }}>
              <thead>
                <tr style={{ background: '#f0f4ff', color: '#003087' }}>
                  {['Customer', 'Date', 'Time', 'Duration', 'Price', 'Status', 'Source', 'Actions'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, letterSpacing: '0.5px', fontSize: '0.78rem', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredWalks.length === 0 && (
                  <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: '#aaa' }}>No walks yet</td></tr>
                )}
                {filteredWalks.map((w, i) => (
                  <tr key={w.id} style={{ borderTop: '1px solid #f0f0f0', background: i % 2 === 0 ? '#fff' : '#fafbff' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{w.first_name} {w.last_name}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{w.date ? new Date(w.date + 'T12:00:00').toLocaleDateString() : '—'}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{w.time || '—'}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{w.duration || '—'}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#2D5A27' }}>${w.price || 0}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        background: w.status === 'completed' ? '#e6f4ea' : w.status === 'upcoming' ? '#e8f0ff' : '#fce8e8',
                        color: w.status === 'completed' ? '#2D5A27' : w.status === 'upcoming' ? '#003087' : '#c0392b',
                        borderRadius: 20, padding: '2px 10px', fontSize: '0.78rem', fontWeight: 600
                      }}>{w.status}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#999', fontSize: '0.8rem' }}>{w.source || 'acuity'}</td>
                    <td style={{ padding: '12px 16px' }}>
                      {w.status === 'upcoming' && (
                        <button onClick={() => updateWalkStatus(w.id, 'completed')}
                          style={{ fontSize: '0.78rem', padding: '4px 10px', background: '#e6f4ea', color: '#2D5A27', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600, marginRight: 6 }}>
                          ✓ Done
                        </button>
                      )}
                      {w.status === 'upcoming' && (
                        <button onClick={() => updateWalkStatus(w.id, 'cancelled')}
                          style={{ fontSize: '0.78rem', padding: '4px 10px', background: '#fce8e8', color: '#c0392b', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 }}>
                          ✕ Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

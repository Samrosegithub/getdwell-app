import { useState, useEffect } from 'react';

const BACKEND = 'https://walking-buddys-backend.onrender.com';
const ADMIN_KEY = 'wb-admin-2024';

const headers = { 'x-admin-key': ADMIN_KEY };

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

export default function Admin() {
  const [authed, setAuthed] = useState(false);
  const [pin, setPin] = useState('');
  const [stats, setStats] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [walks, setWalks] = useState([]);
  const [tab, setTab] = useState('customers');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  function login() {
    if (pin === 'wb-admin-2024') { setAuthed(true); }
    else { alert('Wrong password'); }
  }

  useEffect(() => {
    if (!authed) return;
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
  }, [authed]);

  if (!authed) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f7f8fc' }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 40, width: 340, boxShadow: '0 4px 24px rgba(0,0,0,0.1)', textAlign: 'center' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>🐾</div>
        <h2 style={{ color: '#003087', marginBottom: 4 }}>Walking Buddy's</h2>
        <p style={{ color: '#888', marginBottom: 24, fontSize: '0.9rem' }}>Admin Access</p>
        <input
          type="password"
          placeholder="Admin password"
          value={pin}
          onChange={e => setPin(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && login()}
          style={{ width: '100%', padding: '10px 14px', border: '1.5px solid #ddd', borderRadius: 8, fontSize: '1rem', marginBottom: 12 }}
        />
        <button onClick={login} style={{ width: '100%', padding: '11px', background: '#003087', color: '#fff', border: 'none', borderRadius: 8, fontSize: '1rem', fontWeight: 600, cursor: 'pointer' }}>
          Login
        </button>
      </div>
    </div>
  );

  const filteredCustomers = customers.filter(c =>
    `${c.first_name} ${c.last_name} ${c.email}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={{ minHeight: '100vh', background: '#f7f8fc', fontFamily: 'Open Sans, sans-serif' }}>
      {/* Header */}
      <div style={{ background: '#003087', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ color: '#fff', fontWeight: 700, fontSize: '1.2rem' }}>🐾 Walking Buddy's Admin</div>
        <button onClick={() => setAuthed(false)} style={{ background: 'transparent', color: '#aab8d8', border: '1px solid #334f7e', borderRadius: 6, padding: '6px 14px', cursor: 'pointer', fontSize: '0.85rem' }}>Logout</button>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '28px 20px' }}>

        {/* Stats */}
        {stats && (
          <div style={{ display: 'flex', gap: 16, marginBottom: 28, flexWrap: 'wrap' }}>
            <StatCard icon="👥" label="Total Customers" value={stats.total_customers} color="#003087" />
            <StatCard icon="🦮" label="Total Walks" value={stats.total_walks} color="#e8911a" />
            <StatCard icon="💰" label="Revenue" value={`$${parseFloat(stats.total_revenue).toFixed(0)}`} color="#2D5A27" />
            <StatCard icon="🐕" label="Active Dogs" value={customers.filter(c => c.dog).length} color="#1565c0" />
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {['customers', 'walks'].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              padding: '8px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem',
              background: tab === t ? '#003087' : '#fff', color: tab === t ? '#fff' : '#555',
              boxShadow: '0 1px 4px rgba(0,0,0,0.08)'
            }}>
              {t === 'customers' ? '👥 Customers' : '🦮 Walks'}
            </button>
          ))}
          <input
            placeholder="Search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ marginLeft: 'auto', padding: '8px 14px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: '0.9rem', width: 220 }}
          />
        </div>

        {loading && <div style={{ textAlign: 'center', padding: 60, color: '#888' }}>Loading...</div>}

        {/* Customers Table */}
        {!loading && tab === 'customers' && (
          <div style={{ background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ background: '#f0f4ff', color: '#003087' }}>
                  {['Customer', 'Email', 'Phone', 'Dog', 'Walks', 'Spent', 'Joined'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, letterSpacing: '0.5px', fontSize: '0.8rem', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: 40, textAlign: 'center', color: '#aaa' }}>No customers yet</td></tr>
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
                    <td style={{ padding: '12px 16px', color: '#999', fontSize: '0.8rem' }}>{new Date(c.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Walks Table */}
        {!loading && tab === 'walks' && (
          <div style={{ background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ background: '#f0f4ff', color: '#003087' }}>
                  {['Customer', 'Date', 'Duration', 'Price', 'Status', 'Source'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, letterSpacing: '0.5px', fontSize: '0.8rem', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {walks.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#aaa' }}>No walks yet</td></tr>
                )}
                {walks.filter(w => `${w.first_name} ${w.last_name} ${w.email}`.toLowerCase().includes(search.toLowerCase())).map((w, i) => (
                  <tr key={w.id} style={{ borderTop: '1px solid #f0f0f0', background: i % 2 === 0 ? '#fff' : '#fafbff' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>{w.first_name} {w.last_name}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{w.date ? new Date(w.date).toLocaleDateString() : '—'}</td>
                    <td style={{ padding: '12px 16px', color: '#555' }}>{w.duration || '—'}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: '#2D5A27' }}>${w.price || 0}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        background: w.status === 'completed' ? '#e6f4ea' : w.status === 'upcoming' ? '#e8f0ff' : '#fce8e8',
                        color: w.status === 'completed' ? '#2D5A27' : w.status === 'upcoming' ? '#003087' : '#c0392b',
                        borderRadius: 20, padding: '2px 10px', fontSize: '0.8rem', fontWeight: 600
                      }}>{w.status}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#999', fontSize: '0.8rem' }}>{w.source || 'acuity'}</td>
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

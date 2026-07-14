import { createContext, useContext, useState, useEffect } from 'react';

const AppContext = createContext();

const ACUITY_BASE = 'https://walking-buddys-backend.onrender.com';

// Map an Acuity appointment to a walk record
function acuityApptToWalk(appt, idx) {
  const d = new Date(appt.datetime || appt.date || new Date());
  const isPast = d < new Date();
  const price = appt.price ? parseFloat(appt.price) :
    appt.type?.toLowerCase().includes('90') ? 45 :
    appt.type?.toLowerCase().includes('60') ? 28 : 18;
  return {
    id: appt.id || Date.now() + idx,
    date: d.toISOString().split('T')[0],
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false }),
    price: isNaN(price) ? 28 : price,
    miles: isPast ? +(1.0 + Math.random() * 1.5).toFixed(1) : 0,
    status: appt.canceled ? 'cancelled' : isPast ? 'completed' : 'upcoming',
    type: appt.type || '',
    notes: appt.notes || '',
    source: 'acuity',
  };
}

function generateDemoWalks() {
  const now = new Date();
  const plans = [18, 28, 28, 45, 28, 18];
  const demoWalks = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - (i * 4 + Math.floor(Math.random() * 3)));
    const price = plans[i % plans.length];
    const miles = price === 18 ? +(0.8 + Math.random()).toFixed(1)
      : price === 28 ? +(1.5 + Math.random() * 0.8).toFixed(1)
      : +(2.2 + Math.random()).toFixed(1);
    demoWalks.push({ id: Date.now() + i, date: d.toISOString().split('T')[0], time: ['08:00','09:30','14:00','16:00'][i % 4], price, miles, status: 'completed' });
  }
  const u1 = new Date(now); u1.setDate(now.getDate() + 2);
  const u2 = new Date(now); u2.setDate(now.getDate() + 5);
  demoWalks.push({ id: Date.now() + 100, date: u1.toISOString().split('T')[0], time: '09:00', price: 28, miles: 0, status: 'upcoming' });
  demoWalks.push({ id: Date.now() + 101, date: u2.toISOString().split('T')[0], time: '14:00', price: 45, miles: 0, status: 'upcoming' });
  return demoWalks;
}

// Try to fetch real Acuity appointments for this email
async function fetchAcuityAppointments(email) {
  try {
    const res = await fetch(`${ACUITY_BASE}/acuity/appointments`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const appts = await res.json();
    const emailLower = email.toLowerCase();
    const matched = appts.filter(a => (a.email || '').toLowerCase() === emailLower);
    if (matched.length === 0) return null;
    return matched.map((a, i) => acuityApptToWalk(a, i));
  } catch {
    return null; // backend not running — fall back to demo
  }
}

function loadSession() {
  try {
    const active = localStorage.getItem('wb_active_user');
    if (!active) return {};
    const saved = localStorage.getItem(`getdwell_user_${active}`);
    if (!saved) return {};
    return JSON.parse(saved);
  } catch { return {}; }
}

export function AppProvider({ children }) {
  const session = loadSession();
  const [user, setUser] = useState(session.user || null);
  const [dog, setDog] = useState(session.dog || {});
  const [walks, setWalks] = useState(session.walks || []);
  const [acuityLoading, setAcuityLoading] = useState(false);
  const [acuityLinked, setAcuityLinked] = useState(session.acuityLinked || false);

  function login(first, last) {
    const key = `getdwell_user_${last.toLowerCase()}`;
    const saved = localStorage.getItem(key);
    if (!saved) return false;
    const data = JSON.parse(saved);
    setUser(data.user);
    setDog(data.dog || {});
    setWalks(data.walks || []);
    setAcuityLinked(data.acuityLinked || false);
    localStorage.setItem('wb_active_user', last.toLowerCase());
    return true;
  }

  async function signup(first, last, email) {
    const newUser = { first, last, email };
    setUser(newUser);
    setDog({});
    setAcuityLoading(true);

    // Try Acuity first, fall back to demo walks
    const acuityWalks = email ? await fetchAcuityAppointments(email) : null;
    const linked = !!(acuityWalks && acuityWalks.length > 0);
    const finalWalks = acuityWalks && acuityWalks.length > 0 ? acuityWalks : generateDemoWalks();
    setWalks(finalWalks);
    setAcuityLinked(linked);
    setAcuityLoading(false);
    localStorage.setItem('wb_active_user', last.toLowerCase());
    return { user: newUser, acuityLinked: linked };
  }

  async function syncAcuity() {
    if (!user?.email) return;
    setAcuityLoading(true);
    const acuityWalks = await fetchAcuityAppointments(user.email);
    if (acuityWalks && acuityWalks.length > 0) {
      setWalks(acuityWalks);
      setAcuityLinked(true);
    }
    setAcuityLoading(false);
  }

  function saveDog(dogData) { setDog(dogData); }
  function addWalk(walk) { setWalks(prev => [...prev, { ...walk, id: Date.now() }]); }
  function logout() { setUser(null); setDog({}); setWalks([]); setAcuityLinked(false); localStorage.removeItem('wb_active_user'); }

  useEffect(() => {
    if (!user) return;
    const key = `getdwell_user_${user.last.toLowerCase()}`;
    localStorage.setItem(key, JSON.stringify({ user, dog, walks, acuityLinked }));
  }, [user, dog, walks, acuityLinked]);

  return (
    <AppContext.Provider value={{ user, dog, walks, acuityLoading, acuityLinked, login, signup, saveDog, addWalk, logout, syncAcuity }}>
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);

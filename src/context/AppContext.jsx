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

  async function signup(first, last, email, phone) {
    const newUser = { first, last, email, phone };
    setUser(newUser);
    setDog({});
    setAcuityLoading(true);

    // Save customer to DB
    try {
      const res = await fetch(`${ACUITY_BASE}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ first_name: first, last_name: last, email, phone }),
      });
      const dbCustomer = await res.json();
      newUser.db_id = dbCustomer.id;
    } catch (e) {
      console.warn('DB save failed:', e.message);
    }

    // Sync Acuity appointments
    const acuityWalks = email ? await fetchAcuityAppointments(email) : null;
    const linked = !!(acuityWalks && acuityWalks.length > 0);
    setWalks(acuityWalks || []);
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

  function saveDog(dogData) {
    setDog(dogData);
    if (user?.db_id) {
      fetch(`${ACUITY_BASE}/dogs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: user.db_id, ...dogData }),
      }).catch(e => console.warn('Dog save failed:', e.message));
    }
  }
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

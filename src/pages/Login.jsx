import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function Login() {
  const navigate = useNavigate();
  const { login, signup, acuityLoading } = useApp();
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');

  const [lFirst, setLFirst] = useState('');
  const [lLast,  setLLast]  = useState('');
  const [lPass,  setLPass]  = useState('');

  const [sFirst, setSFirst] = useState('');
  const [sLast,  setSLast]  = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPhone, setSPhone] = useState('');

  function doLogin() {
    setError('');
    if (!lFirst || !lLast) { setError('Please enter your first and last name.'); return; }
    const expected = lFirst.charAt(0).toUpperCase() + lLast.charAt(0).toUpperCase() + lLast.slice(1).toLowerCase();
    if (lPass !== expected) { setError(`Password incorrect. Use your first initial + last name (e.g. ${expected})`); return; }
    const ok = login(lFirst, lLast);
    if (!ok) { setError('No account found. Please sign up or contact us at getdwell.com/contact'); return; }
    navigate('/dashboard');
  }

  async function doSignup() {
    setError('');
    if (!sFirst || !sLast) { setError('Please enter first and last name.'); return; }
    if (!sEmail) { setError('Please enter your email.'); return; }
    await signup(sFirst, sLast, sEmail, sPhone);
    navigate('/onboarding');
  }

  return (
    <div className="auth-bg">
      <div className="auth-card">
        <div className="auth-logo">
          <img src="https://getdwell.com/wp-content/uploads/2023/01/get-dwell-logo.svg" alt="GetDwell" style={{height:56,width:'auto'}} />
        </div>
        <h2>{mode === 'login' ? 'Welcome Back!' : 'Create Account'}</h2>
        <p className="auth-subtitle">
          {mode === 'login'
            ? 'Login with your first initial + last name'
            : 'Join the GetDwell family 🐕'}
        </p>

        {error && <div className="error-msg">❌ {error}</div>}

        {mode === 'login' ? (
          <div>
            <div className="form-group">
              <label>First Name</label>
              <input type="text" placeholder="Jane" value={lFirst} onChange={e => setLFirst(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Last Name</label>
              <input type="text" placeholder="Smith" value={lLast} onChange={e => setLLast(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Password <span className="hint">(first initial + last name, e.g. JSmith)</span></label>
              <input type="password" placeholder="JSmith" value={lPass} onChange={e => setLPass(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && doLogin()} />
            </div>
            <button className="btn-primary btn-wide" style={{marginTop:12}} onClick={doLogin}>Login 🐾</button>
            <div className="auth-switch">
              New here? <button className="btn-link" onClick={() => { setMode('signup'); setError(''); }}>Create Account</button>
            </div>
            <div style={{textAlign:'center',marginTop:12,fontSize:'.82rem',color:'#aaa'}}>
              No account yet?{' '}
              <a href="https://www.getdwell.com/contact" target="_blank" rel="noreferrer"
                style={{color:'#e8911a',fontWeight:600}}>
                Contact us at getdwell.com/contact
              </a>
            </div>
          </div>
        ) : (
          <div>
            <div className="acuity-info-banner">
              <span>📅</span>
              <span>Already booked with us? Enter the email you used and we'll auto-import your appointments from our scheduling system.</span>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>First Name</label>
                <input type="text" placeholder="Jane" value={sFirst} onChange={e => setSFirst(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Last Name</label>
                <input type="text" placeholder="Smith" value={sLast} onChange={e => setSLast(e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label>Email <span className="hint">(use same email as your booking)</span></label>
              <input type="email" placeholder="jane@email.com" value={sEmail} onChange={e => setSEmail(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input type="tel" placeholder="(555) 000-0000" value={sPhone} onChange={e => setSPhone(e.target.value)} />
            </div>
            <button className="btn-primary btn-wide" style={{marginTop:12}} onClick={doSignup} disabled={acuityLoading}>
              {acuityLoading ? '🔄 Syncing your appointments...' : 'Create Account & Add Dog 🐕'}
            </button>
            <div className="auth-switch">
              Already have an account? <button className="btn-link" onClick={() => { setMode('login'); setError(''); }}>Login</button>
            </div>
          </div>
        )}

        <button className="btn-ghost btn-wide" style={{marginTop:12}} onClick={() => navigate('/')}>← Back to Home</button>
      </div>
    </div>
  );
}

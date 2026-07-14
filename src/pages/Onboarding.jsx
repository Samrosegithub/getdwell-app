import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

const PERSONALITIES = ['Playful','Calm','Energetic','Shy','Friendly','Protective','Cuddly','Independent'];
const AVATARS = ['🐕','🐩','🦮','🐕‍🦺','🐶'];

export default function Onboarding() {
  const navigate = useNavigate();
  const { saveDog, user } = useApp();
  const [step, setStep] = useState(1);
  const fileRef = useRef();

  // Step 1
  const [name, setName]         = useState('');
  const [breed, setBreed]       = useState('');
  const [age, setAge]           = useState('');
  const [weight, setWeight]     = useState('');
  const [gender, setGender]     = useState('boy');
  const [personality, setPersonality] = useState([]);

  // Step 2
  const [photoData, setPhotoData] = useState(null);
  const [avatar, setAvatar]       = useState('🐕');

  // Step 3
  const [plan, setPlan]         = useState(28);
  const [walksPerWeek, setWpw]  = useState(3);
  const [notes, setNotes]       = useState('');

  function toggleTag(tag) {
    setPersonality(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  }

  function handlePhoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => { setPhotoData(ev.target.result); setAvatar(null); };
    reader.readAsDataURL(file);
  }

  function finish() {
    saveDog({ name: name || 'Buddy', breed, age, weight, gender, personality, notes, plan, walksPerWeek, avatar: avatar || '🐕', photoData });
    navigate('/dashboard');
  }

  return (
    <div className="onboard-bg">
      <div className="onboard-card">
        <div className="onboard-header">
          <div className="step-dots">
            {[1,2,3].map(i => <span key={i} className={`dot${step === i ? ' active' : ''}`} />)}
          </div>
          <span className="step-label-txt">Step {step} of 3</span>
        </div>

        {/* STEP 1 */}
        {step === 1 && (
          <div>
            <div className="step-emoji">🐕</div>
            <h2>Tell Us About Your Pup!</h2>
            <p className="step-desc">We can't wait to meet them 💛</p>
            <div className="form-group">
              <label>Dog's Name</label>
              <input type="text" placeholder="e.g. Biscuit" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Breed</label>
                <input type="text" placeholder="Golden Retriever" value={breed} onChange={e => setBreed(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Age</label>
                <input type="number" placeholder="3" min={0} max={25} value={age} onChange={e => setAge(e.target.value)} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Weight (lbs)</label>
                <input type="number" placeholder="55" value={weight} onChange={e => setWeight(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Gender</label>
                <select value={gender} onChange={e => setGender(e.target.value)}>
                  <option value="boy">Boy 🐕</option>
                  <option value="girl">Girl 🐩</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label>Personality</label>
              <div className="tag-select">
                {PERSONALITIES.map(t => (
                  <span key={t} className={`tag${personality.includes(t) ? ' selected' : ''}`} onClick={() => toggleTag(t)}>{t}</span>
                ))}
              </div>
            </div>
            <button className="btn-primary btn-wide" onClick={() => setStep(2)}>Next: Upload Photo 📸</button>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div>
            <div className="step-emoji">📸</div>
            <h2>Show Us Your Fur Baby!</h2>
            <p className="step-desc">Upload a photo of <strong>{name || 'your pup'}</strong> to personalize their profile</p>
            <div className="photo-upload-zone" onClick={() => fileRef.current.click()}>
              {photoData
                ? <img className="dog-photo-preview" src={photoData} alt="Dog" />
                : <div><div className="upload-icon">🐾</div><div className="upload-text">Click or drag a photo here</div><div className="upload-hint">JPG, PNG up to 5MB</div></div>
              }
            </div>
            <input type="file" ref={fileRef} accept="image/*" style={{display:'none'}} onChange={handlePhoto} />
            <p style={{textAlign:'center',color:'#888',fontSize:'.9rem',marginBottom:8}}>Or pick a fun avatar:</p>
            <div className="avatar-grid">
              {AVATARS.map(a => (
                <span key={a} className={`avatar-opt${avatar === a ? ' selected' : ''}`}
                  onClick={() => { setAvatar(a); setPhotoData(null); }}>{a}</span>
              ))}
            </div>
            <div className="onboard-nav">
              <button className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button className="btn-primary" onClick={() => setStep(3)}>Next: Walk Plan 🦮</button>
            </div>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div>
            <div className="step-emoji">🦮</div>
            <h2>Almost Done!</h2>
            <p className="step-desc">Set up {name || 'your pup'}'s walk preferences</p>
            <div className="form-group">
              <label>Preferred Walk Plan</label>
              <div className="plan-picker">
                {[{price:18,dur:'30 min',label:'Starter'},{price:28,dur:'60 min',label:'Explorer ⭐'},{price:45,dur:'90 min',label:'Adventure'}].map(p => (
                  <div key={p.price} className={`plan-pick${plan === p.price ? ' active' : ''}`} onClick={() => setPlan(p.price)}>
                    <div>🕐 {p.dur}</div><strong>${p.price}</strong><small>{p.label}</small>
                  </div>
                ))}
              </div>
            </div>
            <div className="form-group">
              <label>Walks per Week</label>
              <div className="stepper">
                <button onClick={() => setWpw(w => Math.max(1, w - 1))}>−</button>
                <span>{walksPerWeek}</span>
                <button onClick={() => setWpw(w => Math.min(14, w + 1))}>+</button>
              </div>
            </div>
            <div className="form-group">
              <label>Special Notes for Walker</label>
              <textarea rows={3} placeholder="Pulls on leash, loves the park on Main St..." value={notes} onChange={e => setNotes(e.target.value)} />
            </div>
            <div className="onboard-nav">
              <button className="btn-ghost" onClick={() => setStep(2)}>← Back</button>
              <button className="btn-primary" onClick={finish}>Let's Go! 🎉</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { useState } from 'react';
import { supabase } from './supabase';

export default function AuthView() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) setNotice(error.message);
      } else {
        const cleanHandle = username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, '');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              display_name: fullName.trim() || email.split('@')[0],
              username: cleanHandle || undefined,
            },
          },
        });
        if (error) {
          setNotice(error.message);
        } else {
          if (data.user && cleanHandle) {
            await supabase.from('profiles').upsert({
              id: data.user.id,
              display_name: fullName.trim() || email.split('@')[0],
              username: cleanHandle,
              bio: 'Hey there! I am using RBR Chat.',
              updated_at: new Date().toISOString(),
            });
          }
          setNotice('অ্যাকাউন্ট তৈরি হয়েছে। ইমেইল কনফার্ম করে Login করুন।');
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <div className="auth-page">
        <form className="auth-box" onSubmit={handleSubmit}>
          <div style={{ textAlign: 'center' }}>
            <div className="ring" style={{ display: 'inline-block' }}>
              <div className="avatar lg">RBR</div>
            </div>
            <h2
              style={{
                margin: '12px 0 3px',
                fontSize: '1.5rem',
                fontWeight: 800,
                background: 'linear-gradient(90deg, #38bdf8, #a78bfa, #f472b6)',
                WebkitBackgroundClip: 'text',
                color: 'transparent',
              }}
            >
              RBR Chat
            </h2>
            <div className="item-sub">Encrypted-Feel Liquid Glass Messenger</div>
          </div>

          <div className="segmented">
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                setNotice('');
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={mode === 'signup' ? 'active' : ''}
              onClick={() => {
                setMode('signup');
                setNotice('');
              }}
            >
              Create Account
            </button>
          </div>

          {mode === 'signup' && (
            <>
              <div>
                <label className="label">পূর্ণ নাম</label>
                <input
                  className="field"
                  placeholder="যেমন: Rakib Chowdhury"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="label">ইউজারনেম</label>
                <input
                  className="field"
                  placeholder="যেমন: rakib_rbr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              </div>
            </>
          )}

          <div>
            <label className="label">ইমেইল অ্যাড্রেস</label>
            <input
              className="field"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label">পাসওয়ার্ড</label>
            <div className="row-inline">
              <input
                className="field"
                type={showPass ? 'text' : 'password'}
                placeholder="কমপক্ষে ৬ অক্ষর"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn soft sm"
                onClick={() => setShowPass((v) => !v)}
              >
                {showPass ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {notice && <div className="alert">{notice}</div>}

          <button className="btn full" type="submit" disabled={loading}>
            {loading ? 'অপেক্ষা করুন...' : mode === 'login' ? 'Sign In to RBR Chat' : 'Create Free Account'}
          </button>
        </form>
      </div>
    </div>
  );
}

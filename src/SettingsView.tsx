import { useEffect, useState } from 'react';
import { supabase } from './supabase';

type Props = {
  user: any;
  displayName: string;
  username: string;
  bio: string;
  pinCode: string;
  onPinChange: (nextPin: string) => void;
  onSaved: () => void;
};

const RELEASES_URL = 'https://github.com';

export default function SettingsView({
  user,
  displayName,
  username,
  bio,
  pinCode,
  onPinChange,
  onSaved,
}: Props) {
  const [nameInput, setNameInput] = useState(displayName);
  const [handleInput, setHandleInput] = useState(username);
  const [bioInput, setBioInput] = useState(bio);
  const [pinInput, setPinInput] = useState(pinCode);
  const [lightMode, setLightMode] = useState(() => document.body.classList.contains('light'));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setNameInput(displayName);
    setHandleInput(username);
    setBioInput(bio);
  }, [displayName, username, bio]);

  const avatarText = (nameInput || user?.email || 'SC').trim().slice(0, 2).toUpperCase();

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setSaving(true);
    try {
      const cleanName = nameInput.trim() || user.email?.split('@')[0] || 'User';
      const fallbackHandle =
        (user.email || user.id).split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase() +
        '_' +
        user.id.slice(0, 4);
      const cleanHandle =
        handleInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || fallbackHandle;

      const { error } = await supabase.from('profiles').upsert({
        id: user.id,
        display_name: cleanName,
        username: cleanHandle,
        bio: bioInput.trim() || 'Hey there! I am using Somoy Chat.',
        updated_at: new Date().toISOString(),
      });

      if (error) {
        setNotice(error.message);
      } else {
        await supabase.auth.updateUser({
          data: { display_name: cleanName, username: cleanHandle },
        });
        setNotice('প্রোফাইল সফলভাবে আপডেট হয়েছে।');
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  }

  function toggleTheme() {
    document.body.classList.toggle('light');
    setLightMode(document.body.classList.contains('light'));
  }

  function savePin() {
    const clean = pinInput.replace(/\D/g, '').slice(0, 6);
    setPinInput(clean);
    if (clean) {
      localStorage.setItem('somoy_pin', clean);
      setNotice('App Lock PIN চালু করা হয়েছে।');
    } else {
      localStorage.removeItem('somoy_pin');
      setNotice('App Lock PIN বন্ধ করা হয়েছে।');
    }
    onPinChange(clean);
  }

  return (
    <>
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="avatar lg">{avatarText}</div>
        <div className="item-title" style={{ marginTop: 12, fontSize: '1.1rem' }}>
          {nameInput || 'Somoy User'}
        </div>
        <div className="item-sub">
          @{handleInput || 'user'} • {user.email}
        </div>
      </div>

      <form className="panel" onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-title" style={{ margin: 0 }}>প্রোফাইল তথ্য</div>

        <div>
          <label className="label">পূর্ণ নাম</label>
          <input
            className="field"
            placeholder="আপনার নাম লিখুন"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">ইউজারনেম</label>
          <input
            className="field"
            placeholder="যেমন: rakib_bd"
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">বায়ো</label>
          <input
            className="field"
            placeholder="নিজের সম্পর্কে ছোট একটি লাইন"
            value={bioInput}
            onChange={(e) => setBioInput(e.target.value)}
          />
        </div>

        <button className="btn full" type="submit" disabled={saving}>
          {saving ? 'সেভ হচ্ছে...' : 'Save Profile'}
        </button>
      </form>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-title" style={{ margin: 0 }}>থিম ও সিকিউরিটি</div>

        <button type="button" className="btn soft full" onClick={toggleTheme}>
          {lightMode ? 'Dark থিমে ফিরে যান' : 'Light থিম চালু করুন'}
        </button>

        <div>
          <label className="label">App Lock PIN (৪–৬ সংখ্যা, খালি রেখে সেভ করলে বন্ধ)</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="field"
              type="password"
              inputMode="numeric"
              placeholder="যেমন: 1234"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
            />
            <button type="button" className="btn sm" onClick={savePin}>
              Save PIN
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div className="alert" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      )}

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <a
          className="btn soft full"
          href={RELEASES_URL}
          target="_blank"
          rel="noreferrer"
          style={{ textAlign: 'center', textDecoration: 'none' }}
        >
          Check Updates (GitHub Releases)
        </a>
        <button
          type="button"
          className="btn danger full"
          onClick={() => supabase.auth.signOut()}
        >
          Logout
        </button>
      </div>
    </>
  );
}

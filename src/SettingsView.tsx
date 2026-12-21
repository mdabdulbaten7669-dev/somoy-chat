import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  Moon,
  Save,
  Sun,
  User,
} from 'lucide-react';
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

const RELEASES_URL = 'https://github.com/mdabdulbaten7669-dev/somoy-chat/releases';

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

  const avatarText = (nameInput || user?.email || 'RB').trim().slice(0, 2).toUpperCase();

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
        bio: bioInput.trim() || 'Hey there! I am using RBR Chat.',
        updated_at: new Date().toISOString(),
      });

      if (error) {
        setNotice(error.message);
      } else {
        await supabase.auth.updateUser({
          data: { display_name: cleanName, username: cleanHandle },
        });
        setNotice('প্রোফাইল সফলভাবে আপডেট হয়েছে।');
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
      setNotice('App Lock PIN চালু করা হয়েছে।');
    } else {
      localStorage.removeItem('somoy_pin');
      setNotice('App Lock PIN বন্ধ করা হয়েছে।');
    }
    onPinChange(clean);
  }

  return (
    <>
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="ring" style={{ display: 'inline-block' }}>
          <div className="avatar lg">{avatarText}</div>
        </div>
        <div className="item-title" style={{ marginTop: 12, fontSize: '1.12rem' }}>
          {nameInput || 'RBR User'}
        </div>
        <div className="item-sub">
          @{handleInput || 'user'} • {user.email}
        </div>
      </div>

      <form
        className="panel"
        onSubmit={saveProfile}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div className="section-title row-inline" style={{ margin: 0 }}>
          <User size={14} /> প্রোফাইল তথ্য
        </div>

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
            placeholder="যেমন: rakib_rbr"
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label">বায়ো</label>
          <input
            className="field"
            placeholder="নিজের সম্পর্কে ছোট একটি লাইন"
            value={bioInput}
            onChange={(e) => setBioInput(e.target.value)}
          />
        </div>

        <button
          className="btn full row-inline"
          type="submit"
          disabled={saving}
          style={{ justifyContent: 'center' }}
        >
          <Save size={16} />
          <span>{saving ? 'সেভ হচ্ছে...' : 'Save Profile'}</span>
        </button>
      </form>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="section-title row-inline" style={{ margin: 0 }}>
          <Lock size={14} /> থিম ও সিকিউরিটি
        </div>

        <button
          type="button"
          className="btn soft full row-inline"
          onClick={toggleTheme}
          style={{ justifyContent: 'center' }}
        >
          {lightMode ? <Moon size={16} /> : <Sun size={16} />}
          <span>{lightMode ? 'Dark থিমে ফিরে যান' : 'Light থিম চালু করুন'}</span>
        </button>

        <div>
          <label className="label">App Lock PIN (৪–৬ সংখ্যা, খালি রেখে সেভ করলে বন্ধ)</label>
          <div className="row-inline">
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
        <div className="alert row-inline" style={{ marginBottom: 12 }}>
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <a
          className="btn soft full row-inline"
          href={RELEASES_URL}
          target="_blank"
          rel="noreferrer"
          style={{ justifyContent: 'center', textDecoration: 'none' }}
        >
          <Download size={16} />
          <span>Check Updates (GitHub Releases)</span>
        </a>
        <button
          type="button"
          className="btn danger full row-inline"
          onClick={() => supabase.auth.signOut()}
          style={{ justifyContent: 'center' }}
        >
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </div>
    </>
  );
}

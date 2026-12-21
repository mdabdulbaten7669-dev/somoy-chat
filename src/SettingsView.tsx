import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronRight,
  Download,
  Lock,
  LogOut,
  Moon,
  Shield,
  Sun,
  User,
} from 'lucide-react';
import { supabase } from './supabase';

type Props = {
  user: any;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  pinCode: string;
  onPinChange: (nextPin: string) => void;
  onSaved: () => void;
};

type SubPage = 'menu' | 'profile' | 'privacy' | 'updates';

const LATEST_API = 'https://api.github.com/repos/mdabdulbaten7669-dev/somoy-chat/releases/latest';
const CURRENT_VERSION = 'v1.1.0';

export default function SettingsView({
  user,
  displayName,
  username,
  bio,
  avatarUrl,
  pinCode,
  onPinChange,
  onSaved,
}: Props) {
  const [subPage, setSubPage] = useState<SubPage>('menu');
  const [nameInput, setNameInput] = useState(displayName);
  const [handleInput, setHandleInput] = useState(username);
  const [bioInput, setBioInput] = useState(bio);
  const [photoUrl, setPhotoUrl] = useState(avatarUrl);
  const [newPin, setNewPin] = useState('');
  const [lightMode, setLightMode] = useState(() => document.body.classList.contains('light'));
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [notice, setNotice] = useState('');
  const [updateInfo, setUpdateInfo] = useState<{ tag: string; apkUrl: string; notes: string } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    setNameInput(displayName);
    setHandleInput(username);
    setBioInput(bio);
    setPhotoUrl(avatarUrl);
  }, [displayName, username, bio, avatarUrl]);

  const avatarText = (nameInput || user?.email || 'RB').trim().slice(0, 2).toUpperCase();

  async function uploadProfilePhoto(file: File) {
    setUploadingPhoto(true);
    setNotice('');
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `avatars/${user.id}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('somoy-media').upload(path, file, { upsert: true });
      if (error) {
        setNotice(error.message);
        return;
      }
      const { data } = supabase.storage.from('somoy-media').getPublicUrl(path);
      const url = data.publicUrl;
      setPhotoUrl(url);
      await supabase.from('profiles').update({ avatar_url: url, updated_at: new Date().toISOString() }).eq('id', user.id);
      await supabase.auth.updateUser({ data: { avatar_url: url } });
      setNotice('প্রোফাইল ছবি আপডেট হয়েছে।');
      onSaved();
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setSaving(true);
    try {
      const cleanName = nameInput.trim() || user.email?.split('@')[0] || 'User';
      const cleanHandle = handleInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || username;
      const { error } = await supabase.from('profiles').upsert({
        id: user.id,
        display_name: cleanName,
        username: cleanHandle,
        bio: bioInput.trim() || 'Hey there! I am using RBR Chat.',
        avatar_url: photoUrl,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setNotice(error.message);
      } else {
        await supabase.auth.updateUser({
          data: { display_name: cleanName, username: cleanHandle, avatar_url: photoUrl },
        });
        setNotice('প্রোফাইল সফলভাবে সেভ হয়েছে।');
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  }

  function saveNewPin(e: React.FormEvent) {
    e.preventDefault();
    const clean = newPin.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 4) {
      setNotice('কমপক্ষে ৪ সংখ্যার PIN দিন।');
      return;
    }
    localStorage.setItem('somoy_pin', clean);
    onPinChange(clean);
    setNewPin('');
    setNotice('App Lock PIN সংরক্ষিত হয়েছে।');
  }

  function disablePin() {
    localStorage.removeItem('somoy_pin');
    onPinChange('');
    setNewPin('');
    setNotice('App Lock বন্ধ করা হয়েছে।');
  }

  async function checkInAppUpdate() {
    setCheckingUpdate(true);
    setNotice('');
    try {
      const res = await fetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) {
        setNotice('আপডেট তথ্য পাওয়া যায়নি। পরে আবার চেষ্টা করুন।');
        return;
      }
      const data = await res.json();
      const apkAsset = (data.assets || []).find((a: any) => String(a.name || '').toLowerCase().endsWith('.apk'));
      const apkUrl = apkAsset?.browser_download_url || '';
      setUpdateInfo({
        tag: data.tag_name || CURRENT_VERSION,
        apkUrl,
        notes: data.name || 'RBR Chat Update',
      });
      if (data.tag_name === CURRENT_VERSION) {
        setNotice(`আপনি সর্বশেষ ভার্সন (${CURRENT_VERSION}) ব্যবহার করছেন।`);
      } else if (apkUrl) {
        setNotice(`নতুন ভার্সন ${data.tag_name} পাওয়া গেছে। নিচের বাটনে চাপলেই APK ডাউনলোড শুরু হবে।`);
      } else {
        setNotice(`নতুন রিলিজ ${data.tag_name} আছে, তবে APK ফাইল এখনো যুক্ত হয়নি।`);
      }
    } catch {
      setNotice('ইন্টারনেট সংযোগ পরীক্ষা করুন।');
    } finally {
      setCheckingUpdate(false);
    }
  }

  function triggerDirectApkDownload(url: string) {
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'RBR-Chat-update.apk');
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  if (subPage === 'profile') {
    return (
      <>
        <button type="button" className="btn soft sm row-inline" style={{ marginBottom: 10 }} onClick={() => { setSubPage('menu'); setNotice(''); }}>
          <ArrowLeft size={15} /> Settings মেনু
        </button>

        <div className="panel" style={{ textAlign: 'center' }}>
          <div className="ring" style={{ display: 'inline-block' }}>
            <div className="avatar lg">
              {photoUrl ? <img src={photoUrl} alt={nameInput} /> : avatarText}
            </div>
          </div>
          <div style={{ marginTop: 10 }}>
            <label className="btn soft sm row-inline" style={{ display: 'inline-flex', cursor: 'pointer' }}>
              <Camera size={15} />
              <span>{uploadingPhoto ? 'আপলোড হচ্ছে...' : 'প্রোফাইল ছবি দিন'}</span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadProfilePhoto(f);
                }}
              />
            </label>
          </div>
        </div>

        <form className="panel" onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div>
            <label className="label">পূর্ণ নাম</label>
            <input className="field" value={nameInput} onChange={(e) => setNameInput(e.target.value)} required />
          </div>
          <div>
            <label className="label">ইউজারনেম</label>
            <input className="field" value={handleInput} onChange={(e) => setHandleInput(e.target.value)} required />
          </div>
          <div>
            <label className="label">বায়ো</label>
            <input className="field" value={bioInput} onChange={(e) => setBioInput(e.target.value)} />
          </div>
          <button className="btn full" type="submit" disabled={saving}>
            {saving ? 'সেভ হচ্ছে...' : 'Save Profile'}
          </button>
        </form>

        {notice && <div className="alert row-inline"><CheckCircle2 size={16} /><span>{notice}</span></div>}
      </>
    );
  }

  if (subPage === 'privacy') {
    return (
      <>
        <button type="button" className="btn soft sm row-inline" style={{ marginBottom: 10 }} onClick={() => { setSubPage('menu'); setNotice(''); }}>
          <ArrowLeft size={15} /> Settings মেনু
        </button>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="section-title row-inline" style={{ margin: 0 }}>
            <Lock size={14} /> App Lock স্ট্যাটাস: {pinCode ? 'চালু আছে' : 'বন্ধ'}
          </div>
          <form onSubmit={saveNewPin} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="label">নতুন PIN সেট বা পরিবর্তন করুন</label>
            <input
              className="field"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              placeholder="নতুন PIN লিখুন"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
            />
            <button className="btn full" type="submit">PIN সেভ করুন</button>
          </form>
          {pinCode && (
            <button type="button" className="btn danger full" onClick={disablePin}>
              App Lock বন্ধ করুন
            </button>
          )}
        </div>

        {notice && <div className="alert row-inline"><CheckCircle2 size={16} /><span>{notice}</span></div>}
      </>
    );
  }

  if (subPage === 'updates') {
    return (
      <>
        <button type="button" className="btn soft sm row-inline" style={{ marginBottom: 10 }} onClick={() => { setSubPage('menu'); setNotice(''); }}>
          <ArrowLeft size={15} /> Settings মেনু
        </button>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div className="item-title">বর্তমান ভার্সন: {CURRENT_VERSION}</div>
          <button type="button" className="btn full" onClick={checkInAppUpdate} disabled={checkingUpdate}>
            {checkingUpdate ? 'চেক করা হচ্ছে...' : 'Check for Update'}
          </button>
          {updateInfo?.apkUrl && (
            <button
              type="button"
              className="btn soft full row-inline"
              style={{ justifyContent: 'center' }}
              onClick={() => triggerDirectApkDownload(updateInfo.apkUrl)}
            >
              <Download size={16} />
              <span>Download {updateInfo.tag} APK</span>
            </button>
          )}
        </div>

        {notice && <div className="alert row-inline"><CheckCircle2 size={16} /><span>{notice}</span></div>}
      </>
    );
  }

  return (
    <>
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="ring" style={{ display: 'inline-block' }}>
          <div className="avatar lg">
            {photoUrl ? <img src={photoUrl} alt={nameInput} /> : avatarText}
          </div>
        </div>
        <div className="item-title" style={{ marginTop: 10, fontSize: '1.12rem' }}>{displayName}</div>
        <div className="item-sub">@{username} • {user.email}</div>
      </div>

      <button type="button" className="menu-row" onClick={() => setSubPage('profile')}>
        <span className="menu-row-left"><User size={18} /> প্রোফাইল ও ছবি পরিবর্তন</span>
        <ChevronRight size={18} />
      </button>

      <button type="button" className="menu-row" onClick={() => setSubPage('privacy')}>
        <span className="menu-row-left"><Shield size={18} /> প্রাইভেসি ও App Lock</span>
        <ChevronRight size={18} />
      </button>

      <button
        type="button"
        className="menu-row"
        onClick={() => {
          document.body.classList.toggle('light');
          setLightMode(document.body.classList.contains('light'));
        }}
      >
        <span className="menu-row-left">
          {lightMode ? <Moon size={18} /> : <Sun size={18} />}
          {lightMode ? 'Dark থিম চালু করুন' : 'Light থিম চালু করুন'}
        </span>
        <ChevronRight size={18} />
      </button>

      <button type="button" className="menu-row" onClick={() => setSubPage('updates')}>
        <span className="menu-row-left"><Download size={18} /> অ্যাপ আপডেট (In-App)</span>
        <ChevronRight size={18} />
      </button>

      <button
        type="button"
        className="btn danger full row-inline"
        style={{ justifyContent: 'center', marginTop: 8 }}
        onClick={() => supabase.auth.signOut()}
      >
        <LogOut size={16} />
        <span>Logout</span>
      </button>
    </>
  );
}

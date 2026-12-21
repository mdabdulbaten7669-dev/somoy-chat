import { useEffect, useRef, useState } from 'react';
import { SplashScreen } from '@capacitor/splash-screen';
import { supabase } from './supabase';

type Room = { id: string; title: string; room_type: string };
type Msg = {
  id: number;
  room_id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  media_url: string;
  media_type: string;
  reply_to_id: number | null;
  reply_preview: string;
  is_pinned: boolean;
  edited_at: string | null;
  created_at: string;
};
type Reaction = { id: number; message_id: number; user_id: string; emoji: string };
type Story = { id: number; author_name: string; caption: string; created_at: string };

const EMOJIS = ['👍', '❤️', '😂', '🔥'];
const REPO_URL = 'https://github.com/mdabdulbaten7669-dev/somoy-chat';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('Using Somoy Chat');
  const [status, setStatus] = useState('');
  const [tab, setTab] = useState<'chat' | 'stories' | 'settings'>('chat');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState('');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [draft, setDraft] = useState('');
  const [storyText, setStoryText] = useState('');
  const [search, setSearch] = useState('');
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [recording, setRecording] = useState(false);
  const [callNote, setCallNote] = useState('');
  const [pinCode, setPinCode] = useState(() => localStorage.getItem('somoy_pin') || '');
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(() => !localStorage.getItem('somoy_pin'));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const myName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'User';

  useEffect(() => {
    SplashScreen.hide().catch(() => {});
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase.from('rooms').select('id,title,room_type').order('created_at').then(({ data }) => {
      const list = (data as Room[]) ?? [];
      setRooms(list);
      if (list[0] && !activeRoom) setActiveRoom(list[0].id);
    });
    supabase.from('stories').select('id,author_name,caption,created_at').order('created_at', { ascending: false }).then(({ data }) => {
      setStories((data as Story[]) ?? []);
    });
  }, [user]);

  useEffect(() => {
    if (!user || !activeRoom) return;
    supabase.from('messages').select('*').eq('room_id', activeRoom).order('created_at').then(({ data }) => {
      setMessages((data as Msg[]) ?? []);
    });
    supabase.from('reactions').select('*').then(({ data }) => setReactions((data as Reaction[]) ?? []));

    const ch = supabase
      .channel(`somoy-${activeRoom}`, { config: { presence: { key: user.id } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `room_id=eq.${activeRoom}` }, (p) => {
        if (p.eventType === 'INSERT') setMessages((prev) => [...prev, p.new as Msg]);
        if (p.eventType === 'UPDATE') setMessages((prev) => prev.map((m) => (m.id === (p.new as Msg).id ? (p.new as Msg) : m)));
        if (p.eventType === 'DELETE') setMessages((prev) => prev.filter((m) => m.id !== (p.old as Msg).id));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, () => {
        supabase.from('reactions').select('*').then(({ data }) => setReactions((data as Reaction[]) ?? []));
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.user && payload.user !== myName) {
          setTypingUsers((prev) => Array.from(new Set([...prev, payload.user])));
          setTimeout(() => setTypingUsers((prev) => prev.filter((u) => u !== payload.user)), 2000);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        setOnlineCount(Object.keys(ch.presenceState()).length || 1);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `room_id=eq.${activeRoom}` }, (p) => {
        const sig: any = p.new;
        if (sig.sender_id !== user.id && sig.signal_type === 'offer') {
          setCallNote('ইনকামিং অডিও কল সিগন্যাল এসেছে (WebRTC Offer)');
        }
      })
      .subscribe(async (st) => {
        if (st === 'SUBSCRIBED') await ch.track({ name: myName });
      });

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, activeRoom]);

  async function signIn() {
    setStatus('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setStatus(error.message);
  }

  async function signUp() {
    setStatus('');
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name || email.split('@')[0] } },
    });
    setStatus(error ? error.message : 'অ্যাকাউন্ট তৈরি হয়েছে! ইমেইল কনফার্ম করে লগইন করুন।');
  }

  async function saveProfile() {
    if (!user) return;
    await supabase.from('profiles').upsert({
      id: user.id,
      display_name: name || myName,
      username: (user.email || user.id).split('@')[0] + '_' + user.id.slice(0, 4),
      bio,
      updated_at: new Date().toISOString(),
    });
    alert('প্রোফাইল সেভ হয়েছে');
  }

  async function createRoom(roomType: 'dm' | 'group' | 'channel') {
    const title = prompt(`নতুন ${roomType.toUpperCase()} এর নাম লিখুন:`);
    if (!title?.trim()) return;
    const { data } = await supabase
      .from('rooms')
      .insert({ title: title.trim(), room_type: roomType, created_by: user.id })
      .select('id,title,room_type')
      .single();
    if (data) {
      setRooms((prev) => [...prev, data as Room]);
      setActiveRoom(data.id);
    }
  }

  async function sendText(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeRoom) return;
    const text = draft.trim();
    setDraft('');
    if (editing) {
      await supabase.from('messages').update({ body: text, edited_at: new Date().toISOString() }).eq('id', editing.id);
      setEditing(null);
      return;
    }
    await supabase.from('messages').insert({
      room_id: activeRoom,
      sender_id: user.id,
      sender_name: myName,
      body: text,
      reply_to_id: replyTo?.id ?? null,
      reply_preview: replyTo ? `${replyTo.sender_name}: ${replyTo.body || replyTo.media_type}` : '',
    });
    setReplyTo(null);
  }

  async function uploadMedia(file: File, mediaType: 'image' | 'audio' | 'file') {
    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from('somoy-media').upload(path, file);
    if (error) {
      alert(error.message);
      return;
    }
    const { data } = supabase.storage.from('somoy-media').getPublicUrl(path);
    await supabase.from('messages').insert({
      room_id: activeRoom,
      sender_id: user.id,
      sender_name: myName,
      body: file.name,
      media_url: data.publicUrl,
      media_type: mediaType,
    });
  }

  async function toggleVoice() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream);
    chunksRef.current = [];
    mr.ondataavailable = (ev) => chunksRef.current.push(ev.data);
    mr.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      const file = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
      await uploadMedia(file, 'audio');
      stream.getTracks().forEach((t) => t.stop());
    };
    mr.start();
    recorderRef.current = mr;
    setRecording(true);
  }

  async function toggleReaction(msgId: number, emoji: string) {
    const exists = reactions.find((r) => r.message_id === msgId && r.user_id === user.id && r.emoji === emoji);
    if (exists) await supabase.from('reactions').delete().eq('id', exists.id);
    else await supabase.from('reactions').insert({ message_id: msgId, user_id: user.id, emoji });
  }

  async function startAudioCall() {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const offer = await pc.createOffer({ offerToReceiveAudio: true });
    await pc.setLocalDescription(offer);
    await supabase.from('call_signals').insert({
      room_id: activeRoom,
      sender_id: user.id,
      signal_type: 'offer',
      payload: { sdp: offer.sdp, type: offer.type },
    });
    setCallNote('অডিও কল সিগন্যাল পাঠানো হয়েছে (STUN WebRTC)');
  }

  async function postStory() {
    if (!storyText.trim()) return;
    const { data } = await supabase
      .from('stories')
      .insert({ user_id: user.id, author_name: myName, caption: storyText.trim() })
      .select('id,author_name,caption,created_at')
      .single();
    if (data) setStories((prev) => [data as Story, ...prev]);
    setStoryText('');
  }

  if (!unlocked) {
    return (
      <div className="shell">
        <div className="card">
          <h2>Somoy Chat Lock</h2>
          <input type="password" placeholder="আপনার PIN লিখুন" value={pinInput} onChange={(e) => setPinInput(e.target.value)} />
          <button className="primary" onClick={() => { if (pinInput === pinCode) setUnlocked(true); }}>Unlock</button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="shell">
        <div className="card">
          <h2>Somoy Chat — TechSomadhan</h2>
          <input placeholder="আপনার নাম (Sign Up)" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="primary" onClick={signIn}>Login</button>
            <button className="primary" onClick={signUp}>Sign Up</button>
          </div>
          {status && <small>{status}</small>}
        </div>
      </div>
    );
  }

  const visibleMessages = messages.filter((m) => !search.trim() || m.body.toLowerCase().includes(search.toLowerCase()));
  const pinned = messages.find((m) => m.is_pinned);

  return (
    <div className="shell">
      <div className="topbar">
        <strong>Somoy Chat</strong>
        <small style={{ color: 'var(--sub)' }}>অনলাইন: {onlineCount}</small>
        <button className="mini" onClick={() => setTab('chat')}>Chats</button>
        <button className="mini" onClick={() => setTab('stories')}>Stories</button>
        <button className="mini" onClick={() => setTab('settings')}>Settings</button>
      </div>

      {tab === 'chat' && (
        <>
          <div className="subbar">
            <button className="mini" onClick={() => createRoom('dm')}>+ DM</button>
            <button className="mini" onClick={() => createRoom('group')}>+ Group</button>
            <button className="mini" onClick={() => createRoom('channel')}>+ Channel</button>
            <button className="mini" onClick={startAudioCall}>Call</button>
            <input className="grow" placeholder="মেসেজ সার্চ..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          <div className="rooms">
            {rooms.map((r) => (
              <button key={r.id} className={`chip ${r.id === activeRoom ? 'active' : ''}`} onClick={() => setActiveRoom(r.id)}>
                [{r.room_type}] {r.title}
              </button>
            ))}
          </div>

          {pinned && <div className="subbar"><small>Pinned: {pinned.body}</small></div>}
          {callNote && <div className="subbar"><small>{callNote}</small></div>}
          {typingUsers.length > 0 && <div className="subbar"><small>{typingUsers.join(', ')} লিখছেন...</small></div>}

          <div className="feed">
            {visibleMessages.map((m) => {
              const mine = m.sender_id === user.id;
              const msgReacts = reactions.filter((r) => r.message_id === m.id);
              return (
                <div key={m.id} className={`bubble ${mine ? 'mine' : ''}`}>
                  {!mine && <div style={{ fontSize: '0.72rem', color: '#53bdeb' }}>{m.sender_name}</div>}
                  {m.reply_preview && <div className="quote">{m.reply_preview}</div>}
                  {m.media_type === 'image' && m.media_url && <img className="media" src={m.media_url} alt={m.body} />}
                  {m.media_type === 'audio' && m.media_url && <audio controls src={m.media_url} />}
                  {m.media_type === 'file' && m.media_url && <a href={m.media_url} target="_blank">{m.body}</a>}
                  {m.media_type === 'text' && <div>{m.body}</div>}
                  <div className="actions">
                    {EMOJIS.map((em) => {
                      const cnt = msgReacts.filter((r) => r.emoji === em).length;
                      return (
                        <button key={em} className="mini" onClick={() => toggleReaction(m.id, em)}>
                          {em} {cnt > 0 ? cnt : ''}
                        </button>
                      );
                    })}
                    <button className="mini" onClick={() => setReplyTo(m)}>Reply</button>
                    <button className="mini" onClick={() => supabase.from('messages').update({ is_pinned: !m.is_pinned }).eq('id', m.id)}>Pin</button>
                    {mine && <button className="mini" onClick={() => { setEditing(m); setDraft(m.body); }}>Edit</button>}
                    {mine && <button className="mini" onClick={() => supabase.from('messages').delete().eq('id', m.id)}>Del</button>}
                  </div>
                  <div className="meta-row">
                    <span>{m.edited_at ? 'edited' : ''}</span>
                    <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {(replyTo || editing) && (
            <div className="subbar">
              <small className="grow">{editing ? `এডিট: ${editing.body}` : `রিপ্লাই: ${replyTo?.body}`}</small>
              <button className="mini" onClick={() => { setReplyTo(null); setEditing(null); setDraft(''); }}>X</button>
            </div>
          )}

          <form className="composer" onSubmit={sendText}>
            <label className="mini" style={{ cursor: 'pointer' }}>
              +File
              <input
                type="file"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const kind = f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : 'file';
                  uploadMedia(f, kind);
                }}
              />
            </label>
            <button type="button" className="mini" onClick={toggleVoice}>{recording ? 'Stop' : 'Mic'}</button>
            <input
              className="grow"
              placeholder="মেসেজ লিখুন..."
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                supabase.channel(`somoy-${activeRoom}`).send({ type: 'broadcast', event: 'typing', payload: { user: myName } });
              }}
            />
            <button className="primary" type="submit">{editing ? 'Save' : 'Send'}</button>
          </form>
        </>
      )}

      {tab === 'stories' && (
        <div className="feed">
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="grow" placeholder="24 ঘণ্টার স্ট্যাটাস লিখুন..." value={storyText} onChange={(e) => setStoryText(e.target.value)} />
            <button className="primary" onClick={postStory}>Post</button>
          </div>
          {stories.map((s) => (
            <div key={s.id} className="bubble" style={{ maxWidth: '100%' }}>
              <strong>{s.author_name}</strong>
              <div>{s.caption}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'settings' && (
        <div className="feed">
          <input placeholder="Display Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Bio" value={bio} onChange={(e) => setBio(e.target.value)} />
          <button className="primary" onClick={saveProfile}>Save Profile</button>
          <button className="primary" onClick={() => document.body.classList.toggle('light')}>Dark / Light থিম বদলান</button>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="grow" placeholder="App Lock PIN (খালি রাখলে অফ)" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
            <button className="primary" onClick={() => { localStorage.setItem('somoy_pin', pinCode); alert('PIN সেভ হয়েছে'); }}>Save PIN</button>
          </div>
          <a href={`${REPO_URL}/releases`} target="_blank" style={{ color: '#53bdeb', fontSize: '0.84rem' }}>Check Updates (GitHub Releases)</a>
          <button className="mini" onClick={() => supabase.auth.signOut()}>Logout ({myName})</button>
        </div>
      )}
    </div>
  );
}

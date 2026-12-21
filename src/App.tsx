import { useEffect, useRef, useState } from 'react';
import { SplashScreen } from '@capacitor/splash-screen';
import { supabase } from './supabase';

type Profile = { id: string; display_name: string; username: string; bio: string };
type Friendship = { id: number; requester_id: string; addressee_id: string; status: 'pending' | 'accepted' };
type Room = { id: string; title: string; room_type: string; dm_key: string | null };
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

function initials(text: string) {
  return (text || 'S').trim().slice(0, 2).toUpperCase();
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('Hey there! I am using Somoy Chat.');
  const [status, setStatus] = useState('');

  const [tab, setTab] = useState<'chats' | 'people' | 'stories' | 'settings'>('chats');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [stories, setStories] = useState<Story[]>([]);

  const [search, setSearch] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [draft, setDraft] = useState('');
  const [storyText, setStoryText] = useState('');
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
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

  async function refreshDirectory(currentUser: any) {
    await supabase.from('profiles').upsert({
      id: currentUser.id,
      display_name: name.trim() || currentUser.user_metadata?.display_name || currentUser.email?.split('@')[0] || 'User',
      username: (currentUser.email || currentUser.id).split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase() + '_' + currentUser.id.slice(0, 4),
      bio,
      updated_at: new Date().toISOString(),
    });
    const [{ data: pData }, { data: fData }, { data: rData }, { data: sData }] = await Promise.all([
      supabase.from('profiles').select('id,display_name,username,bio').order('display_name'),
      supabase.from('friendships').select('id,requester_id,addressee_id,status'),
      supabase.from('rooms').select('id,title,room_type,dm_key').order('created_at', { ascending: false }),
      supabase.from('stories').select('id,author_name,caption,created_at').order('created_at', { ascending: false }),
    ]);
    setProfiles((pData as Profile[]) ?? []);
    setFriendships((fData as Friendship[]) ?? []);
    setRooms((rData as Room[]) ?? []);
    setStories((sData as Story[]) ?? []);
  }

  useEffect(() => {
    if (!user) return;
    refreshDirectory(user);
    const presence = supabase
      .channel('somoy-global-presence', { config: { presence: { key: user.id } } })
      .on('presence', { event: 'sync' }, () => setOnlineIds(Object.keys(presence.presenceState())))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => {
        supabase.from('friendships').select('id,requester_id,addressee_id,status').then(({ data }) => {
          setFriendships((data as Friendship[]) ?? []);
        });
      })
      .subscribe(async (st) => {
        if (st === 'SUBSCRIBED') await presence.track({ name: myName });
      });
    return () => {
      supabase.removeChannel(presence);
    };
  }, [user]);

  useEffect(() => {
    if (!user || !activeRoom) return;
    supabase.from('messages').select('*').eq('room_id', activeRoom.id).order('created_at').then(({ data }) => {
      setMessages((data as Msg[]) ?? []);
    });
    supabase.from('reactions').select('*').then(({ data }) => setReactions((data as Reaction[]) ?? []));

    const ch = supabase
      .channel(`somoy-room-${activeRoom.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `room_id=eq.${activeRoom.id}` }, (p) => {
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
          setTimeout(() => setTypingUsers((prev) => prev.filter((u) => u !== payload.user)), 1800);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user, activeRoom]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setStatus('');
    if (authMode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setStatus(error.message);
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim() || email.split('@')[0] } },
      });
      setStatus(error ? error.message : 'অ্যাকাউন্ট তৈরি হয়েছে! ইমেইল কনফার্ম করে Login করুন।');
    }
  }

  function relationWith(otherId: string) {
    return friendships.find(
      (f) => (f.requester_id === user.id && f.addressee_id === otherId) || (f.requester_id === otherId && f.addressee_id === user.id)
    );
  }

  async function sendFriendRequest(otherId: string) {
    await supabase.from('friendships').insert({ requester_id: user.id, addressee_id: otherId, status: 'pending' });
  }

  async function acceptFriend(fsId: number) {
    await supabase.from('friendships').update({ status: 'accepted' }).eq('id', fsId);
  }

  async function removeFriend(fsId: number) {
    await supabase.from('friendships').delete().eq('id', fsId);
  }

  async function openDirectChat(friend: Profile) {
    const pair = [user.id, friend.id].sort();
    const dmKey = `dm_${pair[0]}_${pair[1]}`;
    const existing = rooms.find((r) => r.dm_key === dmKey);
    if (existing) {
      setActiveRoom(existing);
      setTab('chats');
      return;
    }
    const { data: found } = await supabase.from('rooms').select('id,title,room_type,dm_key').eq('dm_key', dmKey).maybeSingle();
    if (found) {
      setActiveRoom(found as Room);
      setTab('chats');
      return;
    }
    const { data: created } = await supabase
      .from('rooms')
      .insert({ title: friend.display_name, room_type: 'dm', dm_key: dmKey, created_by: user.id })
      .select('id,title,room_type,dm_key')
      .single();
    if (created) {
      const room = created as Room;
      setRooms((prev) => [room, ...prev]);
      setActiveRoom(room);
      setTab('chats');
    }
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const { data } = await supabase
      .from('rooms')
      .insert({ title: newGroupName.trim(), room_type: 'group', created_by: user.id })
      .select('id,title,room_type,dm_key')
      .single();
    if (data) {
      const room = data as Room;
      setRooms((prev) => [room, ...prev]);
      setNewGroupName('');
      setActiveRoom(room);
    }
  }

  function roomDisplayTitle(room: Room) {
    if (room.room_type === 'dm' && room.dm_key) {
      const otherId = room.dm_key.replace('dm_', '').split('_').find((id) => id !== user.id);
      const other = profiles.find((p) => p.id === otherId);
      if (other) return other.display_name;
    }
    return room.title;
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
      room_id: activeRoom.id,
      sender_id: user.id,
      sender_name: myName,
      body: text,
      reply_to_id: replyTo?.id ?? null,
      reply_preview: replyTo ? `${replyTo.sender_name}: ${replyTo.body || replyTo.media_type}` : '',
    });
    setReplyTo(null);
  }

  async function uploadMedia(file: File, mediaType: 'image' | 'audio' | 'file') {
    if (!activeRoom) return;
    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from('somoy-media').upload(path, file);
    if (error) {
      setStatus(error.message);
      return;
    }
    const { data } = supabase.storage.from('somoy-media').getPublicUrl(path);
    await supabase.from('messages').insert({
      room_id: activeRoom.id,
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

  async function postStory(e: React.FormEvent) {
    e.preventDefault();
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
      <div className="app">
        <div className="auth-wrap">
          <div className="auth-card">
            <h2>Somoy Chat Lock</h2>
            <input type="password" placeholder="PIN লিখুন" value={pinInput} onChange={(e) => setPinInput(e.target.value)} />
            <button className="btn" onClick={() => { if (pinInput === pinCode) setUnlocked(true); }}>Unlock</button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="app">
        <div className="auth-wrap">
          <form className="auth-card" onSubmit={handleAuth}>
            <h2>Somoy Chat</h2>
            <span className="row-sub">Messenger ও WhatsApp স্টাইল রিয়েল-টাইম চ্যাট</span>
            {authMode === 'signup' && (
              <input placeholder="আপনার পূর্ণ নাম" value={name} onChange={(e) => setName(e.target.value)} required />
            )}
            <input type="email" placeholder="ইমেইল" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input type="password" placeholder="পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button className="btn" type="submit">{authMode === 'login' ? 'Login' : 'Create Account'}</button>
            <button type="button" className="btn ghost" onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}>
              {authMode === 'login' ? 'নতুন অ্যাকাউন্ট খুলুন' : 'আগের অ্যাকাউন্টে লগইন করুন'}
            </button>
            {status && <small style={{ color: '#53bdeb' }}>{status}</small>}
          </form>
        </div>
      </div>
    );
  }

  if (activeRoom) {
    const title = roomDisplayTitle(activeRoom);
    const visibleMessages = messages.filter((m) => !search.trim() || m.body.toLowerCase().includes(search.toLowerCase()));
    return (
      <div className="app">
        <div className="header">
          <button className="btn ghost" onClick={() => { setActiveRoom(null); setReplyTo(null); setEditing(null); }}>Back</button>
          <div className="avatar sm">{initials(title)}</div>
          <div className="header-title">
            <h1>{title}</h1>
            <span>{typingUsers.length ? `${typingUsers.join(', ')} লিখছেন...` : activeRoom.room_type === 'dm' ? 'Private Chat' : 'Group Chat'}</span>
          </div>
        </div>

        <div className="chat-feed">
          {visibleMessages.length === 0 && <div className="empty">এখনো কোনো মেসেজ নেই। নিচে লিখে প্রথম মেসেজ পাঠান।</div>}
          {visibleMessages.map((m) => {
            const mine = m.sender_id === user.id;
            const msgReacts = reactions.filter((r) => r.message_id === m.id);
            return (
              <div key={m.id} className={`bubble ${mine ? 'mine' : ''}`}>
                {!mine && <div className="sender">{m.sender_name}</div>}
                {m.reply_preview && <div className="quote">{m.reply_preview}</div>}
                {m.media_type === 'image' && m.media_url && <img className="media" src={m.media_url} alt={m.body} />}
                {m.media_type === 'audio' && m.media_url && <audio controls src={m.media_url} />}
                {m.media_type === 'file' && m.media_url && <a href={m.media_url} target="_blank" rel="noreferrer" style={{ color: '#53bdeb' }}>{m.body}</a>}
                {m.media_type === 'text' && <div className="msg-text">{m.body}</div>}
                <div className="msg-actions">
                  {EMOJIS.map((em) => {
                    const cnt = msgReacts.filter((r) => r.emoji === em).length;
                    return (
                      <button key={em} className="chip-btn" onClick={() => toggleReaction(m.id, em)}>
                        {em} {cnt > 0 ? cnt : ''}
                      </button>
                    );
                  })}
                  <button className="chip-btn" onClick={() => setReplyTo(m)}>Reply</button>
                  {mine && <button className="chip-btn" onClick={() => { setEditing(m); setDraft(m.body); }}>Edit</button>}
                  {mine && <button className="chip-btn" onClick={() => supabase.from('messages').delete().eq('id', m.id)}>Delete</button>}
                </div>
                <div className="msg-meta">
                  <span>{m.edited_at ? 'edited' : ''}</span>
                  <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            );
          })}
        </div>

        {(replyTo || editing) && (
          <div className="inline-form">
            <span className="row-sub" style={{ flex: 1 }}>{editing ? `এডিট: ${editing.body}` : `রিপ্লাই: ${replyTo?.body}`}</span>
            <button className="chip-btn" onClick={() => { setReplyTo(null); setEditing(null); setDraft(''); }}>Cancel</button>
          </div>
        )}

        <form className="composer" onSubmit={sendText}>
          <label className="btn ghost" style={{ padding: '8px 11px' }}>
            +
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
          <button type="button" className="btn ghost" onClick={toggleVoice}>{recording ? 'Stop' : 'Mic'}</button>
          <input
            placeholder="মেসেজ লিখুন..."
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              supabase.channel(`somoy-room-${activeRoom.id}`).send({ type: 'broadcast', event: 'typing', payload: { user: myName } });
            }}
          />
          <button className="btn" type="submit">{editing ? 'Save' : 'Send'}</button>
        </form>
      </div>
    );
  }

  const others = profiles.filter((p) => p.id !== user.id && (!search.trim() || `${p.display_name} ${p.username}`.toLowerCase().includes(search.toLowerCase())));
  const incomingRequests = friendships.filter((f) => f.addressee_id === user.id && f.status === 'pending');
  const myFriends = others.filter((p) => relationWith(p.id)?.status === 'accepted');
  const myRooms = rooms.filter((r) => {
    if (r.room_type === 'dm' && r.dm_key && !r.dm_key.includes(user.id)) return false;
    const t = roomDisplayTitle(r);
    return !search.trim() || t.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="app">
      <div className="header">
        <div className="avatar sm">{initials(myName)}</div>
        <div className="header-title">
          <h1>Somoy Chat</h1>
          <span>{myName} • অনলাইন: {onlineIds.length || 1}</span>
        </div>
        <button className="btn ghost" onClick={() => refreshDirectory(user)}>Refresh</button>
      </div>

      <div className="search-box">
        <input placeholder="মানুষ, ইউজারনেম বা চ্যাট খুঁজুন..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="scroll">
        {tab === 'chats' && (
          <>
            <form className="inline-form" onSubmit={createGroup}>
              <input placeholder="নতুন গ্রুপের নাম..." value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} />
              <button className="btn" type="submit">+ Group</button>
            </form>

            {myFriends.length > 0 && (
              <>
                <div className="section-label">Friends (ট্যাপ করে সরাসরি মেসেজ করুন)</div>
                {myFriends.map((f) => (
                  <div key={f.id} className="row" onClick={() => openDirectChat(f)}>
                    <div className="avatar">{initials(f.display_name)}</div>
                    <div className="row-body">
                      <div className="row-name">{f.display_name}</div>
                      <div className="row-sub">@{f.username} • {onlineIds.includes(f.id) ? 'Online' : 'Offline'}</div>
                    </div>
                    <span className="badge">Message</span>
                  </div>
                ))}
              </>
            )}

            <div className="section-label">Recent Chats ও Groups</div>
            {myRooms.length === 0 && <div className="empty">People ট্যাব থেকে কাউকে Add Friend করে চ্যাট শুরু করুন।</div>}
            {myRooms.map((r) => {
              const title = roomDisplayTitle(r);
              return (
                <div key={r.id} className="row" onClick={() => setActiveRoom(r)}>
                  <div className="avatar">{initials(title)}</div>
                  <div className="row-body">
                    <div className="row-top">
                      <span className="row-name">{title}</span>
                      <span className="badge">{r.room_type.toUpperCase()}</span>
                    </div>
                    <div className="row-sub">{r.room_type === 'dm' ? 'Direct Inbox' : 'Group Room'}</div>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {tab === 'people' && (
          <>
            {incomingRequests.length > 0 && (
              <>
                <div className="section-label">Friend Requests ({incomingRequests.length})</div>
                {incomingRequests.map((req) => {
                  const sender = profiles.find((p) => p.id === req.requester_id);
                  if (!sender) return null;
                  return (
                    <div key={req.id} className="row">
                      <div className="avatar">{initials(sender.display_name)}</div>
                      <div className="row-body">
                        <div className="row-name">{sender.display_name}</div>
                        <div className="row-sub">@{sender.username}</div>
                      </div>
                      <button className="btn" onClick={() => acceptFriend(req.id)}>Accept</button>
                      <button className="btn danger" onClick={() => removeFriend(req.id)}>Delete</button>
                    </div>
                  );
                })}
              </>
            )}

            <div className="section-label">সব ইউজার ({others.length})</div>
            {others.length === 0 && <div className="empty">অন্য কোনো ইউজার এখনো সাইন আপ করেনি। দ্বিতীয় অ্যাকাউন্ট খুললেই এখানে দেখা যাবে।</div>}
            {others.map((p) => {
              const rel = relationWith(p.id);
              const isOnline = onlineIds.includes(p.id);
              return (
                <div key={p.id} className="row">
                  <div className="avatar">{initials(p.display_name)}</div>
                  <div className="row-body">
                    <div className="row-name">{p.display_name}</div>
                    <div className="row-sub">@{p.username} • {isOnline ? 'Online' : p.bio}</div>
                  </div>
                  {!rel && <button className="btn" onClick={() => sendFriendRequest(p.id)}>Add Friend</button>}
                  {rel?.status === 'pending' && rel.requester_id === user.id && (
                    <button className="btn ghost" onClick={() => removeFriend(rel.id)}>Requested</button>
                  )}
                  {rel?.status === 'pending' && rel.addressee_id === user.id && (
                    <button className="btn" onClick={() => acceptFriend(rel.id)}>Accept</button>
                  )}
                  {rel?.status === 'accepted' && (
                    <button className="btn" onClick={() => openDirectChat(p)}>Message</button>
                  )}
                </div>
              );
            })}
          </>
        )}

        {tab === 'stories' && (
          <>
            <form className="inline-form" onSubmit={postStory}>
              <input placeholder="24 ঘণ্টার স্ট্যাটাস লিখুন..." value={storyText} onChange={(e) => setStoryText(e.target.value)} />
              <button className="btn" type="submit">Post</button>
            </form>
            {stories.length === 0 && <div className="empty">এখনো কোনো স্টোরি নেই।</div>}
            {stories.map((s) => (
              <div key={s.id} className="row">
                <div className="avatar">{initials(s.author_name)}</div>
                <div className="row-body">
                  <div className="row-name">{s.author_name}</div>
                  <div className="row-sub">{s.caption}</div>
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'settings' && (
          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input placeholder="Display Name" value={name} onChange={(e) => setName(e.target.value)} />
            <input placeholder="Bio" value={bio} onChange={(e) => setBio(e.target.value)} />
            <button className="btn" onClick={() => refreshDirectory(user)}>Save Profile</button>
            <button className="btn ghost" onClick={() => document.body.classList.toggle('light')}>Dark / Light থিম বদলান</button>
            <div style={{ display: 'flex', gap: 8 }}>
              <input style={{ flex: 1 }} placeholder="App Lock PIN" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
              <button className="btn" onClick={() => localStorage.setItem('somoy_pin', pinCode)}>Save PIN</button>
            </div>
            <a href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer" style={{ color: '#53bdeb', fontSize: '0.86rem' }}>Check Updates (GitHub Releases)</a>
            <button className="btn danger" onClick={() => supabase.auth.signOut()}>Logout ({myName})</button>
          </div>
        )}
      </div>

      <div className="bottom-nav">
        <button className={`nav-item ${tab === 'chats' ? 'active' : ''}`} onClick={() => setTab('chats')}>Chats</button>
        <button className={`nav-item ${tab === 'people' ? 'active' : ''}`} onClick={() => setTab('people')}>
          People {incomingRequests.length > 0 ? `(${incomingRequests.length})` : ''}
        </button>
        <button className={`nav-item ${tab === 'stories' ? 'active' : ''}`} onClick={() => setTab('stories')}>Stories</button>
        <button className={`nav-item ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>Settings</button>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { AnimatePresence, motion } from 'framer-motion';
import EmojiPicker, { Theme } from 'emoji-picker-react';
import {
  ArrowLeft,
  CheckCheck,
  MessageCircle,
  Mic,
  Paperclip,
  RefreshCw,
  Send,
  Settings,
  Smile,
  Sparkles,
  Square,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { supabase } from './supabase';
import AuthView from './AuthView';
import SettingsView from './SettingsView';

type Profile = { id: string; display_name: string; username: string; bio: string; avatar_url?: string };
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

function initials(text: string) {
  return (text || 'RB').trim().slice(0, 2).toUpperCase();
}

function isVideoMsg(m: Msg) {
  return (
    m.media_type === 'video' ||
    /\.(mp4|webm|mov|m4v|3gp|mkv)(\?|$)/i.test(m.media_url || '') ||
    /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(m.body || '')
  );
}

function isImageMsg(m: Msg) {
  return (
    m.media_type === 'image' ||
    /\.(png|jpe?g|gif|webp)(\?|$)/i.test(m.media_url || '')
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [tab, setTab] = useState<'chats' | 'people' | 'stories' | 'settings'>('chats');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [stories, setStories] = useState<Story[]>([]);

  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [draft, setDraft] = useState('');
  const [storyText, setStoryText] = useState('');
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState('');
  const [pinCode, setPinCode] = useState(() => localStorage.getItem('somoy_pin') || '');
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(() => !localStorage.getItem('somoy_pin'));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const backStateRef = useRef({ activeRoom, showEmoji, selectedMsgId, tab });
  backStateRef.current = { activeRoom, showEmoji, selectedMsgId, tab };

  const myProfile = profiles.find((p) => p.id === user?.id);
  const myName =
    myProfile?.display_name ||
    user?.user_metadata?.display_name ||
    user?.email?.split('@')[0] ||
    'User';
  const myUsername =
    myProfile?.username ||
    user?.user_metadata?.username ||
    (user?.email || 'user').split('@')[0].toLowerCase();
  const myBio = myProfile?.bio || 'Hey there! I am using RBR Chat.';
  const myAvatar = myProfile?.avatar_url || user?.user_metadata?.avatar_url || '';

  useEffect(() => {
    SplashScreen.hide().catch(() => {});
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const listener = CapApp.addListener('backButton', () => {
      const st = backStateRef.current;
      if (st.showEmoji) {
        setShowEmoji(false);
        return;
      }
      if (st.selectedMsgId !== null) {
        setSelectedMsgId(null);
        return;
      }
      if (st.activeRoom) {
        setActiveRoom(null);
        setReplyTo(null);
        setEditing(null);
        return;
      }
      if (st.tab !== 'chats') {
        setTab('chats');
        return;
      }
      CapApp.minimizeApp().catch(() => {});
    });
    return () => {
      listener.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  async function refreshDirectory(currentUser: any) {
    const [{ data: pData }, { data: fData }, { data: rData }, { data: sData }] = await Promise.all([
      supabase.from('profiles').select('id,display_name,username,bio,avatar_url').order('display_name'),
      supabase.from('friendships').select('id,requester_id,addressee_id,status'),
      supabase.from('rooms').select('id,title,room_type,dm_key').order('created_at', { ascending: false }),
      supabase.from('stories').select('id,author_name,caption,created_at').order('created_at', { ascending: false }),
    ]);
    const list = (pData as Profile[]) ?? [];
    if (!list.some((p) => p.id === currentUser.id)) {
      const metaHandle = String(currentUser.user_metadata?.username || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '');
      const fallbackHandle =
        (currentUser.email || currentUser.id)
          .split('@')[0]
          .replace(/[^a-zA-Z0-9]/g, '')
          .toLowerCase() +
        '_' +
        currentUser.id.slice(0, 4);
      await supabase.from('profiles').upsert({
        id: currentUser.id,
        display_name: currentUser.user_metadata?.display_name || currentUser.email?.split('@')[0] || 'User',
        username: metaHandle || fallbackHandle,
        bio: 'Hey there! I am using RBR Chat.',
        avatar_url: currentUser.user_metadata?.avatar_url || '',
        updated_at: new Date().toISOString(),
      });
    }
    setProfiles(list);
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
        supabase
          .from('friendships')
          .select('id,requester_id,addressee_id,status')
          .then(({ data }) => setFriendships((data as Friendship[]) ?? []));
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
    setSelectedMsgId(null);
    supabase
      .from('messages')
      .select('*')
      .eq('room_id', activeRoom.id)
      .order('created_at')
      .then(({ data }) => setMessages((data as Msg[]) ?? []));
    supabase
      .from('reactions')
      .select('*')
      .then(({ data }) => setReactions((data as Reaction[]) ?? []));

    const ch = supabase
      .channel(`somoy-room-${activeRoom.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `room_id=eq.${activeRoom.id}` },
        (p) => {
          if (p.eventType === 'INSERT') setMessages((prev) => [...prev, p.new as Msg]);
          if (p.eventType === 'UPDATE') {
            setMessages((prev) => prev.map((m) => (m.id === (p.new as Msg).id ? (p.new as Msg) : m)));
          }
          if (p.eventType === 'DELETE') {
            setMessages((prev) => prev.filter((m) => m.id !== (p.old as Msg).id));
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reactions' }, () => {
        supabase
          .from('reactions')
          .select('*')
          .then(({ data }) => setReactions((data as Reaction[]) ?? []));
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

  function relationWith(otherId: string) {
    return friendships.find(
      (f) =>
        (f.requester_id === user.id && f.addressee_id === otherId) ||
        (f.requester_id === otherId && f.addressee_id === user.id)
    );
  }

  async function sendFriendRequest(otherId: string) {
    await supabase
      .from('friendships')
      .insert({ requester_id: user.id, addressee_id: otherId, status: 'pending' });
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
    const { data: found } = await supabase
      .from('rooms')
      .select('id,title,room_type,dm_key')
      .eq('dm_key', dmKey)
      .maybeSingle();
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

  function roomOtherProfile(room: Room) {
    if (room.room_type === 'dm' && room.dm_key) {
      const otherId = room.dm_key
        .replace('dm_', '')
        .split('_')
        .find((id) => id !== user.id);
      return profiles.find((p) => p.id === otherId) || null;
    }
    return null;
  }

  function roomDisplayTitle(room: Room) {
    return roomOtherProfile(room)?.display_name || room.title;
  }

  async function sendText(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeRoom) return;
    const text = draft.trim();
    setDraft('');
    setShowEmoji(false);
    if (editing) {
      await supabase
        .from('messages')
        .update({ body: text, edited_at: new Date().toISOString() })
        .eq('id', editing.id);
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

  async function uploadMedia(file: File, mediaType: 'image' | 'video' | 'audio' | 'file') {
    if (!activeRoom) return;
    const path = `${user.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from('somoy-media').upload(path, file);
    if (error) {
      setNotice(error.message);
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
    const exists = reactions.find(
      (r) => r.message_id === msgId && r.user_id === user.id && r.emoji === emoji
    );
    if (exists) await supabase.from('reactions').delete().eq('id', exists.id);
    else await supabase.from('reactions').insert({ message_id: msgId, user_id: user.id, emoji });
    setSelectedMsgId(null);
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
        <div className="auth-page">
          <div className="auth-box">
            <div style={{ textAlign: 'center' }}>
              <div className="ring" style={{ display: 'inline-block' }}>
                <div className="avatar lg">RBR</div>
              </div>
              <h2 style={{ margin: '12px 0 4px' }}>RBR Chat Lock</h2>
              <div className="item-sub">অ্যাপ খুলতে আপনার PIN দিন</div>
            </div>
            <input
              className="field"
              type="password"
              inputMode="numeric"
              placeholder="PIN লিখুন"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
            />
            <button
              className="btn full"
              onClick={() => {
                if (pinInput === pinCode) setUnlocked(true);
              }}
            >
              Unlock
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  if (activeRoom) {
    const title = roomDisplayTitle(activeRoom);
    const otherProfile = roomOtherProfile(activeRoom);
    const visibleMessages = messages.filter(
      (m) => !search.trim() || m.body.toLowerCase().includes(search.toLowerCase())
    );
    const isLight = document.body.classList.contains('light');
    return (
      <div className="app">
        <div className="topbar">
          <button
            type="button"
            className="icon-btn"
            aria-label="Back"
            onClick={() => {
              setActiveRoom(null);
              setReplyTo(null);
              setEditing(null);
              setShowEmoji(false);
              setSelectedMsgId(null);
              setNotice('');
            }}
          >
            <ArrowLeft size={18} />
          </button>
          <div className="ring">
            <div className="avatar sm">
              {otherProfile?.avatar_url ? (
                <img src={otherProfile.avatar_url} alt={title} />
              ) : (
                initials(title)
              )}
            </div>
          </div>
          <div className="topbar-info">
            <h1>{title}</h1>
            <small>
              <span className="dot" />
              {typingUsers.length
                ? `${typingUsers.join(', ')} লিখছেন...`
                : activeRoom.room_type === 'dm'
                  ? 'Active now'
                  : 'Group Room'}
            </small>
          </div>
        </div>

        <div className="feed" onClick={() => setSelectedMsgId(null)}>
          {notice && <div className="alert">{notice}</div>}
          {visibleMessages.length === 0 && (
            <div className="panel" style={{ textAlign: 'center' }}>
              <div className="item-sub">এখনো কোনো মেসেজ নেই। নিচে লিখে প্রথম মেসেজ পাঠান।</div>
            </div>
          )}
          {visibleMessages.map((m) => {
            const mine = m.sender_id === user.id;
            const msgReacts = reactions.filter((r) => r.message_id === m.id);
            const showMenu = selectedMsgId === m.id;
            const videoFile = Boolean(m.media_url && isVideoMsg(m));
            const imageFile = Boolean(m.media_url && !videoFile && isImageMsg(m));
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.16 }}
                className={`bubble ${mine ? 'mine' : ''}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setSelectedMsgId((prev) => (prev === m.id ? null : m.id));
                }}
              >
                {!mine && (
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, opacity: 0.88, marginBottom: 3 }}>
                    {m.sender_name}
                  </div>
                )}
                {m.reply_preview && (
                  <div
                    style={{
                      fontSize: '0.74rem',
                      borderLeft: '3px solid rgba(255,255,255,0.55)',
                      paddingLeft: 7,
                      marginBottom: 5,
                      opacity: 0.85,
                    }}
                  >
                    {m.reply_preview}
                  </div>
                )}
                {videoFile && (
                  <video
                    className="msg-video"
                    src={m.media_url}
                    controls
                    playsInline
                    preload="metadata"
                    onClick={(ev) => ev.stopPropagation()}
                  />
                )}
                {imageFile && <img className="msg-photo" src={m.media_url} alt={m.body} />}
                {m.media_type === 'audio' && m.media_url && (
                  <audio
                    controls
                    src={m.media_url}
                    style={{ maxWidth: 220, height: 34, marginTop: 4 }}
                    onClick={(ev) => ev.stopPropagation()}
                  />
                )}
                {!videoFile && !imageFile && m.media_type === 'file' && m.media_url && (
                  <a href={m.media_url} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
                    {m.body}
                  </a>
                )}
                {m.media_type === 'text' && (
                  <div style={{ fontSize: '0.93rem', lineHeight: 1.45, wordBreak: 'break-word' }}>
                    {m.body}
                  </div>
                )}

                {msgReacts.length > 0 && (
                  <div className="react-pills">
                    {EMOJIS.map((em) => {
                      const cnt = msgReacts.filter((r) => r.emoji === em).length;
                      return cnt > 0 ? (
                        <span key={em} className="react-pill">
                          {em} {cnt}
                        </span>
                      ) : null;
                    })}
                  </div>
                )}

                {showMenu && (
                  <div className="msg-menu-bar" onClick={(ev) => ev.stopPropagation()}>
                    {EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className="btn soft sm"
                        style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                        onClick={() => toggleReaction(m.id, em)}
                      >
                        {em}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="btn soft sm"
                      style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                      onClick={() => {
                        setReplyTo(m);
                        setSelectedMsgId(null);
                      }}
                    >
                      Reply
                    </button>
                    {mine && m.media_type === 'text' && (
                      <button
                        type="button"
                        className="btn soft sm"
                        style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                        onClick={() => {
                          setEditing(m);
                          setDraft(m.body);
                          setSelectedMsgId(null);
                        }}
                      >
                        Edit
                      </button>
                    )}
                    {mine && (
                      <button
                        type="button"
                        className="btn soft sm"
                        style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                        onClick={() => {
                          supabase.from('messages').delete().eq('id', m.id);
                          setSelectedMsgId(null);
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.67rem',
                    opacity: 0.82,
                    marginTop: 4,
                  }}
                >
                  <span>{m.edited_at ? 'edited' : ''}</span>
                  <span>
                    {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {mine && <CheckCheck size={13} />}
                </div>
              </motion.div>
            );
          })}
        </div>

        {(replyTo || editing) && (
          <div className="composer" style={{ paddingTop: 6, paddingBottom: 6 }}>
            <div className="item-sub" style={{ flex: 1 }}>
              {editing ? `এডিট: ${editing.body}` : `রিপ্লাই: ${replyTo?.body}`}
            </div>
            <button
              type="button"
              className="btn soft sm"
              onClick={() => {
                setReplyTo(null);
                setEditing(null);
                setDraft('');
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {showEmoji && (
          <div className="emoji-drawer">
            <EmojiPicker
              theme={isLight ? Theme.LIGHT : Theme.DARK}
              width="100%"
              height={290}
              onEmojiClick={(item) => setDraft((prev) => prev + item.emoji)}
            />
          </div>
        )}

        <form className="composer" onSubmit={sendText}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Emoji"
            onClick={() => setShowEmoji((v) => !v)}
          >
            <Smile size={18} />
          </button>
          <label className="icon-btn" aria-label="Attach file">
            <Paperclip size={18} />
            <input
              type="file"
              accept="image/*,video/*,audio/*,*/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const kind = f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(f.name)
                  ? 'video'
                  : f.type.startsWith('image/')
                    ? 'image'
                    : f.type.startsWith('audio/')
                      ? 'audio'
                      : 'file';
                uploadMedia(f, kind);
                e.target.value = '';
              }}
            />
          </label>
          <input
            className="field"
            placeholder="মেসেজ লিখুন..."
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              supabase
                .channel(`somoy-room-${activeRoom.id}`)
                .send({ type: 'broadcast', event: 'typing', payload: { user: myName } });
            }}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label="Voice message"
            onClick={toggleVoice}
          >
            {recording ? <Square size={16} /> : <Mic size={18} />}
          </button>
          <button className="icon-btn send" type="submit" aria-label="Send">
            <Send size={17} />
          </button>
        </form>
      </div>
    );
  }

  const others = profiles.filter(
    (p) =>
      p.id !== user.id &&
      (!search.trim() || `${p.display_name} ${p.username}`.toLowerCase().includes(search.toLowerCase()))
  );
  const incomingRequests = friendships.filter((f) => f.addressee_id === user.id && f.status === 'pending');
  const myFriends = others.filter((p) => relationWith(p.id)?.status === 'accepted');
  const myRooms = rooms.filter((r) => {
    if (r.room_type === 'dm' && r.dm_key && !r.dm_key.includes(user.id)) return false;
    const t = roomDisplayTitle(r);
    return !search.trim() || t.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="app">
      <div className="topbar">
        <div className="ring">
          <div className="avatar sm">
            {myAvatar ? <img src={myAvatar} alt={myName} /> : initials(myName)}
          </div>
        </div>
        <div className="topbar-info">
          <h1>RBR Chat</h1>
          <small>
            <span className="dot" />
            {myName} • অনলাইন: {onlineIds.length || 1}
          </small>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Sync"
          onClick={() => refreshDirectory(user)}
        >
          <RefreshCw size={17} />
        </button>
      </div>

      {tab !== 'settings' && (
        <div className="search-wrap">
          <input
            placeholder="বন্ধু, ইউজারনেম বা চ্যাট খুঁজুন..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      <div className="scroll">
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {tab === 'chats' && (
              <>
                <form className="panel row-inline" onSubmit={createGroup}>
                  <input
                    className="field"
                    placeholder="নতুন গ্রুপের নাম..."
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                  />
                  <button className="btn sm" type="submit">
                    + Group
                  </button>
                </form>

                {myFriends.length > 0 && (
                  <>
                    <div className="section-title">Friends ({myFriends.length})</div>
                    {myFriends.map((f) => (
                      <div key={f.id} className="list-item" onClick={() => openDirectChat(f)}>
                        <div className="ring">
                          <div className="avatar sm">
                            {f.avatar_url ? <img src={f.avatar_url} alt={f.display_name} /> : initials(f.display_name)}
                          </div>
                        </div>
                        <div className="item-main">
                          <div className="item-title">{f.display_name}</div>
                          <div className="item-sub">
                            @{f.username} • {onlineIds.includes(f.id) ? 'Online' : 'Offline'}
                          </div>
                        </div>
                        <button className="btn sm" type="button">
                          Chat
                        </button>
                      </div>
                    ))}
                  </>
                )}

                <div className="section-title">Recent Chats ও Groups</div>
                {myRooms.length === 0 && (
                  <div className="panel" style={{ textAlign: 'center' }}>
                    <div className="item-sub">People ট্যাব থেকে কাউকে Add করে চ্যাট শুরু করুন।</div>
                  </div>
                )}
                {myRooms.map((r) => {
                  const title = roomDisplayTitle(r);
                  const other = roomOtherProfile(r);
                  return (
                    <div key={r.id} className="list-item" onClick={() => setActiveRoom(r)}>
                      <div className="avatar sm">
                        {other?.avatar_url ? <img src={other.avatar_url} alt={title} /> : initials(title)}
                      </div>
                      <div className="item-main">
                        <div className="item-title">{title}</div>
                        <div className="item-sub">{r.room_type === 'dm' ? 'Direct Inbox' : 'Group Room'}</div>
                      </div>
                      <span className="btn soft sm">{r.room_type.toUpperCase()}</span>
                    </div>
                  );
                })}
              </>
            )}

            {tab === 'people' && (
              <>
                {incomingRequests.length > 0 && (
                  <>
                    <div className="section-title">Friend Requests ({incomingRequests.length})</div>
                    {incomingRequests.map((req) => {
                      const sender = profiles.find((p) => p.id === req.requester_id);
                      if (!sender) return null;
                      return (
                        <div key={req.id} className="list-item">
                          <div className="avatar sm">
                            {sender.avatar_url ? <img src={sender.avatar_url} alt={sender.display_name} /> : initials(sender.display_name)}
                          </div>
                          <div className="item-main">
                            <div className="item-title">{sender.display_name}</div>
                            <div className="item-sub">@{sender.username}</div>
                          </div>
                          <button type="button" className="btn sm" onClick={() => acceptFriend(req.id)}>
                            Accept
                          </button>
                          <button type="button" className="btn danger sm" onClick={() => removeFriend(req.id)}>
                            Delete
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}

                <div className="section-title">সব ইউজার ({others.length})</div>
                {others.length === 0 && (
                  <div className="panel" style={{ textAlign: 'center' }}>
                    <div className="item-sub">দ্বিতীয় অ্যাকাউন্ট সাইন আপ করলেই এখানে দেখা যাবে।</div>
                  </div>
                )}
                {others.map((p) => {
                  const rel = relationWith(p.id);
                  const isOnline = onlineIds.includes(p.id);
                  return (
                    <div key={p.id} className="list-item">
                      <div className="ring">
                        <div className="avatar sm">
                          {p.avatar_url ? <img src={p.avatar_url} alt={p.display_name} /> : initials(p.display_name)}
                        </div>
                      </div>
                      <div className="item-main">
                        <div className="item-title">{p.display_name}</div>
                        <div className="item-sub">
                          @{p.username} • {isOnline ? 'Online' : p.bio}
                        </div>
                      </div>
                      {!rel && (
                        <button type="button" className="btn sm row-inline" onClick={() => sendFriendRequest(p.id)}>
                          <UserPlus size={14} /> Add
                        </button>
                      )}
                      {rel?.status === 'pending' && rel.requester_id === user.id && (
                        <button type="button" className="btn soft sm" onClick={() => removeFriend(rel.id)}>
                          Sent
                        </button>
                      )}
                      {rel?.status === 'pending' && rel.addressee_id === user.id && (
                        <button type="button" className="btn sm row-inline" onClick={() => acceptFriend(rel.id)}>
                          <UserCheck size={14} /> Accept
                        </button>
                      )}
                      {rel?.status === 'accepted' && (
                        <button type="button" className="btn sm" onClick={() => openDirectChat(p)}>
                          Chat
                        </button>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            {tab === 'stories' && (
              <>
                <form className="panel row-inline" onSubmit={postStory}>
                  <input
                    className="field"
                    placeholder="24 ঘণ্টার স্ট্যাটাস লিখুন..."
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                  />
                  <button className="btn sm" type="submit">
                    Post
                  </button>
                </form>
                {stories.length === 0 && (
                  <div className="panel" style={{ textAlign: 'center' }}>
                    <div className="item-sub">এখনো কোনো স্টোরি নেই।</div>
                  </div>
                )}
                {stories.map((s) => (
                  <div key={s.id} className="list-item">
                    <div className="ring">
                      <div className="avatar sm">{initials(s.author_name)}</div>
                    </div>
                    <div className="item-main">
                      <div className="item-title">{s.author_name}</div>
                      <div className="item-sub">{s.caption}</div>
                    </div>
                  </div>
                ))}
              </>
            )}

            {tab === 'settings' && (
              <SettingsView
                user={user}
                displayName={myName}
                username={myUsername}
                bio={myBio}
                avatarUrl={myAvatar}
                pinCode={pinCode}
                onPinChange={(nextPin) => setPinCode(nextPin)}
                onSaved={() => refreshDirectory(user)}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="dock-wrap">
        <nav className="nav">
          <button type="button" className={tab === 'chats' ? 'active' : ''} onClick={() => setTab('chats')}>
            <MessageCircle size={19} />
            <span>Chats</span>
          </button>
          <button type="button" className={tab === 'people' ? 'active' : ''} onClick={() => setTab('people')}>
            <Users size={19} />
            <span>People{incomingRequests.length > 0 ? ` (${incomingRequests.length})` : ''}</span>
          </button>
          <button type="button" className={tab === 'stories' ? 'active' : ''} onClick={() => setTab('stories')}>
            <Sparkles size={19} />
            <span>Stories</span>
          </button>
          <button type="button" className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
            <Settings size={19} />
            <span>Settings</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

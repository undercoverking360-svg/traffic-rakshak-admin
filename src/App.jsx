import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck, Video, BookOpen, Bell, Map, Shield, MessageSquare, Trash2,
  Plus, RefreshCw, LogOut, Copy, Check, AlertTriangle, Sparkles, Lock, Upload, Link2, Image as ImageIcon
} from 'lucide-react';
import { supabase } from './supabase.js';
import { requestDriveToken, uploadFileToDrive } from './googleDrive.js';
import OtaUpdateBanner, { CURRENT_VERSION_NAME } from './OtaUpdateBanner.jsx';

export default function App() {
  const [session, setSession] = useState(null);
  const [role, setRole] = useState('checking'); // 'checking' | 'admin' | 'user'
  const [email, setEmail] = useState('admin@traffic.in');
  const [password, setPassword] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState('videos');
  const [toast, setToast] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [uploadingKey, setUploadingKey] = useState('');
  const [quickLink, setQuickLink] = useState('');
  const [copiedQuick, setCopiedQuick] = useState(false);
  const [otaTrigger, setOtaTrigger] = useState(0);

  // Google Drive Direct Upload State (15 GB Free)
  const [driveClientId, setDriveClientId] = useState(
    () => localStorage.getItem('tr_gdrive_client_id') || import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
  );
  const [driveToken, setDriveToken] = useState(() => sessionStorage.getItem('tr_gdrive_token') || '');
  const [storageProvider, setStorageProvider] = useState('drive'); // 'drive' | 'supabase'
  const [showDriveConfig, setShowDriveConfig] = useState(false);

  // Live Supabase tables
  const [videos, setVideos] = useState([]);
  const [pdfs, setPdfs] = useState([]);
  const [notices, setNotices] = useState([]);
  const [symbols, setSymbols] = useState([]);
  const [maps, setMaps] = useState([]);
  const [posts, setPosts] = useState([]);
  const [chats, setChats] = useState([]);

  // Forms
  const [vidForm, setVidForm] = useState({ title: '', category: 'Latest Updates', duration: '05:00', author: 'Traffic Rakshak', video_url: '', thumbnail_url: '', description: '', is_3d: true, is_featured: true });
  const [pdfForm, setPdfForm] = useState({ title: '', subtitle: '', category: 'Official Guide', author: 'Traffic Rakshak', pdf_url: '', cover_color: 'from-zinc-800 to-black', chapter_title: '', chapter_content: '' });
  const [notForm, setNotForm] = useState({ notice_type: 'case-study', state: 'All India', location: '', severity: 'High', title: '', summary: '', safety_lesson: '', animation_type: 'fog-collision', image_url: '', video_url: '' });
  const [symForm, setSymForm] = useState({ code: '', category: 'Mandatory', name_en: '', name_hi: '', image_url: '', rule_description: '' });
  const [mapForm, setMapForm] = useState({ state_code: '', state_name: '', pack_size_mb: 30, map_pack_url: '', highways: '', cities: '' });

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const handleConnectDrive = async () => {
    try {
      localStorage.setItem('tr_gdrive_client_id', driveClientId.trim());
      const token = await requestDriveToken(driveClientId);
      setDriveToken(token);
      sessionStorage.setItem('tr_gdrive_token', token);
      setStorageProvider('drive');
      setShowDriveConfig(false);
      notify('Google Drive Connected (15 GB Direct Upload Ready)! ✅');
    } catch (err) {
      notify(`Drive Connect: ${err?.message || 'Check Google Client ID'}`);
    }
  };

  const uploadToStorage = async (file, folder, key, onUrl) => {
    if (!file) return;
    setUploadingKey(key);
    try {
      // Prefer Google Drive when selected and connected (or prompt if Drive selected without token)
      if (storageProvider === 'drive') {
        if (!driveToken) {
          setShowDriveConfig(true);
          notify('Pehle apna Google Client ID se Google Drive Connect karein!');
          return;
        }
        const kind = folder.includes('thumb') || folder.includes('sym') || file.type.startsWith('image/') ? 'image' : 'file';
        const res = await uploadFileToDrive(file, driveToken, kind);
        onUrl?.(res.url);
        setQuickLink(res.url);
        notify('Uploaded to Google Drive! Public link auto-filled ✅');
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${folder}/${Date.now()}-${safeName}`;
      const { error } = await supabase.storage
        .from('traffic-media')
        .upload(filePath, file, { upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from('traffic-media').getPublicUrl(filePath);
      const url = data?.publicUrl;
      if (url) {
        onUrl?.(url);
        setQuickLink(url);
        notify('Uploaded to Supabase Storage! Public link auto-filled ✅');
      }
    } catch (err) {
      if (String(err?.message).includes('401')) {
        setDriveToken('');
        sessionStorage.removeItem('tr_gdrive_token');
        notify('Google Drive token expired — tap Connect Google Drive again.');
      } else {
        notify(`Upload error: ${err?.message || 'Upload failed'}`);
      }
    } finally {
      setUploadingKey('');
    }
  };

  const checkAdminRole = useCallback(async (user) => {
    if (!user) {
      setRole('user');
      return;
    }
    setRole('checking');
    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    if (error || !data) {
      setRole('user');
    } else {
      setRole(data.role === 'admin' ? 'admin' : 'user');
    }
  }, []);

  const loadAllTables = useCallback(async () => {
    setLoadingData(true);
    const [v, p, n, s, m, cp, ch] = await Promise.all([
      supabase.from('videos').select('*').order('created_at', { ascending: false }),
      supabase.from('pdf_books').select('*').order('created_at', { ascending: false }),
      supabase.from('notices').select('*').order('published_date', { ascending: false }),
      supabase.from('traffic_symbols').select('*').order('created_at', { ascending: false }),
      supabase.from('offline_maps').select('*').order('state_name', { ascending: true }),
      supabase.from('community_posts').select('*').order('created_at', { ascending: false }),
      supabase.from('chat_messages').select('*').order('created_at', { ascending: false }),
    ]);
    if (v.data) setVideos(v.data);
    if (p.data) setPdfs(p.data);
    if (n.data) setNotices(n.data);
    if (s.data) setSymbols(s.data);
    if (m.data) setMaps(m.data);
    if (cp.data) setPosts(cp.data);
    if (ch.data) setChats(ch.data);
    setLoadingData(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) checkAdminRole(data.session.user);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_ev, sess) => {
      setSession(sess);
      if (sess?.user) checkAdminRole(sess.user);
      else setRole('user');
    });
    return () => sub.subscription.unsubscribe();
  }, [checkAdminRole]);

  useEffect(() => {
    if (session && role === 'admin') {
      loadAllTables();
    }
  }, [session, role, loadAllTables]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthErr('');
    setAuthBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) {
        // If first-time admin@traffic.in / Admin@123 isn't created in Supabase Auth yet, provision silently
        if (cleanEmail === 'admin@traffic.in' && password === 'Admin@123' && error.message?.toLowerCase().includes('invalid login')) {
          const { error: signUpErr } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: { data: { full_name: 'Traffic Rakshak Admin' } },
          });
          if (signUpErr) throw signUpErr;
          notify('Admin account initialized! Confirm email & grant admin role in Supabase SQL.');
          return;
        }
        throw error;
      }
      notify('Signed in via Supabase Auth!');
    } catch (err) {
      setAuthErr(err?.message || 'Invalid credentials');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  // LOGIN SCREEN
  if (!session) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 p-6 sm:p-8 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <img src="./icon.svg" alt="Admin Logo" className="w-16 h-16 mx-auto rounded-2xl border border-zinc-700" />
            <h1 className="text-2xl font-black tracking-tight">Traffic Rakshak Admin</h1>
            <p className="text-xs text-zinc-400">Authorized Admin Login Only</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-zinc-400">Admin User ID</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@traffic.in"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm outline-none focus:ring-2 focus:ring-white"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-400">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm outline-none focus:ring-2 focus:ring-white"
              />
            </div>
            {authErr && <p className="text-xs font-semibold text-red-400">{authErr}</p>}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-3 rounded-xl bg-white text-black font-black text-sm hover:bg-zinc-200 transition flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              {authBusy ? 'Signing In...' : 'Admin Login'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ROLE CHECK GATE
  if (role !== 'admin') {
    const promoteSql = `update public.profiles set role = 'admin' where email = '${session.user.email}';`;
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-3xl bg-zinc-950 border border-zinc-800 p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-extrabold text-lg">
                {role === 'checking' ? 'Verifying Admin Role...' : 'Admin Role Promotion Required'}
              </h2>
              <p className="text-xs text-zinc-400">Signed in as {session.user.email}</p>
            </div>
          </div>

          {role !== 'checking' && (
            <>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Security ke liye Supabase mein naye users default <code className="px-1.5 py-0.5 bg-zinc-800 rounded">user</code> role par bante hain. Apne Supabase SQL Editor mein ye ek line run karo taaki ye account live database manage kar sake:
              </p>
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 font-mono text-xs text-emerald-400 break-all">
                {promoteSql}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(promoteSql);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {copiedSql ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copiedSql ? 'Copied SQL' : 'Copy SQL'}
                </button>
                <button
                  onClick={() => checkAdminRole(session.user)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-white text-black text-xs font-black flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" /> Re-Check Role
                </button>
                <button
                  onClick={handleLogout}
                  className="py-2.5 px-4 rounded-xl bg-red-950/60 text-red-400 text-xs font-bold"
                >
                  Logout
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // AUTHENTICATED ADMIN DASHBOARD
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-black/95 backdrop-blur border-b border-zinc-800 px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="./icon.svg" alt="Admin" className="w-9 h-9 rounded-xl border border-zinc-700 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-black text-sm sm:text-base truncate">Traffic Rakshak Admin</h1>
            <p className="text-[10px] text-emerald-400 font-semibold truncate">● Live Supabase Connected ({session.user.email})</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setOtaTrigger((n) => n + 1)}
            className="px-2.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-[11px] font-bold text-emerald-400"
            title="Check App Update"
          >
            v{CURRENT_VERSION_NAME}
          </button>
          <button
            onClick={loadAllTables}
            className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800"
            title="Refresh Live Data"
          >
            <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-red-950/60 text-red-400 text-xs font-bold"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </header>

      {/* Stats Strip */}
      <div className="max-w-6xl w-full mx-auto px-4 pt-4 grid grid-cols-3 sm:grid-cols-6 gap-2">
        {[
          { label: 'Videos', count: videos.length },
          { label: 'PDFs', count: pdfs.length },
          { label: 'Notices', count: notices.length },
          { label: 'Symbols', count: symbols.length },
          { label: 'Maps', count: maps.length },
          { label: 'Posts', count: posts.length },
        ].map((st) => (
          <div key={st.label} className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-center">
            <p className="text-lg font-black text-white">{st.count}</p>
            <p className="text-[10px] font-semibold text-zinc-400 uppercase">{st.label}</p>
          </div>
        ))}
      </div>

      {/* Quick Upload -> Copy Link Bar + Google Drive Connect */}
      <div className="max-w-6xl w-full mx-auto px-4 pt-3 space-y-2.5">
        <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${
                storageProvider === 'drive'
                  ? driveToken ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
              }`}>
                {storageProvider === 'drive'
                  ? driveToken ? '● Google Drive Connected (15 GB Free)' : '○ Google Drive (Not Connected)'
                  : '● Supabase Storage (1 GB)'}
              </span>
              <select
                value={storageProvider}
                onChange={(e) => setStorageProvider(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-black border border-zinc-700 text-[11px] font-bold"
              >
                <option value="drive">Google Drive (15 GB)</option>
                <option value="supabase">Supabase Bucket (1 GB)</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDriveConfig((s) => !s)}
                className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-black hover:bg-zinc-200"
              >
                {driveToken ? 'Drive Settings' : 'Connect Google Drive'}
              </button>
            </div>
          </div>

          {showDriveConfig && (
            <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2.5">
              <p className="text-[11px] text-zinc-400">
                Google Cloud Console → OAuth 2.0 Web Client ID daalein (Authorized JS Origin: <code className="text-zinc-200">{window.location.origin}</code>, Scope: <code className="text-zinc-200">drive.file</code>).
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  placeholder="xxxxxx.apps.googleusercontent.com"
                  value={driveClientId}
                  onChange={(e) => setDriveClientId(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl text-xs bg-zinc-900 border border-zinc-700 text-white"
                />
                <button
                  type="button"
                  onClick={handleConnectDrive}
                  className="px-4 py-2 rounded-xl bg-emerald-500 text-black text-xs font-black"
                >
                  Authorize Drive
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 border-t border-zinc-800">
                <input
                  type="text"
                  placeholder="Optional: Paste OAuth Access Token directly (for Android WebView)"
                  value={driveToken}
                  onChange={(e) => {
                    setDriveToken(e.target.value);
                    sessionStorage.setItem('tr_gdrive_token', e.target.value);
                  }}
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl text-[11px] bg-zinc-900 border border-zinc-700 text-zinc-300"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-zinc-800">
            <div className="flex items-center gap-2 min-w-0">
              <Link2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Direct File Upload → Public Link Generator</p>
                <p className="text-[10px] text-zinc-400 truncate">
                  {quickLink || 'Upload Video / Image / PDF / Map file & copy link instantly'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <label className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black cursor-pointer flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                {uploadingKey === 'quick' ? 'Uploading...' : 'Upload Any File'}
                <input
                  type="file"
                  accept="video/*,image/*,.pdf"
                  onChange={(e) => uploadToStorage(e.target.files?.[0], 'uploads', 'quick')}
                  className="hidden"
                />
              </label>
              {quickLink && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(quickLink);
                    setCopiedQuick(true);
                    setTimeout(() => setCopiedQuick(false), 1800);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-black flex items-center gap-1"
                >
                  {copiedQuick ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedQuick ? 'Copied' : 'Copy Link'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-6xl w-full mx-auto px-4 pt-4">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2">
          {[
            { id: 'videos', label: 'Videos', icon: Video },
            { id: 'pdfs', label: 'PDF Books', icon: BookOpen },
            { id: 'notices', label: 'Notice Board', icon: Bell },
            { id: 'symbols', label: 'Symbols', icon: Shield },
            { id: 'maps', label: 'Offline Maps', icon: Map },
            { id: 'moderation', label: 'Moderation', icon: MessageSquare },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                  tab === t.id ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      <main className="max-w-6xl w-full mx-auto px-4 py-4 flex-1 space-y-5">
        {tab === 'videos' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const { data, error } = await supabase.from('videos').insert(vidForm).select().single();
                if (error) return notify(`Error: ${error.message}`);
                setVideos((prev) => [data, ...prev]);
                setVidForm({ title: '', category: 'Latest Updates', duration: '05:00', author: 'Traffic Rakshak', video_url: '', thumbnail_url: '', description: '', is_3d: true, is_featured: true });
                notify('Video published LIVE to all users! ✅');
              }}
              className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
            >
              <h2 className="font-bold text-sm flex items-center gap-1.5"><Plus className="w-4 h-4" /> Publish Live Video (Cloudinary / GitHub / YouTube)</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Video Title" value={vidForm.title} onChange={(e) => setVidForm({ ...vidForm, title: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <select value={vidForm.category} onChange={(e) => setVidForm({ ...vidForm, category: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800">
                  <option>Latest Updates</option>
                  <option>Safety Drills</option>
                  <option>Weather & Night</option>
                  <option>Emergency</option>
                  <option>Rules & Law</option>
                </select>
                <div className="flex gap-2">
                  <input required placeholder="Video URL (.mp4 / GitHub / Cloudinary / YT)" value={vidForm.video_url} onChange={(e) => setVidForm({ ...vidForm, video_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                  <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> {uploadingKey === 'vid' ? '...' : 'Upload'}
                    <input type="file" accept="video/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'videos', 'vid', (url) => setVidForm((f) => ({ ...f, video_url: url })))} className="hidden" />
                  </label>
                </div>
                <div className="flex gap-2">
                  <input placeholder="Thumbnail Image URL (GitHub / Cloudinary)" value={vidForm.thumbnail_url} onChange={(e) => setVidForm({ ...vidForm, thumbnail_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                  <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                    <ImageIcon className="w-3.5 h-3.5" /> {uploadingKey === 'thumb' ? '...' : 'Image'}
                    <input type="file" accept="image/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'thumbnails', 'thumb', (url) => setVidForm((f) => ({ ...f, thumbnail_url: url })))} className="hidden" />
                  </label>
                </div>
              </div>
              <textarea rows={2} placeholder="Description" value={vidForm.description} onChange={(e) => setVidForm({ ...vidForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold flex items-center gap-2">
                  <input type="checkbox" checked={vidForm.is_3d} onChange={(e) => setVidForm({ ...vidForm, is_3d: e.target.checked })} />
                  <Sparkles className="w-3.5 h-3.5" /> 3D Animated
                </label>
                <button type="submit" className="px-4 py-2 rounded-xl bg-white text-black text-xs font-black">Publish Live</button>
              </div>
            </form>
            <div className="space-y-2">
              {videos.map((v) => (
                <div key={v.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{v.title}</p>
                    <p className="text-zinc-400 truncate">{v.category} • {v.video_url}</p>
                  </div>
                  <button
                    onClick={async () => {
                      const { error } = await supabase.from('videos').delete().eq('id', v.id);
                      if (error) return notify(error.message);
                      setVideos((prev) => prev.filter((x) => x.id !== v.id));
                      notify('Video deleted from cloud.');
                    }}
                    className="p-2 text-red-400 hover:bg-red-950/50 rounded-xl shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'pdfs' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const payload = {
                  title: pdfForm.title,
                  subtitle: pdfForm.subtitle,
                  category: pdfForm.category,
                  author: pdfForm.author,
                  cover_color: pdfForm.cover_color,
                  pdf_url: pdfForm.pdf_url || null,
                  description: pdfForm.chapter_content,
                  pages: [{
                    chapter: 'Chapter 1',
                    title: pdfForm.chapter_title || pdfForm.title,
                    hindi: '',
                    content: pdfForm.chapter_content,
                    tip: 'Published via Traffic Rakshak Admin App.',
                  }],
                };
                const { data, error } = await supabase.from('pdf_books').insert(payload).select().single();
                if (error) return notify(`Error: ${error.message}`);
                setPdfs((prev) => [data, ...prev]);
                setPdfForm({ title: '', subtitle: '', category: 'Official Guide', author: 'Traffic Rakshak', pdf_url: '', cover_color: 'from-zinc-800 to-black', chapter_title: '', chapter_content: '' });
                notify('PDF Book published LIVE! ✅');
              }}
              className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
            >
              <h2 className="font-bold text-sm">Publish Live PDF Book</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Book Title" value={pdfForm.title} onChange={(e) => setPdfForm({ ...pdfForm, title: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <div className="flex gap-2">
                  <input placeholder="PDF Raw URL (GitHub / Cloudinary)" value={pdfForm.pdf_url} onChange={(e) => setPdfForm({ ...pdfForm, pdf_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                  <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> {uploadingKey === 'pdf' ? '...' : 'PDF'}
                    <input type="file" accept="application/pdf,.pdf" onChange={(e) => uploadToStorage(e.target.files?.[0], 'pdfs', 'pdf', (url) => setPdfForm((f) => ({ ...f, pdf_url: url })))} className="hidden" />
                  </label>
                </div>
                <input placeholder="Subtitle" value={pdfForm.subtitle} onChange={(e) => setPdfForm({ ...pdfForm, subtitle: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <input placeholder="Chapter 1 Heading" value={pdfForm.chapter_title} onChange={(e) => setPdfForm({ ...pdfForm, chapter_title: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              </div>
              <textarea required rows={3} placeholder="Book page text / summary..." value={pdfForm.chapter_content} onChange={(e) => setPdfForm({ ...pdfForm, chapter_content: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-white text-black text-xs font-black">Publish PDF Live</button>
            </form>
            <div className="space-y-2">
              {pdfs.map((b) => (
                <div key={b.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-bold text-sm">{b.title}</p>
                    <p className="text-zinc-400">{b.category} • {b.pdf_url || 'Book Mode Pages'}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('pdf_books').delete().eq('id', b.id);
                      setPdfs((prev) => prev.filter((x) => x.id !== b.id));
                      notify('PDF deleted.');
                    }}
                    className="p-2 text-red-400 hover:bg-red-950/50 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'notices' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const { data, error } = await supabase.from('notices').insert(notForm).select().single();
                if (error) return notify(`Error: ${error.message}`);
                setNotices((prev) => [data, ...prev]);
                setNotForm({ notice_type: 'case-study', state: 'All India', location: '', severity: 'High', title: '', summary: '', safety_lesson: '', animation_type: 'fog-collision', image_url: '', video_url: '' });
                notify('Notice published LIVE! ✅');
              }}
              className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
            >
              <h2 className="font-bold text-sm">Publish Notice / Accident Case Study (Image + Video Upload)</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Title" value={notForm.title} onChange={(e) => setNotForm({ ...notForm, title: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <input placeholder="State (e.g. Uttar Pradesh)" value={notForm.state} onChange={(e) => setNotForm({ ...notForm, state: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <select value={notForm.severity} onChange={(e) => setNotForm({ ...notForm, severity: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800">
                  <option>Info</option>
                  <option>Medium</option>
                  <option>High</option>
                  <option>Critical</option>
                </select>
                <select value={notForm.animation_type} onChange={(e) => setNotForm({ ...notForm, animation_type: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800">
                  <option value="fog-collision">Fog Collision</option>
                  <option value="ghat-brake">Ghat Descent</option>
                  <option value="intersection-t">Red Light Intersection</option>
                  <option value="helmet-shield">Helmet Safety</option>
                </select>
                <div className="flex gap-2">
                  <input placeholder="Notice Image URL (GitHub / Cloudinary)" value={notForm.image_url} onChange={(e) => setNotForm({ ...notForm, image_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                  <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                    <ImageIcon className="w-3.5 h-3.5" /> {uploadingKey === 'notImg' ? '...' : 'Image'}
                    <input type="file" accept="image/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'notices', 'notImg', (url) => setNotForm((f) => ({ ...f, image_url: url })))} className="hidden" />
                  </label>
                </div>
                <div className="flex gap-2">
                  <input placeholder="Notice Video URL (.mp4 / GitHub / YT)" value={notForm.video_url} onChange={(e) => setNotForm({ ...notForm, video_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                  <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                    <Video className="w-3.5 h-3.5" /> {uploadingKey === 'notVid' ? '...' : 'Video'}
                    <input type="file" accept="video/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'notices', 'notVid', (url) => setNotForm((f) => ({ ...f, video_url: url })))} className="hidden" />
                  </label>
                </div>
              </div>
              <textarea required rows={2} placeholder="Case study summary..." value={notForm.summary} onChange={(e) => setNotForm({ ...notForm, summary: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <input placeholder="Safety Lesson" value={notForm.safety_lesson} onChange={(e) => setNotForm({ ...notForm, safety_lesson: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-white text-black text-xs font-black">Publish Notice Live</button>
            </form>
            <div className="space-y-2">
              {notices.map((n) => (
                <div key={n.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-bold text-sm">{n.title}</p>
                    <p className="text-zinc-400">{n.severity} • {n.state}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('notices').delete().eq('id', n.id);
                      setNotices((prev) => prev.filter((x) => x.id !== n.id));
                      notify('Notice deleted.');
                    }}
                    className="p-2 text-red-400 hover:bg-red-950/50 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'symbols' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const { data, error } = await supabase.from('traffic_symbols').insert(symForm).select().single();
                if (error) return notify(`Error: ${error.message}`);
                setSymbols((prev) => [data, ...prev]);
                setSymForm({ code: '', category: 'Mandatory', name_en: '', name_hi: '', image_url: '', rule_description: '' });
                notify('Symbol published LIVE! ✅');
              }}
              className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
            >
              <h2 className="font-bold text-sm">Add Yatayat Symbol</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Code (e.g. NO_LEFT)" value={symForm.code} onChange={(e) => setSymForm({ ...symForm, code: e.target.value.toUpperCase() })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <select value={symForm.category} onChange={(e) => setSymForm({ ...symForm, category: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800">
                  <option>Mandatory</option>
                  <option>Cautionary</option>
                  <option>Informatory</option>
                </select>
                <input required placeholder="English Name" value={symForm.name_en} onChange={(e) => setSymForm({ ...symForm, name_en: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <input required placeholder="Hindi Name (हिंदी)" value={symForm.name_hi} onChange={(e) => setSymForm({ ...symForm, name_hi: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              </div>
              <div className="flex gap-2">
                <input placeholder="Custom Image URL (optional)" value={symForm.image_url} onChange={(e) => setSymForm({ ...symForm, image_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                  <ImageIcon className="w-3.5 h-3.5" /> {uploadingKey === 'sym' ? '...' : 'Image'}
                  <input type="file" accept="image/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'symbols', 'sym', (url) => setSymForm((f) => ({ ...f, image_url: url })))} className="hidden" />
                </label>
              </div>
              <textarea required rows={2} placeholder="Rule explanation..." value={symForm.rule_description} onChange={(e) => setSymForm({ ...symForm, rule_description: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-white text-black text-xs font-black">Add Symbol Live</button>
            </form>
            <div className="space-y-2">
              {symbols.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-bold text-sm">{s.name_en} ({s.name_hi})</p>
                    <p className="text-zinc-400">{s.code} • {s.category}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('traffic_symbols').delete().eq('id', s.id);
                      setSymbols((prev) => prev.filter((x) => x.id !== s.id));
                    }}
                    className="p-2 text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'maps' && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const payload = {
                  state_code: mapForm.state_code.toUpperCase().slice(0, 2),
                  state_name: mapForm.state_name,
                  pack_size_mb: Number(mapForm.pack_size_mb) || 25,
                  map_pack_url: mapForm.map_pack_url || null,
                  highways: mapForm.highways.split(',').map((x) => x.trim()).filter(Boolean),
                  cities: mapForm.cities.split(',').map((x) => x.trim()).filter(Boolean),
                };
                const { data, error } = await supabase.from('offline_maps').insert(payload).select().single();
                if (error) return notify(`Error: ${error.message}`);
                setMaps((prev) => [...prev, data]);
                setMapForm({ state_code: '', state_name: '', pack_size_mb: 30, map_pack_url: '', highways: '', cities: '' });
                notify('Offline State Map published LIVE! ✅');
              }}
              className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
            >
              <h2 className="font-bold text-sm">Publish Offline State Map Pack</h2>
              <div className="grid sm:grid-cols-3 gap-3">
                <input required placeholder="Code (e.g. KL)" value={mapForm.state_code} onChange={(e) => setMapForm({ ...mapForm, state_code: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <input required placeholder="State Name" value={mapForm.state_name} onChange={(e) => setMapForm({ ...mapForm, state_name: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <input type="number" placeholder="Size (MB)" value={mapForm.pack_size_mb} onChange={(e) => setMapForm({ ...mapForm, pack_size_mb: e.target.value })} className="px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              </div>
              <div className="flex gap-2">
                <input placeholder="Full State Map PDF / Map Image URL (GitHub Raw / Cloudinary)" value={mapForm.map_pack_url} onChange={(e) => setMapForm({ ...mapForm, map_pack_url: e.target.value })} className="flex-1 px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
                <label className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer flex items-center gap-1 shrink-0">
                  <Upload className="w-3.5 h-3.5" /> {uploadingKey === 'map' ? '...' : 'Map PDF'}
                  <input type="file" accept="application/pdf,.pdf,image/*" onChange={(e) => uploadToStorage(e.target.files?.[0], 'maps', 'map', (url) => setMapForm((f) => ({ ...f, map_pack_url: url })))} className="hidden" />
                </label>
              </div>
              <input placeholder="Highways (comma separated)" value={mapForm.highways} onChange={(e) => setMapForm({ ...mapForm, highways: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <input placeholder="Cities (comma separated)" value={mapForm.cities} onChange={(e) => setMapForm({ ...mapForm, cities: e.target.value })} className="w-full px-3 py-2 rounded-xl text-sm bg-black border border-zinc-800" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-white text-black text-xs font-black">Publish Map Pack Live</button>
            </form>
            <div className="space-y-2">
              {maps.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-bold text-sm">{m.state_name} ({m.state_code})</p>
                    <p className="text-zinc-400">{m.pack_size_mb} MB</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('offline_maps').delete().eq('id', m.id);
                      setMaps((prev) => prev.filter((x) => x.id !== m.id));
                    }}
                    className="p-2 text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'moderation' && (
          <div className="space-y-4">
            <h2 className="font-bold text-sm">Community Opinions ({posts.length})</h2>
            <div className="space-y-2">
              {posts.map((p) => (
                <div key={p.id} className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <p className="font-bold">{p.author_name} <span className="text-zinc-500">• {p.location}</span></p>
                    <p className="text-zinc-300 mt-1">{p.message}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('community_posts').delete().eq('id', p.id);
                      setPosts((prev) => prev.filter((x) => x.id !== p.id));
                      notify('Post deleted.');
                    }}
                    className="p-2 text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <h2 className="font-bold text-sm pt-3">Live Chat Messages ({chats.length})</h2>
            <div className="space-y-2">
              {chats.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs">
                  <div>
                    <span className="font-bold">{c.sender_name}: </span>
                    <span className="text-zinc-300">{c.message}</span>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from('chat_messages').delete().eq('id', c.id);
                      setChats((prev) => prev.filter((x) => x.id !== c.id));
                      notify('Chat message deleted.');
                    }}
                    className="p-2 text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-white text-black text-xs font-black shadow-2xl">
          {toast}
        </div>
      )}

      <OtaUpdateBanner
        repoSlug="undercoverking360-svg/traffic-rakshak-admin"
        appTitle="Traffic Rakshak Admin"
        manualTrigger={otaTrigger}
        onUpToDate={notify}
      />
    </div>
  );
}

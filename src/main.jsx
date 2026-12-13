import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive as ArchiveIcon, CalendarDays, ChevronRight, FileText, Files, LogOut, Menu, Settings, UserRound, X } from 'lucide-react';
import Archive from './Archive.jsx';
import PackageGenerator from './PackageGenerator.jsx';
import PackageTemplates from './PackageTemplates.jsx';
import './styles.css';
import './dashboard.css';

const roles = {
  tenaga_ahli: 'Tenaga Ahli',
  asisten_ta: 'Asisten TA',
};

const workspaceModules = {
  generator: { label: 'Paket Bulanan', icon: CalendarDays, description: 'Tinjau berkas untuk alur LS atau UP sebelum mengunduh paket.' },
  archive: { label: 'Arsip Dokumen', icon: ArchiveIcon, description: 'Cari dan kelola nomor, lampiran, dan status dokumen menurut bulan.' },
  contract: { label: 'Data Kontrak', icon: FileText, description: 'Simpan data yang dipakai kembali dan kelola salinan pindai SPK serta KAK.' },
  templates: { label: 'Template Berkas', icon: Files, description: 'Atur berkas aktif, judul, ukuran kertas, dan teks pembuka per alur.' },
  account: { label: 'Pengaturan Akun', icon: Settings, description: 'Kelola kode yang dipakai pada nomor dokumen terbitan sendiri.' },
};

const iconPaths = {
  brand: <><path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M8 12h8m-8 4h5" /></>,
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2" /></>,
};

function Icon({ name, size = 20 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {iconPaths[name]}
    </svg>
  );
}

function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="brand" size={23} /></span><span>Tasta</span></div>;
}

async function apiRequest(path, { method = 'GET', data, signal, accountId } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accountId ? { 'X-Tasta-Account': accountId } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Koneksi ke Tasta terputus. Coba lagi.');
  }

  if (response.status === 204) return;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.user) {
    const error = new Error(result?.error || 'Permintaan belum bisa diproses. Coba lagi.');
    error.status = response.status;
    throw error;
  }
  return result.user;
}

function ArchiveIllustration() {
  return (
    <div className="archive-art" aria-hidden="true">
      <div className="archive-art-grid" />
      <div className="art-tab art-tab-back" />
      <div className="art-tab art-tab-front" />
      <div className="art-page">
        <div className="art-page-top" />
        <div className="art-page-row"><i /><span /></div>
        <div className="art-page-row"><i /><span /></div>
        <div className="art-page-row"><i /><span /></div>
      </div>
      <div className="art-folder"><div className="art-folder-line" /><div className="art-folder-line short" /></div>
    </div>
  );
}

function Auth({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';

  function changeMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onAuthenticated(await apiRequest(`/api/${mode}`, { method: 'POST', data: payload }), mode);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-layout">
      <aside className="auth-cover" aria-label="Tentang Tasta">
        <Brand />
        <div className="auth-cover-copy">
          <h2>Arsip penggajian bulanan</h2>
          <p>Ruang kerja pribadi untuk Tenaga Ahli dan Asisten TA.</p>
        </div>
        <ArchiveIllustration />
        <p className="cover-foot"><Icon name="lock" size={16} /> Setiap akun memiliki ruang kerja sendiri.</p>
      </aside>

      <main className="auth-main">
        <div className="auth-content">
          <div className="mode-buttons" role="group" aria-label="Akses akun">
            <button type="button" aria-pressed={!registering} disabled={busy} onClick={() => changeMode('login')}>Masuk</button>
            <button type="button" aria-pressed={registering} disabled={busy} onClick={() => changeMode('register')}>Daftar</button>
          </div>
          <h1>{registering ? 'Buat akun Tasta' : 'Masuk ke Tasta'}</h1>
          <p className="auth-description">{registering ? 'Buat akun pribadi untuk mulai menyiapkan arsip penggajian.' : 'Buka ruang kerja dengan akun pribadi Anda.'}</p>
          <form key={mode} className="field-stack" onSubmit={submit}>
            {registering && (
              <label className="field">Nama lengkap
                <input name="name" autoComplete="name" placeholder="Nama lengkap Anda" required />
              </label>
            )}
            <label className="field">Email
              <input name="email" type="email" autoComplete="username" placeholder="nama@contoh.id" spellCheck={false} required />
            </label>
            <label className="field">Kata sandi
              <input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required />
            </label>
            {registering && (
              <label className="field">Peran
                <select name="role" defaultValue="" required>
                  <option value="" disabled>Pilih peran</option>
                  {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            )}
            {error && <p className="feedback error" role="alert">{error}</p>}
            <button className="button button-primary auth-submit" type="submit" disabled={busy}>
              {busy ? 'Memproses…' : registering ? 'Buat akun' : 'Masuk'}<Icon name="arrow" size={18} />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

function Workspace({ user, onUserChange, onSignedOut, onboarding }) {
  const [view, setView] = useState(onboarding ? 'contract' : 'generator');
  const [archiveOpened, setArchiveOpened] = useState(false);
  const [templatesOpened, setTemplatesOpened] = useState(false);
  const [templateRevision, setTemplateRevision] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(onboarding);
  const [menuOpen, setMenuOpen] = useState(false);
  const heading = useRef(null);
  const menuToggle = useRef(null);
  const [numberCode, setNumberCode] = useState(user.numberCode);
  const [pending, setPending] = useState('');
  const [feedback, setFeedback] = useState(null);
  const activeModule = workspaceModules[view];

  function navigate(nextView) {
    if (nextView === 'archive') setArchiveOpened(true);
    if (nextView === 'templates') setTemplatesOpened(true);
    setView(nextView);
    setMenuOpen(false);
    window.requestAnimationFrame(() => heading.current?.focus());
  }

  const recoverSession = useCallback((error) => {
    if (error.status === 401) {
      onUserChange(null);
      return true;
    }
    if (error.status === 409 && error.message.startsWith('Akun aktif berubah.')) {
      apiRequest('/api/me').then(onUserChange, () => onUserChange(null));
      return true;
    }
    return false;
  }, [onUserChange]);

  function handleWorkspaceError(error) {
    const recovered = recoverSession(error);
    if (recovered && error.status === 401) return;
    setFeedback({ type: 'error', message: error.message });
  }

  async function saveCode(event) {
    event.preventDefault();
    if (pending || numberCode.trim() === user.numberCode) return;
    setPending('save');
    setFeedback(null);
    try {
      const updatedUser = await apiRequest('/api/me', {
        method: 'PATCH', data: { numberCode }, accountId: user.id,
      });
      setNumberCode(updatedUser.numberCode);
      onUserChange(updatedUser);
      setFeedback({ type: 'success', message: 'Kode berhasil disimpan.' });
    } catch (error) {
      handleWorkspaceError(error);
    } finally {
      setPending('');
    }
  }

  async function logout() {
    if (pending) return;
    setPending('logout');
    setFeedback(null);
    try {
      await apiRequest('/api/logout', { method: 'POST', data: {}, accountId: user.id });
      onSignedOut();
    } catch (error) {
      handleWorkspaceError(error);
    } finally {
      setPending('');
    }
  }

  return (
    <div className="dashboard">
      <a className="dashboard-skip" href="#workspace-title">Lewati ke isi</a>
      <aside className="dashboard-sidebar" onKeyDown={(event) => {
        if (event.key === 'Escape' && menuOpen) {
          setMenuOpen(false);
          menuToggle.current?.focus();
        }
      }}>
        <div className="dashboard-logo">
          <Brand />
          <button type="button" className="dashboard-menu-toggle" ref={menuToggle} aria-controls="workspace-modules" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            {menuOpen ? 'Tutup menu' : 'Menu'}
          </button>
        </div>
        <nav id="workspace-modules" className={`dashboard-navigation${menuOpen ? ' menu-open' : ''}`} aria-label="Modul ruang kerja">
          <ul>
            {Object.entries(workspaceModules).map(([key, module]) => (
              <li key={key}>
                <button type="button" aria-current={view === key ? 'page' : undefined} onClick={() => navigate(key)}>
                  <module.icon size={19} strokeWidth={1.8} aria-hidden="true" />
                  <span>{module.label}</span>
                  {view === key && <ChevronRight size={15} aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
      <div className="dashboard-body">
        <header className="dashboard-header">
          <div className="dashboard-topbar">
            <div className="dashboard-identity">
              <span className="dashboard-user-mark"><UserRound size={18} aria-hidden="true" /></span>
              <div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
            </div>
            <button type="button" className="button button-outline logout" disabled={Boolean(pending)} onClick={logout}>
              <LogOut size={17} aria-hidden="true" /> {pending === 'logout' ? 'Sedang keluar…' : 'Keluar'}
            </button>
          </div>
        </header>
        <main className="dashboard-content">
          <div className="dashboard-intro">
            <h1 id="workspace-title" tabIndex={-1} ref={heading}>{activeModule.label}</h1>
            <p>{activeModule.description}</p>
          </div>
          {feedback && (view === 'account' || feedback.type === 'error') && (
            <p className={`feedback dashboard-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>
          )}
          <div hidden={view !== 'generator' && view !== 'contract'}><PackageGenerator accountId={user.id} numberCode={user.numberCode} onSessionError={recoverSession} view={view} templateRevision={templateRevision} onboarding={showOnboarding} onOpenContract={() => navigate('contract')} onContinue={() => { setShowOnboarding(false); navigate('generator'); }} /></div>
          {archiveOpened && <div hidden={view !== 'archive'}><Archive accountId={user.id} onSessionError={recoverSession} /></div>}
          {templatesOpened && <div hidden={view !== 'templates'}><PackageTemplates accountId={user.id} onSessionError={recoverSession} onSaved={() => setTemplateRevision((value) => value + 1)} /></div>}
          {view === 'account' && <div className="dashboard-account">
            <section className="sheet profile-sheet" aria-labelledby="profile-title">
              <header className="sheet-header"><UserRound size={18} aria-hidden="true" /><h2 id="profile-title">Profil saya</h2></header>
              <dl className="profile-details">
                <div><dt>Nama</dt><dd>{user.name}</dd></div>
                <div><dt>Email</dt><dd>{user.email}</dd></div>
                <div><dt>Peran</dt><dd>{roles[user.role]}</dd></div>
              </dl>
              <form className="field-stack profile-form" onSubmit={saveCode}>
                <label className="field">Kode nomor dokumen
                  <input className="code-input" name="numberCode" value={numberCode} onChange={(event) => { setNumberCode(event.target.value); setFeedback(null); }} aria-describedby="code-hint" autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
                </label>
                <p className="field-hint" id="code-hint">Tasta memakai kode ini untuk menyusun nomor surat penyerahan dan kwitansi. Kode awalnya <code>TOP</code>.</p>
                <button className="button button-primary save" type="submit" disabled={Boolean(pending) || !numberCode.trim() || numberCode.trim() === user.numberCode}>
                  {pending === 'save' ? 'Menyimpan…' : 'Simpan kode'}
                </button>
              </form>
            </section>
          </div>}
        </main>
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [onboardingAccount, setOnboardingAccount] = useState(null);
  const [sessionStatus, setSessionStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const sessionCheck = useRef(null);
  const sessionEvents = useRef(null);

  useEffect(() => {
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('tasta-session') : null;
    sessionEvents.current = channel;
    async function loadSession() {
      sessionCheck.current?.abort();
      const controller = new AbortController();
      sessionCheck.current = controller;
      try {
        const currentUser = await apiRequest('/api/me', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setUser(currentUser);
        setSessionStatus('ready');
      } catch (error) {
        if (controller.signal.aborted) return;
        setUser(null);
        setSessionStatus(error.status === 401 ? 'ready' : 'error');
      }
    }
    channel?.addEventListener('message', loadSession);
    window.addEventListener('focus', loadSession);
    loadSession();
    return () => {
      sessionCheck.current?.abort();
      window.removeEventListener('focus', loadSession);
      channel?.close();
      sessionEvents.current = null;
    };
  }, [attempt]);

  function changeSession(currentUser) {
    sessionCheck.current?.abort();
    setUser(currentUser);
    setSessionStatus('ready');
    sessionEvents.current?.postMessage('changed');
  }

  if (sessionStatus !== 'ready') {
    return (
      <main className="session-screen">
        <Brand />
        {sessionStatus === 'loading' ? <p role="status">Memeriksa sesi…</p> : (
          <>
            <h1>Sesi belum bisa diperiksa</h1>
            <button type="button" className="button button-primary" onClick={() => { setSessionStatus('loading'); setAttempt((value) => value + 1); }}>Coba lagi</button>
          </>
        )}
      </main>
    );
  }

  return user ? <Workspace key={user.id} user={user} onUserChange={setUser} onboarding={onboardingAccount === user.id} onSignedOut={() => { setOnboardingAccount(null); changeSession(null); }} /> : <Auth onAuthenticated={(authenticatedUser, mode) => { setOnboardingAccount(mode === 'register' ? authenticatedUser.id : null); changeSession(authenticatedUser); }} />;
}

createRoot(document.getElementById('root')).render(<App />);

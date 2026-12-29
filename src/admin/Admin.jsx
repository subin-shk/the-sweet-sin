import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../styles/site.css';
import '../styles/admin.css';
import { api } from '../api.js';
import { applyTheme, pageSettings } from '../brand.js';
import { GetAppLink } from './GetApp.jsx';
import Orders from './Orders.jsx';
import Products from './Products.jsx';
import Settings from './Settings.jsx';
import Wordmark from '../Wordmark.jsx';

const TABS = [['orders', 'Orders'], ['menu', 'Menu items'], ['settings', 'Settings']];
const STAFF_TABS = [['orders', 'Orders']]; // the server enforces this too

export default function Admin() {
  const [user, setUser] = useState(undefined); // undefined = checking, null = signed out, or { role: 'owner' | 'staff', name }
  const [brand, setBrand] = useState({ name: 'The Sweet Sin', tagline: 'Patisserie' });
  useLayoutEffect(() => { const t = pageSettings(); applyTheme(t.shop_theme, t.shop_color); }, []);
  useEffect(() => {
    api('/api/admin/session').then((r) => setUser(r.authed ? r : null)).catch(() => setUser(null));
    api('/api/menu').then(({ settings: s }) => {
      setBrand({ name: s.shop_name || 'The Sweet Sin', tagline: s.shop_tagline ?? '' });
      applyTheme(s.shop_theme, s.shop_color);
    }).catch(() => {});
  }, []);
  useEffect(() => { document.title = `Admin — ${brand.name}`; }, [brand.name]);

  if (user === undefined) return null;
  return user
    ? <Dashboard user={user} onSignOut={() => setUser(null)} brand={brand} onBrand={setBrand} />
    : <Login onIn={setUser} brand={brand} />;
}

function Login({ onIn, brand }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try { onIn(await api('/api/admin/login', { method: 'POST', body: { password: pw } })); }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <main className="adm-login">
      <form onSubmit={submit} className="adm-login-card">
        <Wordmark as="p" name={brand.name} tagline={brand.tagline} />
        <h1>Bakery admin</h1>
        <div className="field">
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required />
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="adm-error" role="alert">{err}</p>
      </form>
    </main>
  );
}

const tabInAddress = () => location.hash.slice(1).split('/')[0]; // "#settings/words" is the Settings tab

function Dashboard({ user, onSignOut, brand, onBrand }) {
  const tabs = user.role === 'owner' ? TABS : STAFF_TABS;
  const [tab, setTab] = useState(() => (tabs.some(([k]) => k === tabInAddress()) ? tabInAddress() : 'orders'));
  const unsaved = useRef(false); // Settings has changes that aren't saved
  const openTab = (k) => {
    if (k !== tab && unsaved.current && !confirm('You have unsaved changes. Leave without saving them?')) return;
    setTab(k);
  };
  const [newCount, setNewCount] = useState(0);

  useEffect(() => { if (tabInAddress() !== tab) history.replaceState(null, '', `#${tab}`); }, [tab]);

  // Any 401 from a child means the session ran out: go back to the login screen.
  const guard = (fn) => async (...args) => {
    try { return await fn(...args); }
    catch (e) { if (e.status === 401) onSignOut(); throw e; }
  };

  async function signOut() {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    onSignOut();
  }

  return (
    <div className="adm">
      <header className="adm-top">
        <div className="adm-top-inner">
          <Wordmark as="a" href="/" title="View the shop" name={brand.name} tagline={user.role === 'owner' ? 'Admin' : user.name} />
          <nav className="adm-tabs" aria-label="Admin sections">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => openTab(k)}>
                {label}{k === 'orders' && newCount > 0 && <span className="adm-pill">{newCount}</span>}
              </button>
            ))}
          </nav>
          <div className="adm-top-actions">
            <GetAppLink className="on-wide" />
            <a href="/" target="_blank" rel="noopener" className="adm-link">View shop ↗</a>
            <button type="button" className="adm-link" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="adm-main">
        {tab === 'orders' && <GetAppLink className="on-phone" />}
        {tab === 'orders' && <Orders call={guard(api)} onNewCount={setNewCount} isOwner={user.role === 'owner'} />}
        {tab === 'menu' && <Products call={guard(api)} />}
        {tab === 'settings' && <Settings call={guard(api)} onBrand={onBrand} unsaved={unsaved} />}
      </main>
    </div>
  );
}

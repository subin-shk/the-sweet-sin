import { useEffect, useLayoutEffect, useState } from 'react';
import '../styles/site.css';
import '../styles/admin.css';
import { api } from '../api.js';
import { applyTheme, pageTheme } from '../brand.js';
import { GetAppLink } from './GetApp.jsx';
import Orders from './Orders.jsx';
import Products from './Products.jsx';
import Settings from './Settings.jsx';
import Wordmark from '../Wordmark.jsx';

const TABS = [['orders', 'Orders'], ['menu', 'Menu items'], ['settings', 'Settings']];
const STAFF_TABS = [['orders', 'Orders']]; // the server enforces this too

export default function Admin() {
  const [role, setRole] = useState(undefined); // undefined = checking, null = signed out, 'owner' or 'staff'
  const [brand, setBrand] = useState({ name: 'The Sweet Sin', tagline: 'Patisserie' });
  useLayoutEffect(() => { const t = pageTheme(); applyTheme(t.shop_theme, t.shop_color); }, []);
  useEffect(() => {
    api('/api/admin/session').then((r) => setRole(r.role)).catch(() => setRole(null));
    api('/api/menu').then(({ settings: s }) => {
      setBrand({ name: s.shop_name || 'The Sweet Sin', tagline: s.shop_tagline ?? '' });
      applyTheme(s.shop_theme, s.shop_color);
    }).catch(() => {});
  }, []);
  useEffect(() => { document.title = `Admin — ${brand.name}`; }, [brand.name]);

  if (role === undefined) return null;
  return role
    ? <Dashboard role={role} onSignOut={() => setRole(null)} brand={brand} onBrand={setBrand} />
    : <Login onIn={setRole} brand={brand} />;
}

function Login({ onIn, brand }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try { onIn((await api('/api/admin/login', { method: 'POST', body: { password: pw } })).role); }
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

function Dashboard({ role, onSignOut, brand, onBrand }) {
  const tabs = role === 'owner' ? TABS : STAFF_TABS;
  const [tab, setTab] = useState(() => (tabs.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'orders'));
  const [newCount, setNewCount] = useState(0);

  useEffect(() => { history.replaceState(null, '', `#${tab}`); }, [tab]);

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
          <Wordmark as="a" href="/" title="View the shop" name={brand.name} tagline={role === 'owner' ? 'Admin' : 'Staff'} />
          <nav className="adm-tabs" aria-label="Admin sections">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>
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
        <GetAppLink className="on-phone" />
        {tab === 'orders' && <Orders call={guard(api)} onNewCount={setNewCount} />}
        {tab === 'menu' && <Products call={guard(api)} />}
        {tab === 'settings' && <Settings call={guard(api)} onBrand={onBrand} />}
      </main>
    </div>
  );
}

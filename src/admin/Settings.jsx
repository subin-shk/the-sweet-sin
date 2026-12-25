import { useEffect, useMemo, useState } from 'react';
import { FONT_STYLES, THEMES, applyTheme, loadFonts } from '../brand.js';
import { PARTS, PHOTOS } from '../content.js';
import { Announce, Colours, ContactDetails, LinkPreview, NameLogo, Parts, Photos, Words } from './SettingsLook.jsx';
import { Alerts, Delivery, TakingOrders } from './SettingsOrders.jsx';
import Staff from './Staff.jsx';

function Security({ call }) {
  const [msg, setMsg] = useState('');
  async function signOutEverywhere() {
    if (!confirm('Sign out of admin on every phone and computer, including this one and your staff’s?')) return;
    try { await call('/api/admin/logout-all', { method: 'POST' }); location.reload(); }
    catch (x) { setMsg(x.message); }
  }
  return (
    <>
      <p className="field-hint adm-fieldset-note">Lost your phone, or signed in on someone else's computer? This signs you and your staff out everywhere. You can sign straight back in here.</p>
      <button type="button" className="btn btn-ghost adm-sm adm-danger-btn" onClick={signOutEverywhere}>Sign out on all devices</button>
      <p className="adm-error" role="alert">{msg}</p>
    </>
  );
}

function Backup() {
  return (
    <>
      <p className="field-hint adm-fieldset-note">Save a copy now and then, for example once a month. These files have customers' names and phone numbers, so keep them private.</p>
      <div className="adm-backup"><div><b>Everything</b><small>Orders, menu, photos and settings. Keep it safe: it can bring your shop back if something goes wrong.</small></div>
        <a className="btn btn-primary adm-sm" href="/api/admin/backup/full" download>Save a full backup</a></div>
      <div className="adm-backup"><div><b>Orders for Excel</b><small>A list of all orders that opens in Excel or Google Sheets.</small></div>
        <a className="btn btn-ghost adm-sm" href="/api/admin/backup/orders" download>Save orders</a></div>
      <p className="field-hint">Staff logins, passwords and phone notifications aren't included.</p>
    </>
  );
}

const DELIVERY = { ask: 'Agreed on the phone', free: 'Free', off: 'Pickup only', areas: 'A price for each area' };
/** Every settings page: what it's called, what it says now (now), and which saved fields it holds (for errors). */
const GROUPS = [
  ['Your shop page', [
    { id: 'name', title: 'Name and logo', Page: NameLogo, now: (s) => s.shop_name, fields: ['shop_name'] },
    { id: 'colours', title: 'Colours and lettering', Page: Colours, now: (s) => THEMES.find((t) => t.id === s.shop_theme)?.label || 'Your own colour' },
    { id: 'words', title: 'Words', Page: Words, now: () => 'Headline, story, how to order' },
    { id: 'photos', title: 'Photos', Page: Photos, now: (s) => { const n = PHOTOS.filter((x) => s.content.photos[x.key]).length; return n ? `${n} of ${PHOTOS.length} are yours` : 'Using the example photos'; } },
    { id: 'parts', title: 'Show or hide', Page: Parts, now: (s) => { const n = PARTS.filter((x) => !s.content.show[x.key]).length; return n ? `${n} hidden` : 'Everything is showing'; } },
    { id: 'announcement', title: 'Announcement', Page: Announce, now: (s) => (s.content.announcement.on ? s.content.announcement.text : 'Off'), fields: ['announcement'] },
    { id: 'preview', title: 'Link preview', Page: LinkPreview, now: () => 'For WhatsApp and Facebook' },
    { id: 'contact', title: 'Contact details', Page: ContactDetails, now: () => 'Instagram, WhatsApp, email', fields: ['email'] },
  ]],
  ['Orders', [
    { id: 'orders', title: 'Open days and limits', Page: TakingOrders, now: (s) => (s.ordering_open ? 'Open for orders' : 'Orders are paused'), fields: ['closed_days', 'closed_dates', 'daily_limit'] },
    { id: 'delivery', title: 'Delivery and prices', Page: Delivery, now: (s) => DELIVERY[s.delivery_mode] || `${s.currency} ${s.delivery_fee}`, fields: ['delivery_fee', 'delivery_areas'] },
    { id: 'alerts', title: 'Order alerts', Page: Alerts, now: () => 'Phone and email', fields: ['notify_email', 'morning_summary'] },
  ]],
  ['People and safety', [
    { id: 'staff', title: 'Staff logins', Page: Staff, now: () => 'Helpers who only see orders', ownSave: true },
    { id: 'backup', title: 'Backup', Page: Backup, now: () => 'Save a copy of your shop', ownSave: true },
    { id: 'security', title: 'Security', Page: Security, now: () => 'Sign out everywhere', ownSave: true },
  ]],
];
const TOPICS = GROUPS.flatMap(([, topics]) => topics);
const topicInAddress = () => TOPICS.find((t) => location.hash === `#settings/${t.id}`)?.id || null;

/**
 * A list of topics; each opens a small page. Laptops show both side by side, phones one at a
 * time with a Back button (the phone's own back works too). One draft covers every page.
 */
export default function Settings({ call, onBrand, unsaved }) {
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [topic, setTopic] = useState(topicInAddress); // null = the list (phones) or the first page (laptops)

  useEffect(() => {
    FONT_STYLES.forEach(loadFonts); // so every choice previews in its own fonts
    call('/api/admin/settings').then((s) => { setF(s); setSaved(s); }).catch((e) => setMsg({ text: e.message }));
    const back = () => setTopic(topicInAddress());
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  const changed = useMemo(() => !!f && JSON.stringify(f) !== JSON.stringify(saved), [f, saved]);
  useEffect(() => {
    unsaved.current = changed; // the tabs ask before leaving
    const warn = (e) => { if (changed) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); unsaved.current = false; };
  }, [changed]);
  if (!f) return <p className="adm-empty">{msg?.text || 'Loading…'}</p>;

  const put = (k, v) => { setMsg(null); setF((x) => ({ ...x, [k]: v })); };
  const set = (k) => (e) => put(k, e.target.value);
  const putContent = (part, v) => { setMsg(null); setF((x) => ({ ...x, content: { ...x.content, [part]: typeof v === 'function' ? v(x.content[part]) : v } })); };

  const go = (id) => {
    if (id === topic) return;
    history.pushState(null, '', id ? `#settings/${id}` : '#settings');
    setTopic(id); if (!changed) setMsg(null); scrollTo(0, 0);
  };

  async function save(e) {
    e?.preventDefault(); if (!changed || busy || uploading) return;
    setBusy(true); setMsg(null);
    try {
      const s = await call('/api/admin/settings', { method: 'PUT', body: f });
      setF(s); setSaved(s); onBrand?.({ name: s.shop_name, tagline: s.shop_tagline }); applyTheme(s.shop_theme, s.shop_color);
      setMsg({ ok: true, text: 'Saved. Your shop shows the changes now.' });
    } catch (x) {
      const where = TOPICS.find((t) => t.fields?.some((k) => x.fields?.[k]));
      if (where && where.id !== current.id) go(where.id);
      setMsg({ text: x.message });
    } finally { setBusy(false); }
  }

  const current = TOPICS.find((t) => t.id === topic) || TOPICS[0];
  const { Page } = current;
  return (
    <section className={`adm-set ${topic ? 'has-topic' : ''}`}>
      <nav className="adm-set-list" aria-label="Settings">
        <h1>Settings</h1>
        {GROUPS.map(([name, topics]) => (
          <div key={name}>
            <h2>{name}</h2>
            <ul>{topics.map((t) => (
              <li key={t.id}><button type="button" className={t === current ? 'on' : ''} aria-current={t === current ? 'page' : undefined} onClick={() => go(t.id)}>
                <span><b>{t.title}</b><small>{t.now(saved)}</small></span><i aria-hidden="true">›</i></button></li>
            ))}</ul>
          </div>
        ))}
      </nav>

      <form className="adm-settings adm-set-page" onSubmit={save} noValidate>
        <button type="button" className="adm-back" onClick={() => go(null)}>‹ All settings</button>
        <div className="adm-panel">
          <h2>{current.title}</h2>
          <Page key={current.id} f={f} saved={saved} set={set} put={put} putContent={putContent} call={call} onBusy={setUploading} />
        </div>
        {(!current.ownSave || changed) && (
          <div className={`adm-save ${changed ? 'dirty' : ''}`}>
            <p className={`adm-msg ${msg && !msg.ok ? 'adm-bad' : ''}`} role="status">{msg?.text || (changed ? 'You have unsaved changes.' : '')}</p>
            {changed && <button className="adm-link" type="button" onClick={() => { setF(saved); setMsg(null); }} disabled={busy}>Undo</button>}
            <button className="btn btn-primary adm-sm" type="submit" disabled={busy || uploading || !changed}>{busy ? 'Saving…' : 'Save changes'}</button>
          </div>
        )}
      </form>
    </section>
  );
}

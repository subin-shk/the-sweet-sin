import { useEffect, useState } from 'react';

export default function Settings({ call }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [testMsg, setTestMsg] = useState('');
  const [testResults, setTestResults] = useState([]);
  const [testing, setTesting] = useState(false);
  const [savedAlert, setSavedAlert] = useState('');

  useEffect(() => { call('/api/admin/settings').then((s) => { setF(s); setSavedAlert(s.notify_email); }).catch((e) => setMsg(e.message)); }, []);
  if (!f) return <p className="adm-empty">{msg || 'Loading…'}</p>;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    try {
      const s = await call('/api/admin/settings', { method: 'PUT', body: f });
      setF(s); setSavedAlert(s.notify_email); setMsg('Saved. The shop shows the changes straight away.');
    }
    catch (x) { setMsg(x.message); }
    finally { setBusy(false); }
  }

  async function sendTest() {
    setTesting(true); setTestMsg(''); setTestResults([]);
    try {
      const r = await call('/api/admin/settings/test-email', { method: 'POST' });
      setTestResults(r.results);
      const n = r.results.filter((x) => x.ok).length;
      setTestMsg(`Sent ${n === 1 ? 'a test' : `${n} tests`} to ${r.to.join(', ')}. Check the inbox (and spam).`);
    } catch (x) { setTestResults(x.data?.results || []); setTestMsg(x.message); }
    finally { setTesting(false); }
  }

  async function signOutEverywhere() {
    if (!confirm('Sign out of admin on every phone and computer, including this one?')) return;
    try { await call('/api/admin/logout-all', { method: 'POST' }); location.reload(); }
    catch (x) { setMsg(x.message); }
  }

  return (
    <section>
      <div className="adm-head"><h1>Settings</h1></div>
      <form className="adm-settings" onSubmit={save} noValidate>
        <fieldset>
          <legend>Ordering</legend>
          <label className="adm-checks"><span><input type="checkbox" checked={f.ordering_open} onChange={set('ordering_open')} /> Accept new orders</span></label>
          <label className="field"><span>Message when orders are paused</span>
            <input value={f.closed_message} onChange={set('closed_message')} maxLength={300} /></label>
          <label className="field"><span>Delivery note shown at checkout</span>
            <input value={f.delivery_note} onChange={set('delivery_note')} maxLength={300} /></label>
          <label className="field adm-narrow"><span>Currency</span>
            <input value={f.currency} onChange={set('currency')} maxLength={8} placeholder="NPR" />
            <span className="field-hint">Shown before every price, e.g. NPR or Rs.</span></label>
          <label className="field adm-narrow"><span>Days' notice for orders</span>
            <input type="number" min={0} max={30} value={f.min_notice_days} onChange={set('min_notice_days')} />
            <span className="field-hint">2 means an order placed today can be picked up or delivered the day after tomorrow, at the earliest.</span></label>
        </fieldset>
        <fieldset>
          <legend>Order alerts</legend>
          {!f.email_configured && (
            <p className="adm-callout">Email sending isn't set up on the server yet, so alerts can't go out. Add an email account
              (Gmail or Brevo) to the server's settings, then restart it. The README's "Order alert emails" section explains how.</p>
          )}
          {f.email_configured && (
            <p className="field-hint adm-accounts">
              Sending from {f.email_accounts.length === 1 ? 'one account' : `${f.email_accounts.length} accounts, in this order`}:{' '}
              {f.email_accounts.join(' → ')}.
              {f.email_accounts.length === 1 && ' Add a backup account in .env so alerts still go out if this one fails.'}
              {' '}If every account fails, the server tries again after 1, 5 and 15 minutes.
            </p>
          )}
          <label className="field"><span>Email new orders to</span>
            <input value={f.notify_email} onChange={set('notify_email')} placeholder="you@example.com" maxLength={300} inputMode="email" />
            <span className="field-hint">Every new order is emailed here as soon as it's placed. Separate several addresses with commas. Leave empty to turn alerts off.</span></label>
          <div className="adm-test">
            <button type="button" className="btn btn-ghost adm-sm" onClick={sendTest}
              disabled={testing || !f.email_configured || !savedAlert || savedAlert !== f.notify_email}>
              {testing ? 'Sending…' : 'Send test email'}
            </button>
            <p className="adm-msg" role="status">{testMsg || (savedAlert !== f.notify_email ? 'Save first, then send a test.' : '')}</p>
          </div>
          {testResults.length > 0 && (
            <ul className="adm-results">
              {testResults.map((r) => (
                <li key={r.account} className={r.ok ? 'ok' : 'bad'}>
                  <b>{r.ok ? '✓' : '✕'}</b> {r.account}{r.ok ? ' sent the test' : ` failed: ${r.error}`}
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        <fieldset>
          <legend>Contact details on the site</legend>
          <label className="field"><span>Instagram handle</span>
            <input value={f.instagram} onChange={set('instagram')} placeholder="thesweetsin" maxLength={60} /></label>
          <label className="field"><span>WhatsApp number</span>
            <input value={f.whatsapp} onChange={set('whatsapp')} placeholder="9779800000000" inputMode="tel" maxLength={20} />
            <span className="field-hint">Digits with the country code, no spaces.</span></label>
          <label className="field"><span>Email</span>
            <input type="email" value={f.email} onChange={set('email')} placeholder="hello@thesweetsin.com" maxLength={120} /></label>
        </fieldset>
        <fieldset>
          <legend>Security</legend>
          <p className="field-hint adm-security-note">Lost a phone, or signed in on someone else's computer? This signs admin out everywhere.
            Changing the admin password on the server does the same.</p>
          <button type="button" className="btn btn-ghost adm-sm adm-danger-btn" onClick={signOutEverywhere}>Sign out on all devices</button>
        </fieldset>
        <div className="adm-save">
          <button className="btn btn-primary adm-sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
          <p className="adm-msg" role="status">{msg}</p>
        </div>
      </form>
    </section>
  );
}

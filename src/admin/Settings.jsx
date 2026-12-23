import { useEffect, useState } from 'react';

export default function Settings({ call }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { call('/api/admin/settings').then(setF).catch((e) => setMsg(e.message)); }, []);
  if (!f) return <p className="adm-empty">{msg || 'Loading…'}</p>;

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    try { setF(await call('/api/admin/settings', { method: 'PUT', body: f })); setMsg('Saved. The shop shows the changes straight away.'); }
    catch (x) { setMsg(x.message); }
    finally { setBusy(false); }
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
            <input value={f.currency} onChange={set('currency')} maxLength={8} placeholder="Rs." /></label>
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
        <div className="adm-save">
          <button className="btn btn-primary adm-sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
          <p className="adm-msg" role="status">{msg}</p>
        </div>
      </form>
    </section>
  );
}

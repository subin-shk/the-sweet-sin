import { useEffect, useState } from 'react';

/** A second password for helpers. It opens the Orders tab and nothing else. */
export default function StaffLogin({ call }) {
  const [enabled, setEnabled] = useState(null); // null = loading
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  useEffect(() => {
    call('/api/admin/staff').then((r) => setEnabled(r.enabled)).catch((e) => setMsg({ text: e.message }));
  }, []);

  const run = async (init, text) => {
    setBusy(true); setMsg(null);
    try {
      const r = await call('/api/admin/staff', init);
      setEnabled(r.enabled); setPw(''); setMsg({ ok: true, text });
    } catch (e) { setMsg({ text: e.message }); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (enabled && !confirm('Change the staff password? Staff are signed out and need the new one.')) return;
    run({ method: 'PUT', body: { password: pw } }, `Saved. Staff sign in at ${location.host}/admin with this password: ${pw.trim()}`);
  };
  const remove = () => {
    if (!confirm('Remove the staff login? Staff are signed out and stop getting notifications.')) return;
    run({ method: 'DELETE' }, 'Removed. Only you can sign in now.');
  };
  if (enabled === null) return <p className="adm-msg">{msg?.text}</p>;

  return (
    <div className="adm-staff">
      <p className="field-hint adm-fieldset-note">{enabled
        ? <><b>The staff login is on.</b> Staff can see and update orders, but not menu items or settings.</>
        : <>Give helpers their own password. They can see and update orders, including customers’ names and phone numbers, but not menu items or settings.</>}</p>
      <label className="field"><span>{enabled ? 'New staff password' : 'Staff password'}</span>
        {/* Shown as you type, because you'll pass it on. Enter saves this, not the whole page. */}
        <input value={pw} onChange={(e) => { setPw(e.target.value); setMsg(null); }} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (pw.trim().length >= 8 && !busy) save(); } }} />
        <span className="field-hint">At least 8 characters, and different from yours.</span></label>
      <div className="adm-staff-actions">
        <button type="button" className="btn btn-ghost adm-sm" onClick={save} disabled={busy || pw.trim().length < 8}>
          {enabled ? 'Change staff password' : 'Turn on staff login'}</button>
        {enabled && <button type="button" className="adm-link adm-danger" onClick={remove} disabled={busy}>Remove staff login</button>}
      </div>
      <p className={`adm-msg ${msg?.ok ? 'adm-ok' : 'adm-bad'}`} role="status">{msg?.text}</p>
    </div>
  );
}

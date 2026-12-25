import { useEffect, useState } from 'react';
import { Field } from './ui.jsx';

/** People who can sign in to the Orders tab and nothing else, each with their own password. */
const WORDS = ['sugar', 'honey', 'berry', 'cocoa', 'maple', 'lemon', 'mango', 'peach', 'almond', 'ginger', 'vanilla', 'caramel', 'cherry', 'butter', 'cookie', 'muffin', 'waffle', 'toffee', 'hazel', 'coconut', 'biscuit', 'nutmeg', 'apple', 'truffle'];
const suggest = () => {
  const r = crypto.getRandomValues(new Uint32Array(4));
  return `${[0, 1, 2].map((i) => WORDS[r[i] % WORDS.length]).join('-')}-${100 + (r[3] % 900)}`;
};

export default function Staff({ call }) {
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState(null); // { id?, name, password } while adding or changing
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [share, setShare] = useState(null); // { name, password } to pass on
  const [copied, setCopied] = useState(false);
  useEffect(() => { call('/api/admin/staff').then((r) => setStaff(r.staff)).catch((e) => setMsg(e.message)); }, []);

  const run = async (path, init) => {
    setBusy(true); setMsg('');
    try { setStaff((await call(path, init)).staff); return true; }
    catch (e) { setMsg(e.message); return false; }
    finally { setBusy(false); }
  };
  const save = async () => {
    const { id, name, password } = form;
    const ok = id ? await run(`/api/admin/staff/${id}`, { method: 'PUT', body: { password } })
      : await run('/api/admin/staff', { method: 'POST', body: { name, password } });
    if (ok) { setShare({ name: name.trim(), password: password.trim() }); setCopied(false); setForm(null); }
  };
  const remove = async (p) => {
    if (!confirm(`Remove ${p.name}? They are signed out straight away and stop getting notifications.`)) return;
    if (await run(`/api/admin/staff/${p.id}`, { method: 'DELETE' })) setShare(null);
  };
  const open = (f) => { setForm(f); setShare(null); setMsg(''); };
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!busy) save(); } }; // not the page's own Save
  const details = share && `Sign in at ${location.origin}/admin\nPassword: ${share.password}`;

  if (!staff) return <p className="adm-msg">{msg || 'Loading…'}</p>;
  return (
    <div className="adm-staff">
      <p className="field-hint adm-fieldset-note">Staff can see and update orders, including customers' names and phone numbers. They can't change the menu or settings.
        Each order shows who changed it.</p>
      {share && (
        <div className="adm-share" role="status">
          <p><b>Send this to {share.name}.</b> You can't see the password again after leaving this page.</p>
          <pre>{details}</pre>
          <button type="button" className="btn btn-ghost adm-sm" onClick={() => navigator.clipboard?.writeText(details).then(() => setCopied(true)).catch(() => {})}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      )}
      {staff.length > 0 && (
        <ul className="adm-people">
          {staff.map((p) => (
            <li key={p.id}><b>{p.name}</b>
              <span><button type="button" className="adm-link" onClick={() => open({ id: p.id, name: p.name, password: suggest() })}>New password</button>
                <button type="button" className="adm-link adm-danger" onClick={() => remove(p)} disabled={busy}>Remove</button></span></li>
          ))}
        </ul>
      )}
      {form ? (
        <div className="adm-staff-form">
          {form.id ? <p><b>New password for {form.name}.</b> They are signed out and need the new one.</p>
            : <Field label="Their name"><input value={form.name} maxLength={30} autoFocus onKeyDown={enter} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Asha" /></Field>}
          <Field label="Their password" hint="We made one for you. You can type your own, with at least 8 characters.">
            <input value={form.password} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} onKeyDown={enter} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <div className="adm-staff-actions">
            <button type="button" className="btn btn-primary adm-sm" onClick={save} disabled={busy}>{form.id ? 'Change password' : 'Add person'}</button>
            <button type="button" className="adm-link" onClick={() => open(null)}>Cancel</button>
          </div>
        </div>
      ) : <button type="button" className="btn btn-primary adm-sm" onClick={() => open({ name: '', password: suggest() })}>+ Add a person</button>}
      <p className="adm-error" role="alert">{msg}</p>
    </div>
  );
}

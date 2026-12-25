import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Field } from './ui.jsx';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Backup({ call }) {
  const [picked, setPicked] = useState(null); // { file, made, products, orders, photos }
  const [error, setError] = useState('');
  const input = useRef(null);

  // Look inside first, so the owner sees what they're about to bring back. The server checks it properly.
  async function choose(e) {
    const file = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    setError('');
    try {
      const b = JSON.parse(await file.text());
      if (b.app !== 'sweet-sin-backup') throw new Error();
      setPicked({ file, made: new Date(b.made), products: b.products.length, orders: b.orders.length, photos: b.images.length });
    } catch { setError("That isn't a full backup from this admin. Choose a file whose name starts with shop-backup."); }
  }

  return (
    <>
      <p className="field-hint adm-fieldset-note">Save a copy now and then, for example once a month. These files have customers' names and phone numbers, so keep them private.</p>
      <div className="adm-backup"><div><b>Everything</b><small>Orders, menu, photos and settings. Keep it safe: it can bring your shop back if something goes wrong.</small></div>
        <a className="btn btn-primary adm-sm" href="/api/admin/backup/full" download>Save a full backup</a></div>
      <div className="adm-backup"><div><b>Orders for Excel</b><small>A list of all orders that opens in Excel or Google Sheets.</small></div>
        <a className="btn btn-ghost adm-sm" href="/api/admin/backup/orders" download>Save orders</a></div>
      <p className="field-hint">Staff logins, passwords and phone notifications aren't included.</p>

      <h3 className="adm-h3">Bring back a backup</h3>
      <div className="adm-backup"><div><b>Restore from a backup</b><small>Puts your shop back to how it was when you saved the file. You'll see what's in it before anything changes.</small></div>
        <button type="button" className="btn btn-ghost adm-sm" onClick={() => input.current.click()}>Choose a backup file</button>
        <input ref={input} type="file" accept=".json,application/json" onChange={choose} hidden aria-label="Backup file" /></div>
      {error && <p className="adm-error" role="alert">{error}</p>}
      {picked && <Restore picked={picked} call={call} onClose={() => setPicked(null)} />}
    </>
  );
}

function Restore({ picked, call, onClose }) {
  const [word, setWord] = useState('');
  const [step, setStep] = useState(''); // what it's doing now, or 'done'
  const [error, setError] = useState('');
  const box = useRef(null);
  useEffect(() => { box.current.showModal(); }, []);
  const busy = step && step !== 'done';
  const close = () => { if (step === 'done') location.reload(); else if (!busy) onClose(); };
  const when = picked.made.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  async function restore(e) {
    e.preventDefault(); e.stopPropagation(); setError('');
    try {
      // The shop as it is now, in case this was the wrong file.
      setStep('Saving a copy of your shop as it is now…');
      const res = await fetch('/api/admin/backup/full', { credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await res.blob());
      link.download = `shop-backup-before-restore-${new Date().toLocaleDateString('en-CA')}.json`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch { setStep(''); setError("Couldn't save a copy of your shop first, so nothing was changed. Try again."); return; }
    try {
      setStep('Bringing back your backup. Keep this page open…');
      const form = new FormData();
      form.append('confirm', 'RESTORE'); form.append('backup', picked.file);
      await call('/api/admin/restore', { method: 'POST', form });
      setStep('done');
    } catch (x) { setStep(''); setError(x.message); }
  }

  // Placed outside the settings page, which is a form itself: a form inside a form would reload the page instead.
  return createPortal(
    <dialog ref={box} className="adm-dialog adm-restore" aria-labelledby="restore-title" onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="adm-dialog-head"><h2 id="restore-title">{step === 'done' ? 'Your backup is back' : 'Restore this backup?'}</h2>
        <button type="button" className="adm-icon" onClick={close} disabled={!!busy} aria-label="Close">✕</button></div>
      {step === 'done' ? (
        <div className="adm-restore-body" role="status">
          <p>Your shop is back to how it was on {when}. A copy of how it was just before is in your downloads.</p>
          <button type="button" className="btn btn-primary adm-sm" onClick={close}>Done</button>
        </div>
      ) : (
        <form className="adm-restore-body" onSubmit={restore}>
          <p>Saved on <b>{when}</b>, with <b>{count(picked.products, 'menu item')}</b>, <b>{count(picked.orders, 'order')}</b> and <b>{count(picked.photos, 'photo')}</b>.</p>
          <p className="adm-callout">This replaces your orders, menu, photos and settings. <b>Orders and changes made since that backup will be gone.</b> We'll save a copy of your shop as it is now to your downloads first.</p>
          <Field label="Type RESTORE to confirm">
            <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck="false" disabled={!!busy} /></Field>
          {error && <p className="adm-error" role="alert">{error}</p>}
          <p className="adm-msg" role="status">{busy ? step : ''}</p>
          <div className="adm-restore-actions">
            <button type="button" className="btn btn-ghost adm-sm" onClick={close} disabled={!!busy}>Cancel</button>
            <button type="submit" className="btn btn-primary adm-sm" disabled={!!busy || word.trim().toUpperCase() !== 'RESTORE'}>{busy ? 'Restoring…' : 'Restore'}</button>
          </div>
        </form>
      )}
    </dialog>, document.body);
}

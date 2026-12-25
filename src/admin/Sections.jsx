import { useEffect, useRef, useState } from 'react';
import { Field } from './ui.jsx';

/** Pop-up to name, order, add and remove the menu's sections. */
export default function Sections({ call, sections, countIn, onClose, onSaved }) {
  const [list, setList] = useState(() => sections.map((s) => ({ ...s, key: s.id })));
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const next = useRef(0);
  useEffect(() => { box.current.showModal(); }, []);

  const edit = (i, k) => (e) => { setMsg(''); setList((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))); };
  const move = (i, dir) => setList((xs) => { const ys = [...xs]; [ys[i], ys[i + dir]] = [ys[i + dir], ys[i]]; return ys; });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg('');
    try { onSaved((await call('/api/admin/sections', { method: 'PUT', body: { sections: list } })).sections); }
    catch (x) { setMsg(x.message); setBusy(false); }
  };
  return (
    <dialog ref={box} className="adm-dialog adm-sections" aria-labelledby="sec-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={save} noValidate>
        <div className="adm-dialog-head"><h2 id="sec-title">Menu sections</h2>
          <button type="button" className="adm-icon" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="adm-sections-body">
          <p className="field-hint adm-fieldset-note">Customers see them in this order. A section with no items doesn't show on the shop.</p>
          {list.map((s, i) => {
            const n = s.id ? countIn(s.id) : 0;
            return (
              <div className="adm-section-row" key={s.key}>
                <div className="adm-section-top">
                  <Field label="Name"><input value={s.name} onChange={edit(i, 'name')} maxLength={40} placeholder="e.g. Cupcakes" /></Field>
                  <button type="button" className="adm-icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${s.name || 'section'} up`}>↑</button>
                  <button type="button" className="adm-icon" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move ${s.name || 'section'} down`}>↓</button>
                </div>
                <details><summary>Heading and text <span className="optional">optional</span></summary>
                  <Field label="Big heading" hint="Leave empty to use the name. Put *stars* around a word to show it in your colour."><input value={s.title} onChange={edit(i, 'title')} maxLength={60} /></Field>
                  <Field label="Text under it"><input value={s.note} onChange={edit(i, 'note')} maxLength={200} /></Field>
                </details>
                <p className="adm-section-foot">{n ? <small>{n} item{n === 1 ? '' : 's'}. To delete this section, move or delete its items first.</small>
                  : <button type="button" className="adm-link adm-danger" onClick={() => setList((xs) => xs.filter((_, j) => j !== i))} disabled={list.length === 1}>Delete section</button>}</p>
              </div>
            );
          })}
          {list.length < 12 && <button type="button" className="btn btn-ghost adm-sm adm-add"
            onClick={() => setList((xs) => [...xs, { key: `new${next.current++}`, name: '', title: '', note: '' }])}>+ Add a section</button>}
        </div>
        <div className="adm-dialog-foot"><p className="adm-error" role="alert">{msg}</p>
          <button type="button" className="btn btn-ghost adm-sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary adm-sm" disabled={busy}>{busy ? 'Saving…' : 'Save sections'}</button></div>
      </form>
    </dialog>
  );
}

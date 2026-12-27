import { useEffect, useRef, useState } from 'react';
import { bodyFont, fontStyle, headingFont, themeVars } from '../brand.js';
import Rich from '../site/Rich.jsx';
import { Field } from './ui.jsx';

function SectionPreview({ list, f }) {
  const font = fontStyle(f.shop_font);
  const visible = list.filter((s) => s.name.trim());
  return (
    <div className="adm-brand-preview adm-sec-preview" style={{ ...themeVars(f.shop_theme, f.shop_color), '--serif': headingFont(font), '--sans': bodyFont(font) }}>
      <span className="adm-preview-label">Preview</span>
      {visible.length === 0
        ? <p className="adm-preview-p">Add a section name to see a preview.</p>
        : visible.map((s) => (
          <div key={s.key} className="adm-sec-preview-item">
            {s.title.trim() && <span className="eyebrow">{s.name}</span>}
            <p className="adm-sec-heading"><Rich text={s.title.trim() || s.name} /></p>
            {s.note.trim() && <p className="adm-preview-p">{s.note}</p>}
          </div>
        ))}
    </div>
  );
}

export default function SettingsSections({ f, call }) {
  const [list, setList] = useState(() => (f.sections || []).map((s) => ({ ...s, key: s.id || s.name })));
  const [savedSections, setSavedSections] = useState(() => f.sections || []);
  const [counts, setCounts] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const next = useRef(0);

  useEffect(() => {
    call('/api/admin/products').then((products) => {
      const c = {};
      for (const p of products) c[p.section] = (c[p.section] || 0) + 1;
      setCounts(c);
    }).catch(() => {});
  }, []);

  const changed = JSON.stringify(list.map(({ key: _, ...s }) => s)) !== JSON.stringify(savedSections);

  const edit = (i, k) => (e) => { setMsg(''); setList((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))); };
  const move = (i, dir) => setList((xs) => { const ys = [...xs]; [ys[i], ys[i + dir]] = [ys[i + dir], ys[i]]; return ys; });

  const remove = (i) => {
    const s = list[i];
    const n = counts[s.id] || 0;
    const warning = n > 0
      ? `\n\n${n} item${n === 1 ? '' : 's'} in this section will be hidden from the shop. Go to Menu items to move them to another section.`
      : '';
    if (!confirm(`Delete "${s.name || 'this section'}"?${warning}`)) return;
    setMsg('');
    setList((xs) => xs.filter((_, j) => j !== i));
  };

  const save = async () => {
    if (!changed || busy) return;
    setBusy(true); setMsg('');
    try {
      const { sections } = await call('/api/admin/sections', { method: 'PUT', body: { sections: list } });
      setSavedSections(sections);
      setList(sections.map((s) => ({ ...s, key: s.id })));
      setMsg('Saved. Your shop shows the changes now.');
    } catch (x) {
      setMsg(x.message);
    } finally { setBusy(false); }
  };

  return (
    <>
      <SectionPreview list={list} f={f} />
      <p className="field-hint adm-fieldset-note">Customers see them in this order. A section with no items doesn't show on the shop.</p>
      {list.map((s, i) => {
        const n = counts[s.id] || 0;
        return (
          <div className="adm-section-row" key={s.key}>
            <div className="adm-section-top">
              <Field label="Name"><input value={s.name} onChange={edit(i, 'name')} maxLength={40} placeholder="e.g. Cupcakes" /></Field>
              <button type="button" className="adm-icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${s.name || 'section'} up`}>↑</button>
              <button type="button" className="adm-icon" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move ${s.name || 'section'} down`}>↓</button>
            </div>
            <details>
              <summary>Big heading and text <span className="optional">optional</span></summary>
              <Field label="Big heading" hint="Leave empty to use the name. Put *stars* around a word to show it in your colour.">
                <input value={s.title} onChange={edit(i, 'title')} maxLength={60} />
              </Field>
              <Field label="Text under the heading"><input value={s.note} onChange={edit(i, 'note')} maxLength={200} /></Field>
            </details>
            {list.length > 1 && (
              <p className="adm-section-foot">
                {n > 0 && <small>{n} item{n === 1 ? '' : 's'} · </small>}
                <button type="button" className="adm-link adm-danger" onClick={() => remove(i)}>Delete section</button>
              </p>
            )}
          </div>
        );
      })}
      {list.length < 12 && (
        <button type="button" className="btn btn-ghost adm-sm adm-add"
          onClick={() => setList((xs) => [...xs, { key: `new${next.current++}`, id: '', name: '', title: '', note: '' }])}>
          + Add a section
        </button>
      )}
      <div className={`adm-save ${changed ? 'dirty' : ''}`}>
        <p className={`adm-msg ${msg && !msg.startsWith('Saved') ? 'adm-bad' : ''}`} role="status">
          {msg || (changed ? 'You have unsaved changes.' : '')}
        </p>
        {changed && (
          <button className="adm-link" type="button"
            onClick={() => { setList(savedSections.map((s) => ({ ...s, key: s.id }))); setMsg(''); }}>
            Undo
          </button>
        )}
        <button className="btn btn-primary adm-sm" type="button" onClick={save} disabled={busy || !changed}>
          {busy ? 'Saving…' : 'Save sections'}
        </button>
      </div>
    </>
  );
}

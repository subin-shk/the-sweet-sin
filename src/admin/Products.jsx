import { useEffect, useRef, useState } from 'react';
import { formatPrice, imageProps } from '../api.js';

const SECTIONS = [['cookies', 'Cookies'], ['boxes', 'Boxes & bento'], ['cakes', 'Cakes']];
const EMPTY = { name: '', description: '', section: 'cookies', price: '', tag: '', image: '', image_alt: '', available: true, visible: true,
  options: [], allows_message: false };
const CAKE_SIZES = [{ label: '1 lb', price: '' }, { label: '2 lb', price: '' }, { label: '3 lb', price: '' }];

function priceSummary(p, currency) {
  if (!p.options.length) return p.price != null ? formatPrice(p.price, currency) : <em>No price yet. Press Edit to add one.</em>;
  if (p.options.every((o) => o.price == null)) return <em>{p.options.map((o) => o.label).join(', ')}: no prices yet. Press Edit to add them.</em>;
  return p.options.map((o) => `${o.label}: ${o.price != null ? formatPrice(o.price, currency) : 'no price'}`).join(' · ');
}

export default function Products({ call }) {
  const [items, setItems] = useState([]);
  const [currency, setCurrency] = useState('NPR');
  const [state, setState] = useState('loading');
  const [editing, setEditing] = useState(null); // null | 'new' | product
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const [p, s] = await Promise.all([call('/api/admin/products'), call('/api/admin/settings')]);
      setItems(p); setCurrency(s.currency); setState('ready');
    } catch { setState('error'); }
  };
  useEffect(() => { load(); }, []);

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };

  const toggle = async (p, key) => {
    try {
      const updated = await call(`/api/admin/products/${p.id}`, { method: 'PUT', body: { [key]: !p[key] } });
      setItems((xs) => xs.map((x) => (x.id === p.id ? updated : x)));
    } catch (e) { flash(e.message); }
  };

  const move = async (section, index, dir) => {
    const list = items.filter((x) => x.section === section);
    const j = index + dir;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    const others = items.filter((x) => x.section !== section);
    setItems([...others, ...list.map((x, i) => ({ ...x, sort: i }))].sort((a, b) => a.section.localeCompare(b.section) || a.sort - b.sort));
    try { await call('/api/admin/products/reorder', { method: 'POST', body: { ids: list.map((x) => x.id) } }); }
    catch (e) { flash(e.message); load(); }
  };

  const del = async (p) => {
    if (!confirm(`Delete "${p.name}" from the menu? Past orders keep their details.`)) return;
    try { await call(`/api/admin/products/${p.id}`, { method: 'DELETE' }); setItems((xs) => xs.filter((x) => x.id !== p.id)); flash(`Deleted ${p.name}`); }
    catch (e) { flash(e.message); }
  };

  return (
    <section>
      <div className="adm-head">
        <h1>Menu items</h1>
        <button className="btn btn-primary adm-sm" type="button" onClick={() => setEditing('new')}>+ Add item</button>
      </div>
      <p className="adm-msg" role="status">{msg}</p>
      {state === 'error' && <p className="adm-empty">Couldn't load the menu. <button className="adm-link" onClick={load}>Try again</button></p>}

      {state === 'ready' && SECTIONS.map(([key, title]) => {
        const list = items.filter((x) => x.section === key);
        return (
          <div key={key} className="adm-group">
            <h2>{title} <span className="adm-muted">({list.length})</span></h2>
            {!list.length && <p className="adm-empty">No items in this section yet.</p>}
            <ul className="adm-products">
              {list.map((p, i) => (
                <li key={p.id} className={!p.visible ? 'is-hidden' : ''}>
                  <div className="adm-thumb ph">{p.image && <img src={imageProps(p.image, 160, 200).src} alt="" loading="lazy" />}</div>
                  <div className="adm-pinfo">
                    <h3>{p.name} {p.tag && <span className="adm-tag">{p.tag}</span>}</h3>
                    <p className="adm-price">{priceSummary(p, currency)}{p.allows_message && <span className="adm-muted"> · takes a message</span>}</p>
                    <div className="adm-flags">
                      <Switch on={p.available} onClick={() => toggle(p, 'available')} label={p.available ? 'Available' : 'Sold out'}
                        title={p.available ? 'Customers can order this. Tap to mark it sold out.' : 'Shown as sold out. Tap when it\u2019s available again.'} />
                      <Switch on={p.visible} onClick={() => toggle(p, 'visible')} label={p.visible ? 'Shown on shop' : 'Hidden from shop'}
                        title={p.visible ? 'Tap to hide it from the shop.' : 'Tap to show it on the shop again.'} />
                    </div>
                  </div>
                  <div className="adm-pactions">
                    <button type="button" className="adm-icon" onClick={() => move(key, i, -1)} disabled={i === 0} aria-label={`Move ${p.name} up`} title="Move up">↑</button>
                    <button type="button" className="adm-icon" onClick={() => move(key, i, 1)} disabled={i === list.length - 1} aria-label={`Move ${p.name} down`} title="Move down">↓</button>
                    <button type="button" className="btn btn-ghost adm-sm" onClick={() => setEditing(p)}>Edit</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {editing && (
        <Editor call={call} item={editing === 'new' ? null : editing} currency={currency}
          onClose={() => setEditing(null)} onDelete={(p) => { setEditing(null); del(p); }}
          onSaved={(saved, isNew) => {
            setItems((xs) => (isNew ? [...xs, saved] : xs.map((x) => (x.id === saved.id ? saved : x)))
              .sort((a, b) => a.section.localeCompare(b.section) || a.sort - b.sort));
            setEditing(null);
            flash(isNew ? `Added ${saved.name}` : `Saved ${saved.name}`);
          }} />
      )}
    </section>
  );
}

function Switch({ on, onClick, label, title }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`adm-switch ${on ? 'on' : ''}`} onClick={onClick} title={title}>
      <span aria-hidden="true" />{label}
    </button>
  );
}

function Editor({ call, item, currency, onClose, onSaved, onDelete }) {
  const [f, setF] = useState(() => (item
    ? { ...item, price: item.price ?? '', options: item.options.map((o) => ({ label: o.label, price: o.price ?? '' })) }
    : EMPTY));
  const hasSizes = f.options.length > 0;
  const setOption = (i, k, v) => setF((x) => ({ ...x, options: x.options.map((o, j) => (j === i ? { ...o, [k]: v } : o)) }));
  // Picking the Cakes section on a new item starts it with the usual sizes and a message box.
  const setSection = (e) => {
    const section = e.target.value;
    setF((x) => (!item && section === 'cakes' && !x.options.length
      ? { ...x, section, options: CAKE_SIZES, allows_message: true }
      : { ...x, section }));
  };
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null), dialogRef = useRef(null);

  useEffect(() => {
    const d = dialogRef.current;
    d.showModal();
    const cancel = (e) => { e.preventDefault(); onClose(); };
    d.addEventListener('cancel', cancel);
    return () => d.removeEventListener('cancel', cancel);
  }, []);

  const set = (k) => (e) => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setF((x) => ({ ...x, [k]: v })); setErrors((x) => ({ ...x, [k]: undefined })); };

  async function uploadFile(file) {
    if (!file) return;
    setUploading(true); setMsg('');
    try {
      const form = new FormData(); form.append('image', await shrinkPhoto(file));
      const { url } = await call('/api/admin/upload', { method: 'POST', form });
      setF((x) => ({ ...x, image: url, image_alt: x.image_alt || x.name }));
    } catch (e) { setMsg(e.message); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    const body = {
      ...f,
      price: f.price === '' || hasSizes ? null : Number(f.price),
      options: f.options.map((o) => ({ label: o.label.trim(), price: o.price === '' ? null : Number(o.price) })),
    };
    try {
      const saved = item
        ? await call(`/api/admin/products/${item.id}`, { method: 'PUT', body })
        : await call('/api/admin/products', { method: 'POST', body });
      onSaved(saved, !item);
    } catch (x) { setErrors(x.fields || {}); setMsg(x.message); setBusy(false); }
  }

  const preview = f.image ? imageProps(f.image, 400, 500).src : null;

  return (
    <dialog ref={dialogRef} className="adm-dialog" aria-labelledby="ed-title" onClick={(e) => e.target === dialogRef.current && onClose()}>
      <form onSubmit={save} noValidate>
        <div className="adm-dialog-head">
          <h2 id="ed-title">{item ? `Edit ${item.name}` : 'New menu item'}</h2>
          <button type="button" className="adm-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="adm-dialog-body">
          <div className="adm-photo">
            <div className={`adm-photo-frame ph ${preview ? '' : 'is-failed'}`} data-label="">
              {preview && <img src={preview} alt="" />}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => uploadFile(e.target.files[0])} />
            <button type="button" className="btn btn-ghost adm-sm" onClick={() => fileRef.current.click()} disabled={uploading}>
              {uploading ? 'Uploading…' : f.image ? 'Replace photo' : 'Upload photo'}
            </button>
            {f.image && <button type="button" className="adm-link" onClick={() => setF((x) => ({ ...x, image: '' }))}>Remove photo</button>}
            <p className="field-hint">Any phone photo works. Upright (portrait) photos look best.</p>
            {errors.image && <p className="field-error">{errors.image}</p>}
          </div>

          <div className="adm-fields">
            <Field label="Name" error={errors.name}><input value={f.name} onChange={set('name')} maxLength={80} required autoFocus /></Field>
            <Field label="Description"><textarea value={f.description} onChange={set('description')} rows={3} maxLength={400} /></Field>
            <div className="adm-row">
              {hasSizes ? (
                <div className="field"><span>Price</span><span className="field-hint adm-price-note">Set per size below.</span></div>
              ) : (
                <Field label={`Price (${currency})`} error={errors.price} hint="Leave empty and the shop says “Price coming soon”.">
                  <input type="number" min="0" step="any" inputMode="decimal" value={f.price} onChange={set('price')} />
                </Field>
              )}
              <Field label="Section">
                <select value={f.section} onChange={setSection}>{SECTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </Field>
            </div>

            <fieldset className={`adm-sizes ${errors.options ? 'has-error' : ''}`}>
              <legend>Sizes</legend>
              {!hasSizes && <p className="field-hint">Only needed if it comes in sizes, like cakes (1 lb, 2 lb…). Each size gets its own price.</p>}
              {f.options.map((o, i) => (
                <div className="adm-size-row" key={i}>
                  <input aria-label={`Size ${i + 1} name`} value={o.label} maxLength={24} placeholder="e.g. 1 lb" onChange={(e) => setOption(i, 'label', e.target.value)} />
                  <input aria-label={`Size ${i + 1} price`} type="number" min="0" step="any" inputMode="decimal" value={o.price}
                    placeholder={`Price (${currency})`} onChange={(e) => setOption(i, 'price', e.target.value)} />
                  <button type="button" className="adm-icon" aria-label={`Remove size ${o.label || i + 1}`}
                    onClick={() => setF((x) => ({ ...x, options: x.options.filter((_, j) => j !== i) }))}>✕</button>
                </div>
              ))}
              {errors.options && <p className="field-error">{errors.options}</p>}
              {f.options.length < 8 && (
                <button type="button" className="adm-link" onClick={() => setF((x) => ({ ...x, options: [...x.options, { label: '', price: '' }] }))}>
                  + Add a size
                </button>
              )}
            </fieldset>
            <div className="adm-row">
              <Field label="Label on the photo" hint="Optional. A short word like New or Bestseller."><input value={f.tag} onChange={set('tag')} maxLength={24} placeholder="e.g. New" /></Field>
              <Field label="Describe the photo" hint="Optional. Read aloud to customers who can't see the photo."><input value={f.image_alt} onChange={set('image_alt')} maxLength={200} placeholder={f.name ? `e.g. ${f.name} on a plate` : ''} /></Field>
            </div>
            <div className="adm-checks">
              <label><input type="checkbox" checked={f.available} onChange={set('available')} /> Available to order</label>
              <label><input type="checkbox" checked={f.visible} onChange={set('visible')} /> Show on the shop</label>
              <label><input type="checkbox" checked={f.allows_message} onChange={set('allows_message')} /> Customers can write a message on it (for cakes)</label>
            </div>
          </div>
        </div>

        <div className="adm-dialog-foot">
          {item && <button type="button" className="adm-link adm-danger adm-delete" onClick={() => onDelete(item)}>Delete item</button>}
          <p className="adm-error" role="alert">{msg}</p>
          <button type="button" className="btn btn-ghost adm-sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary adm-sm" disabled={busy || uploading}>{busy ? 'Saving…' : item ? 'Save changes' : 'Add to menu'}</button>
        </div>
      </form>
    </dialog>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span>{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

/**
 * Phone photos are often 4000px and several MB. Cards never show them wider than
 * ~800px (1600px on sharp screens), so scale down and re-encode before uploading:
 * faster uploads, a faster shop, and a small database. Falls back to the original
 * file if the browser can't decode it or the result isn't actually smaller.
 */
async function shrinkPhoto(file, maxSide = 1600) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const encode = (type) => new Promise((res) => canvas.toBlob(res, type, 0.82));
    let blob = await encode('image/webp');
    if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg');
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: blob.type });
  } catch {
    return file;
  }
}

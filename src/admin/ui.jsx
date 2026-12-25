import { useRef, useState } from 'react';

/** Small building blocks shared by the settings pages. */
export function Field({ label, optional, hint, error, narrow, children }) {
  return (
    <label className={`field ${narrow ? 'adm-narrow' : ''} ${error ? 'has-error' : ''}`}>
      <span>{label}{optional && <span className="optional"> optional</span>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Toggle({ on, onChange, title, about }) {
  return (
    <label className="adm-switch-row">
      <input type="checkbox" className="adm-toggle" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span><b>{title}</b>{about && <small>{about}</small>}</span>
    </label>
  );
}

/** One choice from a short list, each with a plain explanation. */
export function Choices({ name, value, onChange, options, label }) {
  return (
    <div className="adm-choices" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className={`adm-choice ${value === o.value ? 'on' : ''}`}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span><b>{o.title}</b>{o.about && <small>{o.about}</small>}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * A photo with "Change photo". `shown` is what customers see now (the owner's upload or
 * the original); onChange gets the new address, or '' to go back to the original.
 */
export function PhotoPicker({ call, value, shown, label, shape, onChange, onBusy, logo, share, resetLabel = 'Use the original' }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (file) => {
    if (!file) return;
    setBusy(true); onBusy?.(true); setError('');
    try { onChange(await uploadPhoto(call, file, logo ? { maxSide: 800, keepClear: true } : share ? { maxSide: 1200, jpeg: true } : {})); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); onBusy?.(false); if (input.current) input.current.value = ''; }
  };
  return (
    <div className={`adm-pic ${logo ? 'is-logo' : ''}`}>
      <div className="adm-pic-frame">{shown ? <img src={shown} alt="" loading="lazy" /> : <span>No logo yet</span>}</div>
      <div className="adm-pic-info">
        <b>{label}</b>
        <small>{shape}{value && !logo ? ' · Your photo' : ''}</small>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => pick(e.target.files[0])} />
        <button type="button" className="btn btn-ghost adm-sm" onClick={() => input.current.click()} disabled={busy}
          aria-label={`${value || !logo ? 'Change' : 'Add'}: ${label}`}>
          {busy ? 'Uploading…' : logo ? (value ? 'Change logo' : 'Add a logo') : 'Change photo'}</button>
        {value && <button type="button" className="adm-link" onClick={() => onChange('')} disabled={busy}>{resetLabel}</button>}
        {error && <span className="field-error" role="alert">{error}</span>}
      </div>
    </div>
  );
}

/** Shrinks a photo, uploads it and returns its address. */
export async function uploadPhoto(call, file, options) {
  const form = new FormData();
  form.append('image', await shrinkPhoto(file, options));
  return (await call('/api/admin/upload', { method: 'POST', form })).url;
}

/**
 * Phone photos are often 4000px and several MB. The shop never shows them wider than
 * ~800px (1600px on sharp screens), so scale down and re-encode before uploading:
 * faster uploads, a faster shop, and a small database. Falls back to the original
 * file if the browser can't decode it or the result isn't actually smaller.
 * keepClear keeps see-through areas (logos), which JPEG can't. jpeg always makes a JPEG,
 * the one kind every app can show in a link preview.
 */
async function shrinkPhoto(file, { maxSide = 1600, keepClear = false, jpeg = false } = {}) {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const encode = (type) => new Promise((res) => canvas.toBlob(res, type, keepClear ? 0.92 : 0.82));
    let blob = jpeg ? null : await encode('image/webp');
    if (!blob || blob.type !== 'image/webp') blob = await encode(keepClear ? 'image/png' : 'image/jpeg');
    if (!blob || (blob.size >= file.size && !jpeg)) return file;
    const ext = blob.type.split('/')[1].replace('jpeg', 'jpg');
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: blob.type });
  } catch {
    return file;
  }
}

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatPrice } from '../api.js';
import { billOf, paidLine } from '../bill.js';
import { niceDay } from '../ordering.js';
import { billImage } from './billImage.js';

const LOGO = '/logo/dulce-patisserie-bill.png';

/** A bill (what to pay) or a receipt (what was paid) for one order: print it, save it as a PDF, or send it as a picture. */
export default function Bill({ o, currency, call, onClose }) {
  const paid = !!(o.paid_on || o.paid_via);
  const [title, setTitle] = useState(paid ? 'Receipt' : 'Bill');
  const [shop, setShop] = useState(null);
  const [file, setFile] = useState(null); // the JPG, made ahead because phones only allow sharing straight after a tap
  const [error, setError] = useState('');
  const ref = useRef(null);
  const contact = shop ? [shop.whatsapp, shop.email, shop.instagram].filter(Boolean).join(' · ') : '';
  const date = `${niceDay(o.preferred_date)} ${o.preferred_date.slice(0, 4)}`;

  useEffect(() => {
    const d = ref.current;
    d.showModal();
    document.body.classList.add('has-bill'); // only the bill gets printed
    const cancel = (e) => { e.preventDefault(); onClose(); };
    d.addEventListener('cancel', cancel);
    call('/api/menu').then((r) => setShop(r.settings)).catch((e) => setError(e.message));
    return () => { d.removeEventListener('cancel', cancel); document.body.classList.remove('has-bill'); };
  }, []);
  useEffect(() => { // the PDF's file name
    const before = document.title;
    document.title = `${title} ${o.code}`;
    return () => { document.title = before; };
  }, [title]);
  useEffect(() => {
    if (!shop) return undefined;
    let current = true;
    setFile(null);
    billImage({ o, title, date, contact, logo: LOGO, currency }).then((f) => current && setFile(f)).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [shop, title, o]);

  const save = () => {
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const send = () => navigator.share({ files: [file] }).catch((e) => e.name !== 'AbortError' && setError("Couldn't open sharing. Save the JPG and send it from your photos."));
  const canSend = file && navigator.canShare?.({ files: [file] });

  const { sum, total, gap } = billOf(o);
  return createPortal(
    <dialog ref={ref} className="adm-dialog adm-bill" aria-label={`${title} ${o.code}`}>
      <div className="adm-bill-head">
        <div className="adm-view" role="group" aria-label="Bill or receipt">
          {['Bill', 'Receipt'].map((t) => (
            <button key={t} type="button" aria-pressed={title === t} className={title === t ? 'on' : ''} disabled={t === 'Receipt' && !paid}
              title={t === 'Receipt' && !paid ? 'Record the payment on the order first' : undefined} onClick={() => setTitle(t)}>{t}</button>
          ))}
        </div>
        <button type="button" className="adm-icon" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="adm-bill-paper">
        <header><img src={LOGO} alt="Dulce Pâtisserie" width="900" height="619" />{contact && <p className="adm-muted">{contact}</p>}</header>
        <div className="adm-bill-who">
          <div><b>{o.customer_name === 'No name' ? 'Customer' : o.customer_name}</b>{o.phone && <span>{o.phone}</span>}{o.address && <span>{o.address}</span>}</div>
          <div><b>{title} {o.code}</b><span>{date}</span></div>
        </div>
        <table>
          <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
          <tbody>
            {o.items.map((l, i) => (
              <tr key={i}><td>{l.name}{l.size && ` (${l.size})`}</td><td>{l.qty}</td>
                <td>{l.price != null ? formatPrice(l.price) : '–'}</td><td>{l.price != null ? formatPrice(l.price * l.qty) : '–'}</td></tr>
            ))}
            {o.delivery_fee != null && <tr><td colSpan="3">Delivery{o.delivery_area && ` (${o.delivery_area})`}</td><td>{o.delivery_fee ? formatPrice(o.delivery_fee) : 'Free'}</td></tr>}
          </tbody>
          <tfoot>
            {gap !== 0 && <>
              <tr><td colSpan="3">Subtotal</td><td>{formatPrice(sum)}</td></tr>
              <tr><td colSpan="3">{gap < 0 ? 'Discount' : 'Extra charge'}</td><td>{gap < 0 && '−'}{formatPrice(Math.abs(gap))}</td></tr>
            </>}
            <tr className="is-total"><td colSpan="3">Total</td><td>{total != null ? formatPrice(total, currency) : '–'}</td></tr>
          </tfoot>
        </table>
        {paid && <p className="adm-bill-paid">{paidLine(o)}</p>}
        <p className="adm-bill-thanks">Thank you!</p>
      </div>
      <div className="adm-dialog-foot">
        <p className="adm-error" role="alert">{error || (total == null ? 'No total yet. Close this and fill in Final total first.' : '')}</p>
        {canSend && <button type="button" className="btn btn-ghost adm-sm" onClick={send}>Send</button>}
        <button type="button" className="btn btn-ghost adm-sm" disabled={!file} onClick={save}>Save JPG</button>
        <button type="button" className="btn btn-primary adm-sm" onClick={() => print()}>Print or PDF</button>
      </div>
    </dialog>, document.body);
}

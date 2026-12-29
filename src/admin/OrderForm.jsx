import { useEffect, useRef, useState } from 'react';
import { formatPrice } from '../api.js';
import { deliveryFee } from '../ordering.js';
import History from './History.jsx';
import NameBox from './NameBox.jsx';
import { Field } from './ui.jsx';

// Suggested along with the menu: sold, but not on the shop.
const OFF_MENU = ['Kinder Bueno Brownie Tub'];
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const PAID_VIA = ['Cash', 'eSewa', 'Khalti', 'Bank transfer', 'Card', 'Other'];
let nextKey = 1;
const newLine = () => ({ key: nextKey++, id: '', name: '', match: '', size: '', qty: '1', price: '', message: '' });
const STATUSES = [['confirmed', 'Confirmed: still to make'], ['new', 'New: still to confirm'], ['ready', 'Ready: waiting for the customer'], ['completed', 'Sold: handed over'], ['cancelled', 'Cancelled']];
const asPrice = (v) => (v === '' ? null : Number(v));

// WhatsApp needs the country code; Nepali mobile numbers are 10 digits starting with 9.
const waNumber = (phone) => { const d = phone.replace(/\D/g, ''); return /^9\d{9}$/.test(d) ? '977' + d : d; };
const sumOf = (lines, fee) => lines.reduce((n, l) => n + Number(l.price) * (l.qty === '' ? 1 : Number(l.qty)), 0) + (Number(fee) || 0);
/** The form's starting values for an order that exists. A total that's just the sum stays empty, so it follows the prices. */
function fromOrder(o) {
  const auto = o.items.every((l) => l.price != null) && sumOf(o.items, o.delivery_fee) === o.total;
  return {
    f: { name: o.customer_name === 'No name' ? '' : o.customer_name, phone: o.phone, fulfilment: o.fulfilment, area: o.delivery_area, address: o.address, fee: o.delivery_fee ?? '',
      date: o.preferred_date, status: o.status, notes: o.notes, admin_note: o.admin_note, paid_on: o.paid_on, paid_via: o.paid_via, total: auto || o.total == null ? '' : String(o.total) },
    lines: o.items.map((l) => ({ key: nextKey++, id: l.id || '', match: l.id || '', name: l.name, size: l.size || '', qty: String(l.qty), price: l.price ?? '', message: l.message || '' })),
  };
}

/** Adds an order taken by phone, on Instagram or in person, or changes any order. */
export default function OrderForm({ call, order, currency, today, onClose, onSaved, onBill }) {
  const [start] = useState(() => (order ? fromOrder(order) : null));
  const [menu, setMenu] = useState(null); // { products, settings }
  const [f, setF] = useState(start?.f || { name: '', phone: '', fulfilment: 'pickup', area: '', address: '', fee: '', date: today, status: 'confirmed', notes: '', admin_note: '', paid_on: '', paid_via: '', total: '' });
  const [typed, setTyped] = useState([]); // products typed into earlier orders
  const [lines, setLines] = useState(() => start?.lines || [newLine()]);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef(null);
  const [first] = useState(() => JSON.stringify([f, lines]));
  const close = useRef(null);
  close.current = (then = onClose) => { if (JSON.stringify([f, lines]) === first || confirm('Close without saving?')) then(); };

  useEffect(() => {
    const d = dialogRef.current;
    d.showModal();
    const cancel = (e) => { e.preventDefault(); close.current(); };
    d.addEventListener('cancel', cancel);
    // If the menu can't load, items can still be typed in.
    call('/api/menu').then(setMenu).catch(() => setMenu({ products: [], settings: {} }));
    call('/api/admin/typed-items').then(setTyped).catch(() => {});
    return () => d.removeEventListener('cancel', cancel);
  }, []);

  const put = (patch) => { setF((x) => ({ ...x, ...patch })); setErrors((x) => ({ ...x, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) })); };
  const set = (k) => (e) => put({ [k]: e.target.value });
  const setLine = (key, patch) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setErrors((x) => ({ ...x, items: undefined })); };

  const products = menu?.products || [];
  const areas = menu?.settings.delivery_mode === 'areas' ? menu.settings.delivery_areas : [];
  const feeFor = (area) => (menu ? deliveryFee(menu.settings, area) ?? '' : '');
  const suggestions = [...products.map((p) => ({ name: p.name, note: p.available ? '' : 'Sold out' })),
    ...[...typed, ...OFF_MENU.filter((n) => !typed.some((t) => same(t.name, n))).map((name) => ({ name }))].filter((t) => !products.some((p) => same(p.name, t.name)))];
  // A known name brings its price (and sizes) along; a new one is kept as typed and suggested next time.
  const setName = (l, name) => {
    const p = products.find((x) => same(x.name, name));
    const before = p ? null : typed.find((t) => same(t.name, name));
    const match = p ? p.id : before ? `*${before.name}` : '';
    if (match === l.match) return setLine(l.key, { name });
    const size = p?.options[0];
    setLine(l.key, { name, match, id: p?.id || '', message: '', size: size?.label || '', price: (size ? size.price : (p || before)?.price) ?? '' });
  };

  const filled = lines.filter((l) => l.name.trim());
  // Adds up as prices are typed; the order itself only gets a total once every item has a price.
  const priced = filled.filter((l) => l.price !== '');
  const total = priced.length
    ? sumOf(priced, f.fulfilment === 'delivery' ? f.fee : 0)
    : null;

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    const body = { ...f, fee: asPrice(f.fee), total: asPrice(f.total),
      items: filled.map((l) => ({ id: l.id || undefined, name: l.name, size: l.size, qty: l.qty === '' ? 1 : Number(l.qty), price: asPrice(l.price), message: l.message })) };
    try { onSaved(await call(`/api/admin/orders${order ? `/${order.id}` : ''}`, { method: order ? 'PUT' : 'POST', body }), !order); }
    catch (x) { setErrors(x.fields || {}); setMsg(x.message); setBusy(false); }
  }

  const err = (k) => errors[k] && <span className="field-error">{errors[k]}</span>;

  return (
    <dialog ref={dialogRef} className="adm-dialog adm-neworder" aria-labelledby="order-title">
      <form onSubmit={save} noValidate>
        <div className="adm-dialog-head">
          <h2 id="order-title">{order ? `Edit ${order.code}` : 'Add an order'}</h2>
          <button type="button" className="adm-icon" onClick={() => close.current()} aria-label="Close">✕</button>
        </div>
        <div className="adm-neworder-body">
          {!order && <p className="field-hint adm-neworder-hint">Only the item is needed. Skip anything you don't know.</p>}
          {order && (order.phone || order.email || order.status !== 'cancelled') && <div className="adm-contact">
            {order.phone && <><a className="btn btn-ghost adm-sm" href={`tel:${order.phone.replace(/\s/g, '')}`}>Call</a>
              <a className="btn btn-ghost adm-sm" href={`https://wa.me/${waNumber(order.phone)}`} target="_blank" rel="noopener">WhatsApp</a></>}
            {order.email && <a className="btn btn-ghost adm-sm" href={`mailto:${order.email}`}>Email</a>}
            {order.status !== 'cancelled' && <button type="button" className="btn btn-ghost adm-sm" onClick={() => close.current(() => onBill(order))}>Bill</button>}
          </div>}
          <div className="adm-row">
            <Field label="Customer name" optional error={errors.name}><input value={f.name} onChange={set('name')} maxLength={80} autoFocus={!order} />{err('name')}</Field>
            <Field label="Phone" optional error={errors.phone}><input type="tel" value={f.phone} onChange={set('phone')} maxLength={30} />{err('phone')}</Field>
          </div>

          <fieldset className="adm-neworder-items">
            <legend>Items</legend>
            {lines.map((l, i) => {
              const p = products.find((x) => x.id === l.id);
              const sizes = [...new Set([...(p?.options.map((s) => s.label) || []), l.size].filter(Boolean))]; // the menu may have changed since
              return (
                <div className="adm-neworder-line" key={l.key}>
                  <NameBox label={`Item ${i + 1}`} placeholder="Type a product name" maxLength={80} value={l.name} options={suggestions} onChange={(name) => setName(l, name)} />
                  {sizes.length > 0 && (
                    <select className="wide" aria-label={`Size of item ${i + 1}`} value={l.size}
                      onChange={(e) => setLine(l.key, { size: e.target.value, price: p?.options.find((o) => o.label === e.target.value)?.price ?? '' })}>
                      {sizes.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  )}
                  {(p?.allows_message || l.message) && <input className="wide" aria-label={`Message on item ${i + 1}`} placeholder="Message on the cake (optional)" maxLength={60} value={l.message} onChange={(e) => setLine(l.key, { message: e.target.value })} />}
                  <label><span>How many</span><input type="number" min="1" max="999" step="1" inputMode="numeric" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
                  <label><span>Price each ({currency})</span><input type="number" min="0" step="any" inputMode="decimal" value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} /></label>
                  {lines.length > 1 && <button type="button" className="adm-icon" aria-label={`Remove item ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>✕</button>}
                </div>
              );
            })}
            {err('items')}
            {lines.length < 50 && <button type="button" className="adm-link" onClick={() => setLines((ls) => [...ls, newLine()])}>+ Add another item</button>}
          </fieldset>

          <div className="adm-row">
            <Field label="Pickup or delivery">
              <select value={f.fulfilment} onChange={(e) => put({ fulfilment: e.target.value, area: '', fee: e.target.value === 'delivery' ? feeFor('') : '' })}>
                <option value="pickup">Pickup</option><option value="delivery">Delivery</option>
              </select>
            </Field>
            <Field label="For date" error={errors.date} hint="Past dates are fine too."><input type="date" value={f.date} onChange={set('date')} />{err('date')}</Field>
          </div>
          {f.fulfilment === 'delivery' && <>
            <Field label="Address" optional error={errors.address}><input value={f.address} onChange={set('address')} maxLength={300} />{err('address')}</Field>
            <div className="adm-row">
              {(areas.length > 0 || f.area) && (
                <Field label="Area" optional>
                  <select value={f.area} onChange={(e) => put({ area: e.target.value, fee: feeFor(e.target.value) })}>
                    <option value="">Choose an area</option>{[...new Set([...areas.map((a) => a.name), f.area].filter(Boolean))].map((a) => <option key={a}>{a}</option>)}
                  </select>
                </Field>
              )}
              <Field label={`Delivery price (${currency})`} optional error={errors.fee}><input type="number" min="0" step="any" inputMode="decimal" value={f.fee} onChange={set('fee')} />{err('fee')}</Field>
            </div>
          </>}
          <div className="adm-row">
          <Field label="Status">
            <select value={f.status} onChange={set('status')}>{STATUSES.filter(([k]) => order || k !== 'cancelled').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field label={`Final total (${currency})`} optional error={errors.total} hint="Only if it's different from the sum, like a discount."><input type="number" min="0" step="any" inputMode="decimal" value={f.total} placeholder={total != null ? String(total) : ''} onChange={set('total')} />{err('total')}</Field>
          </div>
          <div className="adm-row">
            <Field label="Payment received on" optional error={errors.paid_on}><input type="date" max={today} value={f.paid_on} onChange={set('paid_on')} />{err('paid_on')}</Field>
            <Field label="Paid by" optional>
              <select value={f.paid_via} onChange={(e) => put({ paid_via: e.target.value, ...(e.target.value && !f.paid_on && { paid_on: today }) })}>
                <option value="">Not recorded</option>{[...new Set([...PAID_VIA, f.paid_via].filter(Boolean))].map((v) => <option key={v}>{v}</option>)}
              </select>
            </Field>
          </div>
          <div className="adm-row">
            <Field label="Customer note" optional><input value={f.notes} onChange={set('notes')} maxLength={600} placeholder="e.g. No nuts" /></Field>
            <Field label="Private note" optional><input value={f.admin_note} onChange={set('admin_note')} maxLength={1000} placeholder="e.g. Ordered on Instagram" /></Field>
          </div>
          {order && <History o={order} call={call} />}
        </div>
        <div className="adm-dialog-foot">
          {(total != null || f.total !== '') && <p className="adm-neworder-total">{f.total === '' && priced.length < filled.length ? 'Total so far' : 'Total'} <b>{formatPrice(f.total === '' ? total : f.total, currency)}</b></p>}
          <p className="adm-error" role="alert">{msg}</p>
          <button type="button" className="btn btn-ghost adm-sm" onClick={() => close.current()}>Cancel</button>
          <button type="submit" className="btn btn-primary adm-sm" disabled={busy}>{busy ? 'Saving…' : order ? 'Save changes' : 'Add order'}</button>
        </div>
      </form>
    </dialog>
  );
}

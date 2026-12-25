import NoticeAhead from './NoticeAhead.jsx';
import { useEffect, useRef, useState } from 'react';
import Photo from './Photo.jsx';
import { api, formatPrice, imageProps } from '../api.js';
import { WEEKDAYS, dateProblem, deliveryFee, nextOpenDate } from '../ordering.js';

const CloseIcon = () => <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>;
const BackIcon = () => <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M13 8H3M7 4L3 8l4 4" /></svg>;

const noticeHint = (days, closed) => (days >= 2 ? `Everything is baked to order, so please order at least ${days} days ahead.`
  : days === 1 ? 'Everything is baked to order, so the earliest date is tomorrow.' : 'Everything is baked to order.')
  + (closed.length ? ` Closed on ${closed.map((d) => `${WEEKDAYS[d]}s`).join(' and ')}.` : '');

/** The delivery line under the items: "Delivery (Thamel)  NPR 150". */
const DeliveryRow = ({ fee, area, currency }) => (fee == null ? null : (
  <div className="summary summary-small"><span>Delivery{area ? ` (${area})` : ''}</span><span>{fee ? formatPrice(fee, currency) : 'Free'}</span></div>
));

const localDate = (offsetDays) => {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const CHECKOUT_KEY = 'tss-checkout';

/**
 * The basket drawer has three steps: the box itself, the checkout form, and the
 * confirmation with an order number.
 */
export default function Basket({ open, onClose, lines, settings, setQty, setMessage, remove, clear }) {
  const [step, setStep] = useState('box');
  const [done, setDone] = useState(null);
  const drawerRef = useRef(null), closeRef = useRef(null), lastFocus = useRef(null);

  const n = lines.reduce((s, l) => s + l.qty, 0);
  const allPriced = n > 0 && lines.every((l) => l.unitPrice != null);
  const total = allPriced ? lines.reduce((s, l) => s + l.unitPrice * l.qty, 0) : null;
  const cur = settings.currency;

  // Focus management, scroll lock, Escape and Tab trapping while open.
  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => closeRef.current?.focus(), 60);
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const f = [...drawerRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([type=hidden]):not([tabindex="-1"]), textarea, select')]
          .filter((el) => el.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(t); document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
      lastFocus.current?.focus?.();
    };
  }, [open]);

  // Coming back to the drawer after an order starts a fresh box.
  useEffect(() => { if (open && step === 'done' && n > 0) { setStep('box'); setDone(null); } }, [open]);
  useEffect(() => { if (step === 'checkout' && n === 0) setStep('box'); }, [n, step]);

  const title = step === 'checkout' ? 'Your details' : step === 'done' ? 'Order received' : 'Your box';

  return (
    <>
      <div className={`scrim ${open ? 'open' : ''}`} onClick={onClose} />
      <aside className={`drawer ${open ? 'open' : ''}`} id="basket" role="dialog" aria-modal="true" aria-labelledby="basket-title" aria-hidden={!open} ref={drawerRef}>
        <div className="drawer-head">
          {step === 'checkout' && (
            <button className="icon-btn" type="button" onClick={() => setStep('box')}><BackIcon /><span className="sr-only">Back to your box</span></button>
          )}
          <h2 id="basket-title">{title}</h2>
          <button className="icon-btn" type="button" onClick={onClose} ref={closeRef}><CloseIcon /><span className="sr-only">Close</span></button>
        </div>

        {step === 'box' && (
          <>
            <div className="drawer-body">
              {!n ? (
                <div className="empty"><p>Your box is empty.</p><p>Add a few treats from the menu.</p></div>
              ) : lines.map(({ key, product: p, size, unitPrice, qty, message }) => {
                const label = size ? `${p.name}, ${size}` : p.name;
                return (
                  <div className="line-item" key={key}>
                    <Photo {...imageProps(p.image, 128, 128)} srcSet={undefined} alt="" width="64" height="64" />
                    <div>
                      <h3>{p.name}</h3>
                      {size && <div className="li-size">{size}</div>}
                      <div className="li-price">{unitPrice != null ? `${formatPrice(unitPrice, cur)} each` : 'Price coming soon'}</div>
                      <button className="remove" type="button" onClick={() => remove(key)}>Remove</button>
                    </div>
                    <div className="qty" role="group" aria-label={`Quantity of ${label}`}>
                      <button type="button" onClick={() => setQty(key, qty - 1)} aria-label={`Fewer ${label}`}>−</button>
                      <output aria-live="polite"><span key={qty} className="tick-num">{qty}</span></output>
                      <button type="button" onClick={() => setQty(key, qty + 1)} aria-label={`More ${label}`} disabled={qty >= 99}>+</button>
                    </div>
                    {p.allows_message && (
                      <div className="li-message">
                        <label htmlFor={`msg-${key}`}>Message on the cake <span className="optional">optional</span></label>
                        <input id={`msg-${key}`} value={message} maxLength={60} placeholder="Happy birthday!"
                          onChange={(e) => setMessage(key, e.target.value)} />
                        {qty > 1 && <small>The same message goes on all {qty}. Need different ones? Add them in your order notes.</small>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="drawer-foot">
              <div className="summary"><span>{['fixed', 'areas'].includes(settings.delivery_mode) ? 'Total before delivery' : 'Total'}</span><strong>{!n ? '—' : allPriced ? formatPrice(total, cur) : 'To be confirmed'}</strong></div>
              {settings.ordering_open && n > 0 && <NoticeAhead days={settings.min_notice_days} className="compact" />}
              {settings.ordering_open ? (
                <p className="notice">No payment online. We call to confirm your order, then you pay on pickup or delivery.</p>
              ) : (
                <p className="notice">{settings.closed_message}</p>
              )}
              <div className="drawer-actions">
                <button className="btn btn-primary" type="button" disabled={!n || !settings.ordering_open} onClick={() => setStep('checkout')}>
                  Continue to details
                </button>
              </div>
            </div>
          </>
        )}

        {step === 'checkout' && (
          <CheckoutForm lines={lines} total={total} allPriced={allPriced} settings={settings}
            onDone={(result, details) => { setDone({ ...result, ...details }); clear(); setStep('done'); }} />
        )}

        {step === 'done' && done && <Confirmation done={done} settings={settings} onClose={onClose} />}
      </aside>
    </>
  );
}

function CheckoutForm({ lines, total, allPriced, settings, onDone }) {
  const [form, setForm] = useState(() => {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || '{}'); } catch { /* ignore */ }
    return { name: saved.name || '', phone: saved.phone || '', email: saved.email || '', fulfilment: settings.delivery_mode === 'off' ? 'pickup' : saved.fulfilment || 'pickup',
      address: saved.address || '', area: settings.delivery_areas.some((a) => a.name === saved.area) ? saved.area : '', date: '', notes: '', website: '' };
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  const delivering = form.fulfilment === 'delivery';
  const byArea = delivering && settings.delivery_mode === 'areas';
  const fee = delivering ? deliveryFee(settings, form.area) : null;
  const minDate = localDate(settings.min_notice_days ?? 2);
  const firstOpen = nextOpenDate(minDate, settings) || minDate;
  // Say straight away when a day is closed or full, instead of after "Place order".
  const setDate = (e) => {
    const date = e.target.value;
    setMessage('');
    setForm((f) => ({ ...f, date }));
    setErrors((x) => ({ ...x, date: date && date.length === 10 && date >= '2000' ? dateProblem(date, minDate, settings) || undefined : undefined }));
  };

  const set = (k) => (e) => { setMessage(''); setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); };

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setMessage('');
    try {
      const res = await api('/api/orders', {
        method: 'POST',
        body: { ...form, items: lines.map((l) => ({ id: l.product.id, qty: l.qty, size: l.size, message: l.message })) },
      });
      try {
        localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ name: form.name, phone: form.phone, email: form.email, fulfilment: form.fulfilment, address: form.address, area: form.area }));
      } catch { /* ignore */ }
      onDone(res, { name: form.name, phone: form.phone, fulfilment: form.fulfilment, date: form.date });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.fields?.items || err.message);
      setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
    } finally {
      setBusy(false);
    }
  }

  const field = (k, label, input, hint) => (
    <div className={`field ${errors[k] ? 'has-error' : ''}`}>
      <label htmlFor={`co-${k}`}>{label}</label>
      {input}
      {errors[k] ? <p className="field-error" id={`co-${k}-err`}>{errors[k]}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
  const common = (k) => ({ id: `co-${k}`, name: k, value: form[k], onChange: set(k), 'aria-invalid': errors[k] ? 'true' : undefined,
    'aria-describedby': errors[k] ? `co-${k}-err` : undefined });

  return (
    <form className="checkout" onSubmit={submit} noValidate ref={formRef}>
      <div className="drawer-body">
        <div className="checkout-summary">
          {lines.map((l) => <span key={l.key}>{l.product.name}{l.size ? ` (${l.size})` : ''} × {l.qty}</span>)}
        </div>

        {field('name', 'Your name', <input {...common('name')} autoComplete="name" required maxLength={80} />)}
        {field('phone', 'Phone', <input {...common('phone')} type="tel" autoComplete="tel" inputMode="tel" required maxLength={30} />, "We'll call this number to confirm.")}
        {field('email', <>Email <span className="optional">optional</span></>, <input {...common('email')} type="email" autoComplete="email" maxLength={120} />)}

        <fieldset className={`field choice ${errors.fulfilment ? 'has-error' : ''}`}>
          <legend>How would you like it?</legend>
          <div className="choice-row">
            {[['pickup', 'Pickup'], ...(settings.delivery_mode === 'off' ? [] : [['delivery', 'Delivery']])].map(([v, l]) => (
              <label key={v} className={`choice-opt ${form.fulfilment === v ? 'on' : ''}`}>
                <input type="radio" name="fulfilment" value={v} checked={form.fulfilment === v} onChange={set('fulfilment')} />{l}
              </label>
            ))}
          </div>
        </fieldset>

        {byArea && field('area', 'Your area', (
          <select {...common('area')} required>
            <option value="">Choose your area</option>
            {settings.delivery_areas.map((a) => <option key={a.name} value={a.name}>{a.name} ({a.fee ? formatPrice(a.fee, settings.currency) : 'free'})</option>)}
          </select>
        ))}
        {form.fulfilment === 'delivery' &&
          field('address', 'Delivery address', <textarea {...common('address')} rows={2} autoComplete="street-address" maxLength={300} />, settings.delivery_note)}

        {field('date', form.fulfilment === 'delivery' ? 'Delivery date' : 'Pickup date',
          <input {...common('date')} onChange={setDate} type="date" min={firstOpen} required />, noticeHint(settings.min_notice_days ?? 2, settings.closed_days))}

        {field('notes', <>Notes <span className="optional">optional</span></>, <textarea {...common('notes')} rows={2} maxLength={600} placeholder="A message for a gift, a preferred time…" />)}

        {/* Honeypot: hidden from people, bots tend to fill it in */}
        <div className="hp" aria-hidden="true">
          <label>Website <input name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
        </div>
      </div>

      <div className="drawer-foot">
        <DeliveryRow fee={fee} area={form.area} currency={settings.currency} />
        <div className="summary"><span>Total</span><strong>{allPriced ? formatPrice(total + (fee || 0), settings.currency) : 'To be confirmed'}</strong></div>
        <div className="drawer-actions">
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Placing order…' : 'Place order'}</button>
        </div>
        <p className="status" role="status" aria-live="polite">{message}</p>
      </div>
    </form>
  );
}

function Confirmation({ done, settings, onClose }) {
  const when = new Date(done.date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const wa = settings.whatsapp
    ? `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(`Hello ${settings.shop_name || 'there'}! I just placed order ${done.code}.`)}`
    : null;
  return (
    <>
      <div className="drawer-body">
        <div className="confirm">
          <svg className="confirm-tick" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle pathLength="1" cx="24" cy="24" r="22" /><path pathLength="1" d="M15 25l6.5 6.5L34 18" /></svg>
          <p className="confirm-kicker">Thank you, {done.name.split(' ')[0]}.</p>
          <p className="confirm-code">Order <strong>{done.code}</strong></p>
          <p>We've got your order for {done.fulfilment} on <strong>{when}</strong>. We'll call <strong>{done.phone}</strong> to confirm, then you pay on {done.fulfilment}.</p>
          <ul className="confirm-items">
            {done.items.map((l, i) => (
              <li key={i}>
                <span>{l.name}{l.size ? ` (${l.size})` : ''} × {l.qty}{l.message && <span className="li-note">“{l.message}”</span>}</span>
                <span>{l.price != null ? formatPrice(l.price * l.qty, settings.currency) : '—'}</span>
              </li>
            ))}
          </ul>
          <DeliveryRow fee={done.delivery_fee} area={done.delivery_area} currency={settings.currency} />
          <div className="summary"><span>Total</span><strong>{done.total != null ? formatPrice(done.total, settings.currency) : 'To be confirmed'}</strong></div>
          <p className="field-hint">Keep your order number handy in case you need to reach us.</p>
        </div>
      </div>
      <div className="drawer-foot">
        <div className="drawer-actions">
          {wa && <a className="btn btn-ghost" href={wa} target="_blank" rel="noopener">Message us on WhatsApp</a>}
          <button className="btn btn-primary" type="button" onClick={onClose}>Back to the menu</button>
        </div>
      </div>
    </>
  );
}

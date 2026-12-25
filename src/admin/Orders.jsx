import Baking from './Baking.jsx';
import NotifyCard from './NotifyCard.jsx';
import { useCallback, useEffect, useState } from 'react';
import { formatPrice } from '../api.js';

const STATUSES = [
  ['new', 'New'], ['confirmed', 'Confirmed'], ['ready', 'Ready'], ['completed', 'Completed'], ['cancelled', 'Cancelled'],
];
const label = Object.fromEntries(STATUSES);
// The one obvious next step for each status.
const NEXT = { new: ['confirmed', 'Confirm order'], confirmed: ['ready', 'Mark as ready'], ready: ['completed', 'Mark as completed'] };
const STATUS_HELP = {
  new: 'Call the customer to confirm, then press Confirm order.',
  confirmed: 'Confirmed. When it\u2019s baked and packed, press Mark as ready.',
  ready: 'Ready. Once it\u2019s picked up or delivered and paid, press Mark as completed.',
  completed: 'Done and paid.',
  cancelled: 'This order was cancelled.',
};
// WhatsApp needs the country code; Nepali mobile numbers are 10 digits starting with 9.
const waNumber = (phone) => { const d = phone.replace(/\D/g, ''); return /^9\d{9}$/.test(d) ? '977' + d : d; };

const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtPlaced = (ts) => new Date(ts.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Orders({ call, onNewCount }) {
  const [filter, setFilter] = useState('new');
  const [data, setData] = useState({ orders: [], counts: {} });
  const [currency, setCurrency] = useState('NPR');
  const [state, setState] = useState('loading');
  const [view, setView] = useState('orders'); // or 'baking'

  const load = useCallback(async () => {
    try {
      const o = await call(`/api/admin/orders${filter === 'all' ? '' : `?status=${filter}`}`);
      setData(o); setCurrency(o.currency); setState('ready');
      onNewCount(o.counts.new || 0);
    } catch { setState('error'); }
  }, [filter]);

  useEffect(() => {
    setState('loading'); load();
    const t = setInterval(load, 30000); // pick up new orders without a refresh
    // Also refresh when the app comes back to the front, or a notification is tapped.
    const onVisible = () => document.visibilityState === 'visible' && load();
    const onMessage = (e) => e.data?.type === 'refresh-orders' && load();
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); navigator.serviceWorker?.removeEventListener('message', onMessage); };
  }, [load]);
  const [hideNotify, setHideNotify] = useState(() => localStorage.getItem('tss-hide-notify') === '1');

  const update = async (id, patch) => {
    const updated = await call(`/api/admin/orders/${id}`, { method: 'PATCH', body: patch });
    setData((d) => ({ ...d, orders: d.orders.map((o) => (o.id === id ? updated : o)) }));
    load();
  };

  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);

  return (
    <section>
      <div className="adm-head">
        <h1>Orders</h1>
        <button className="btn btn-ghost adm-sm" type="button" onClick={load} hidden={view === 'baking'}>Refresh</button>
      </div>
      {!hideNotify && <NotifyCard call={call} compact onDismiss={() => { localStorage.setItem('tss-hide-notify', '1'); setHideNotify(true); }} />}
      <div className="adm-view" role="group" aria-label="View">
        {[['orders', 'Orders'], ['baking', 'Baking list']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      {view === 'baking' && <Baking call={call} />}
      {view === 'orders' && <>
      <div className="adm-filters" role="tablist" aria-label="Filter orders by status">
        {[...STATUSES, ['all', 'All']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
            {l} <span>{k === 'all' ? total : data.counts[k] || 0}</span>
          </button>
        ))}
      </div>

      {state === 'error' && <p className="adm-empty">Couldn't load orders. <button className="adm-link" onClick={load}>Try again</button></p>}
      {state === 'ready' && !data.orders.length && (
        <p className="adm-empty">{filter === 'new' ? 'No new orders right now. New ones show up here automatically.' : 'Nothing here.'}</p>
      )}

      <div className="adm-orders">
        {data.orders.map((o) => <OrderCard key={o.id} o={o} currency={currency} call={call} onUpdate={update} />)}
      </div>
      </>}
    </section>
  );
}

/** "Confirmed by Asha · 25 Dec, 12:56", which opens to show every change. */
function History({ o, call }) {
  const [all, setAll] = useState(null);
  useEffect(() => { setAll(null); }, [o.last_at, o.last_what]);
  if (!o.last_who) return null;
  const load = () => call(`/api/admin/orders/${o.id}/history`).then(setAll).catch(() => setAll([]));
  const line = (e) => `${e.what} by ${e.who} · ${fmtPlaced(e.at)}`;
  return (
    <details key={o.last_at + o.last_what} className="adm-history" onToggle={(e) => e.currentTarget.open && !all && load()}>
      <summary>{line({ who: o.last_who, what: o.last_what, at: o.last_at })}</summary>
      <ul>{all ? all.map((e, i) => <li key={i}>{line(e)}</li>) : <li>Loading…</li>}</ul>
    </details>
  );
}

function OrderCard({ o, currency, call, onUpdate }) {
  const [note, setNote] = useState(o.admin_note);
  const [total, setTotal] = useState(o.total ?? '');
  const [msg, setMsg] = useState('');
  useEffect(() => { setNote(o.admin_note); setTotal(o.total ?? ''); }, [o.admin_note, o.total]);

  const save = async (patch, done = 'Saved') => {
    setMsg('');
    try { await onUpdate(o.id, patch); setMsg(done); setTimeout(() => setMsg(''), 2000); }
    catch (e) { setMsg(e.message); }
  };

  const dirty = note !== o.admin_note || String(total) !== String(o.total ?? '');

  return (
    <article className={`adm-order status-${o.status}`}>
      <header>
        <div>
          <p className="adm-code">{o.code}</p>
          <h2>{o.customer_name}</h2>
          <p className="adm-muted">Placed {fmtPlaced(o.created_at)}</p>
        </div>
        <span className={`adm-badge s-${o.status}`}>{label[o.status]}</span>
      </header>

      <div className="adm-contact">
        <a className="btn btn-ghost adm-sm" href={`tel:${o.phone.replace(/\s/g, '')}`}>Call {o.phone}</a>
        <a className="btn btn-ghost adm-sm" href={`https://wa.me/${waNumber(o.phone)}`} target="_blank" rel="noopener">WhatsApp</a>
      </div>

      <dl className="adm-facts">
        {o.email && <div><dt>Email</dt><dd><a href={`mailto:${o.email}`}>{o.email}</a></dd></div>}
        <div><dt>{o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}</dt><dd>{fmtDate(o.preferred_date)}</dd></div>
        {o.address && <div className="wide"><dt>Address</dt><dd>{o.address}</dd></div>}
        {o.notes && <div className="wide"><dt>Customer note</dt><dd>{o.notes}</dd></div>}
      </dl>

      <ul className="adm-lines">
        {o.items.map((l, i) => (
          <li key={i}>
            <span>
              {l.qty} × {l.name}{l.size && <strong className="adm-size"> {l.size}</strong>}
              {l.message && <span className="adm-cake-msg">Message on cake: “{l.message}”</span>}
            </span>
            <span>{l.price != null ? formatPrice(l.price * l.qty, currency) : <em className="adm-muted">price not set</em>}</span>
          </li>
        ))}
        {o.delivery_fee != null && (
          <li><span>Delivery{o.delivery_area && ` (${o.delivery_area})`}</span><span>{o.delivery_fee ? formatPrice(o.delivery_fee, currency) : 'Free'}</span></li>
        )}
      </ul>

      <div className="adm-order-foot">
        <label className="field adm-inline">
          <span>Final total ({currency})</span>
          <input type="number" min="0" step="any" inputMode="decimal" value={total} placeholder="e.g. 1200"
            onChange={(e) => setTotal(e.target.value)} />
        </label>
        <label className="field adm-grow">
          <span>Private note <span className="optional">customers don't see this</span></span>
          <input value={note} maxLength={1000} placeholder="e.g. Delivery charge 150, paid cash" onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn btn-primary adm-sm" type="button" disabled={!dirty}
          onClick={() => save({ admin_note: note, total: total === '' ? null : Number(total) })}>Save total &amp; note</button>
      </div>
      <p className="adm-msg" role="status">{msg}</p>
      <History o={o} call={call} />

      <div className="adm-next">
        <p className="adm-muted">{STATUS_HELP[o.status]}</p>
        <div className="adm-next-actions">
          {o.status === 'new' || o.status === 'confirmed' || o.status === 'ready' ? (
            <button type="button" className="adm-link adm-danger" onClick={() => confirm(`Cancel ${o.customer_name}'s order?`) && save({ status: 'cancelled' }, 'Order cancelled')}>
              Cancel order
            </button>
          ) : (
            <button type="button" className="adm-link" onClick={() => save({ status: 'new' }, 'Moved back to New')}>Move back to New</button>
          )}
          {NEXT[o.status] && (
            <button type="button" className="btn btn-primary adm-sm" onClick={() => save({ status: NEXT[o.status][0] }, `Marked ${label[NEXT[o.status][0]].toLowerCase()}`)}>
              {NEXT[o.status][1]}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

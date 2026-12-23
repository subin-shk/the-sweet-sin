import { useCallback, useEffect, useState } from 'react';
import { formatPrice } from '../api.js';

const STATUSES = [
  ['new', 'New'], ['confirmed', 'Confirmed'], ['ready', 'Ready'], ['completed', 'Completed'], ['cancelled', 'Cancelled'],
];
const label = Object.fromEntries(STATUSES);

const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtPlaced = (ts) => new Date(ts.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Orders({ call, onNewCount }) {
  const [filter, setFilter] = useState('new');
  const [data, setData] = useState({ orders: [], counts: {} });
  const [currency, setCurrency] = useState('NPR');
  const [state, setState] = useState('loading');

  const load = useCallback(async () => {
    try {
      const [o, s] = await Promise.all([
        call(`/api/admin/orders${filter === 'all' ? '' : `?status=${filter}`}`),
        call('/api/admin/settings'),
      ]);
      setData(o); setCurrency(s.currency); setState('ready');
      onNewCount(o.counts.new || 0);
    } catch { setState('error'); }
  }, [filter]);

  useEffect(() => {
    setState('loading'); load();
    const t = setInterval(load, 30000); // pick up new orders without a refresh
    return () => clearInterval(t);
  }, [load]);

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
        <button className="btn btn-ghost adm-sm" type="button" onClick={load}>Refresh</button>
      </div>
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
        {data.orders.map((o) => <OrderCard key={o.id} o={o} currency={currency} onUpdate={update} />)}
      </div>
    </section>
  );
}

function OrderCard({ o, currency, onUpdate }) {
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
        <label className="adm-status">
          <span className="sr-only">Status</span>
          <select value={o.status} onChange={(e) => save({ status: e.target.value }, `Marked ${label[e.target.value].toLowerCase()}`)}>
            {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
      </header>

      <dl className="adm-facts">
        <div><dt>Phone</dt><dd><a href={`tel:${o.phone.replace(/\s/g, '')}`}>{o.phone}</a></dd></div>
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
            <span>{l.price != null ? formatPrice(l.price * l.qty, currency) : 'no price'}</span>
          </li>
        ))}
      </ul>

      <div className="adm-order-foot">
        <label className="field adm-inline">
          <span>Total ({currency})</span>
          <input type="number" min="0" step="any" inputMode="decimal" value={total} placeholder="e.g. 1200"
            onChange={(e) => setTotal(e.target.value)} />
        </label>
        <label className="field adm-grow">
          <span>Private note</span>
          <input value={note} maxLength={1000} placeholder="Delivery charge, call notes…" onChange={(e) => setNote(e.target.value)} />
        </label>
        <button className="btn btn-primary adm-sm" type="button" disabled={!dirty}
          onClick={() => save({ admin_note: note, total: total === '' ? null : Number(total) })}>Save</button>
      </div>
      <p className="adm-msg" role="status">{msg}</p>
    </article>
  );
}

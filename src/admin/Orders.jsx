import OrderForm from './OrderForm.jsx';
import Bill from './Bill.jsx';
import Baking from './Baking.jsx';
import DateFilter, { NO_DATES, dateQuery } from './DateFilter.jsx';
import OrderList, { daySummary, groupByDay, usePhone } from './OrderList.jsx';
import NotifyCard from './NotifyCard.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatPrice } from '../api.js';

const STATUSES = [['new', 'New'], ['confirmed', 'Confirmed'], ['ready', 'Ready'], ['completed', 'Sold'], ['cancelled', 'Cancelled']];
const FILTERS = [...STATUSES.slice(0, 3), ['overdue', 'Overdue'], ...STATUSES.slice(3), ['all', 'All']];
const EMPTY = { new: 'No new orders right now. New ones show up here automatically.', overdue: 'Nothing is overdue.' };
const TO_DO = ['new', 'confirmed', 'ready', 'overdue']; // these are split by day
const MAX = 500; // the most the server sends at once
/** Days since an unfinished order was due, or 0. */
const daysLate = (o, today) => (today && ['new', 'confirmed', 'ready'].includes(o.status) ? Math.max(0, Math.round((Date.parse(today) - Date.parse(o.preferred_date)) / 86400000)) : 0);
const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtPlaced = (ts) => new Date(ts.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const itemsText = (o) => o.items.map((l) => `${l.qty} × ${l.name}${l.size ? ` (${l.size})` : ''}`).join(', ');

// Column: title, and what it sorts by (none = can't be sorted).
const COLUMNS = [
  ['Customer', (o) => o.customer_name.toLowerCase()], ['For', (o) => o.preferred_date], ['Items'], ['Total', (o) => o.total ?? -1],
  ['Paid', (o) => o.paid_on], ['Status', (o) => STATUSES.findIndex(([k]) => k === o.status)], ['Phone'], ['Placed', (o) => o.created_at], [''],
];

export default function Orders({ call, onNewCount, isOwner }) {
  const [filter, setFilter] = useState('new');
  const [dates, setDates] = useState(NO_DATES);
  const [sort, setSort] = useState(null); // { col, down }, or null for the usual order
  const [data, setData] = useState({ orders: [], counts: {} });
  const [currency, setCurrency] = useState('NPR');
  const [state, setState] = useState('loading');
  const [view, setView] = useState('orders'); // or 'baking'
  const [editing, setEditing] = useState(null); // an order, or 'new'
  const [bill, setBill] = useState(null);
  const [msg, setMsg] = useState('');
  const latest = useRef(0);
  const phone = usePhone();
  const [showDates, setShowDates] = useState(false); // on a phone the date filter stays out of the way

  const query = new URLSearchParams(Object.entries({ ...(filter !== 'all' && { status: filter }), ...dateQuery(dates, data.today) }).filter(([, v]) => v)).toString();
  const load = useCallback(async () => {
    const mine = ++latest.current; // a slow answer for an earlier filter is ignored
    try {
      const o = await call(`/api/admin/orders${query && `?${query}`}`);
      if (mine !== latest.current) return;
      setData(o); setCurrency(o.currency); setState('ready');
      onNewCount(o.new_count);
    } catch { if (mine === latest.current) setState('error'); }
  }, [query]);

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

  const flash = (text) => { setMsg(text); setTimeout(() => setMsg(''), 3000); };
  const setStatus = async (o, status) => {
    if (status === 'cancelled' && !confirm(`Cancel this order${o.customer_name === 'No name' ? '' : ` from ${o.customer_name}`}?`)) return;
    try {
      await call(`/api/admin/orders/${o.id}`, { method: 'PATCH', body: { status } });
      flash(`${o.code} moved to ${STATUSES.find(([k]) => k === status)[1]}`);
    } catch (e) { flash(e.message); }
    load();
  };
  const onSaved = (o, isNew) => {
    setEditing(null); setView('orders'); flash(`${o.code} ${isNew ? 'added' : 'saved'}`);
    if (isNew && (dates.preset || filter !== o.status)) { setDates(NO_DATES); setFilter(o.status); } else load();
  };

  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);
  const by = sort && COLUMNS[sort.col][1];
  const rows = by ? [...data.orders].sort((a, b) => { const x = by(a), y = by(b); return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1); }) : data.orders;
  // First tap sorts up, second down, third goes back to the usual order.
  const sortBy = (col) => setSort((s) => (s?.col !== col ? { col, down: false } : s.down ? null : { col, down: true }));

  const statusPick = (o) => (
    <select className={`s-${o.status}`} aria-label={`Status of ${o.code}`} value={o.status} onChange={(e) => setStatus(o, e.target.value)}>
      {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
  const actions = (o) => <>
    <button type="button" className="adm-link" aria-label={`Edit ${o.code}`} onClick={() => setEditing(o)}>Edit</button>
    {o.status !== 'cancelled' && <button type="button" className="adm-link" aria-label={`Bill for ${o.code}`} onClick={() => setBill(o)}>Bill</button>}
  </>;
  // Sorting by a column puts everything in one list, until the sorting is taken off again.
  const groups = TO_DO.includes(filter) && !by && data.today ? groupByDay(rows, data.today, fmtDate) : [{ name: '', orders: rows }];

  return (
    <section>
      <div className="adm-head">
        <h1>Orders</h1>
        <div className="adm-head-actions">
          <button className="btn btn-ghost adm-sm" type="button" onClick={load} hidden={view === 'baking'}>Refresh</button>
          {isOwner && <a className="btn btn-ghost adm-sm" href="/api/admin/backup/orders" download title="Every order, as a CSV file that opens in Excel">Export</a>}
          <button className="btn btn-primary adm-sm" type="button" onClick={() => setEditing('new')} disabled={!data.today}>Add order</button>
        </div>
      </div>
      {editing && <OrderForm key={editing.id || 'new'} call={call} order={editing === 'new' ? null : editing} currency={currency} today={data.today} onClose={() => setEditing(null)} onSaved={onSaved} onBill={(o) => { setEditing(null); setBill(o); }} />}
      {bill && <Bill o={bill} currency={currency} call={call} onClose={() => setBill(null)} />}
      {!hideNotify && <NotifyCard call={call} compact onDismiss={() => { localStorage.setItem('tss-hide-notify', '1'); setHideNotify(true); }} />}
      <div className="adm-view-row">
      <div className="adm-view" role="group" aria-label="View">
        {[['orders', 'Orders'], ['baking', 'Baking list']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      {phone && view === 'orders' && <button type="button" className={`adm-dates-btn ${dates.preset ? 'on' : ''}`} aria-expanded={showDates || !!dates.preset}
        onClick={() => { setDates(NO_DATES); setShowDates(!showDates && !dates.preset); }}>{dates.preset ? 'Clear dates' : 'Dates'}</button>}
      </div>
      {view === 'baking' && <Baking call={call} />}
      {view === 'orders' && <>
        <div className="adm-filters" role="group" aria-label="Filter orders by status">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} className={`${filter === k ? 'on' : ''} ${k === 'overdue' && data.overdue ? 'is-late' : ''}`} onClick={() => setFilter(k)}>
              {l} <span>{k === 'all' ? total : k === 'overdue' ? data.overdue || 0 : data.counts[k] || 0}</span>
            </button>
          ))}
        </div>
        {(!phone || showDates || dates.preset) && <DateFilter value={dates} onChange={setDates} />}
        <p className="adm-msg" role="status">{msg}</p>

        {state === 'error' && <p className="adm-empty">Couldn't load orders. <button className="adm-link" onClick={load}>Try again</button></p>}
        {state === 'ready' && !rows.length && <p className="adm-empty">{dates.preset ? 'No orders for these dates.' : EMPTY[filter] || 'Nothing here.'}</p>}

        {phone && rows.length > 0 && <OrderList orders={data.orders} today={data.today} currency={currency} grouped={TO_DO.includes(filter)}
          fmtDate={fmtDate} itemsText={itemsText} daysLate={daysLate} statusPick={statusPick} actions={actions} onEdit={setEditing} />}
        {!phone && rows.length > 0 && (
          <div className="adm-sheet" tabIndex="0" role="region" aria-label="Orders table">
            <table>
              <thead><tr>
                {COLUMNS.map(([name, key], i) => (
                  <th key={i} aria-sort={sort?.col === i ? (sort.down ? 'descending' : 'ascending') : undefined} className={name === 'Total' ? 'num' : undefined}>
                    {key ? <button type="button" onClick={() => sortBy(i)}>{name}<span aria-hidden="true">{sort?.col === i ? (sort.down ? ' ↓' : ' ↑') : ''}</span></button> : name || <span className="adm-hide">Actions</span>}
                  </th>
                ))}
              </tr></thead>
              {groups.map((g) => <tbody key={g.name}>
                {g.name && <tr className="day"><th colSpan={COLUMNS.length} scope="rowgroup"><div className={g.late ? 'is-late' : ''}>{g.name} <span>{daySummary(g, currency)}</span></div></th></tr>}
                {g.orders.map((o) => {
                  const late = daysLate(o, data.today);
                  return (
                    <tr key={o.id} onClick={(e) => !e.target.closest('a,button,select') && setEditing(o)}>
                      <th scope="row"><button type="button" onClick={() => setEditing(o)} title={o.customer_name}>{o.customer_name}</button><small>{o.code}</small></th>
                      <td>{fmtDate(o.preferred_date)}<small className={late ? 'is-late' : ''}>{late ? `${late} day${late === 1 ? '' : 's'} late` : o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}</small></td>
                      <td className="items" title={itemsText(o)}><span>{itemsText(o)}</span></td>
                      <td className="num">{o.total != null ? formatPrice(o.total) : '–'}</td>
                      <td>{o.paid_on || o.paid_via ? <>{o.paid_on ? fmtDate(o.paid_on) : 'Paid'}<small>{o.paid_via}</small></> : '–'}</td>
                      <td>{statusPick(o)}</td>
                      <td>{o.phone ? <a href={`tel:${o.phone.replace(/\s/g, '')}`}>{o.phone}</a> : '–'}</td>
                      <td>{fmtPlaced(o.created_at)}</td>
                      <td className="acts">{actions(o)}</td>
                    </tr>
                  );
                })}
              </tbody>)}
            </table>
          </div>
        )}
        {rows.length === MAX && <p className="field-hint">Showing {MAX} orders. Filter by date to see others.</p>}
      </>}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { formatPrice } from '../api.js';

/** True while the screen is phone-sized (the same width the styles switch at). */
export function usePhone() {
  const [phone, setPhone] = useState(() => matchMedia('(max-width:760px)').matches);
  useEffect(() => {
    const m = matchMedia('(max-width:760px)');
    const on = () => setPhone(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

/** Orders split into Overdue, Today, Tomorrow and later days, soonest first. */
export function groupByDay(orders, today, fmtDate) {
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const groups = new Map();
  for (const o of [...orders].sort((a, b) => a.preferred_date.localeCompare(b.preferred_date) || a.id - b.id)) {
    const d = o.preferred_date;
    const name = d < today ? 'Overdue' : d === today ? 'Today' : d === tomorrow ? 'Tomorrow' : fmtDate(d);
    if (!groups.has(name)) groups.set(name, { name, late: d < today, orders: [] });
    groups.get(name).orders.push(o);
  }
  return [...groups.values()];
}

/** "2 orders · NPR 3,300", without the sum if any order has no total yet. */
export function daySummary({ orders }, currency) {
  const total = orders.every((o) => o.total != null) ? orders.reduce((n, o) => n + o.total, 0) : null;
  return `${orders.length} order${orders.length === 1 ? '' : 's'}${total != null ? ` · ${formatPrice(total, currency)}` : ''}`;
}

/** The orders on a phone: short blocks instead of a table that has to be scrolled sideways. */
export default function OrderList({ orders, today, currency, grouped, fmtDate, itemsText, daysLate, statusPick, actions, onEdit }) {
  const block = (o, withDate) => {
    const late = daysLate(o, today);
    const date = [withDate && (o.preferred_date === today ? 'Today' : fmtDate(o.preferred_date)), late > 0 && `${late} day${late === 1 ? '' : 's'} late`].filter(Boolean).join(', ');
    const paid = o.paid_on || o.paid_via;
    return (
      <li key={o.id} onClick={(e) => !e.target.closest('a,button,select') && onEdit(o)}>
        <div className="top"><button type="button" onClick={() => onEdit(o)}>{o.customer_name}</button><b>{o.total != null ? formatPrice(o.total) : 'No total'}</b></div>
        <p className="items">{itemsText(o)}</p>
        <p className="info">{date && <span className={late ? 'is-late' : ''}>{date} · </span>}{o.fulfilment === 'delivery' && 'Delivery · '}<span className={paid ? 'is-paid' : ''}>{paid ? 'Paid' : 'Not paid'}</span></p>
        <div className="end"><div className="acts">{actions(o)}</div>{statusPick(o)}</div>
      </li>
    );
  };
  if (!grouped) return <ul className="adm-olist">{orders.map((o) => block(o, true))}</ul>;
  return groupByDay(orders, today, fmtDate).map((g) => (
    <section key={g.name} className="adm-oday">
      <h2 className={g.late ? 'is-late' : ''}>{g.name}<span>{daySummary(g, currency)}</span></h2>
      <ul className="adm-olist">{g.orders.map((o) => block(o, g.late))}</ul>
    </section>
  ));
}

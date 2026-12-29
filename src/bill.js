import { niceDay } from './ordering.js';

/** The amounts on a bill. When the owner set a different final total, the gap shows as a discount or an extra charge. */
export function billOf(o) {
  const priced = o.items.every((l) => l.price != null);
  const sum = priced ? o.items.reduce((n, l) => n + l.price * l.qty, 0) + (o.delivery_fee || 0) : null;
  const total = o.total ?? null;
  const gap = priced && total != null ? Math.round((total - sum) * 100) / 100 : 0;
  return { sum, total, gap };
}

export const paidLine = (o) => (o.paid_on || o.paid_via
  ? `Paid${o.paid_on ? ` on ${niceDay(o.paid_on)}` : ''}${o.paid_via && o.paid_via !== 'Other' ? ` by ${o.paid_via}` : ''}` : '');

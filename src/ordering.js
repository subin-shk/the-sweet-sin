/** Which dates customers can pick, and what delivery costs. Shared by the shop (to help) and the server (to decide). */
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DELIVERY_MODES = ['ask', 'free', 'fixed', 'areas', 'off'];

const utc = (date) => new Date(date + 'T00:00:00Z');
export const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(+utc(d)) && utc(d).toISOString().slice(0, 10) === d;
const addDays = (date, n) => new Date(+utc(date) + n * 86400000).toISOString().slice(0, 10);
export const niceDay = (date) => utc(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Why a date can't be picked, or ''. rules: { closed_days, closed_dates, full_dates } */
function whyClosed(date, rules) {
  const day = utc(date).getUTCDay();
  const holiday = (rules.closed_dates || []).find((h) => date >= h.from && date <= h.to);
  if (holiday) return `We're closed on ${niceDay(date)}${holiday.note ? ` (${holiday.note})` : ''}.`;
  if ((rules.closed_days || []).includes(day)) return `We're closed on ${WEEKDAYS[day]}s.`;
  if ((rules.full_dates || []).includes(date)) return `${niceDay(date)} is fully booked.`;
  return '';
}

/** The first date from `from` that customers can pick, or null if none in the next year. */
export function nextOpenDate(from, rules) {
  for (let i = 0, d = from; i < 366; i++, d = addDays(d, 1)) if (!whyClosed(d, rules)) return d;
  return null;
}

/** '' if the date is fine, or a message that also says which date would work. */
export function dateProblem(date, earliest, rules) {
  const next = nextOpenDate(earliest, rules);
  if (!next) return "We don't have any open dates right now. Please contact us.";
  if (!isDate(date)) return 'Please choose a date.';
  if (date < earliest) return `The earliest date we can do is ${niceDay(next)}.`;
  const why = whyClosed(date, rules);
  if (!why) return '';
  const after = nextOpenDate(date, rules);
  return after ? `${why} The next open day is ${niceDay(after)}.` : why;
}

/** Delivery cost: a number, or null when it's agreed on the phone or not known yet. */
export function deliveryFee(s, area) {
  if (s.delivery_mode === 'free') return 0;
  if (s.delivery_mode === 'fixed') return s.delivery_fee;
  if (s.delivery_mode === 'areas') return s.delivery_areas.find((a) => a.name === area)?.fee ?? null;
  return null;
}

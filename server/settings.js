import { DEFAULT_BRAND, FONT_STYLES, isColor, isTheme } from '../src/brand.js';
import { DEFAULT_SECTIONS, cleanContent, fullContent } from '../src/content.js';
import { DELIVERY_MODES, isDate } from '../src/ordering.js';

/** Turns the settings table (all text) into what the shop and admin use, and checks what admin saves. */
const PLAIN = ['shop_name', 'shop_tagline', 'shop_font', 'shop_theme', 'shop_color', 'currency', 'instagram', 'whatsapp', 'email', 'closed_message', 'delivery_note'];

export const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const parse = (json, fallback) => { try { return JSON.parse(json) ?? fallback; } catch { return fallback; } };
export const noticeDays = (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 30) : 2; };
export const shopName = (s) => s.shop_name || 'The Sweet Sin';
export const emailList = (v) => str(v, 300).split(/[,;\s]+/).filter(Boolean);
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const sectionsOf = (s) => parse(s.menu_sections, DEFAULT_SECTIONS);
export const dailyLimit = (s) => Math.max(0, Number.parseInt(s.daily_limit, 10) || 0);

/** Safe to send to customers. */
export function publicSettings(s, today) {
  return {
    ...Object.fromEntries(PLAIN.map((k) => [k, s[k] ?? ''])),
    ordering_open: s.ordering_open === '1',
    min_notice_days: noticeDays(s.min_notice_days),
    closed_days: parse(s.closed_days, []),
    closed_dates: parse(s.closed_dates, []).filter((h) => h.to >= today),
    delivery_mode: DELIVERY_MODES.includes(s.delivery_mode) ? s.delivery_mode : 'ask',
    delivery_fee: Number(s.delivery_fee) || 0,
    delivery_areas: parse(s.delivery_areas, []),
    sections: sectionsOf(s),
    content: fullContent(parse(s.shop_content, {})),
  };
}

const money = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const badMoney = (n) => !(Number.isFinite(n) && n >= 0 && n < 1e6);

/** Checks a save from admin. Returns { values } to store, or { error, fields }. The newer settings keep their value if not sent. */
export function readSettings(b, old, today) {
  const fail = (error, field) => ({ error, fields: field ? { [field]: error } : {} });
  const now = publicSettings(old, today);
  const has = (k) => b[k] !== undefined;

  const v = {
    shop_name: str(b.shop_name, 30),
    shop_tagline: str(b.shop_tagline, 30),
    shop_font: FONT_STYLES.some((x) => x.id === b.shop_font) ? b.shop_font : DEFAULT_BRAND.shop_font,
    shop_theme: isTheme(b.shop_theme) ? b.shop_theme : DEFAULT_BRAND.shop_theme,
    shop_color: isColor(b.shop_color) ? b.shop_color : DEFAULT_BRAND.shop_color,
    currency: str(b.currency, 8),
    instagram: str(b.instagram, 60).replace(/^@/, ''),
    whatsapp: str(b.whatsapp, 20).replace(/[^\d]/g, ''),
    email: str(b.email, 120),
    ordering_open: b.ordering_open ? '1' : '0',
    closed_message: str(b.closed_message, 300),
    delivery_note: str(b.delivery_note, 300),
    min_notice_days: String(noticeDays(b.min_notice_days)),
    notify_email: emailList(b.notify_email).join(', '),
  };
  if (v.shop_name.length < 2) return fail('The shop needs a name.', 'shop_name');
  const badAlert = emailList(b.notify_email).find((e) => !validEmail(e));
  if (badAlert) return fail(`"${badAlert}" doesn't look like an email address.`, 'notify_email');
  if (v.email && !validEmail(v.email)) return fail('That email looks incomplete.', 'email');

  // Closed days, holidays and the daily limit
  const days = has('closed_days') && Array.isArray(b.closed_days) ? [...new Set(b.closed_days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : now.closed_days;
  if (days.length === 7) return fail('Choose at least one day you are open. To stop all orders, pause them instead.', 'closed_days');
  v.closed_days = JSON.stringify(days);
  const holidays = [];
  for (const h of has('closed_dates') && Array.isArray(b.closed_dates) ? b.closed_dates.slice(0, 40) : now.closed_dates) {
    const from = h?.from, to = h?.to || from;
    if (!isDate(from) || !isDate(to)) return fail('Choose the dates for each holiday, or remove it.', 'closed_dates');
    if (to < from) return fail('A holiday ends before it starts. Check the dates.', 'closed_dates');
    if (to >= today) holidays.push({ from, to, note: str(h.note, 40) });
  }
  v.closed_dates = JSON.stringify(holidays.sort((a, c) => a.from.localeCompare(c.from)));
  if (has('morning_summary')) v.morning_summary = b.morning_summary ? '1' : '0';
  if (has('daily_limit')) {
    const n = b.daily_limit === '' || b.daily_limit === null ? 0 : Number(b.daily_limit);
    if (!Number.isInteger(n) || n < 0 || n > 999) return fail('The most orders in a day must be a whole number, or empty for no limit.', 'daily_limit');
    v.daily_limit = String(n);
  }

  // Delivery
  v.delivery_mode = DELIVERY_MODES.includes(b.delivery_mode) ? b.delivery_mode : now.delivery_mode;
  const fee = has('delivery_fee') ? money(b.delivery_fee) : now.delivery_fee;
  if (v.delivery_mode === 'fixed' && badMoney(fee)) return fail('Enter the delivery price.', 'delivery_fee');
  v.delivery_fee = String(badMoney(fee) ? 0 : fee);
  const areas = (has('delivery_areas') && Array.isArray(b.delivery_areas) ? b.delivery_areas.slice(0, 40) : now.delivery_areas)
    .map((a) => ({ name: str(a?.name, 40), fee: money(a?.fee) })).filter((a) => a.name || !Number.isNaN(a.fee));
  if (v.delivery_mode === 'areas') {
    if (!areas.length) return fail('Add at least one delivery area.', 'delivery_areas');
    if (areas.some((a) => !a.name || badMoney(a.fee))) return fail('Every delivery area needs a name and a price. Use 0 for free.', 'delivery_areas');
    if (new Set(areas.map((a) => a.name.toLowerCase())).size !== areas.length) return fail('Two delivery areas have the same name.', 'delivery_areas');
  }
  v.delivery_areas = JSON.stringify(areas.filter((a) => a.name && !badMoney(a.fee)));

  const content = cleanContent(b.content, parse(old.shop_content, {}));
  if (content.announcement.on && !content.announcement.text) return fail('Write the announcement first, or turn it off.', 'announcement');
  v.shop_content = JSON.stringify(content);
  return { values: v };
}

/** Checks the menu sections. `used` = section ids that still have items. */
export function readSections(list, old, used, makeId) {
  if (!Array.isArray(list) || !list.length) return { error: 'Your menu needs at least one section.' };
  if (list.length > 12) return { error: 'That is a lot of sections. 12 is the most.' };
  const sections = [];
  for (const x of list) {
    const name = str(x?.name, 40);
    if (!name) return { error: 'Give every section a name.' };
    if (sections.some((y) => y.name.toLowerCase() === name.toLowerCase())) return { error: `Two sections are called "${name}".` };
    let id = old.some((o) => o.id === x.id) && !sections.some((y) => y.id === x.id) ? x.id : null;
    if (!id) {
      const taken = new Set([...old, ...sections].map((y) => y.id));
      const start = makeId(name);
      id = start;
      for (let n = 2; taken.has(id); n++) id = `${start}-${n}`;
    }
    sections.push({ id, name, title: str(x.title, 60), note: str(x.note, 200) });
  }
  const lost = old.find((o) => used.includes(o.id) && !sections.some((x) => x.id === o.id));
  if (lost) return { error: `"${lost.name}" still has items in it. Move or delete them first.` };
  return { sections };
}

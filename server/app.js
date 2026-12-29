import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { openDb } from './db.js';
import { checkPassword, createAuth, hashPassword, rateLimit } from './auth.js';
import { orderEmail } from './mailer.js';
import { createPush } from './push.js';
import { themeVars } from '../src/brand.js';
import { createJobs } from './jobs.js';
import { headStart, shareTags } from './share.js';
import { BackupError, fullBackup, ordersCsv, restoreBackup } from './backup.js';
import { dateProblem, deliveryFee, isDate } from '../src/ordering.js';
import { dailyLimit, emailList, noticeDays, parse, publicSettings, readSections, readSettings, sectionsOf, str } from './settings.js';
import { inlineScriptHashes, isRealImage, sameOriginWrites, securityHeaders } from './security.js';

import { ORDER_STATUSES, UPLOAD_NAME } from './rules.js';
const MAX_STAFF = 10;
const MESSAGE_MAX = 60;

// Dates are the shop's dates (Nepal), whatever timezone the server runs in.
const shopDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + offsetDays * 86400000));
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const MAX_UPLOAD_MB = 5;
const MAX_BACKUP_MB = 60;

/**
 * Builds the Express app. Kept separate from index.js so tests can start it on
 * a throwaway data directory. databaseUrl/databaseToken point at a hosted
 * database (Turso); without them a local file in dataDir is used.
 */
export async function createApp({ dataDir, databaseUrl, databaseToken, distDir, adminPassword, sessionSecret, secureCookies = false, mailer = { configured: false }, siteUrl = '', ordersPerTenMinutes = 8,
  alertRetryDelays = [60_000, 5 * 60_000, 15 * 60_000], trustProxy = 1, pushSend, awakeUrl = siteUrl } = {}) {
  const db = await openDb({ dataDir, url: databaseUrl, authToken: databaseToken });
  const push = await createPush(db, pushSend ? { send: pushSend } : {});
  // "Sign out on all devices" counter. Kept in memory for speed (there is one server)
  // and saved to the database so it survives restarts.
  let epoch = (await db.get("SELECT value FROM settings WHERE key = 'session_epoch'"))?.value ?? '0';
  // People with an orders-only login (Settings → Staff). In memory because every request checks it.
  let staff = [];
  const loadStaff = async () => { staff = await db.all('SELECT id, name, hash, version FROM staff ORDER BY created_at, name'); };
  await loadStaff();
  const auth = createAuth({
    password: adminPassword, secret: sessionSecret, secureCookies,
    getEpoch: () => epoch,
    bumpEpoch: () => { epoch = String(Number(epoch) + 1); },
    findStaff: (version) => staff.find((p) => p.version === version),
  });

  const app = express();
  app.disable('x-powered-by');
  // How many proxies (e.g. the host's load balancer) sit in front of the app; this
  // decides which IP address the rate limits see. 0 = none (the app faces the internet).
  app.set('trust proxy', trustProxy);
  app.use(securityHeaders({
    production: secureCookies,
    scriptHashes: inlineScriptHashes(distDir && path.join(distDir, 'index.html')),
  }));
  // For uptime monitors (and keeping a free server awake); touches nothing.
  app.get('/api/health', (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }));
  app.use('/api', sameOriginWrites);
  app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 300, message: 'Too many requests. Please slow down.' }));
  app.use(express.json({ limit: '64kb' }));

  /* ---------------- helpers ---------------- */
  const getSettings = async () => Object.fromEntries((await db.all('SELECT key, value FROM settings')).map((r) => [r.key, r.value]));
  // All settings, also kept in memory so sending the page never waits for the database.
  let look = await getSettings();
  const shopSettings = async (s) => publicSettings(s ?? await getSettings(), shopDate());
  const saveSettings = async (values) => {
    await db.batch(Object.entries(values).map(([k, v]) => ['INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, v]]));
    look = { ...look, ...values };
  };
  // Admin also sees where alerts go, the daily limit, and whether the server can send email at all.
  const adminSettings = async () => {
    const s = await getSettings();
    return { ...await shopSettings(s), notify_email: s.notify_email ?? '', daily_limit: dailyLimit(s) || '', morning_summary: s.morning_summary !== '0',
      email_configured: !!mailer.configured, email_accounts: mailer.accounts || [] };
  };
  const adminUrl = siteUrl ? `${siteUrl.replace(/\/+$/, '')}/admin#orders` : '';

  // Fire-and-forget: a failed email never blocks or undoes an order. The mailer
  // already falls back across accounts; if every account fails, try again later.
  // Resolves true once sent, false if it gave up (or alerts are off).
  async function sendOrderAlert(order, attempt = 0) {
    const s = await getSettings();
    const to = emailList(s.notify_email);
    if (!mailer.configured || !to.length) return false;
    const mail = orderEmail(order, { currency: s.currency, adminUrl });
    return mailer.send({ to: to.join(', '), replyTo: order.email || undefined, ...mail })
      .then(() => true)
      .catch((err) => {
        const delay = alertRetryDelays[attempt];
        console.error(`[email] Order alert for ${order.code} failed on every account: ${err.message}`
          + (delay != null ? ` Retrying in ${Math.round(delay / 1000)}s.` : ' Giving up; the order is waiting in admin.'));
        if (delay == null) return false;
        return new Promise((resolve) => setTimeout(resolve, delay).unref?.()).then(() => sendOrderAlert(order, attempt + 1));
      });
  }
  // What a new-order notification says: short enough for a lock screen.
  const orderPush = (o, currency) => {
    const shown = o.items.slice(0, 4).map((l) => `${l.qty}× ${l.name}${l.size ? ` (${l.size})` : ''}`);
    const more = o.items.length - shown.length;
    // Push services reject messages over about 4 KB, so long orders are cut short.
    const items = shown.join(', ') + (more > 0 ? `, and ${more} more` : '');
    const when = new Date(o.preferred_date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    const total = o.total != null ? ` · ${currency ? currency + ' ' : ''}${Number(o.total).toLocaleString('en-IN')}` : '';
    return { title: `New order from ${o.customer_name}`, body: `${items}\n${o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'} ${when}${total}`,
      url: '/admin#orders', tag: o.code };
  };
  const rowToProduct = (r) => ({
    id: r.id, name: r.name, description: r.description, section: r.section, price: r.price,
    image: r.image, image_alt: r.image_alt, tag: r.tag,
    available: !!r.available, visible: !!r.visible, sort: r.sort,
    options: JSON.parse(r.options || '[]'), allows_message: !!r.allows_message,
  });
  const rowToOrder = (r) => ({ ...r, items: JSON.parse(r.items) });
  const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'item';
  const newCode = async () => {
    for (;;) {
      const code = 'TSS-' + crypto.randomInt(0, 36 ** 5).toString(36).toUpperCase().padStart(5, '0');
      if (!await db.get('SELECT 1 FROM orders WHERE code = ?', [code])) return code;
    }
  };

  /* ---------------- public API ---------------- */
  app.get('/api/menu', async (req, res) => {
    const products = (await db.all('SELECT * FROM products WHERE visible = 1 ORDER BY section, sort, created_at')).map(rowToProduct);
    const settings = await getSettings();
    // Days that already have as many orders as the owner wants.
    const limit = dailyLimit(settings);
    const full_dates = limit ? (await db.all(`SELECT preferred_date d FROM orders WHERE status <> 'cancelled' AND preferred_date >= ?
      GROUP BY preferred_date HAVING COUNT(*) >= ?`, [shopDate(), limit])).map((r) => r.d) : [];
    res.set('Cache-Control', 'no-store').json({ products, settings: { ...await shopSettings(settings), full_dates } });
  });

  const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: ordersPerTenMinutes, message: 'Too many orders from this connection. Please try again in a few minutes.' });
  app.post('/api/orders', orderLimiter, async (req, res) => {
    const b = req.body ?? {};
    if (b.website) return res.status(400).json({ error: 'Something went wrong.' }); // honeypot
    const settings = await getSettings();
    if (settings.ordering_open !== '1') return res.status(409).json({ error: settings.closed_message || 'Ordering is closed right now.' });

    const name = str(b.name, 80);
    const phone = str(b.phone, 30);
    const email = str(b.email, 120);
    const fulfilment = b.fulfilment === 'delivery' ? 'delivery' : b.fulfilment === 'pickup' ? 'pickup' : '';
    const address = str(b.address, 300);
    const shop = await shopSettings(settings);
    const area = fulfilment === 'delivery' && shop.delivery_mode === 'areas' ? str(b.area, 40) : '';
    const date = str(b.date, 10);
    const notes = str(b.notes, 600);

    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your name.';
    if (!/^[+\d][\d\s-]{6,}$/.test(phone)) errors.phone = 'Please enter a phone number we can call.';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'That email looks incomplete.';
    if (!fulfilment) errors.fulfilment = 'Choose pickup or delivery.';
    if (fulfilment === 'delivery' && shop.delivery_mode === 'off') errors.fulfilment = 'We only do pickup right now.';
    if (fulfilment === 'delivery' && shop.delivery_mode === 'areas' && !shop.delivery_areas.some((a) => a.name === area)) errors.area = 'Choose your area.';
    if (fulfilment === 'delivery' && address.length < 6) errors.address = 'Please add a delivery address.';
    const limit = dailyLimit(settings);
    const isFull = limit && (await db.get("SELECT COUNT(*) n FROM orders WHERE preferred_date = ? AND status <> 'cancelled'", [date])).n >= limit;
    const badDate = dateProblem(date, shopDate(noticeDays(settings.min_notice_days)), { ...shop, full_dates: isFull ? [date] : [] });
    if (badDate) errors.date = badDate;

    const rawItems = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
    const lines = [];
    for (const it of rawItems) {
      const qty = Number.parseInt(it?.qty, 10);
      if (!it || typeof it.id !== 'string' || !(qty >= 1 && qty <= 99)) continue;
      const p = await db.get('SELECT * FROM products WHERE id = ? AND visible = 1', [it.id]);
      if (!p) { errors.items = 'Something in your box is no longer on the menu.'; continue; }
      if (!p.available) { errors.items = `${p.name} is sold out right now.`; continue; }
      const line = { id: p.id, name: p.name, price: p.price, qty };
      const options = JSON.parse(p.options || '[]');
      if (options.length) {
        const opt = options.find((o) => o.label === it.size);
        if (!opt) { errors.items = `Choose a size for ${p.name}.`; continue; }
        line.size = opt.label;
        line.price = opt.price;
      }
      if (p.allows_message) {
        const message = str(it.message, MESSAGE_MAX);
        if (message) line.message = message;
      }
      lines.push(line);
    }
    if (!lines.length && !errors.items) errors.items = 'Your box is empty.';
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted details.', fields: errors });

    const fee = fulfilment === 'delivery' ? deliveryFee(shop, area) : null;
    const total = lines.every((l) => l.price != null) ? lines.reduce((s, l) => s + l.price * l.qty, 0) + (fee || 0) : null;
    const code = await newCode();
    // The limit is checked again as the order is saved, so two people can't both take the last place.
    const made = await db.run(`INSERT INTO orders (code,customer_name,phone,email,fulfilment,address,preferred_date,notes,items,total,delivery_fee,delivery_area)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ? = 0 OR (SELECT COUNT(*) FROM orders WHERE preferred_date = ? AND status <> 'cancelled') < ?`,
    [code, name, phone, email, fulfilment, fulfilment === 'delivery' ? address : '', date, notes, JSON.stringify(lines), total, fee, area, limit, date, limit]);
    if (!made.rowsAffected) {
      return res.status(422).json({ error: 'Please check the highlighted details.', fields: { date: 'That day just filled up. Please choose another date.' } });
    }
    const saved = await db.get('SELECT * FROM orders WHERE code = ?', [code]);
    app.locals.lastAlert = sendOrderAlert(rowToOrder(saved));
    app.locals.lastPush = push.notify(orderPush(rowToOrder(saved), settings.currency)).catch((e) => console.error('[push]', e.message));
    res.status(201).json({ code, total, items: lines, delivery_fee: fee, delivery_area: area });
  });

  /* ---------------- admin auth ---------------- */
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many attempts. Try again in 15 minutes.' });
  // Everyone's password is different, so the password alone says who it is.
  const staffWithPassword = async (password) => {
    const right = await Promise.all(staff.map((p) => checkPassword(password, p.hash)));
    return staff[right.indexOf(true)];
  };
  app.post('/api/admin/login', loginLimiter, async (req, res) => {
    if (auth.passwordMatches(req.body?.password)) { auth.issue(res); return res.json({ ok: true, role: 'owner', name: 'Owner' }); }
    const person = await staffWithPassword(str(req.body?.password, 100));
    if (!person) return res.status(401).json({ error: 'That password is not right.' });
    auth.issue(res, person.version);
    res.json({ ok: true, role: 'staff', name: person.name });
  });
  app.post('/api/admin/logout', (req, res) => { auth.clear(res); res.json({ ok: true }); });
  app.post('/api/admin/logout-all', auth.requireOwner, async (req, res) => {
    await push.clear(); // a lost phone shouldn't keep getting customers' details
    await db.run(`INSERT INTO settings (key, value) VALUES ('session_epoch', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [String(Number(epoch) + 1)]);
    auth.signOutEverywhere(res);
    res.json({ ok: true });
  });
  app.get('/api/admin/session', (req, res) => { const u = auth.sessionOf(req); res.json({ authed: !!u, role: u?.role ?? null, name: u?.name ?? '' }); });

  const admin = express.Router();
  admin.use(auth.requireAdmin);
  // Staff may only use what's listed here; anything else, including routes added later, is the owner's.
  const STAFF_CAN = [['GET', /^\/orders$/], ['POST', /^\/orders$/], ['GET', /^\/typed-items$/], ['PATCH', /^\/orders\/[^/]+$/], ['PUT', /^\/orders\/[^/]+$/], ['GET', /^\/orders\/[^/]+\/history$/], ['GET', /^\/baking$/],
    ['GET', /^\/push$/], ['POST', /^\/push\/(subscribe|unsubscribe|test)$/]];
  admin.use((req, res, next) => {
    if (req.user.role === 'owner' || STAFF_CAN.some(([m, p]) => m === req.method && p.test(req.path))) return next();
    res.status(403).json({ error: 'Only the owner can do this.' });
  });

  /* staff logins */
  const staffList = () => ({ staff: staff.map(({ id, name }) => ({ id, name })) });
  const readPassword = async (raw, exceptId) => {
    const password = str(raw, 200);
    if (password.length < 8 || password.length > 100) return { error: 'The password needs at least 8 characters.' };
    const other = await staffWithPassword(password);
    if (auth.passwordMatches(password) || (other && other.id !== exceptId)) return { error: 'That password is already used. Choose a different one.' };
    return { hash: await hashPassword(password), version: crypto.randomUUID() };
  };
  const readName = (raw, exceptId) => {
    const name = str(raw, 30);
    if (name.length < 2) return { error: 'Enter their name.' };
    if (staff.some((p) => p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase()) || name.toLowerCase() === 'owner') return { error: 'That name is already used.' };
    return { name };
  };
  admin.get('/staff', (req, res) => res.json(staffList()));
  admin.post('/staff', async (req, res) => {
    if (staff.length >= MAX_STAFF) return res.status(422).json({ error: `You can have up to ${MAX_STAFF} staff logins.` });
    const n = readName(req.body?.name);
    if (n.error) return res.status(422).json({ error: n.error });
    const p = await readPassword(req.body?.password);
    if (p.error) return res.status(422).json({ error: p.error });
    await db.run('INSERT INTO staff (id, name, hash, version) VALUES (?,?,?,?)', [crypto.randomUUID(), n.name, p.hash, p.version]);
    await loadStaff();
    res.status(201).json(staffList());
  });
  // A new password signs that person out everywhere, and stops their notifications.
  admin.put('/staff/:id', async (req, res) => {
    if (!staff.some((x) => x.id === req.params.id)) return res.status(404).json({ error: 'That person was already removed.' });
    const p = await readPassword(req.body?.password, req.params.id);
    if (p.error) return res.status(422).json({ error: p.error });
    await db.run('UPDATE staff SET hash = ?, version = ? WHERE id = ?', [p.hash, p.version, req.params.id]);
    await loadStaff();
    await push.clearRole(`staff:${req.params.id}`);
    res.json(staffList());
  });
  admin.delete('/staff/:id', async (req, res) => {
    await db.run('DELETE FROM staff WHERE id = ?', [req.params.id]);
    await loadStaff();
    await push.clearRole(`staff:${req.params.id}`); // they stop getting customers' details
    res.json(staffList());
  });

  /* orders */
  // Each order with its latest change, so the card can say who did it.
  const last = (col) => `(SELECT ${col} FROM order_events e WHERE e.order_id = orders.id ORDER BY e.id DESC LIMIT 1) AS last_${col}`;
  const ORDERS = `SELECT *, ${last('who')}, ${last('what')}, ${last('at')} FROM orders`;
  // The day has passed, but it was never handed over or cancelled.
  const OVERDUE = "status IN ('new', 'confirmed', 'ready') AND preferred_date < ?";
  admin.get('/orders', async (req, res) => {
    const today = shopDate();
    // Dates narrow the list and the counts: by the day the order is for, or by when it was placed (UTC).
    const placed = req.query.by === 'placed';
    const col = placed ? 'created_at' : 'preferred_date';
    const isBound = (v) => typeof v === 'string' && (placed ? /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v) : isDate(v));
    const dates = [[`${col} >= ?`, req.query.from], [`${col} <= ?`, req.query.to]].filter(([, v]) => isBound(v));
    const find = (select, extra = [], end = '') => {
      const all = [...dates, ...extra];
      return db.all(`${select}${all.length ? ` WHERE ${all.map(([sql]) => sql).join(' AND ')}` : ''} ${end}`, all.filter((x) => x.length > 1).map(([, v]) => v));
    };
    const isOverdue = req.query.status === 'overdue';
    const status = ORDER_STATUSES.includes(req.query.status) ? [['status = ?', req.query.status]] : isOverdue ? [[OVERDUE, today]] : [];
    const rows = await find(ORDERS, status, `ORDER BY ${isOverdue || (dates.length && !placed) ? 'preferred_date, id' : 'created_at DESC, id DESC'} LIMIT 500`);
    const counts = Object.fromEntries((await find('SELECT status, COUNT(*) n FROM orders', [], 'GROUP BY status')).map((r) => [r.status, r.n]));
    const overdue = (await find('SELECT COUNT(*) n FROM orders', [[OVERDUE, today]]))[0].n;
    const new_count = (await db.get("SELECT COUNT(*) n FROM orders WHERE status = 'new'")).n; // for the badge, whatever the dates
    const currency = (await db.get("SELECT value FROM settings WHERE key = 'currency'"))?.value ?? '';
    res.json({ orders: rows.map(rowToOrder), counts, overdue, new_count, today, currency });
  });
  // Orders taken by phone, on Instagram or in person. The shop's own rules (open days, notice, orders per day,
  // sold out) don't apply, prices can be changed, and nobody is alerted: whoever adds it already knows.
  // Editing uses the same form; what was already in the order stays allowed even if the menu has changed since.
  async function readOrder(b, old) {
    // Only the items are needed; anything else can be skipped.
    const name = str(b.name, 80) || 'No name', phone = str(b.phone, 30), address = str(b.address, 300), date = str(b.date, 10) || old?.preferred_date || shopDate();
    const paidOn = str(b.paid_on, 10), paidVia = str(b.paid_via, 30);
    const delivery = b.fulfilment === 'delivery';
    const status = b.status === undefined ? old?.status ?? 'confirmed' : b.status;
    const isPrice = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const fee = delivery ? b.fee ?? null : null;

    const errors = {};
    if (phone && phone !== old?.phone && !/^[+\d][\d\s-]{6,}$/.test(phone)) errors.phone = 'That phone number looks incomplete.';
    if (paidOn && paidOn !== old?.paid_on && (!isDate(paidOn) || paidOn > shopDate())) errors.paid_on = "Choose today or a past date.";
    if (!isPrice(b.total ?? null)) errors.total = 'The total must be a number.';
    if (!isPrice(fee)) errors.fee = 'The delivery price must be a number.';
    if (!isDate(date)) errors.date = 'Choose a date.';
    else if (date !== old?.preferred_date && (date < shopDate(-366) || date > shopDate(366))) errors.date = 'Choose a date within a year of today.';
    if (!ORDER_STATUSES.includes(status)) errors.status = 'Unknown status.';

    const lines = [];
    for (const it of Array.isArray(b.items) ? b.items.slice(0, 50) : []) {
      const p = it?.id ? await db.get('SELECT * FROM products WHERE id = ?', [String(it.id)]) : null;
      const was = it?.id ? old?.items.find((l) => l.id === it.id && (l.size || '') === (it.size || '')) : null;
      if (it?.id && !p && !was) { errors.items = 'One of the items is no longer on the menu.'; continue; }
      const line = { ...((p || was) && { id: (was || p).id }), name: (was || p)?.name ?? str(it?.name, 80), price: null, qty: it?.qty ?? 1 };
      if (!line.name) { errors.items = 'Write what the item is.'; continue; }
      if (!(Number.isInteger(line.qty) && line.qty >= 1 && line.qty <= 999)) { errors.items = `Check how many of ${line.name}.`; continue; }
      const options = p ? JSON.parse(p.options || '[]') : [];
      const size = options.find((o) => o.label === it.size) || (was?.size && { label: was.size, price: was.price });
      if (options.length && !size && !was) { errors.items = `Choose a size for ${line.name}.`; continue; }
      if (size) line.size = size.label;
      line.price = it.price !== undefined ? it.price : size ? size.price : p?.price ?? null;
      if (!isPrice(line.price)) { errors.items = `Check the price of ${line.name}.`; continue; }
      const message = p?.allows_message || was?.message ? str(it.message, MESSAGE_MAX) : '';
      if (message) line.message = message;
      lines.push(line);
    }
    if (!lines.length && !errors.items) errors.items = 'Add at least one item.';
    const sum = lines.every((l) => l.price != null) ? lines.reduce((s, l) => s + l.price * l.qty, 0) + (fee || 0) : null;
    return { errors, order: {
      customer_name: name, phone, fulfilment: delivery ? 'delivery' : 'pickup', address: delivery ? address : '', preferred_date: date, notes: str(b.notes, 600),
      items: JSON.stringify(lines), total: b.total ?? sum, delivery_fee: fee, delivery_area: delivery ? str(b.area, 40) : '', status, admin_note: str(b.admin_note, 1000), paid_on: paidOn, paid_via: paidVia,
    } };
  }
  const invalid = (res, errors) => res.status(422).json({ error: 'Please check the highlighted details.', fields: errors });
  /** What changed between two versions of an order, for its history. */
  const changes = (o, n) => {
    const differs = (...keys) => keys.some((k) => o[k] !== n[k]);
    return [
      differs('status') && (n.status === 'new' ? 'Moved back to New' : n.status === 'ready' ? 'Marked ready' : n.status === 'completed' ? 'Marked sold' : n.status[0].toUpperCase() + n.status.slice(1)),
      differs('items') && 'Items changed',
      differs('total') && (n.total === null ? 'Total removed' : `Total set to ${n.total.toLocaleString('en-IN')}`),
      differs('paid_on', 'paid_via') && (n.paid_on || n.paid_via ? 'Payment updated' : 'Payment removed'),
      differs('preferred_date') && `Date changed to ${n.preferred_date}`,
      differs('customer_name', 'phone') && 'Customer details changed',
      differs('fulfilment', 'address', 'delivery_fee', 'delivery_area') && 'Pickup or delivery changed',
      differs('notes') && 'Customer note changed',
      differs('admin_note') && 'Note changed',
    ].filter(Boolean);
  };
  const saveOrder = (o, n, who) => {
    const cols = Object.keys(n);
    return db.batch([
      [`UPDATE orders SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(n), o.id]],
      ...changes(o, { ...o, ...n }).map((what) => ['INSERT INTO order_events (order_id, who, what) VALUES (?,?,?)', [o.id, who, what]]),
    ]);
  };
  admin.post('/orders', async (req, res) => {
    const { errors, order } = await readOrder(req.body ?? {});
    if (Object.keys(errors).length) return invalid(res, errors);
    const row = { code: await newCode(), ...order };
    const cols = Object.keys(row);
    await db.batch([
      [`INSERT INTO orders (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, Object.values(row)],
      ['INSERT INTO order_events (order_id, who, what) SELECT id, ?, ? FROM orders WHERE code = ?', [req.user.name, 'Added', row.code]],
    ]);
    res.status(201).json(rowToOrder(await db.get(`${ORDERS} WHERE code = ?`, [row.code])));
  });
  admin.put('/orders/:id', async (req, res) => {
    const o = await db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    const { errors, order } = await readOrder(req.body ?? {}, rowToOrder(o));
    if (Object.keys(errors).length) return invalid(res, errors);
    await saveOrder(o, order, req.user.name);
    res.json(rowToOrder(await db.get(`${ORDERS} WHERE id = ?`, [o.id])));
  });
  admin.patch('/orders/:id', async (req, res) => {
    const o = await db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    const status = req.body?.status !== undefined ? req.body.status : o.status;
    if (!ORDER_STATUSES.includes(status)) return res.status(422).json({ error: 'Unknown status.' });
    const note = req.body?.admin_note !== undefined ? str(req.body.admin_note, 1000) : o.admin_note;
    let total = o.total;
    if (req.body?.total !== undefined) {
      total = req.body.total === null || req.body.total === '' ? null : Number(req.body.total);
      if (total !== null && !(Number.isFinite(total) && total >= 0)) return res.status(422).json({ error: 'Total must be a number.' });
    }
    const paidOn = req.body?.paid_on !== undefined ? str(req.body.paid_on, 10) : o.paid_on;
    const paidVia = req.body?.paid_via !== undefined ? str(req.body.paid_via, 30) : o.paid_via;
    if (paidOn && paidOn !== o.paid_on && (!isDate(paidOn) || paidOn > shopDate())) return res.status(422).json({ error: "The payment date can't be in the future." });
    await saveOrder(o, { status, admin_note: note, total, paid_on: paidOn, paid_via: paidVia }, req.user.name);
    res.json(rowToOrder(await db.get(`${ORDERS} WHERE id = ?`, [o.id])));
  });
  // Products typed into earlier orders that aren't on the menu, newest first, with their last price.
  admin.get('/typed-items', async (req, res) => {
    const seen = new Map();
    for (const { items } of await db.all('SELECT items FROM orders ORDER BY id DESC LIMIT 1000')) {
      for (const l of JSON.parse(items)) {
        const key = l.name.toLowerCase();
        if (!l.id && !seen.has(key) && seen.size < 100) seen.set(key, { name: l.name, price: l.price ?? null });
      }
    }
    res.json([...seen.values()]);
  });
  admin.get('/orders/:id/history', async (req, res) => {
    res.json(await db.all('SELECT who, what, at FROM order_events WHERE order_id = ? ORDER BY id DESC LIMIT 50', [req.params.id]));
  });

  /* What to bake: new and confirmed orders, added up per day. Unfinished ones from past days stay until dealt with. */
  admin.get('/baking', async (req, res) => {
    const days = new Map();
    for (const o of (await db.all("SELECT * FROM orders WHERE status IN ('new', 'confirmed') ORDER BY preferred_date, id")).map(rowToOrder)) {
      if (!days.has(o.preferred_date)) days.set(o.preferred_date, { date: o.preferred_date, unconfirmed: 0, orders: [], items: new Map() });
      const day = days.get(o.preferred_date);
      if (o.status === 'new') day.unconfirmed++;
      day.orders.push({ code: o.code, name: o.customer_name, fulfilment: o.fulfilment, status: o.status, notes: o.notes, items: o.items.map(({ name, size, qty }) => ({ name, size, qty })) });
      for (const l of o.items) {
        const key = `${l.name}|${l.size || ''}`;
        const item = day.items.get(key) || { name: l.name, size: l.size || '', qty: 0, messages: [] };
        item.qty += l.qty;
        if (l.message) item.messages.push({ text: l.message, qty: l.qty });
        day.items.set(key, item);
      }
    }
    res.json({ today: shopDate(), days: [...days.values()].map((d) => ({ ...d, items: [...d.items.values()].sort((a, b) => a.name.localeCompare(b.name) || a.size.localeCompare(b.size, 'en', { numeric: true })) })) });
  });

  /* backups (owner only) */
  const download = (res, type, name) => res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
  admin.get('/backup/orders', async (req, res) => {
    const csv = await ordersCsv(db, shopDate());
    download(res, 'text/csv; charset=utf-8', `orders-${shopDate()}.csv`).send(csv);
  });
  admin.get('/backup/full', async (req, res) => {
    download(res, 'application/json; charset=utf-8', `shop-backup-${shopDate()}.json`);
    // If it fails half way the connection is cut, so the browser reports a failed download, not a finished one.
    try {
      await pipeline(Readable.from(fullBackup(db)), res);
      await saveSettings({ last_backup: shopDate() }); // so the owner is only reminded when it's been a while
    } catch (e) { console.error('[backup]', e.message); }
  });

  // Replaces the whole shop with a backup. One at a time, and the word is typed by the owner.
  const backupFile = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BACKUP_MB * 1024 * 1024, files: 1 } }).single('backup');
  let restoring = false;
  admin.post('/restore', (req, res, next) => {
    if (restoring) return res.status(409).json({ error: 'A backup is already being restored. Wait a minute.' });
    restoring = true;
    backupFile(req, res, async (err) => {
      try {
        if (err) return res.status(413).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `That file is over ${MAX_BACKUP_MB} MB. Ask the person who set up your website to restore it.` : 'Upload failed. Nothing was changed.' });
        if (req.body?.confirm !== 'RESTORE') return res.status(422).json({ error: 'Type RESTORE to confirm.' });
        let file = null;
        try { file = JSON.parse(req.file.buffer.toString('utf8')); } catch { /* reported by restoreBackup */ }
        const done = await restoreBackup(db, file, { replace: true });
        look = await getSettings();
        imageCache.clear();
        console.log(`[restore] ${done.products} items, ${done.orders} orders, ${done.photos} photos`);
        res.json(done);
      } catch (e) {
        if (e instanceof BackupError) res.status(422).json({ error: e.message });
        else next(e);
      } finally { restoring = false; }
    });
  });

  /* products */
  admin.get('/products', async (req, res) => {
    res.json((await db.all('SELECT * FROM products ORDER BY section, sort, created_at')).map(rowToProduct));
  });

  function readProduct(body, existing) {
    const p = {
      name: str(body.name ?? existing?.name, 80),
      description: str(body.description ?? existing?.description, 400),
      section: sectionsOf(look).some((x) => x.id === body.section) ? body.section : existing?.section ?? sectionsOf(look)[0].id,
      image: str(body.image ?? existing?.image, 500),
      image_alt: str(body.image_alt ?? existing?.image_alt, 200),
      tag: str(body.tag ?? existing?.tag, 24),
      available: body.available !== undefined ? (body.available ? 1 : 0) : existing ? existing.available : 1,
      visible: body.visible !== undefined ? (body.visible ? 1 : 0) : existing ? existing.visible : 1,
      price: existing ? existing.price : null,
      options: existing ? JSON.parse(existing.options || '[]') : [],
      allows_message: body.allows_message !== undefined ? (body.allows_message ? 1 : 0) : existing ? existing.allows_message : 0,
    };
    if (body.options !== undefined) {
      p.options = (Array.isArray(body.options) ? body.options : []).slice(0, 8).map((o) => ({
        label: str(o?.label, 24),
        price: o?.price === null || o?.price === '' || o?.price === undefined ? null : Number(o.price),
      }));
    }
    if (body.price !== undefined) p.price = body.price === null || body.price === '' ? null : Number(body.price);
    const errors = {};
    if (p.name.length < 2) errors.name = 'Give the item a name.';
    if (p.price !== null && !(Number.isFinite(p.price) && p.price >= 0 && p.price < 1e7)) errors.price = 'Price must be a number (or leave it empty).';
    if (p.options.some((o) => !o.label)) errors.options = 'Every size needs a name, e.g. 1 lb.';
    else if (new Set(p.options.map((o) => o.label.toLowerCase())).size !== p.options.length) errors.options = 'Two sizes have the same name.';
    else if (p.options.some((o) => o.price !== null && !(Number.isFinite(o.price) && o.price >= 0 && o.price < 1e7))) errors.options = 'Size prices must be numbers (or empty).';
    if (p.image && !/^(https:\/\/|\/uploads\/|\/images\/)/.test(p.image)) errors.image = 'Use an uploaded photo or an https:// link.';
    return { p, errors };
  }

  const nextSort = async (section) => ((await db.get('SELECT MAX(sort) m FROM products WHERE section = ?', [section])).m ?? -1) + 1;
  const productArgs = (p, id, sort) => [p.name, p.description, p.section, p.price, p.image, p.image_alt, p.tag,
    p.available, p.visible, sort, JSON.stringify(p.options), p.allows_message, id];

  admin.post('/products', async (req, res) => {
    const { p, errors } = readProduct(req.body ?? {});
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted fields.', fields: errors });
    let id = slugify(p.name), n = 2;
    while (await db.get('SELECT 1 FROM products WHERE id = ?', [id])) id = `${slugify(p.name)}-${n++}`;
    await db.run(`INSERT INTO products (name,description,section,price,image,image_alt,tag,available,visible,sort,options,allows_message,id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, productArgs(p, id, await nextSort(p.section)));
    res.status(201).json(rowToProduct(await db.get('SELECT * FROM products WHERE id = ?', [id])));
  });

  admin.put('/products/:id', async (req, res) => {
    const existing = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Item not found.' });
    const { p, errors } = readProduct(req.body ?? {}, existing);
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted fields.', fields: errors });
    const sort = p.section !== existing.section ? await nextSort(p.section) : existing.sort;
    await db.run(`UPDATE products SET name=?, description=?, section=?, price=?, image=?, image_alt=?, tag=?, available=?,
      visible=?, sort=?, options=?, allows_message=?, updated_at=datetime('now') WHERE id=?`, productArgs(p, existing.id, sort));
    await removeOrphanUpload(existing.image);
    res.json(rowToProduct(await db.get('SELECT * FROM products WHERE id = ?', [existing.id])));
  });

  admin.delete('/products/:id', async (req, res) => {
    const existing = await db.get('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Item not found.' });
    await db.run('DELETE FROM products WHERE id = ?', [existing.id]);
    await removeOrphanUpload(existing.image);
    res.json({ ok: true });
  });

  admin.post('/products/reorder', async (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500) : [];
    await db.batch(ids.map((id, i) => ['UPDATE products SET sort = ? WHERE id = ?', [i, String(id)]]));
    res.json({ ok: true });
  });

  /* menu sections */
  admin.put('/sections', async (req, res) => {
    const used = (await db.all('SELECT DISTINCT section FROM products')).map((r) => r.section);
    const { sections, error } = readSections(req.body?.sections, sectionsOf(look), used, slugify);
    if (error) return res.status(422).json({ error });
    await saveSettings({ menu_sections: JSON.stringify(sections) });
    res.json({ sections });
  });

  /* image uploads: stored in the database (see db.js) */
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(null, !!IMAGE_TYPES[file.mimetype]),
  });
  admin.post('/upload', (req, res, next) => {
    upload.single('image')(req, res, async (err) => {
      try {
        if (err) return res.status(413).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `That photo is over ${MAX_UPLOAD_MB} MB.` : 'Upload failed.' });
        if (!req.file) return res.status(415).json({ error: 'Choose a JPG, PNG or WebP photo.' });
        // The browser-reported type can be faked; check the file itself.
        if (!isRealImage(req.file.buffer, req.file.mimetype)) return res.status(415).json({ error: "That file isn't a real JPG, PNG or WebP photo." });
        const name = crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[req.file.mimetype];
        await db.run('INSERT INTO images (name, type, data) VALUES (?,?,?)', [name, req.file.mimetype, req.file.buffer]);
        res.status(201).json({ url: `/uploads/${name}` });
      } catch (e) { next(e); }
    });
  });

  // Delete an uploaded photo once nothing (an item, the shop page or the logo) uses it any more.
  async function removeOrphanUpload(url) {
    if (!url?.startsWith('/uploads/') || (look.shop_content || '').includes(url)) return;
    await db.run('DELETE FROM images WHERE name = ? AND NOT EXISTS (SELECT 1 FROM products WHERE image = ?)', [url.slice('/uploads/'.length), url]);
    imageCache.delete(url.slice('/uploads/'.length));
  }

  /* phone notifications */
  admin.get('/push', async (req, res) => {
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
    res.json({ publicKey: push.publicKey, devices: await push.count(), thisDevice: endpoint ? await push.has(endpoint) : false });
  });
  const validSub = (s) => s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000
    && typeof s.keys?.p256dh === 'string' && s.keys.p256dh.length < 200 && typeof s.keys?.auth === 'string' && s.keys.auth.length < 100;
  admin.post('/push/subscribe', async (req, res) => {
    const sub = req.body?.subscription;
    if (!validSub(sub)) return res.status(422).json({ error: "This device's notification details look wrong. Try again." });
    await push.subscribe(sub, str(req.body.device, 60), `https://${req.get('host')}`, req.user.role === 'staff' ? `staff:${req.user.id}` : 'owner');
    res.status(201).json({ ok: true, devices: await push.count() });
  });
  admin.post('/push/unsubscribe', async (req, res) => {
    if (typeof req.body?.endpoint === 'string') await push.unsubscribe(req.body.endpoint);
    res.json({ ok: true, devices: await push.count() });
  });
  admin.post('/push/test', async (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
    const s = await getSettings();
    const r = await push.notify({ title: `Test from ${s.shop_name || 'your shop'}`, body: 'Notifications are working. New orders will show up like this.', url: '/admin#orders', tag: 'test' }, { endpoint });
    if (!r.sent) return res.status(502).json({ error: "The notification couldn't be delivered. Turn notifications off and on again on this phone." });
    res.json(r);
  });

  /* settings */
  admin.get('/settings', async (req, res) => res.json(await adminSettings()));
  admin.post('/settings/test-email', async (req, res) => {
    if (!mailer.configured) return res.status(409).json({ error: 'Email sending is not set up on the server yet (see "Order alert emails" in the README).' });
    const to = emailList((await getSettings()).notify_email);
    if (!to.length) return res.status(422).json({ error: 'Save an alert email address first.' });
    // Each account sends its own test, so a broken backup shows up now rather than on the day it's needed.
    const results = await mailer.sendEach({ to: to.join(', '), subject: `Test alert from ${(await getSettings()).shop_name || 'your shop'}`,
      text: 'This is a test. New orders will be emailed to this address.',
      html: '<p style="font-family:Georgia,serif;font-size:18px">This is a test. New orders will be emailed to this address.</p>' });
    results.filter((r) => !r.ok).forEach((r) => console.error(`[email] Test via ${r.account} failed: ${r.error}`));
    const ok = results.some((r) => r.ok);
    res.status(ok ? 200 : 502).json({ ok, to, results, ...(ok ? {} : { error: 'No account could send the test email.' }) });
  });
  admin.put('/settings', async (req, res) => {
    const { values, error, fields } = readSettings(req.body ?? {}, look, shopDate());
    if (error) return res.status(422).json({ error, fields });
    const before = parse(look.shop_content, {});
    await saveSettings(values);
    for (const url of [before.logo, ...Object.values(before.photos || {})]) await removeOrphanUpload(url);
    res.json(await adminSettings());
  });

  app.use('/api/admin', admin);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  /* ---------------- static files ---------------- */
  // Photos never change once uploaded (a new photo gets a new name), so browsers
  // may keep them; a few recent ones are also kept in memory to spare the database.
  const imageCache = new Map();
  app.get('/uploads/:name', async (req, res) => {
    const { name } = req.params;
    if (!UPLOAD_NAME.test(name)) return res.status(404).end();
    let img = imageCache.get(name);
    if (!img) {
      const row = await db.get('SELECT type, data FROM images WHERE name = ?', [name]);
      if (!row) return res.status(404).end();
      img = { type: row.type, data: Buffer.from(row.data) };
      imageCache.set(name, img);
      if (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value);
    }
    res.set({
      'Content-Type': img.type,
      'Cache-Control': 'public, max-age=2592000, immutable',
      // Opened directly, an upload is only ever shown as an image, never run as a page.
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    }).send(img.data);
  });
  // Makes /admin installable as a phone app ("Add to Home Screen").
  app.get('/admin.webmanifest', async (req, res) => {
    const s = await getSettings();
    const name = s.shop_name || 'The Sweet Sin';
    const colors = themeVars(s.shop_theme, s.shop_color);
    res.type('application/manifest+json').set('Cache-Control', 'no-cache').send(JSON.stringify({
      name: `${name} Orders`, short_name: 'Orders', id: '/admin', start_url: '/admin#orders', scope: '/admin',
      display: 'standalone', background_color: colors['--cream'], theme_color: colors['--burgundy'],
      icons: [
        { src: '/icons/admin-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/admin-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/admin-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    }));
  });
  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir, {
      index: false, maxAge: '1h',
      setHeaders: (res, file) => {
        // The notification script must update as soon as a new version is deployed.
        if (file.endsWith('admin-sw.js')) res.set('Cache-Control', 'no-cache');
        // Built files get a new name whenever they change, so browsers can keep them.
        else if (path.dirname(file) === path.join(distDir, 'assets')) res.set('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }));
    const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    // The page carries the shop's name, colours and words, so it doesn't flash the original ones
    // first. It's data, not a script; "<" is escaped so text can't break out of the tag.
    app.get('/{*path}', (req, res) => {
      const shop = publicSettings(look, shopDate());
      const json = JSON.stringify(shop).replace(/</g, '\\u003c');
      const site = (siteUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      res.set('Cache-Control', 'no-cache').type('html').send(shareTags(/^\/admin\/*$/.test(req.path) ? indexHtml : headStart(indexHtml, shop), shop, site)
        .replace(/(<meta name="theme-color" content=")[^"]*/, (m, start) => start + themeVars(shop.shop_theme, shop.shop_color)['--cream'])
        .replace('<div id="root">', () => `<script type="application/json" id="shop-settings">${json}</script>\n<div id="root">`));
    });
  }

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(err.status === 400 ? 400 : 500).json({ error: err.status === 400 ? 'Bad request.' : 'Something went wrong on our side.' });
  });

  return { app, db, jobs: createJobs({ db, push, mailer, getSettings, emailList, adminUrl, awakeUrl }) };
}

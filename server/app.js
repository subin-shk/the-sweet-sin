import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import { checkPassword, createAuth, hashPassword, rateLimit } from './auth.js';
import { orderEmail } from './mailer.js';
import { createPush } from './push.js';
import { DEFAULT_BRAND, FONT_STYLES, isColor, isTheme, themeVars } from '../src/brand.js';
import { inlineScriptHashes, isRealImage, sameOriginWrites, securityHeaders } from './security.js';

export const ORDER_STATUSES = ['new', 'confirmed', 'ready', 'completed', 'cancelled'];
const SECTIONS = ['cookies', 'boxes', 'cakes'];
const MESSAGE_MAX = 60;
const PUBLIC_SETTINGS = ['shop_name', 'shop_tagline', 'shop_font', 'shop_theme', 'shop_color', 'currency', 'instagram', 'whatsapp', 'email', 'ordering_open', 'closed_message', 'delivery_note', 'min_notice_days'];

// Dates are the shop's dates (Nepal), whatever timezone the server runs in.
const shopDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + offsetDays * 86400000));
const noticeDays = (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 30) : 2; };
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const UPLOAD_NAME = /^[0-9a-f]{24}\.(jpg|png|webp)$/;
const MAX_UPLOAD_MB = 5;

/**
 * Builds the Express app. Kept separate from index.js so tests can start it on
 * a throwaway data directory. databaseUrl/databaseToken point at a hosted
 * database (Turso); without them a local file in dataDir is used.
 */
export async function createApp({ dataDir, databaseUrl, databaseToken, distDir, adminPassword, sessionSecret, secureCookies = false, mailer = { configured: false }, siteUrl = '', ordersPerTenMinutes = 8,
  alertRetryDelays = [60_000, 5 * 60_000, 15 * 60_000], trustProxy = 1, pushSend } = {}) {
  const db = await openDb({ dataDir, url: databaseUrl, authToken: databaseToken });
  const push = await createPush(db, pushSend ? { send: pushSend } : {});
  // "Sign out on all devices" counter. Kept in memory for speed (there is one server)
  // and saved to the database so it survives restarts.
  let epoch = (await db.get("SELECT value FROM settings WHERE key = 'session_epoch'"))?.value ?? '0';
  // The orders-only staff login (Settings → Staff login), or empty when there is none.
  const staffRow = await db.get("SELECT value FROM settings WHERE key = 'staff_login'");
  let staff = staffRow?.value ? JSON.parse(staffRow.value) : null; // { hash, version }
  const auth = createAuth({
    password: adminPassword, secret: sessionSecret, secureCookies,
    getEpoch: () => epoch,
    bumpEpoch: () => { epoch = String(Number(epoch) + 1); },
    getStaffVersion: () => staff?.version ?? '',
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
  // The shop's colours, kept in memory so sending the page never waits for the database.
  let look = await getSettings();
  const publicSettings = async (s) => {
    s ??= await getSettings();
    const out = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, s[k] ?? '']));
    out.ordering_open = out.ordering_open === '1';
    out.min_notice_days = noticeDays(out.min_notice_days);
    return out;
  };
  // Admin also sees where alerts go, and whether the server can send email at all.
  const adminSettings = async () => {
    const s = await getSettings();
    return { ...await publicSettings(s), notify_email: s.notify_email ?? '',
      email_configured: !!mailer.configured, email_accounts: mailer.accounts || [] };
  };
  const emailList = (v) => str(v, 300).split(/[,;\s]+/).filter(Boolean);
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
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
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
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
    res.set('Cache-Control', 'no-store').json({ products, settings: await publicSettings() });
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
    const date = str(b.date, 10);
    const notes = str(b.notes, 600);

    const errors = {};
    if (name.length < 2) errors.name = 'Please enter your name.';
    if (!/^[+\d][\d\s-]{6,}$/.test(phone)) errors.phone = 'Please enter a phone number we can call.';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'That email looks incomplete.';
    if (!fulfilment) errors.fulfilment = 'Choose pickup or delivery.';
    if (fulfilment === 'delivery' && address.length < 6) errors.address = 'Please add a delivery address.';
    const earliest = shopDate(noticeDays(settings.min_notice_days));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < earliest) errors.date = `The earliest date we can do is ${earliest}.`;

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

    const total = lines.every((l) => l.price != null) ? lines.reduce((s, l) => s + l.price * l.qty, 0) : null;
    const code = await newCode();
    await db.run(`INSERT INTO orders (code,customer_name,phone,email,fulfilment,address,preferred_date,notes,items,total)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [code, name, phone, email, fulfilment, fulfilment === 'delivery' ? address : '', date, notes, JSON.stringify(lines), total]);
    const saved = await db.get('SELECT * FROM orders WHERE code = ?', [code]);
    app.locals.lastAlert = sendOrderAlert(rowToOrder(saved));
    app.locals.lastPush = push.notify(orderPush(rowToOrder(saved), settings.currency)).catch((e) => console.error('[push]', e.message));
    res.status(201).json({ code, total, items: lines });
  });

  /* ---------------- admin auth ---------------- */
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many attempts. Try again in 15 minutes.' });
  app.post('/api/admin/login', loginLimiter, async (req, res) => {
    const role = auth.passwordMatches(req.body?.password) ? 'owner'
      : staff && await checkPassword(str(req.body?.password, 100), staff.hash) ? 'staff' : null;
    if (!role) return res.status(401).json({ error: 'That password is not right.' });
    auth.issue(res, role);
    res.json({ ok: true, role });
  });
  app.post('/api/admin/logout', (req, res) => { auth.clear(res); res.json({ ok: true }); });
  app.post('/api/admin/logout-all', auth.requireOwner, async (req, res) => {
    await push.clear(); // a lost phone shouldn't keep getting customers' details
    await db.run(`INSERT INTO settings (key, value) VALUES ('session_epoch', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [String(Number(epoch) + 1)]);
    auth.signOutEverywhere(res);
    res.json({ ok: true });
  });
  app.get('/api/admin/session', (req, res) => { const role = auth.roleOf(req); res.json({ authed: !!role, role }); });

  const admin = express.Router();
  admin.use(auth.requireAdmin);
  // Staff may only use what's listed here; anything else, including routes added later, is the owner's.
  const STAFF_CAN = [['GET', /^\/orders$/], ['PATCH', /^\/orders\/[^/]+$/],
    ['GET', /^\/push$/], ['POST', /^\/push\/(subscribe|unsubscribe|test)$/]];
  admin.use((req, res, next) => {
    if (req.role === 'owner' || STAFF_CAN.some(([m, p]) => m === req.method && p.test(req.path))) return next();
    res.status(403).json({ error: 'Only the owner can do this.' });
  });

  /* staff login */
  const saveStaff = async (next) => {
    await db.run(`INSERT INTO settings (key, value) VALUES ('staff_login', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [next ? JSON.stringify(next) : '']);
    staff = next; // a new version signs out every staff device
    await push.clearStaff(); // and they stop getting customers' details
  };
  admin.get('/staff', (req, res) => res.json({ enabled: !!staff }));
  admin.put('/staff', async (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 8 || password.length > 100) return res.status(422).json({ error: 'Use at least 8 characters.' });
    if (auth.passwordMatches(password)) return res.status(422).json({ error: 'Choose a different password from your own.' });
    await saveStaff({ hash: await hashPassword(password), version: crypto.randomUUID() });
    res.json({ enabled: true });
  });
  admin.delete('/staff', async (req, res) => { await saveStaff(null); res.json({ enabled: false }); });

  /* orders */
  admin.get('/orders', async (req, res) => {
    const status = ORDER_STATUSES.includes(req.query.status) ? req.query.status : null;
    const rows = status
      ? await db.all('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT 500', [status])
      : await db.all('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 500');
    const counts = Object.fromEntries((await db.all('SELECT status, COUNT(*) n FROM orders GROUP BY status')).map((r) => [r.status, r.n]));
    const currency = (await db.get("SELECT value FROM settings WHERE key = 'currency'"))?.value ?? '';
    res.json({ orders: rows.map(rowToOrder), counts, currency });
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
    await db.run("UPDATE orders SET status = ?, admin_note = ?, total = ?, updated_at = datetime('now') WHERE id = ?", [status, note, total, o.id]);
    res.json(rowToOrder(await db.get('SELECT * FROM orders WHERE id = ?', [o.id])));
  });

  /* products */
  admin.get('/products', async (req, res) => {
    res.json((await db.all('SELECT * FROM products ORDER BY section, sort, created_at')).map(rowToProduct));
  });

  function readProduct(body, existing) {
    const p = {
      name: str(body.name ?? existing?.name, 80),
      description: str(body.description ?? existing?.description, 400),
      section: SECTIONS.includes(body.section) ? body.section : existing?.section ?? 'cookies',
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

  // Delete an uploaded photo once no product points at it any more.
  async function removeOrphanUpload(url) {
    if (!url?.startsWith('/uploads/')) return;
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
    await push.subscribe(sub, str(req.body.device, 60), `https://${req.get('host')}`, req.role);
    res.status(201).json({ ok: true, devices: await push.count() });
  });
  admin.post('/push/unsubscribe', async (req, res) => {
    if (typeof req.body?.endpoint === 'string') await push.unsubscribe(req.body.endpoint);
    res.json({ ok: true, devices: await push.count() });
  });
  admin.post('/push/test', async (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
    const s = await getSettings();
    const r = await push.notify({ title: `Test from ${s.shop_name || 'your shop'}`, body: 'Notifications are working. New orders will show up like this.', url: '/admin#orders', tag: 'test' }, endpoint);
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
    const b = req.body ?? {};
    const next = {
      shop_name: str(b.shop_name, 30),
      shop_tagline: str(b.shop_tagline, 30),
      shop_font: FONT_STYLES.some((f) => f.id === b.shop_font) ? b.shop_font : 'classic',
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
    if (next.shop_name.length < 2) return res.status(422).json({ error: 'The shop needs a name.', fields: { shop_name: 'Enter the shop name.' } });
    const badAlert = emailList(b.notify_email).find((e) => !validEmail(e));
    if (badAlert) return res.status(422).json({ error: `"${badAlert}" doesn't look like an email address.`, fields: { notify_email: 'Check this address.' } });
    if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) return res.status(422).json({ error: 'That email looks incomplete.', fields: { email: 'Check the email.' } });
    await db.batch(Object.entries(next).map(([k, v]) => ['INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, v]]));
    look = next;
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
      // The notification script must update as soon as a new version is deployed.
      setHeaders: (res, file) => { if (file.endsWith('admin-sw.js')) res.set('Cache-Control', 'no-cache'); },
    }));
    const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    // The page says which colours the shop uses, so it doesn't flash the default ones first.
    // Checked again here because these values go straight into the HTML.
    app.get('/{*path}', (req, res) => {
      const theme = isTheme(look.shop_theme) ? look.shop_theme : DEFAULT_BRAND.shop_theme;
      const color = isColor(look.shop_color) ? look.shop_color : DEFAULT_BRAND.shop_color;
      res.set('Cache-Control', 'no-cache').type('html').send(indexHtml
        .replace('<html lang="en"', `<html lang="en" data-theme="${theme}" data-color="${color}"`)
        .replace(/(<meta name="theme-color" content=")[^"]*/, `$1${themeVars(theme, color)['--cream']}`));
    });
  }

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(err.status === 400 ? 400 : 500).json({ error: err.status === 400 ? 'Bad request.' : 'Something went wrong on our side.' });
  });

  return { app, db };
}

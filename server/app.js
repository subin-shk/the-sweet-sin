import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import { createAuth, rateLimit } from './auth.js';
import { orderEmail } from './mailer.js';
import { inlineScriptHashes, looksLikeImage, sameOriginWrites, securityHeaders } from './security.js';

export const ORDER_STATUSES = ['new', 'confirmed', 'ready', 'completed', 'cancelled'];
const SECTIONS = ['cookies', 'boxes', 'cakes'];
const MESSAGE_MAX = 60;
const PUBLIC_SETTINGS = ['currency', 'instagram', 'whatsapp', 'email', 'ordering_open', 'closed_message', 'delivery_note', 'min_notice_days'];

// Dates are the shop's dates (Nepal), whatever timezone the server runs in.
const shopDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + offsetDays * 86400000));
const noticeDays = (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(Math.max(n, 0), 30) : 2; };
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

/**
 * Builds the Express app. Kept separate from index.js so tests can start it on
 * a throwaway data directory.
 */
export function createApp({ dataDir, distDir, adminPassword, sessionSecret, secureCookies = false, mailer = { configured: false }, siteUrl = '', ordersPerTenMinutes = 8,
  alertRetryDelays = [60_000, 5 * 60_000, 15 * 60_000], trustProxy = 1 }) {
  const db = openDb(dataDir);
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const auth = createAuth({
    password: adminPassword, secret: sessionSecret, secureCookies,
    getEpoch: () => db.prepare("SELECT value FROM settings WHERE key = 'session_epoch'").get()?.value ?? '0',
    bumpEpoch: () => db.prepare(`INSERT INTO settings (key, value) VALUES ('session_epoch', '1')
      ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1`).run(),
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
  app.use('/api', sameOriginWrites);
  app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 300, message: 'Too many requests. Please slow down.' }));
  app.use(express.json({ limit: '64kb' }));

  /* ---------------- helpers ---------------- */
  const getSettings = () => Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]));
  const publicSettings = () => {
    const s = getSettings();
    const out = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, s[k] ?? '']));
    out.ordering_open = out.ordering_open === '1';
    out.min_notice_days = noticeDays(out.min_notice_days);
    return out;
  };
  // Admin also sees where alerts go, and whether the server can send email at all.
  const adminSettings = () => ({ ...publicSettings(), notify_email: getSettings().notify_email ?? '',
    email_configured: !!mailer.configured, email_accounts: mailer.accounts || [] });
  const emailList = (v) => str(v, 300).split(/[,;\s]+/).filter(Boolean);
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const adminUrl = siteUrl ? `${siteUrl.replace(/\/+$/, '')}/admin#orders` : '';

  // Fire-and-forget: a failed email never blocks or undoes an order. The mailer
  // already falls back across accounts; if every account fails, try again later.
  // Resolves true once sent, false if it gave up (or alerts are off).
  function sendOrderAlert(order, attempt = 0) {
    const to = emailList(getSettings().notify_email);
    if (!mailer.configured || !to.length) return Promise.resolve(false);
    const mail = orderEmail(order, { currency: getSettings().currency, adminUrl });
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
  const rowToProduct = (r) => ({
    id: r.id, name: r.name, description: r.description, section: r.section, price: r.price,
    image: r.image, image_alt: r.image_alt, tag: r.tag,
    available: !!r.available, visible: !!r.visible, sort: r.sort,
    options: JSON.parse(r.options || '[]'), allows_message: !!r.allows_message,
  });
  const rowToOrder = (r) => ({ ...r, items: JSON.parse(r.items) });
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'item';
  const newCode = () => {
    for (;;) {
      const code = 'TSS-' + crypto.randomInt(0, 36 ** 5).toString(36).toUpperCase().padStart(5, '0');
      if (!db.prepare('SELECT 1 FROM orders WHERE code = ?').get(code)) return code;
    }
  };

  /* ---------------- public API ---------------- */
  app.get('/api/menu', (req, res) => {
    const products = db.prepare('SELECT * FROM products WHERE visible = 1 ORDER BY section, sort, created_at').all().map(rowToProduct);
    res.set('Cache-Control', 'no-store').json({ products, settings: publicSettings() });
  });

  const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: ordersPerTenMinutes, message: 'Too many orders from this connection. Please try again in a few minutes.' });
  app.post('/api/orders', orderLimiter, (req, res) => {
    const b = req.body ?? {};
    if (b.website) return res.status(400).json({ error: 'Something went wrong.' }); // honeypot
    if (!publicSettings().ordering_open) return res.status(409).json({ error: getSettings().closed_message || 'Ordering is closed right now.' });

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
    const earliest = shopDate(noticeDays(getSettings().min_notice_days));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < earliest) errors.date = `The earliest date we can do is ${earliest}.`;

    const rawItems = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
    const lines = [];
    for (const it of rawItems) {
      const qty = Number.parseInt(it?.qty, 10);
      if (!it || typeof it.id !== 'string' || !(qty >= 1 && qty <= 99)) continue;
      const p = db.prepare('SELECT * FROM products WHERE id = ? AND visible = 1').get(it.id);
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
    const code = newCode();
    db.prepare(`INSERT INTO orders (code,customer_name,phone,email,fulfilment,address,preferred_date,notes,items,total)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(code, name, phone, email, fulfilment, fulfilment === 'delivery' ? address : '', date, notes, JSON.stringify(lines), total);
    const saved = db.prepare('SELECT * FROM orders WHERE code = ?').get(code);
    app.locals.lastAlert = sendOrderAlert(rowToOrder(saved));
    res.status(201).json({ code, total, items: lines });
  });

  /* ---------------- admin auth ---------------- */
  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many attempts. Try again in 15 minutes.' });
  app.post('/api/admin/login', loginLimiter, (req, res) => {
    if (!auth.passwordMatches(req.body?.password)) return res.status(401).json({ error: 'That password is not right.' });
    auth.issue(res);
    res.json({ ok: true });
  });
  app.post('/api/admin/logout', (req, res) => { auth.clear(res); res.json({ ok: true }); });
  app.post('/api/admin/logout-all', auth.requireAdmin, (req, res) => { auth.signOutEverywhere(res); res.json({ ok: true }); });
  app.get('/api/admin/session', (req, res) => res.json({ authed: auth.isAuthed(req) }));

  const admin = express.Router();
  admin.use(auth.requireAdmin);

  /* orders */
  admin.get('/orders', (req, res) => {
    const status = ORDER_STATUSES.includes(req.query.status) ? req.query.status : null;
    const rows = status
      ? db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT 500').all(status)
      : db.prepare('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 500').all();
    const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM orders GROUP BY status').all().map((r) => [r.status, r.n]));
    res.json({ orders: rows.map(rowToOrder), counts });
  });
  admin.patch('/orders/:id', (req, res) => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!o) return res.status(404).json({ error: 'Order not found.' });
    const status = req.body?.status !== undefined ? req.body.status : o.status;
    if (!ORDER_STATUSES.includes(status)) return res.status(422).json({ error: 'Unknown status.' });
    const note = req.body?.admin_note !== undefined ? str(req.body.admin_note, 1000) : o.admin_note;
    let total = o.total;
    if (req.body?.total !== undefined) {
      total = req.body.total === null || req.body.total === '' ? null : Number(req.body.total);
      if (total !== null && !(Number.isFinite(total) && total >= 0)) return res.status(422).json({ error: 'Total must be a number.' });
    }
    db.prepare("UPDATE orders SET status = ?, admin_note = ?, total = ?, updated_at = datetime('now') WHERE id = ?").run(status, note, total, o.id);
    res.json(rowToOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)));
  });

  /* products */
  admin.get('/products', (req, res) => {
    res.json(db.prepare('SELECT * FROM products ORDER BY section, sort, created_at').all().map(rowToProduct));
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

  admin.post('/products', (req, res) => {
    const { p, errors } = readProduct(req.body ?? {});
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted fields.', fields: errors });
    let id = slugify(p.name), n = 2;
    while (db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) id = `${slugify(p.name)}-${n++}`;
    const sort = (db.prepare('SELECT MAX(sort) m FROM products WHERE section = ?').get(p.section).m ?? -1) + 1;
    db.prepare(`INSERT INTO products (id,name,description,section,price,image,image_alt,tag,available,visible,sort,options,allows_message)
      VALUES (@id,@name,@description,@section,@price,@image,@image_alt,@tag,@available,@visible,@sort,@options,@allows_message)`)
      .run({ ...p, options: JSON.stringify(p.options), id, sort });
    res.status(201).json(rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id)));
  });

  admin.put('/products/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found.' });
    const { p, errors } = readProduct(req.body ?? {}, existing);
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted fields.', fields: errors });
    const sort = p.section !== existing.section
      ? (db.prepare('SELECT MAX(sort) m FROM products WHERE section = ?').get(p.section).m ?? -1) + 1
      : existing.sort;
    db.prepare(`UPDATE products SET name=@name, description=@description, section=@section, price=@price, image=@image,
      image_alt=@image_alt, tag=@tag, available=@available, visible=@visible, sort=@sort, options=@options,
      allows_message=@allows_message, updated_at=datetime('now') WHERE id=@id`)
      .run({ ...p, options: JSON.stringify(p.options), sort, id: existing.id });
    removeOrphanUpload(existing.image);
    res.json(rowToProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id)));
  });

  admin.delete('/products/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found.' });
    db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
    removeOrphanUpload(existing.image);
    res.json({ ok: true });
  });

  admin.post('/products/reorder', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const upd = db.prepare('UPDATE products SET sort = ? WHERE id = ?');
    db.transaction(() => ids.forEach((id, i) => upd.run(i, String(id))))();
    res.json({ ok: true });
  });

  /* image uploads */
  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadsDir,
      filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype]),
    }),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(null, !!IMAGE_TYPES[file.mimetype]),
  });
  admin.post('/upload', (req, res) => {
    upload.single('image')(req, res, (err) => {
      if (err) return res.status(413).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That photo is over 8 MB.' : 'Upload failed.' });
      if (!req.file) return res.status(415).json({ error: 'Choose a JPG, PNG or WebP photo.' });
      // The browser-reported type can be faked; check the file itself.
      looksLikeImage(req.file.path, req.file.mimetype).then((ok) => {
        if (ok) return res.status(201).json({ url: `/uploads/${req.file.filename}` });
        fs.promises.unlink(req.file.path).catch(() => {});
        res.status(415).json({ error: "That file isn't a real JPG, PNG or WebP photo." });
      }, (e) => { fs.promises.unlink(req.file.path).catch(() => {}); res.status(500).json({ error: 'Upload failed.' }); console.error(e); });
    });
  });

  // Delete an uploaded file once no product points at it any more.
  function removeOrphanUpload(url) {
    if (!url?.startsWith('/uploads/')) return;
    if (db.prepare('SELECT 1 FROM products WHERE image = ?').get(url)) return;
    const file = path.join(uploadsDir, path.basename(url));
    fs.promises.unlink(file).catch(() => {});
  }

  /* settings */
  admin.get('/settings', (req, res) => res.json(adminSettings()));
  admin.post('/settings/test-email', async (req, res) => {
    if (!mailer.configured) return res.status(409).json({ error: 'Email sending is not set up on the server yet (see SMTP settings in the README).' });
    const to = emailList(getSettings().notify_email);
    if (!to.length) return res.status(422).json({ error: 'Save an alert email address first.' });
    // Each account sends its own test, so a broken backup shows up now rather than on the day it's needed.
    const results = await mailer.sendEach({ to: to.join(', '), subject: 'Test alert from The Sweet Sin',
      text: 'This is a test. New orders will be emailed to this address.',
      html: '<p style="font-family:Georgia,serif;font-size:18px">This is a test. New orders will be emailed to this address.</p>' });
    results.filter((r) => !r.ok).forEach((r) => console.error(`[email] Test via ${r.account} failed: ${r.error}`));
    const ok = results.some((r) => r.ok);
    res.status(ok ? 200 : 502).json({ ok, to, results, ...(ok ? {} : { error: 'No account could send the test email.' }) });
  });
  admin.put('/settings', (req, res) => {
    const b = req.body ?? {};
    const next = {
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
    const badAlert = emailList(b.notify_email).find((e) => !validEmail(e));
    if (badAlert) return res.status(422).json({ error: `"${badAlert}" doesn't look like an email address.`, fields: { notify_email: 'Check this address.' } });
    if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) return res.status(422).json({ error: 'That email looks incomplete.', fields: { email: 'Check the email.' } });
    const up = db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    db.transaction(() => Object.entries(next).forEach(([k, v]) => up.run(k, v)))();
    res.json(adminSettings());
  });

  app.use('/api/admin', admin);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  /* ---------------- static files ---------------- */
  app.use('/uploads', express.static(uploadsDir, {
    maxAge: '30d', immutable: true,
    // Opened directly, an upload is only ever shown as an image, never run as a page.
    setHeaders: (res) => res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"),
  }));
  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    const indexHtml = path.join(distDir, 'index.html');
    app.get('/{*path}', (req, res) => res.sendFile(indexHtml));
  }

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(err.status === 400 ? 400 : 500).json({ error: err.status === 400 ? 'Bad request.' : 'Something went wrong on our side.' });
  });

  return { app, db };
}

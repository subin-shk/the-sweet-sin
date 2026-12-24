import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/mailer.js';
import { openDb } from '../server/db.js';

let server, db, app, base, dataDir, cookie = '';

// Windows can hold a just-closed database file for a moment; temp dirs are best-effort.
const removeDir = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} };

// Stands in for the SMTP server: records what would have been sent.
const mailer = { configured: true, accounts: ['main: shop@example.com'], fail: 0, sent: [],
  // fail = how many upcoming sends should fail (Infinity = all).
  async send(m) { if (this.fail > 0) { this.fail--; throw new Error('SMTP down'); } this.sent.push(m); return this.accounts[0]; },
  async sendEach(m) {
    try { await this.send(m); return [{ account: this.accounts[0], ok: true }]; }
    catch (e) { return [{ account: this.accounts[0], ok: false, error: e.message }]; }
  } };

// Stands in for Apple/Google's push services: records each notification.
const fakePush = { sent: [], gone: new Set(),
  async send(sub, payload) {
    if (fakePush.gone.has(sub.endpoint)) { const e = new Error('Gone'); e.statusCode = 410; throw e; }
    fakePush.sent.push({ endpoint: sub.endpoint, ...JSON.parse(payload) });
  } };

const inDays = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + n * 86400000));
const req = async (p, { method = 'GET', body, auth = false, form } = {}) => {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) headers.Cookie = cookie;
  const res = await fetch(base + p, { method, headers, body: form ?? (body ? JSON.stringify(body) : undefined) });
  return { status: res.status, body: await res.json().catch(() => null), res };
};
const order = (over = {}) => ({
  name: 'Asha Rai', phone: '+977 9800000000', fulfilment: 'pickup', date: inDays(3),
  items: [{ id: 'classic', qty: 2 }], ...over,
});

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-test-'));
  ({ app, db } = await createApp({ dataDir, adminPassword: 'secret-pass', sessionSecret: 'x'.repeat(32), mailer, siteUrl: 'https://shop.example/', ordersPerTenMinutes: 100,
    alertRetryDelays: [20, 20], pushSend: fakePush.send }));
  server = app.listen(0);
  server.keepAliveTimeout = 65_000; // as in index.js
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); removeDir(dataDir); });

test('menu is seeded with all ten items and public settings', async () => {
  const { status, body } = await req('/api/menu');
  assert.equal(status, 200);
  assert.equal(body.products.length, 10);
  const cakes = body.products.filter((p) => p.section === 'cakes');
  assert.equal(cakes.length, 3);
  assert.deepEqual(cakes[0].options.map((o) => o.label), ['1 lb', '2 lb', '3 lb']);
  assert.equal(cakes[0].allows_message, true);
  assert.deepEqual(body.products.filter((p) => p.section === 'boxes').map((p) => p.id), ['tiramisu-box', 'brownie-box', 'bento-cheesecake']);
  assert.equal(body.settings.currency, 'NPR');
  assert.equal(body.settings.ordering_open, true);
});

test('admin routes need a session', async () => {
  assert.equal((await req('/api/admin/orders')).status, 401);
  assert.equal((await req('/api/admin/login', { method: 'POST', body: { password: 'nope' } })).status, 401);
  const ok = await req('/api/admin/login', { method: 'POST', body: { password: 'secret-pass' } });
  assert.equal(ok.status, 200);
  cookie = ok.res.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/api/admin/session', { auth: true })).body.authed, true);
});

test('a tampered session cookie is rejected', async () => {
  const forged = cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  const r = await fetch(base + '/api/admin/orders', { headers: { Cookie: forged } });
  assert.equal(r.status, 401);
});

test('orders are validated', async () => {
  const r = await req('/api/orders', { method: 'POST', body: order({ name: '', phone: '12', date: '2000-01-01', fulfilment: 'delivery', items: [] }) });
  assert.equal(r.status, 422);
  for (const k of ['name', 'phone', 'date', 'address', 'items']) assert.ok(r.body.fields[k], `expected error for ${k}`);
});

test('prices are taken from the server, not the browser', async () => {
  await req('/api/admin/products/classic', { method: 'PUT', auth: true, body: { price: 250 } });
  const r = await req('/api/orders', { method: 'POST', body: order({ items: [{ id: 'classic', qty: 2, price: 1 }] }) });
  assert.equal(r.status, 201);
  assert.match(r.body.code, /^TSS-[0-9A-Z]{5}$/);
  assert.equal(r.body.total, 500);
});

test('an unpriced item leaves the total to be confirmed', async () => {
  const r = await req('/api/orders', { method: 'POST', body: order({ items: [{ id: 'classic', qty: 1 }, { id: 'brownie-box', qty: 1 }] }) });
  assert.equal(r.status, 201);
  assert.equal(r.body.total, null);
});

test('sold-out items cannot be ordered', async () => {
  await req('/api/admin/products/red-velvet', { method: 'PUT', auth: true, body: { available: false } });
  const r = await req('/api/orders', { method: 'POST', body: order({ items: [{ id: 'red-velvet', qty: 1 }] }) });
  assert.equal(r.status, 422);
  assert.match(r.body.fields.items, /sold out/);
});

test('paused ordering refuses new orders', async () => {
  const s = (await req('/api/admin/settings', { auth: true })).body;
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, ordering_open: false } });
  assert.equal((await req('/api/orders', { method: 'POST', body: order() })).status, 409);
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, ordering_open: true } });
});

test('admin can list orders and move them through statuses', async () => {
  const list = await req('/api/admin/orders?status=new', { auth: true });
  assert.equal(list.body.orders.length, 2);
  const id = list.body.orders[0].id;
  const upd = await req(`/api/admin/orders/${id}`, { method: 'PATCH', auth: true, body: { status: 'confirmed', admin_note: 'Called, delivery 100', total: 600 } });
  assert.equal(upd.body.status, 'confirmed');
  assert.equal(upd.body.total, 600);
  assert.equal((await req(`/api/admin/orders/${id}`, { method: 'PATCH', auth: true, body: { status: 'eaten' } })).status, 422);
});

test('admin can add, upload a photo for, edit, hide and delete an item', async () => {
  const add = await req('/api/admin/products', { method: 'POST', auth: true, body: { name: 'Lotus Biscoff Cookie', section: 'cookies', price: '300' } });
  assert.equal(add.status, 201);
  assert.equal(add.body.id, 'lotus-biscoff-cookie');
  assert.equal(add.body.price, 300);

  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
  const form = new FormData();
  form.append('image', new Blob([png], { type: 'image/png' }), 'cookie.png');
  const up = await req('/api/admin/upload', { method: 'POST', auth: true, form });
  assert.equal(up.status, 201);
  assert.match(up.body.url, /^\/uploads\/[0-9a-f]{24}\.png$/);
  const served = await fetch(base + up.body.url);
  assert.equal(served.status, 200);

  const bad = new FormData();
  bad.append('image', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'x.svg');
  assert.equal((await req('/api/admin/upload', { method: 'POST', auth: true, form: bad })).status, 415);

  const edit = await req(`/api/admin/products/${add.body.id}`, { method: 'PUT', auth: true, body: { image: up.body.url, visible: false } });
  assert.equal(edit.body.image, up.body.url);
  assert.ok(!(await req('/api/menu')).body.products.some((p) => p.id === add.body.id), 'hidden items stay off the menu');

  assert.equal((await req(`/api/admin/products/${add.body.id}`, { method: 'DELETE', auth: true })).status, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await fetch(base + up.body.url)).status, 404, 'orphaned upload is cleaned up');
});

test('product images must be uploads or https links', async () => {
  const r = await req('/api/admin/products', { method: 'POST', auth: true, body: { name: 'Bad', image: 'javascript:alert(1)' } });
  assert.equal(r.status, 422);
});

test('cakes are ordered by size, priced by size, and carry a message', async () => {
  await req('/api/admin/products/black-forest-cake', { method: 'PUT', auth: true,
    body: { options: [{ label: '1 lb', price: 1100 }, { label: '2 lb', price: 2000 }] } });

  const noSize = await req('/api/orders', { method: 'POST', body: order({ items: [{ id: 'black-forest-cake', qty: 1 }] }) });
  assert.equal(noSize.status, 422);
  assert.match(noSize.body.fields.items, /Choose a size/);

  const r = await req('/api/orders', { method: 'POST', body: order({ items: [
    { id: 'black-forest-cake', qty: 1, size: '2 lb', message: '  Happy 30th, Sam!  ', price: 1 },
    { id: 'black-forest-cake', qty: 2, size: '1 lb' },
    { id: 'classic', qty: 1, message: 'cookies take no message' },
  ] }) });
  assert.equal(r.status, 201);
  const [big, small, cookie] = r.body.items;
  assert.deepEqual([big.size, big.price, big.message], ['2 lb', 2000, 'Happy 30th, Sam!']);
  assert.deepEqual([small.size, small.price, small.message], ['1 lb', 1100, undefined]);
  assert.equal(cookie.message, undefined);
  assert.equal(r.body.total, 2000 + 2200 + 250);

  const long = await req('/api/orders', { method: 'POST', body: order({ items: [{ id: 'black-forest-cake', qty: 1, size: '1 lb', message: 'x'.repeat(200) }] }) });
  assert.equal(long.body.items[0].message.length, 60);
});

test('admin validates sizes', async () => {
  const dup = await req('/api/admin/products', { method: 'POST', auth: true,
    body: { name: 'Mango Cake', section: 'cakes', options: [{ label: '1 lb', price: 900 }, { label: '1 LB', price: 1000 }] } });
  assert.equal(dup.status, 422);
  assert.ok(dup.body.fields.options);
  const ok = await req('/api/admin/products', { method: 'POST', auth: true,
    body: { name: 'Mango Cake', section: 'cakes', allows_message: true, options: [{ label: '1 lb', price: '900' }, { label: '2 lb', price: '' }] } });
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body.options, [{ label: '1 lb', price: 900 }, { label: '2 lb', price: null }]);
  assert.equal(ok.body.allows_message, true);
});

test('new orders are emailed to the alert address', async () => {
  const settings = (await req('/api/admin/settings', { auth: true })).body;
  assert.equal(settings.email_configured, true);
  assert.equal((await req('/api/menu')).body.settings.notify_email, undefined, 'alert address stays private');

  mailer.sent.length = 0;
  await req('/api/orders', { method: 'POST', body: order() });
  await app.locals.lastAlert;
  assert.equal(mailer.sent.length, 0, 'no address saved yet, so no email');

  const bad = await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...settings, notify_email: 'owner@example, oops' } });
  assert.equal(bad.status, 422);
  const saved = await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...settings, notify_email: 'owner@example.com; helper@example.com' } });
  assert.equal(saved.body.notify_email, 'owner@example.com, helper@example.com');

  const r = await req('/api/orders', { method: 'POST', body: order({
    name: '<b>Asha</b>', email: 'asha@example.com', fulfilment: 'delivery', address: 'Jhamsikhel, Lalitpur',
    items: [{ id: 'black-forest-cake', qty: 1, size: '2 lb', message: '<script>x</script> Happy birthday' }],
  }) });
  assert.equal(r.status, 201);
  await app.locals.lastAlert;
  assert.equal(mailer.sent.length, 1);
  const m = mailer.sent[0];
  assert.equal(m.to, 'owner@example.com, helper@example.com');
  assert.equal(m.replyTo, 'asha@example.com');
  assert.match(m.subject, new RegExp(`New order ${r.body.code}`));
  assert.match(m.text, /Black Forest Cake \(2 lb\)/);
  assert.match(m.text, /Message on cake: "<script>x<\/script> Happy birthday"/);
  assert.match(m.text, /https:\/\/shop\.example\/admin#orders/);
  assert.ok(!m.html.includes('<script>') && !m.html.includes('<b>Asha'), 'customer text is escaped in the HTML email');
  assert.match(m.html, /&lt;script&gt;x&lt;\/script&gt; Happy birthday/);
});

test('a failing email never blocks an order, and is retried', async () => {
  mailer.sent.length = 0;
  mailer.fail = 2; // fails now and on the first retry, then works
  const r = await req('/api/orders', { method: 'POST', body: order() });
  assert.equal(r.status, 201);
  assert.equal(await app.locals.lastAlert, true, 'sent on the second retry');
  assert.equal(mailer.sent.length, 1);

  mailer.fail = Infinity;
  assert.equal((await req('/api/orders', { method: 'POST', body: order() })).status, 201);
  assert.equal(await app.locals.lastAlert, false, 'gives up after the last retry');

  const t = await req('/api/admin/settings/test-email', { method: 'POST', auth: true });
  assert.equal(t.status, 502);
  assert.equal(t.body.results[0].ok, false);
  mailer.fail = 0;
  const ok = await req('/api/admin/settings/test-email', { method: 'POST', auth: true });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.to, ['owner@example.com', 'helper@example.com']);
  assert.deepEqual((await req('/api/admin/settings', { auth: true })).body.email_accounts, ['main: shop@example.com']);
});

/** A bare-bones SMTP server that accepts every message, to test the real mailer. */
function fakeSmtp() {
  const received = [];
  const srv = net.createServer((sock) => {
    let data = false, buf = '';
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\r\n')) > -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') { data = false; sock.write('250 queued\r\n'); } else received.at(-1).push(line);
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') sock.write('250 fake\r\n');
        else if (cmd === 'DATA') { data = true; received.push([]); sock.write('354 go\r\n'); }
        else if (cmd === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
        else sock.write('250 ok\r\n');
      }
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port, received })));
}

test('the real mailer falls back to the backup account when the main one is down', async () => {
  const backup = await fakeSmtp();
  const dead = net.createServer(); // grab a free port, then close it so nothing listens there
  await new Promise((r) => dead.listen(0, '127.0.0.1', r));
  const deadPort = dead.address().port;
  await new Promise((r) => dead.close(r));

  const m = createMailer({
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(deadPort), SMTP_FROM: 'main@example.com',
    SMTP2_HOST: '127.0.0.1', SMTP2_PORT: String(backup.port), SMTP2_FROM: 'backup@example.com',
    SMTP3_HOST: '127.0.0.1', SMTP3_USER: 'nopass@example.com', // no password: skipped
  });
  assert.equal(m.accounts.length, 2);
  const used = await m.send({ to: 'owner@example.com', subject: 'Fallback check', text: 'hello' });
  assert.match(used, /^backup/);
  assert.equal(backup.received.length, 1);
  assert.ok(backup.received[0].some((l) => l.includes('Fallback check')));

  const each = await m.sendEach({ to: 'owner@example.com', subject: 'Each', text: 'hi' });
  assert.deepEqual(each.map((r) => r.ok), [false, true]);

  const off = createMailer({});
  assert.equal(off.configured, false);
  backup.srv.close();
});

test('Brevo (email over HTTPS, for hosts that block SMTP) sends the alert', async () => {
  const http = await import('node:http');
  const got = [];
  let status = 201;
  const api = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => { body += c; });
    rq.on('end', () => { got.push({ key: rq.headers['api-key'], body: JSON.parse(body) }); rs.writeHead(status, { 'content-type': 'application/json' }); rs.end(status === 201 ? '{}' : '{"message":"Key not found"}'); });
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  const m = createMailer({ BREVO_API_KEY: 'k-123', BREVO_FROM: 'The Sweet Sin <shop@example.com>', BREVO_API_URL: `http://127.0.0.1:${api.address().port}/` });
  assert.deepEqual(m.accounts, ['brevo: shop@example.com']);
  assert.equal(await m.send({ to: 'a@example.com, b@example.com', replyTo: 'c@example.com', subject: 'New order', text: 't', html: '<p>h</p>' }), 'brevo: shop@example.com');
  assert.equal(got[0].key, 'k-123');
  assert.deepEqual(got[0].body.sender, { name: 'The Sweet Sin', email: 'shop@example.com' });
  assert.deepEqual(got[0].body.to, [{ email: 'a@example.com' }, { email: 'b@example.com' }]);
  assert.deepEqual(got[0].body.replyTo, { email: 'c@example.com' });
  assert.equal(got[0].body.htmlContent, '<p>h</p>');
  status = 401;
  await assert.rejects(m.send({ to: 'a@example.com', subject: 's', text: 't' }), /401: Key not found/);
  api.close();
});

test('the currency defaults to NPR and can be changed in admin', async () => {
  const settings = (await req('/api/admin/settings', { auth: true })).body;
  assert.equal(settings.currency, 'NPR');
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...settings, currency: 'Rs.' } });
  assert.equal((await req('/api/menu')).body.settings.currency, 'Rs.');
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...settings, currency: 'NPR' } });
});

test('shops on the old "Rs." default move to NPR once, then keep what admin sets', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-cur-'));
  const currency = async (d) => (await d.get("SELECT value FROM settings WHERE key = 'currency'")).value;
  let d = await openDb({ dataDir: dir });
  await d.run("UPDATE settings SET value = 'Rs.' WHERE key = 'currency'");
  await d.run("DELETE FROM settings WHERE key = 'currency_npr_default'"); // as before this change
  d.close();
  d = await openDb({ dataDir: dir });
  assert.equal(await currency(d), 'NPR');
  await d.run("UPDATE settings SET value = 'Rs.' WHERE key = 'currency'"); // owner picks Rs. in admin
  d.close();
  d = await openDb({ dataDir: dir });
  assert.equal(await currency(d), 'Rs.');
  d.close();
  removeDir(dir);
});

test('photos from the old uploads folder move into the database', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-img-'));
  fs.mkdirSync(path.join(dir, 'uploads'));
  fs.writeFileSync(path.join(dir, 'uploads', 'aaaaaaaaaaaaaaaaaaaaaaaa.jpg'), Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
  const d = await openDb({ dataDir: dir });
  const row = await d.get('SELECT type, length(data) n FROM images WHERE name = ?', ['aaaaaaaaaaaaaaaaaaaaaaaa.jpg']);
  assert.deepEqual(row, { type: 'image/jpeg', n: 6 });
  d.close();
  removeDir(dir);
});

test('health check for uptime monitors', async () => {
  assert.deepEqual((await req('/api/health')).body, { ok: true });
});

/* ---------------- security ---------------- */

test('responses carry security headers', async () => {
  const r = await fetch(base + '/api/menu');
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('other websites cannot post to the API', async () => {
  const evil = await fetch(base + '/api/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify(order()),
  });
  assert.equal(evil.status, 403);
  const own = await fetch(base + '/api/orders', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(order()),
  });
  assert.equal(own.status, 201);
  const login = await fetch(base + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ password: 'secret-pass' }),
  });
  assert.equal(login.status, 403);
});

test('a file pretending to be a photo is rejected and removed', async () => {
  const count = async () => (await db.get('SELECT COUNT(*) n FROM images')).n;
  const before = await count();
  const form = new FormData();
  form.append('image', new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }), 'evil.png');
  const r = await req('/api/admin/upload', { method: 'POST', auth: true, form });
  assert.equal(r.status, 415);
  assert.equal(await count(), before);
});

test('a malformed session cookie is just "signed out", not an error', async () => {
  const r = await fetch(base + '/api/admin/orders', { headers: { Cookie: 'tss_admin=%E0%A4%A' } });
  assert.equal(r.status, 401);
});

test('"sign out on all devices" ends every session', async () => {
  const second = await req('/api/admin/login', { method: 'POST', body: { password: 'secret-pass' } });
  const otherDevice = second.res.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/api/admin/logout-all', { method: 'POST', auth: true })).status, 200);
  for (const c of [cookie, otherDevice]) {
    const r = await fetch(base + '/api/admin/orders', { headers: { Cookie: c } });
    assert.equal(r.status, 401);
  }
  const again = await req('/api/admin/login', { method: 'POST', body: { password: 'secret-pass' } });
  cookie = again.res.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/api/admin/orders', { auth: true })).status, 200);
});

test('changing the admin password signs everyone out; https uses a __Host- cookie', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-pw-'));
  const start = async (password) => {
    const made = await createApp({ dataDir: dir, adminPassword: password, sessionSecret: 'y'.repeat(32), secureCookies: true });
    const s = made.app.listen(0);
    await new Promise((r) => s.once('listening', r));
    return { ...made, s, url: `http://127.0.0.1:${s.address().port}` };
  };
  const a = await start('first-password-123');
  const login = await fetch(a.url + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'first-password-123' }) });
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /^__Host-tss_admin=/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match((await fetch(a.url + '/api/menu')).headers.get('strict-transport-security'), /max-age=/);
  const c = setCookie.split(';')[0];
  assert.equal((await fetch(a.url + '/api/admin/orders', { headers: { Cookie: c } })).status, 200);
  a.s.close(); a.db.close();

  const b = await start('second-password-456');
  assert.equal((await fetch(b.url + '/api/admin/orders', { headers: { Cookie: c } })).status, 401);
  b.s.close(); b.db.close();
  removeDir(dir);
});

test('orders need 2 days notice by default, and admin can change it', async () => {
  const menu = await req('/api/menu');
  assert.equal(menu.body.settings.min_notice_days, 2);
  const tooSoon = await req('/api/orders', { method: 'POST', body: order({ date: inDays(1) }) });
  assert.equal(tooSoon.status, 422);
  assert.ok(tooSoon.body.fields.date);
  assert.equal((await req('/api/orders', { method: 'POST', body: order({ date: inDays(2) }) })).status, 201);

  const s = (await req('/api/admin/settings', { auth: true })).body;
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, min_notice_days: '1' } });
  assert.equal((await req('/api/orders', { method: 'POST', body: order({ date: inDays(1) }) })).status, 201);
  assert.equal((await req('/api/orders', { method: 'POST', body: order({ date: inDays(0) }) })).status, 422);
  const silly = await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, min_notice_days: '500' } });
  assert.equal(silly.body.min_notice_days, 30);
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, min_notice_days: '2' } });
});

test('the shop name and the line under it can be changed in admin', async () => {
  const s = (await req('/api/admin/settings', { auth: true })).body;
  assert.equal(s.shop_name, 'The Sweet Sin');
  assert.equal(s.shop_tagline, 'Patisserie');
  const r = await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, shop_name: '  Sugar & Spice  ', shop_tagline: '' } });
  assert.equal(r.status, 200);
  const pub = (await req('/api/menu')).body.settings;
  assert.equal(pub.shop_name, 'Sugar & Spice');
  assert.equal(pub.shop_tagline, '');
  const empty = await req('/api/admin/settings', { method: 'PUT', auth: true, body: { ...s, shop_name: ' ' } });
  assert.equal(empty.status, 422);
  assert.ok(empty.body.fields.shop_name);
  await req('/api/admin/settings', { method: 'PUT', auth: true, body: s });
});

test('phones can turn on notifications, and get one for every new order', async () => {
  const info = await req('/api/admin/push', { auth: true });
  assert.equal(info.status, 200);
  assert.ok(info.body.publicKey.length > 80, 'the server made its own push keys');
  assert.equal((await req('/api/admin/push')).status, 401, 'needs admin');

  const phone = { endpoint: 'https://web.push.apple.com/abc123', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
  const laptop = { endpoint: 'https://fcm.googleapis.com/fcm/send/xyz', keys: { p256dh: 'B'.repeat(87), auth: 'b'.repeat(22) } };
  assert.equal((await req('/api/admin/push/subscribe', { method: 'POST', auth: true, body: { subscription: { endpoint: 'http://evil', keys: {} } } })).status, 422);
  assert.equal((await req('/api/admin/push/subscribe', { method: 'POST', auth: true, body: { subscription: phone, device: 'iPhone' } })).body.devices, 1);
  assert.equal((await req('/api/admin/push/subscribe', { method: 'POST', auth: true, body: { subscription: laptop, device: 'Mac' } })).body.devices, 2);
  assert.equal((await req(`/api/admin/push?endpoint=${encodeURIComponent(phone.endpoint)}`, { auth: true })).body.thisDevice, true);

  fakePush.sent = [];
  const t = await req('/api/admin/push/test', { method: 'POST', auth: true, body: { endpoint: phone.endpoint } });
  assert.deepEqual(t.body, { sent: 1, failed: 0 });
  assert.match(fakePush.sent[0].title, /^Test from /);

  fakePush.sent = [];
  const o = await req('/api/orders', { method: 'POST', body: order({ name: 'Mina Gurung', fulfilment: 'delivery', address: 'Baneshwor, Kathmandu',
    items: [{ id: 'classic', qty: 2 }, { id: 'chocolate-truffle-cake', qty: 1, size: '2 lb' }] }) });
  assert.equal(o.status, 201);
  await app.locals.lastPush;
  assert.equal(fakePush.sent.length, 2, 'both devices notified');
  const n = fakePush.sent[0];
  assert.equal(n.title, 'New order from Mina Gurung');
  assert.match(n.body, /2× Classic Chocolate Chip, 1× Chocolate Truffle Cake \(2 lb\)/);
  assert.match(n.body, /Delivery /);
  assert.equal(n.url, '/admin#orders');
  assert.equal(n.tag, o.body.code);

  // Push services reject big messages, so a long order is cut short.
  fakePush.sent = [];
  await req('/api/orders', { method: 'POST', body: order({ items: Array(50).fill({ id: 'classic', qty: 1 }) }) });
  await app.locals.lastPush;
  assert.match(fakePush.sent[0].body, /, and 46 more\n/);

  // A phone that switched notifications off is forgotten the next time.
  fakePush.gone.add(laptop.endpoint);
  await req('/api/orders', { method: 'POST', body: order() });
  await app.locals.lastPush;
  assert.equal((await req('/api/admin/push', { auth: true })).body.devices, 1);

  assert.equal((await req('/api/admin/push/unsubscribe', { method: 'POST', auth: true, body: { endpoint: phone.endpoint } })).body.devices, 0);
});

test('signing out everywhere also stops notifications', async () => {
  const phone = { endpoint: 'https://web.push.apple.com/lost-phone', keys: { p256dh: 'B'.repeat(87), auth: 'c'.repeat(22) } };
  await req('/api/admin/push/subscribe', { method: 'POST', auth: true, body: { subscription: phone, device: 'iPhone' } });
  await req('/api/admin/logout-all', { method: 'POST', auth: true });
  cookie = (await req('/api/admin/login', { method: 'POST', body: { password: 'secret-pass' } })).res.headers.get('set-cookie').split(';')[0];
  assert.equal((await req('/api/admin/push', { auth: true })).body.devices, 0);
});

test('the admin can be installed as a phone app', async () => {
  const r = await fetch(base + '/admin.webmanifest');
  assert.match(r.headers.get('content-type'), /manifest\+json/);
  const m = await r.json();
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/admin#orders');
  assert.match(m.name, / Orders$/);
  assert.ok(m.icons.some((i) => i.sizes === '512x512'));
});

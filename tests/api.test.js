import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

let server, db, base, dataDir, cookie = '';

const tomorrow = () => { const d = new Date(Date.now() + 86400000); return d.toISOString().slice(0, 10); };
const req = async (p, { method = 'GET', body, auth = false, form } = {}) => {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (auth) headers.Cookie = cookie;
  const res = await fetch(base + p, { method, headers, body: form ?? (body ? JSON.stringify(body) : undefined) });
  return { status: res.status, body: await res.json().catch(() => null), res };
};
const order = (over = {}) => ({
  name: 'Asha Rai', phone: '+977 9800000000', fulfilment: 'pickup', date: tomorrow(),
  items: [{ id: 'classic', qty: 2 }], ...over,
});

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-test-'));
  let app;
  ({ app, db } = createApp({ dataDir, adminPassword: 'secret-pass', sessionSecret: 'x'.repeat(32) }));
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); db.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('menu is seeded with all seven items and public settings', async () => {
  const { status, body } = await req('/api/menu');
  assert.equal(status, 200);
  assert.equal(body.products.length, 7);
  assert.deepEqual(body.products.filter((p) => p.section === 'boxes').map((p) => p.id), ['tiramisu-box', 'brownie-box', 'bento-cheesecake']);
  assert.equal(body.settings.currency, 'Rs.');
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
  assert.equal(fs.existsSync(path.join(dataDir, 'uploads', path.basename(up.body.url))), false, 'orphaned upload is cleaned up');
});

test('product images must be uploads or https links', async () => {
  const r = await req('/api/admin/products', { method: 'POST', auth: true, body: { name: 'Bad', image: 'javascript:alert(1)' } });
  assert.equal(r.status, 422);
});

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const OWNER = 'owner-password-1', STAFF = 'helper-pass-1';
const pushed = [];
let dir, s;
async function start() {
  const { app, db } = await createApp({ dataDir: dir, adminPassword: OWNER, sessionSecret: 'x'.repeat(32), ordersPerTenMinutes: 100,
    pushSend: async (sub) => { pushed.push(sub.endpoint); } });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { app, db, base: `http://127.0.0.1:${server.address().port}`, stop() { server.closeAllConnections(); server.close(); db.close(); } };
}
const call = async (cookie, method, p, body) => {
  const res = await fetch(s.base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const login = (password) => call('', 'POST', '/api/admin/login', { password });
const placeOrder = () => call('', 'POST', '/api/orders', { name: 'Asha Rai', phone: '+977 9800000000', fulfilment: 'pickup',
  date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10), items: [{ id: 'classic', qty: 1 }] });

before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-staff-')); s = await start(); });
after(() => { s.stop(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });

test('staff can work with orders and nothing else', async () => {
  const owner = (await login(OWNER)).cookie;
  assert.equal((await login(STAFF)).status, 401); // off until the owner sets it
  assert.equal((await call(owner, 'PUT', '/api/admin/staff', { password: 'short' })).status, 422);
  assert.equal((await call(owner, 'PUT', '/api/admin/staff', { password: OWNER })).status, 422);
  assert.equal((await call(owner, 'PUT', '/api/admin/staff', { password: STAFF })).body.enabled, true);

  const signedIn = await login(STAFF);
  assert.equal(signedIn.body.role, 'staff');
  const staff = signedIn.cookie;
  assert.deepEqual((await call(staff, 'GET', '/api/admin/session')).body, { authed: true, role: 'staff' });
  assert.equal((await placeOrder()).status, 201);
  const list = await call(staff, 'GET', '/api/admin/orders');
  assert.equal(list.status, 200);
  assert.equal(list.body.currency, 'NPR');
  const patched = await call(staff, 'PATCH', `/api/admin/orders/${list.body.orders[0].id}`, { status: 'confirmed' });
  assert.equal(patched.body.status, 'confirmed');

  for (const [method, p] of [['GET', '/settings'], ['PUT', '/settings'], ['POST', '/settings/test-email'], ['GET', '/staff'], ['PUT', '/staff'], ['DELETE', '/staff'],
    ['GET', '/products'], ['POST', '/products'], ['PUT', '/products/classic'], ['DELETE', '/products/classic'], ['POST', '/products/reorder'],
    ['POST', '/upload'], ['POST', '/logout-all'], ['GET', '/SETTINGS'], ['GET', '/settings/'], ['GET', '//settings'], ['GET', '/orders/../settings'], ['DELETE', '/orders/1']]) {
    const r = await call(staff, method, '/api/admin' + p, method === 'GET' ? undefined : { password: 'taking-over-1' });
    assert.ok([403, 404].includes(r.status), `${method} ${p} gave ${r.status}`);
  }
  assert.equal((await login(STAFF)).status, 200); // still the same password
  assert.equal((await call('', 'GET', '/api/menu')).body.products.some((p) => p.id === 'classic'), true);
});

test('the staff password is stored hashed and never sent out', async () => {
  const owner = (await login(OWNER)).cookie;
  const raw = (await s.db.get("SELECT value FROM settings WHERE key = 'staff_login'")).value;
  assert.ok(!raw.includes(STAFF));
  for (const p of ['/api/menu', '/api/admin/settings', '/api/admin/staff']) assert.ok(!JSON.stringify((await call(owner, 'GET', p)).body).includes('hash'));
});

test('changing or removing the staff login signs staff out and stops their notifications, not the owner', async () => {
  const owner = (await login(OWNER)).cookie;
  const staff = (await login(STAFF)).cookie;
  const phone = (n) => ({ subscription: { endpoint: `https://push.example/${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'c'.repeat(22) } }, device: n });
  await call(owner, 'POST', '/api/admin/push/subscribe', phone('owner'));
  assert.equal((await call(staff, 'POST', '/api/admin/push/subscribe', phone('staff'))).status, 201);
  await placeOrder(); await s.app.locals.lastPush;
  assert.deepEqual(pushed.splice(0).sort(), ['https://push.example/owner', 'https://push.example/staff']);

  s.stop(); s = await start(); // the login survives a restart
  assert.equal((await call(staff, 'GET', '/api/admin/orders')).status, 200);

  await call(owner, 'PUT', '/api/admin/staff', { password: 'a-new-helper-pass' });
  assert.equal((await call(staff, 'GET', '/api/admin/orders')).status, 401);
  assert.equal((await call(owner, 'GET', '/api/admin/orders')).status, 200);
  assert.equal((await login(STAFF)).status, 401);
  await placeOrder(); await s.app.locals.lastPush;
  assert.deepEqual(pushed.splice(0), ['https://push.example/owner']);

  const staff2 = (await login('a-new-helper-pass')).cookie;
  assert.equal((await call(owner, 'DELETE', '/api/admin/staff')).body.enabled, false);
  assert.equal((await call(staff2, 'GET', '/api/admin/orders')).status, 401);
  assert.equal((await login('a-new-helper-pass')).status, 401);
});

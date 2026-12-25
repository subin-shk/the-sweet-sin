import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';

const OWNER = 'owner-password-1', ASHA = 'asha-pass-1', BIKASH = 'bikash-pass-1';
const pushed = [];
let dir, s;
async function start() {
  const { app, db } = await createApp({ dataDir: dir, adminPassword: OWNER, sessionSecret: 'x'.repeat(32), ordersPerTenMinutes: 100,
    pushSend: async (sub) => { pushed.push(sub.endpoint.split('/').pop()); } });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { app, db, base: `http://127.0.0.1:${server.address().port}`, stop() { server.closeAllConnections(); server.close(); db.close(); } };
}
const call = async (cookie, method, p, body) => {
  const res = await fetch(s.base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const login = (password) => call('', 'POST', '/api/admin/login', { password });
const placeOrder = async () => {
  const r = await call('', 'POST', '/api/orders', { name: 'Asha Rai', phone: '+977 9800000000', fulfilment: 'pickup',
    date: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10), items: [{ id: 'classic', qty: 1 }] });
  await s.app.locals.lastPush;
  return r;
};
const phone = (n) => ({ subscription: { endpoint: `https://push.example/${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'c'.repeat(22) } }, device: n });
let owner, asha, bikash, ids;

before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-staff-')); s = await start(); });
after(() => { s.stop(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });

test('the owner adds people, each with their own password', async () => {
  owner = (await login(OWNER)).cookie;
  assert.equal((await login(ASHA)).status, 401);
  const add = (name, password) => call(owner, 'POST', '/api/admin/staff', { name, password });
  assert.equal((await add('Asha', 'short')).status, 422);
  assert.equal((await add('A', ASHA)).status, 422);
  assert.equal((await add('Owner', ASHA)).status, 422);
  assert.equal((await add('Asha', OWNER)).status, 422);
  assert.equal((await add('Asha', ASHA)).status, 201);
  assert.equal((await add('asha', BIKASH)).status, 422); // same name
  assert.equal((await add('Bikash', ASHA)).status, 422); // same password
  const { staff } = (await add('Bikash', BIKASH)).body;
  ids = Object.fromEntries(staff.map((p) => [p.name, p.id]));
  assert.deepEqual(Object.keys(staff[0]).sort(), ['id', 'name']); // nothing about the password
  const rows = JSON.stringify(await s.db.all('SELECT * FROM staff'));
  assert.ok(!rows.includes(ASHA) && !rows.includes(BIKASH));
});

test('staff can work with orders and nothing else', async () => {
  const signedIn = await login(ASHA);
  assert.deepEqual([signedIn.body.role, signedIn.body.name], ['staff', 'Asha']);
  asha = signedIn.cookie; bikash = (await login(BIKASH)).cookie;
  assert.deepEqual((await call(asha, 'GET', '/api/admin/session')).body, { authed: true, role: 'staff', name: 'Asha' });
  assert.equal((await placeOrder()).status, 201);
  assert.equal((await call(asha, 'GET', '/api/admin/orders')).body.currency, 'NPR');

  for (const [method, p] of [['GET', '/settings'], ['PUT', '/settings'], ['POST', '/settings/test-email'], ['GET', '/staff'], ['POST', '/staff'], ['PUT', `/staff/${ids.Asha}`], ['DELETE', `/staff/${ids.Bikash}`],
    ['PUT', '/sections'], ['GET', '/products'], ['POST', '/products'], ['PUT', '/products/classic'], ['DELETE', '/products/classic'], ['POST', '/products/reorder'],
    ['POST', '/upload'], ['POST', '/logout-all'], ['GET', '/SETTINGS'], ['GET', '/settings/'], ['GET', '//settings'], ['GET', '/orders/../settings'], ['DELETE', '/orders/1']]) {
    const r = await call(asha, method, '/api/admin' + p, method === 'GET' ? undefined : { name: 'Me', password: 'taking-over-1' });
    assert.ok([403, 404].includes(r.status), `${method} ${p} gave ${r.status}`);
  }
  assert.equal((await call(bikash, 'GET', '/api/admin/orders')).status, 200);
  assert.ok((await call('', 'GET', '/api/menu')).body.products.some((p) => p.id === 'classic'));
});

test('orders remember who changed them', async () => {
  const { id } = (await call(owner, 'GET', '/api/admin/orders')).body.orders[0];
  assert.equal((await call(asha, 'PATCH', `/api/admin/orders/${id}`, { status: 'confirmed', admin_note: '' })).body.last_who, 'Asha');
  await call(bikash, 'PATCH', `/api/admin/orders/${id}`, { total: 1200, admin_note: 'Paid cash' });
  await call(owner, 'PATCH', `/api/admin/orders/${id}`, { total: 1200 }); // nothing changed, nothing written
  const log = (await call(bikash, 'GET', `/api/admin/orders/${id}/history`)).body;
  assert.deepEqual(log.map((e) => [e.who, e.what]), [['Bikash', 'Note changed'], ['Bikash', 'Total set to 1,200'], ['Asha', 'Confirmed']]);
});

test('changing or removing one person signs out only them, and stops their notifications', async () => {
  await call(owner, 'POST', '/api/admin/push/subscribe', phone('owner'));
  await call(asha, 'POST', '/api/admin/push/subscribe', phone('asha'));
  await call(bikash, 'POST', '/api/admin/push/subscribe', phone('bikash'));
  await placeOrder();
  assert.deepEqual(pushed.splice(0).sort(), ['asha', 'bikash', 'owner']);

  s.stop(); s = await start(); // logins survive a restart
  assert.equal((await call(asha, 'GET', '/api/admin/orders')).status, 200);

  await call(owner, 'PUT', `/api/admin/staff/${ids.Asha}`, { password: 'asha-new-pass' });
  assert.deepEqual((await Promise.all([asha, bikash, owner].map((c) => call(c, 'GET', '/api/admin/orders')))).map((r) => r.status), [401, 200, 200]);
  assert.equal((await login(ASHA)).status, 401);
  assert.equal((await login('asha-new-pass')).status, 200);
  await call(owner, 'DELETE', `/api/admin/staff/${ids.Bikash}`);
  assert.equal((await call(bikash, 'GET', '/api/admin/orders')).status, 401);
  await placeOrder();
  assert.deepEqual(pushed.splice(0), ['owner']);
});

test('the earlier shared staff password becomes a person called Staff', async () => {
  await s.db.run("INSERT INTO settings (key, value) VALUES ('staff_login', ?)", [JSON.stringify({ hash: await hashPassword('old-shared-pass'), version: 'v-old' })]);
  s.stop(); s = await start();
  assert.equal((await login('old-shared-pass')).body.name, 'Staff');
});

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { billOf, paidLine } from '../src/bill.js';

const OWNER = 'owner-password-1', ASHA = 'asha-pass-1';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date());
const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
let dir, app, db, server, base, owner, asha;
const mails = [];
const call = async (cookie, method, p, body) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const add = (over = {}, who = owner) => call(who, 'POST', '/api/admin/orders', { name: 'Mina', fulfilment: 'pickup', date: day(1), items: [{ id: 'classic', qty: 2, price: 150 }], ...over });
const list = async (status) => (await call(owner, 'GET', `/api/admin/orders?status=${status}`)).body;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-manual-'));
  ({ app, db } = await createApp({ dataDir: dir, adminPassword: OWNER, sessionSecret: 'x'.repeat(32), mailer: { configured: true, send: async (m) => { mails.push(m); } } }));
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = (await call('', 'POST', '/api/admin/login', { password: OWNER })).cookie;
  await call(owner, 'POST', '/api/admin/staff', { name: 'Asha', password: ASHA });
  asha = (await call('', 'POST', '/api/admin/login', { password: ASHA })).cookie;
});
after(() => { server.closeAllConnections(); server.close(); db.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });

test('the owner and staff can add an order by hand; nobody else can', async () => {
  assert.equal((await add({}, '')).status, 401);
  const { status, body: o } = await add({ fulfilment: 'delivery', address: 'Patan', fee: 100, items: [{ id: 'classic', qty: 2, price: 150 }, { name: 'Party box', qty: 1, price: 900 }] }, asha);
  assert.equal(status, 201);
  assert.deepEqual([o.status, o.total, o.phone, o.last_who, o.last_what], ['confirmed', 1300, '', 'Asha', 'Added']);
  assert.equal(o.items[1].name, 'Party box');
  assert.equal(mails.length, 0);
  // It counts as work to do, like any other order.
  assert.ok((await call(owner, 'GET', '/api/admin/baking')).body.days.some((d) => d.orders.some((x) => x.code === o.code)));
});

test('a price left empty leaves the total empty', async () => {
  assert.equal((await add({ items: [{ id: 'classic', qty: 1, price: null }] })).body.total, null);
});

test('mistakes are pointed out', async () => {
  for (const [over, field] of [[{ phone: 'abc' }, 'phone'], [{ date: '2026-02-31' }, 'date'], [{ date: '0202-01-01' }, 'date'], [{ paid_on: day(1) }, 'paid_on'],
    [{ items: [] }, 'items'], [{ items: [{ name: '', qty: 1 }] }, 'items'], [{ items: [{ id: 'gone', qty: 1 }] }, 'items'], [{ items: [{ id: 'classic', qty: 0 }] }, 'items'],
    [{ items: [null] }, 'items'], [{ items: [{ id: 'classic', qty: 1, price: -5 }] }, 'items'], [{ status: 'overdue' }, 'status'], [{ fulfilment: 'delivery', address: 'Patan', fee: 'x' }, 'fee']]) {
    const r = await add(over);
    assert.equal(r.status, 422, JSON.stringify(over));
    assert.ok(r.body.fields[field], `${JSON.stringify(over)} should mark ${field}`);
  }
});

test('overdue is unfinished orders from past days, oldest first', async () => {
  const late = (await add({ date: day(-1) })).body, later = (await add({ date: day(-3), status: 'ready' })).body;
  await add({ date: today });
  await add({ date: day(-2), status: 'completed' });
  await add({ date: day(-2), status: 'cancelled' });
  let r = await list('overdue');
  assert.deepEqual(r.orders.map((o) => o.id), [later.id, late.id]);
  assert.deepEqual([r.overdue, r.today], [2, today]);
  assert.equal((await call(owner, 'PATCH', `/api/admin/orders/${late.id}`, { status: 'completed' })).body.last_what, 'Marked sold');
  r = await list('completed');
  assert.equal(r.overdue, 1);
  assert.ok(r.orders.some((o) => o.id === late.id));
});

test('everything but the item can be skipped', async () => {
  const { status, body: o } = await call(owner, 'POST', '/api/admin/orders', { items: [{ name: 'Kinder Bueno Brownie Tub' }] });
  assert.equal(status, 201);
  assert.deepEqual([o.customer_name, o.preferred_date, o.fulfilment, o.total, o.paid_on, o.items[0].qty], ['No name', today, 'pickup', null, '', 1]);
});

test('payments are recorded, and exported for the owner only', async () => {
  const { body: o } = await add({ name: 'Paying Person', paid_on: day(-1), paid_via: 'eSewa', date: day(-1) });
  assert.deepEqual([o.paid_on, o.paid_via], [day(-1), 'eSewa']);
  const url = `/api/admin/orders/${o.id}`;
  assert.equal((await call(owner, 'PATCH', url, { paid_on: day(2) })).status, 422);
  assert.equal((await call(asha, 'PATCH', url, { paid_on: today, paid_via: 'Cash' })).body.last_what, 'Payment updated');
  assert.equal((await call(owner, 'PATCH', url, { status: 'ready' })).body.paid_via, 'Cash'); // other changes leave it alone
  assert.equal((await call(asha, 'GET', '/api/admin/backup/orders')).status, 403);
  const csv = await (await fetch(base + '/api/admin/backup/orders', { headers: { Cookie: owner } })).text();
  const [head, ...rows] = csv.replace('\ufeff', '').trim().split('\r\n').map((r) => r.split(','));
  const row = rows.find((r) => r[0] === o.code);
  const col = (n) => row[head.indexOf(n)];
  assert.deepEqual(['Status', 'Overdue', 'Payment received on', 'Paid by'].map(col), ['Ready', 'Yes', today, 'Cash']);
});

test('typed products are suggested again, with their last price', async () => {
  await add({ items: [{ name: 'Mango Tub', qty: 1, price: 500 }] });
  await add({ items: [{ name: 'mango tub', qty: 1, price: 550 }, { id: 'classic', qty: 1 }] }, asha);
  const { status, body } = await call(asha, 'GET', '/api/admin/typed-items');
  assert.equal(status, 200);
  assert.deepEqual(body.filter((x) => /mango/i.test(x.name)), [{ name: 'mango tub', price: 550 }]);
  assert.ok(!body.some((x) => /classic/i.test(x.name)));
});

test('a bill adds up, and a changed total shows as a discount', () => {
  const o = { code: 'TSS-1', preferred_date: '2026-12-29', items: [{ name: 'Box', qty: 2, price: 450 }], delivery_fee: 100, total: 1000, paid_on: '', paid_via: '' };
  assert.deepEqual(billOf(o), { sum: 1000, total: 1000, gap: 0 });
  assert.equal(billOf({ ...o, total: 900 }).gap, -100);
  assert.deepEqual(billOf({ ...o, items: [{ name: 'Box', qty: 1, price: null }], total: 700 }), { sum: null, total: 700, gap: 0 });
  assert.equal(paidLine(o), '');
  assert.match(paidLine({ ...o, paid_on: '2026-12-28', paid_via: 'eSewa' }), /^Paid on .*28 Dec.* by eSewa$/);
});

test('any order can be edited, and its history says what changed', async () => {
  const { body: o } = await add({ name: 'Edit Me', phone: '9800000000', items: [{ id: 'classic', qty: 1, price: 200 }] });
  const url = `/api/admin/orders/${o.id}`;
  const full = { name: 'Edited', phone: o.phone, fulfilment: 'pickup', date: day(2), status: 'confirmed', items: [{ id: 'classic', qty: 3, price: 200 }] };
  const { body: n } = await call(asha, 'PUT', url, full);
  assert.deepEqual([n.customer_name, n.preferred_date, n.total, n.items[0].qty, n.code], ['Edited', day(2), 600, 3, o.code]);
  const log = (await call(owner, 'GET', `${url}/history`)).body.map((e) => e.what);
  for (const what of ['Items changed', 'Total set to 600', `Date changed to ${day(2)}`, 'Customer details changed', 'Added']) assert.ok(log.includes(what), what);
  assert.equal((await call(owner, 'PUT', url, { ...full, total: 500 })).body.total, 500);
  const before = (await call(owner, 'GET', `${url}/history`)).body.length;
  await call(owner, 'PUT', url, { ...full, total: 500 }); // nothing changed, nothing written
  assert.equal((await call(owner, 'GET', `${url}/history`)).body.length, before);
  assert.equal((await call(owner, 'PUT', url, { ...full, items: [] })).status, 422);
  assert.equal((await call(owner, 'PUT', '/api/admin/orders/99999', full)).status, 404);
  assert.equal((await call('', 'PUT', url, full)).status, 401);
});

test('an order stays editable after its item leaves the menu', async () => {
  const p = (await call(owner, 'GET', '/api/admin/products')).body.find((x) => x.options.length);
  const item = { id: p.id, size: p.options[0].label, qty: 1, price: 900 };
  const { body: o } = await add({ items: [item] });
  await db.run('DELETE FROM products WHERE id = ?', [p.id]);
  const r = await call(owner, 'PUT', `/api/admin/orders/${o.id}`, { name: 'Mina', fulfilment: 'pickup', date: day(1), items: [{ ...item, qty: 2 }] });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.items[0].name, r.body.items[0].size, r.body.total], [p.name, item.size, 1800]);
  assert.equal((await add({ items: [item] })).status, 422); // but not for a new order
});

test('orders can be filtered by date, and by the time they were placed', async () => {
  const get = async (q) => (await call(owner, 'GET', `/api/admin/orders?${new URLSearchParams(q)}`)).body;
  const { body: a } = await add({ date: day(40) });
  const { body: b } = await add({ date: day(41) });
  await db.run("UPDATE orders SET created_at = '2020-01-02 03:04:05' WHERE id = ?", [a.id]);
  const ids = (r) => r.orders.map((o) => o.id);
  let r = await get({ by: 'due', from: day(40), to: day(41) });
  assert.deepEqual(ids(r), [a.id, b.id]);
  assert.deepEqual(r.counts, { confirmed: 2 });
  assert.deepEqual(ids(await get({ by: 'due', from: day(41), status: 'confirmed' })), [b.id]);
  assert.deepEqual(ids(await get({ by: 'placed', from: '2020-01-02 03:00:00', to: '2020-01-02 03:04:59' })), [a.id]);
  assert.deepEqual(ids(await get({ by: 'placed', from: '2020-01-02 03:05:00', to: '2020-01-02 04:00:00' })), []);
  assert.ok((await get({ by: 'due', from: "x' OR 1=1" })).orders.length > 2); // nonsense is ignored
});

test('a backup with an order that has no phone can be restored', async () => {
  const { fullBackup, restoreBackup } = await import('../server/backup.js');
  let text = ''; for await (const part of fullBackup(db)) text += part;
  const before = (await list('all')).orders.length;
  await restoreBackup(db, JSON.parse(text), { replace: true });
  assert.equal((await list('all')).orders.length, before);
});

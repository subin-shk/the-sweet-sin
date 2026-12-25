import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createJobs } from '../server/jobs.js';

let dir, db, jobs, server, base, owner, pushes = [], mails = [], n = 0;
const mailer = { configured: true, accounts: ['test'], send: async (m) => { mails.push(m); } };
// 2030-01-06 is a Sunday. Nepal is 5 h 45 min ahead of UTC, so 7:00 there is 01:15 UTC.
const at = (date, hhmm = '07:00') => new Date(`${date}T${hhmm}:00+05:45`);
const add = (date, status, qty = 6, name = 'Asha Rai') => db.run(`INSERT INTO orders (code, customer_name, phone, fulfilment, preferred_date, items, status) VALUES (?,?,?,?,?,?,?)`,
  [`T-${++n}`, name, '9800000000', 'pickup', date, JSON.stringify([{ id: 'classic', name: 'Classic', qty, price: 100 }]), status]);
const set = (k, v) => db.run('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, v]);
const api = (method, p, body) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: owner || '' }, body: body && JSON.stringify(body) });

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-jobs-'));
  const made = await createApp({ dataDir: dir, adminPassword: 'owner-password-1', sessionSecret: 'x'.repeat(32), mailer, siteUrl: 'https://shop.example',
    pushSend: async (sub, body) => { pushes.push({ to: sub.endpoint, ...JSON.parse(body) }); } });
  ({ db, jobs } = made);
  server = made.app.listen(0); await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = (await api('POST', '/api/admin/login', { password: 'owner-password-1' })).headers.get('set-cookie').split(';')[0];
  for (const role of ['owner', 'staff']) await db.run('INSERT INTO push_subs (endpoint, p256dh, auth, device, site, role) VALUES (?,?,?,?,?,?)', [role, 'k', 'a', role, 'https://shop.example', role]);
});
after(() => { server.closeAllConnections(); server.close(); db.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });
beforeEach(async () => {
  pushes = []; mails = [];
  await db.run('DELETE FROM orders'); await db.run("DELETE FROM settings WHERE key IN ('last_morning', 'last_backup', 'morning_summary')");
  await set('notify_email', 'owner@example.com');
});

test('the morning summary adds up today and tomorrow, once a day', async () => {
  await add('2030-01-06', 'confirmed', 6); await add('2030-01-06', 'new', 12); await add('2030-01-07', 'confirmed', 1);
  await add('2030-01-05', 'confirmed'); await add('2030-01-06', 'cancelled', 90); await add('2030-01-06', 'ready', 90); await add('2030-01-20', 'new');
  assert.equal(await jobs.morning(at('2030-01-06', '06:59')), null, 'too early');
  const r = await jobs.morning(at('2030-01-06'));
  assert.equal(r.title, 'Today: 2 orders (18 items)');
  assert.deepEqual(r.lines, ['Tomorrow: 1 order (1 item).', '2 orders still need a call to confirm.', "1 order from past days isn't finished."]);
  assert.deepEqual(pushes.map((p) => p.to), ['owner', 'staff']);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'owner@example.com');
  assert.ok(!JSON.stringify([pushes, mails]).includes('Asha'), 'no customer details');
  assert.equal(await jobs.morning(at('2030-01-06', '07:05')), null, 'already sent');
  assert.ok(await jobs.morning(at('2030-01-07')), 'and again the next day');
});

test('two servers starting together send it once', async () => {
  await add('2030-01-06', 'confirmed');
  const sent = await Promise.all([1, 2, 3].map(() => jobs.morning(at('2030-01-06'))));
  assert.equal(sent.filter(Boolean).length, 1);
  assert.equal(mails.length, 1);
});

test('nothing is sent on quiet days, in the afternoon, or when switched off', async () => {
  assert.equal(await jobs.morning(at('2030-01-06')), null);
  await add('2030-01-06', 'confirmed');
  assert.equal(await jobs.morning(at('2030-01-06', '12:00')), null);
  const s = await (await api('GET', '/api/admin/settings')).json();
  assert.equal(s.morning_summary, true, 'on to begin with');
  assert.equal((await (await api('PUT', '/api/admin/settings', { ...s, morning_summary: false })).json()).morning_summary, false);
  assert.equal(await jobs.morning(at('2030-01-06')), null);
  assert.deepEqual([pushes.length, mails.length], [0, 0]);
  await api('PUT', '/api/admin/settings', { ...s, morning_summary: true });
  assert.ok(await jobs.morning(at('2030-01-06', '11:59')), 'late start still sends');
});

test('the backup reminder is for the owner, on Mondays, until a backup is saved', async () => {
  await add('2030-01-01', 'done');
  assert.equal(await jobs.morning(at('2030-01-06')), null, 'Sunday');
  await jobs.morning(at('2030-01-07'));
  assert.deepEqual(pushes.map((p) => p.to), ['owner']);
  assert.match(pushes[0].body, /save a backup/);
  await (await api('GET', '/api/admin/backup/full')).text();
  await new Promise((r) => setTimeout(r, 100));
  assert.match((await db.get("SELECT value v FROM settings WHERE key = 'last_backup'")).v, /^20\d\d-\d\d-\d\d$/);
  await set('last_backup', '2030-01-01');
  assert.equal(await jobs.morning(at('2030-01-14')), null, 'recent backup');
  assert.ok(await jobs.morning(at('2030-02-04')), 'over 30 days old');
});

test('keep awake visits the public address only', async () => {
  const seen = []; const fetchUrl = async (u) => { seen.push(u); return { ok: true }; };
  assert.equal(await createJobs({ awakeUrl: 'https://shop.example/', fetchUrl }).keepAwake(), true);
  assert.equal(await createJobs({ awakeUrl: '', fetchUrl }).keepAwake(), false);
  assert.equal(await createJobs({ awakeUrl: 'http://localhost:3001', fetchUrl }).keepAwake(), false);
  assert.deepEqual(seen, ['https://shop.example/api/health']);
});

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { restoreBackup } from '../server/backup.js';
import { openDb } from '../server/db.js';

let dir, db, server, base, owner, staff;
const inDays = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + n * 86400000));
const call = async (cookie, method, p, body) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie || '' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json, text, headers: res.headers, cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const order = (name, items, date = inDays(4), more = {}) => call('', 'POST', '/api/orders', { name, phone: '+977 9800000000', fulfilment: 'pickup', date, items, ...more });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([...Array(200).keys()])]);

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-extra-'));
  const distDir = path.join(dir, 'dist'); fs.mkdirSync(distDir);
  fs.copyFileSync(new URL('../index.html', import.meta.url), path.join(distDir, 'index.html'));
  const made = await createApp({ dataDir: path.join(dir, 'a'), distDir, adminPassword: 'owner-password-1', sessionSecret: 'x'.repeat(32), ordersPerTenMinutes: 500, siteUrl: 'https://shop.example/' });
  db = made.db; server = made.app.listen(0); await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = (await call('', 'POST', '/api/admin/login', { password: 'owner-password-1' })).cookie;
  await call(owner, 'POST', '/api/admin/staff', { name: 'Asha', password: 'asha-pass-1' });
  staff = (await call('', 'POST', '/api/admin/login', { password: 'asha-pass-1' })).cookie;
});
after(() => { server.closeAllConnections(); server.close(); db.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });

test('the baking list adds up new and confirmed orders for each day', async () => {
  const cake = (await call('', 'GET', '/api/menu')).body.products.find((p) => p.section === 'cakes');
  await order('Asha', [{ id: 'classic', qty: 6 }, { id: cake.id, qty: 1, size: '2 lb', message: 'Happy birthday' }]);
  await order('Bikash', [{ id: 'classic', qty: 12 }, { id: cake.id, qty: 2, size: '1 lb' }]);
  await order('Chandra', [{ id: 'classic', qty: 3 }], inDays(6));
  await order('Dipa', [{ id: 'classic', qty: 50 }]); await order('Esha', [{ id: 'classic', qty: 70 }]);
  const all = (await call(owner, 'GET', '/api/admin/orders')).body.orders;
  const set = (name, status) => call(owner, 'PATCH', `/api/admin/orders/${all.find((o) => o.customer_name === name).id}`, { status });
  await set('Asha', 'confirmed'); await set('Dipa', 'cancelled'); await set('Esha', 'ready');
  const { days } = (await call(staff, 'GET', '/api/admin/baking')).body; // staff bake too
  assert.deepEqual(days.map((d) => d.date), [inDays(4), inDays(6)]);
  assert.deepEqual([days[0].orders.length, days[0].unconfirmed], [2, 1]);
  const got = Object.fromEntries(days[0].items.map((i) => [`${i.name}|${i.size}`, i.qty]));
  assert.deepEqual(got, { 'Classic Chocolate Chip|': 18, [`${cake.name}|1 lb`]: 2, [`${cake.name}|2 lb`]: 1 });
  assert.equal(days[0].items.find((i) => i.size === '2 lb').messages[0].text, 'Happy birthday');
});

test('a full backup leaves out secrets and can be restored into a new shop', async () => {
  const form = new FormData(); form.append('image', new Blob([PNG], { type: 'image/png' }), 'a.png');
  const { url } = await (await fetch(base + '/api/admin/upload', { method: 'POST', headers: { Cookie: owner }, body: form })).json();
  await call(owner, 'PUT', '/api/admin/products/classic', { image: url, price: 250 });
  for (const p of ['full', 'orders']) {
    assert.equal((await call(staff, 'GET', `/api/admin/backup/${p}`)).status, 403);
    assert.equal((await call('', 'GET', `/api/admin/backup/${p}`)).status, 401);
  }
  const r = await call(owner, 'GET', '/api/admin/backup/full');
  assert.match(r.headers.get('content-disposition'), /attachment; filename="shop-backup-/);
  const secrets = [(await db.get("SELECT value v FROM settings WHERE key = 'vapid_private'")).v, (await db.get('SELECT hash v FROM staff')).v];
  for (const s of secrets) assert.ok(!r.text.includes(s));

  const fresh = await openDb({ dataDir: path.join(dir, 'b') });
  try {
    const n = await restoreBackup(fresh, r.body);
    assert.deepEqual([n.products, n.orders, n.photos], [10, 5, 1]);
    const same = async (sql) => assert.deepEqual(await fresh.all(sql), await db.all(sql));
    await same('SELECT * FROM orders ORDER BY id'); await same('SELECT * FROM products ORDER BY id'); await same('SELECT * FROM order_events ORDER BY id');
    assert.deepEqual(Buffer.from((await fresh.get('SELECT data FROM images')).data), PNG);
    await assert.rejects(restoreBackup(fresh, r.body), /already has orders/);
    await assert.rejects(restoreBackup(fresh, { hello: 1 }), /isn't a backup/);
  } finally { fresh.close(); }
});

test('the orders file is safe to open in a spreadsheet', async () => {
  await order('=HYPERLINK("http://evil.example")', [{ id: 'classic', qty: 1 }], inDays(8), { notes: 'Ring the bell, "twice"\nthanks' });
  const { text } = await call(owner, 'GET', '/api/admin/backup/orders');
  assert.ok(text.includes(`"'=HYPERLINK(""http://evil.example"")"`));
  assert.ok(text.includes('"Ring the bell, ""twice""\nthanks"'));
  assert.ok(!/(^|,)"?[=+@]/m.test(text));
});

test('shared links show the shop name, description and photo', async () => {
  const s = (await call(owner, 'GET', '/api/admin/settings')).body;
  let html = (await call('', 'GET', '/')).text;
  assert.match(html, /<title>The Sweet Sin — Soft-baked/);
  assert.match(html, /og:image" content="https:\/\/images\.unsplash\.com\/[^"]*fm=jpg/);
  assert.match(html, /og:url" content="https:\/\/shop\.example\/"/);
  const photo = `/uploads/${'a'.repeat(24)}.jpg`;
  await call(owner, 'PUT', '/api/admin/settings', { ...s, shop_name: 'Cake & "Co"', content: { ...s.content, photos: { ...s.content.photos, share: photo }, text: { ...s.content.text, share_text: '"><script>x</script> $& fresh' } } });
  html = (await call('', 'GET', '/')).text;
  assert.ok(html.includes(`og:image" content="https://shop.example${photo}"`));
  assert.ok(html.includes('og:site_name" content="Cake &amp; &quot;Co&quot;"'));
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;x&lt;/script&gt; $&amp; fresh'));
  assert.ok(!html.includes('<script>x'));
});

test('the page gives the browser a head start, and only on the shop', async () => {
  const s = (await call(owner, 'GET', '/api/admin/settings')).body;
  const html = (await call('', 'GET', '/')).text;
  assert.ok(html.includes('<link rel="preload" href="/api/menu" as="fetch" crossorigin>'));
  assert.match(html, /rel="preload" as="image"[^>]*media="\(min-width:561px\)"/);
  assert.ok(html.includes('family=Cormorant'));
  assert.ok(!(await call('', 'GET', '/admin')).text.includes('rel="preload"'));
  await call(owner, 'PUT', '/api/admin/settings', { ...s, shop_font: 'cosy' });
  const other = (await call('', 'GET', '/')).text;
  assert.ok(other.includes('family=Lora') && other.includes('data-font="cosy"'));
  assert.ok(!other.includes('family=Cormorant'));
  assert.ok((await call('', 'GET', '/admin')).text.includes('family=Cormorant')); // the admin previews every font
});

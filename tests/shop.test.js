import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { orderEmail } from '../server/mailer.js';
import { DEFAULT_TEXT, cleanContent, fullContent } from '../src/content.js';
import { dateProblem, nextOpenDate } from '../src/ordering.js';

let dir, app, db, server, base, cookie = '';
const inDays = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(new Date(Date.now() + n * 86400000));
const weekday = (date) => new Date(date + 'T00:00:00Z').getUTCDay();
const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), res };
};
const save = async (changes) => call('PUT', '/api/admin/settings', { ...(await call('GET', '/api/admin/settings')).body, ...changes });
const order = (over = {}) => call('POST', '/api/orders', { name: 'Asha Rai', phone: '+977 9800000000', fulfilment: 'pickup', date: inDays(5), items: [{ id: 'classic', qty: 2 }], ...over });
const upload = async () => {
  const form = new FormData();
  form.append('image', new Blob([Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)])], { type: 'image/png' }), 'a.png');
  return (await (await fetch(base + '/api/admin/upload', { method: 'POST', headers: { Cookie: cookie }, body: form })).json()).url;
};

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-shop-'));
  const distDir = path.join(dir, 'dist'); fs.mkdirSync(distDir);
  fs.copyFileSync(new URL('../index.html', import.meta.url), path.join(distDir, 'index.html'));
  ({ app, db } = await createApp({ dataDir: dir, distDir, adminPassword: 'owner-password-1', sessionSecret: 'x'.repeat(32), ordersPerTenMinutes: 500 }));
  server = app.listen(0); await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await call('POST', '/api/admin/login', { password: 'owner-password-1' })).res.headers.get('set-cookie').split(';')[0];
  await call('PUT', '/api/admin/products/classic', { price: 200 });
});
after(() => { server.closeAllConnections(); server.close(); db.close(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {} });

test('words: only changes are kept, and empty headings go back to the original', () => {
  const c = cleanContent({ text: { hero_line1: '  Fresh bakes.  ', hero_line2: '', story_title: '', nope: 'x', hero_text: 5 } }, {});
  assert.deepEqual(c.text, { hero_line1: 'Fresh bakes.', hero_line2: '' }); // line 2 is optional, so it can be empty
  assert.equal(fullContent(c).text.story_title, DEFAULT_TEXT.story_title);
  assert.deepEqual(cleanContent({}, c).text, c.text); // not sent = unchanged
  assert.equal(cleanContent({ text: { hero_line1: 'x'.repeat(500) } }, {}).text.hero_line1.length, 40);
});

test('words, parts and the announcement reach the shop, safely inside the page', async () => {
  const s = (await call('GET', '/api/admin/settings')).body;
  const content = { ...s.content, text: { ...s.content.text, hero_line1: '</script><script>alert(1)</script>' }, show: { ...s.content.show, story: false }, announcement: { on: true, text: 'Dashain orders open $& now' } };
  assert.equal((await save({ content })).status, 200);
  const shop = (await call('GET', '/api/menu')).body.settings.content;
  assert.equal(shop.show.story, false);
  assert.equal(shop.show.order, true);
  const html = await (await fetch(base + '/')).text();
  assert.ok(!html.includes('<script>alert'));
  const json = JSON.parse(html.match(/id="shop-settings">([\s\S]*?)<\/script>/)[1]);
  assert.equal(json.content.announcement.text, 'Dashain orders open $& now');
  assert.equal(json.content.text.hero_line1, shop.text.hero_line1);
  for (const secret of ['vapid', 'notify_email', 'daily_limit', 'hash', 'session_epoch']) assert.ok(!html.includes(secret), secret);
  assert.equal((await save({ content: { ...content, announcement: { on: true, text: ' ' } } })).status, 422);
  await save({ content: { ...content, text: DEFAULT_TEXT, announcement: { on: false, text: '' } } });
});

test('photos: only real uploads are accepted, and replaced ones are deleted', async () => {
  const [a, b] = [await upload(), await upload()];
  const { content } = (await call('GET', '/api/admin/settings')).body;
  const set = (photos, logo = '') => save({ content: { ...content, photos: { ...content.photos, ...photos }, logo } });
  assert.equal((await set({ hero: 'https://evil.example/x.png', story: '/uploads/../x' }, 'javascript:1')).body.content.photos.hero, '');
  const r = (await set({ hero: a }, b)).body.content;
  assert.deepEqual([r.photos.hero, r.logo], [a, b]);
  // An item using the same photo keeps it alive; so does the shop page.
  await call('PUT', '/api/admin/products/double', { image: b });
  await call('PUT', '/api/admin/products/double', { image: '' });
  assert.equal((await fetch(base + b)).status, 200);
  await set({ hero: '' }, b);
  assert.equal((await fetch(base + a)).status, 404);
  assert.equal((await fetch(base + b)).status, 200);
  await set({}, '');
  assert.equal((await fetch(base + b)).status, 404);
});

test('date rules', () => {
  const rules = { closed_days: [6], closed_dates: [{ from: '2027-01-03', to: '2027-01-05', note: 'Trip' }], full_dates: ['2027-01-06'] };
  assert.equal(nextOpenDate('2027-01-02', rules), '2027-01-07'); // Saturday, trip, then a full day
  assert.match(dateProblem('2027-01-02', '2027-01-01', rules), /closed on Saturdays\. The next open day is Thu,? 7 Jan/);
  assert.match(dateProblem('2027-01-04', '2027-01-01', rules), /Trip/);
  assert.match(dateProblem('2027-01-06', '2027-01-01', rules), /fully booked/);
  assert.match(dateProblem('2026-12-30', '2027-01-01', rules), /earliest/);
  assert.equal(dateProblem('2027-01-08', '2027-01-01', rules), '');
  for (const bad of ['', '2027-02-31', 'soon', undefined]) assert.match(dateProblem(bad, '2027-01-01', rules), /choose a date/);
  assert.match(dateProblem('2027-01-08', '2027-01-01', { closed_days: [0, 1, 2, 3, 4, 5, 6] }), /any open dates/);
});

test('closed days and holidays refuse orders; other days work', async () => {
  const day = inDays(5), next = inDays(6);
  assert.equal((await save({ closed_days: [weekday(day)] })).status, 200);
  assert.match((await order({ date: day })).body.fields.date, /closed on/);
  assert.equal((await order({ date: next })).status, 201);
  assert.equal((await save({ closed_days: [], closed_dates: [{ from: next, to: next, note: 'Dashain' }, { from: '2020-01-01', to: '2020-01-02' }] })).body.closed_dates.length, 1); // past ones drop off
  assert.match((await order({ date: next })).body.fields.date, /Dashain/);
  assert.equal((await save({ closed_days: [0, 1, 2, 3, 4, 5, 6] })).status, 422);
  assert.equal((await save({ closed_dates: [{ from: next, to: day }] })).status, 422);
  assert.equal((await save({ closed_dates: [{ from: '', to: '' }] })).status, 422);
  await save({ closed_dates: [] });
});

test('the daily limit holds even when orders arrive together, and cancelling frees a place', async () => {
  const date = inDays(9);
  assert.equal((await save({ daily_limit: 2 })).body.daily_limit, 2);
  const codes = (await Promise.all([1, 2, 3, 4, 5].map(() => order({ date })))).map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 201, 422, 422, 422]);
  assert.deepEqual((await call('GET', '/api/menu')).body.settings.full_dates, [date]);
  const mine = (await call('GET', '/api/admin/orders')).body.orders.find((o) => o.preferred_date === date);
  await call('PATCH', `/api/admin/orders/${mine.id}`, { status: 'cancelled' });
  assert.equal((await order({ date })).status, 201);
  assert.equal((await save({ daily_limit: 1.5 })).status, 422);
  assert.equal((await save({ daily_limit: '' })).body.daily_limit, '');
  assert.equal((await order({ date })).status, 201);
});

test('delivery prices come from the server and are added to the total', async () => {
  const home = { fulfilment: 'delivery', address: 'Lane 4, Kathmandu', delivery_fee: 0 };
  assert.deepEqual((({ total, delivery_fee }) => [total, delivery_fee])((await order(home)).body), [400, null]); // agreed on the phone
  await save({ delivery_mode: 'fixed', delivery_fee: '150' });
  assert.deepEqual((({ total, delivery_fee }) => [total, delivery_fee])((await order(home)).body), [550, 150]);
  assert.equal((await order()).body.total, 400); // pickup pays nothing extra
  assert.equal((await save({ delivery_mode: 'fixed', delivery_fee: '' })).status, 422);
  for (const areas of [[], [{ name: 'Thamel', fee: '' }], [{ name: '', fee: 50 }], [{ name: 'A', fee: 1 }, { name: 'a', fee: 2 }]])
    assert.equal((await save({ delivery_mode: 'areas', delivery_areas: areas })).status, 422);
  assert.equal((await save({ delivery_mode: 'areas', delivery_areas: [{ name: 'Thamel', fee: '100' }, { name: 'Patan', fee: '0' }] })).status, 200);
  assert.ok((await order(home)).body.fields.area);
  assert.ok((await order({ ...home, area: 'Nowhere' })).body.fields.area);
  const r = (await order({ ...home, area: 'Thamel' })).body;
  assert.deepEqual([r.total, r.delivery_fee, r.delivery_area], [500, 100, 'Thamel']);
  const saved = (await call('GET', '/api/admin/orders')).body.orders.find((o) => o.code === r.code);
  const mail = orderEmail(saved, { currency: 'NPR', adminUrl: '' });
  assert.match(mail.text, /Delivery \(Thamel\): .*100/);
  await save({ delivery_mode: 'off' });
  assert.ok((await order(home)).body.fields.fulfilment);
  await save({ delivery_mode: 'ask' });
});

test('menu sections can be renamed, ordered and added, but not deleted with items inside', async () => {
  const { sections } = (await call('GET', '/api/admin/settings')).body;
  const put = (list) => call('PUT', '/api/admin/sections', { sections: list });
  const [cookies, boxes, cakes] = sections;
  const r = await put([cakes, { ...cookies, name: 'Big cookies' }, boxes, { name: 'Cookies' }]);
  assert.deepEqual(r.body.sections.map((s) => s.name), ['Celebration cakes', 'Big cookies', 'Boxes & bento', 'Cookies']);
  assert.equal(r.body.sections[1].id, 'cookies'); // items stay with a renamed section
  const fresh = r.body.sections[3].id;
  assert.equal(new Set(r.body.sections.map((s) => s.id)).size, 4);
  assert.equal((await call('PUT', '/api/admin/products/double', { section: fresh })).body.section, fresh);
  assert.match((await put(r.body.sections.slice(0, 3))).body.error, /still has items/);
  assert.equal((await call('PUT', '/api/admin/products/double', { section: 'nope' })).body.section, fresh);
  await call('PUT', '/api/admin/products/double', { section: 'cookies' });
  assert.equal((await put([cookies, boxes, cakes])).status, 200);
  for (const bad of [[], [{ name: '' }], [cookies, boxes, cakes, { name: 'cookies' }], 'x']) assert.equal((await put(bad)).status, 422);
});

test('a save without the newer settings leaves them alone', async () => {
  await save({ closed_days: [6], daily_limit: 7 });
  const r = await call('PUT', '/api/admin/settings', { shop_name: 'The Sweet Sin', ordering_open: true, currency: 'NPR', min_notice_days: 2 });
  assert.deepEqual([r.body.closed_days, r.body.daily_limit, r.body.sections.length], [[6], 7, 3]);
  await save({ closed_days: [], daily_limit: '' });
});

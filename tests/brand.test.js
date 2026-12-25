import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { CUSTOM_THEME, THEMES, contrast, themeVars } from '../src/brand.js';

const BACKGROUNDS = ['--cream', '--cream-2', '--paper', '--blush-soft'];
function assertReadable(name, v) {
  for (const text of ['--burgundy', '--cocoa', '--cocoa-2', '--muted'])
    for (const bg of BACKGROUNDS) {
      const c = contrast(v[text], v[bg]);
      assert.ok(c >= 4.5, `${name}: ${text} on ${bg} is only ${c.toFixed(2)}`);
    }
}

test('every colour theme is readable', () => {
  for (const t of THEMES) assertReadable(t.id, themeVars(t.id));
});

test('any colour the owner picks gives a readable theme', () => {
  const steps = ['00', '33', '66', '99', 'cc', 'ff'];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const c = `#${r}${g}${b}`;
    const v = themeVars(CUSTOM_THEME, c);
    for (const [k, x] of Object.entries(v)) assert.match(x, k.endsWith('-rgb') ? /^\d+,\d+,\d+$/ : /^#[0-9a-f]{6}$/i);
    assertReadable(c, v);
  }
});

test('the default theme matches the stylesheet', () => {
  const css = fs.readFileSync(new URL('../src/styles/site.css', import.meta.url), 'utf8');
  for (const [k, v] of Object.entries(themeVars('burgundy'))) assert.ok(css.includes(`${k}:${v};`), `${k}:${v}`);
});

test('colours can be changed in admin, and the page is sent with them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tss-brand-'));
  const distDir = path.join(dir, 'dist');
  fs.mkdirSync(distDir);
  fs.copyFileSync(new URL('../index.html', import.meta.url), path.join(distDir, 'index.html'));
  const start = async () => {
    const { app, db } = await createApp({ dataDir: dir, distDir, adminPassword: 'secret-pass', sessionSecret: 'x'.repeat(32) });
    const server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    return { base: `http://127.0.0.1:${server.address().port}`, stop: () => { server.closeAllConnections(); server.close(); db.close(); } };
  };
  let s = await start();
  try {
    const json = (method, body, Cookie = '') => ({ method, headers: { 'Content-Type': 'application/json', Cookie }, body: JSON.stringify(body) });
    const page = async () => (await fetch(s.base + '/')).text();
    const login = await fetch(s.base + '/api/admin/login', json('POST', { password: 'secret-pass' }));
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const save = async (over) => {
      const now = await (await fetch(s.base + '/api/admin/settings', { headers: { Cookie: cookie } })).json();
      return (await fetch(s.base + '/api/admin/settings', json('PUT', { ...now, ...over }, cookie))).json();
    };
    assert.match(await page(), /<html lang="en" data-theme="burgundy"/);

    assert.equal((await save({ shop_theme: 'sage' })).shop_theme, 'sage');
    assert.equal((await (await fetch(s.base + '/api/menu')).json()).settings.shop_theme, 'sage');
    assert.match(await page(), /data-theme="sage"[\s\S]*theme-color" content="#F8F7F0"/);
    const app = await (await fetch(s.base + '/admin.webmanifest')).json();
    assert.deepEqual([app.theme_color, app.background_color], ['#3F5B41', '#F8F7F0']);

    await save({ shop_theme: 'custom', shop_color: '#12ab9f' });
    assert.match(await page(), /data-theme="custom" data-color="#12ab9f"/);
    s.stop(); s = await start(); // survives a restart
    assert.match(await page(), /data-theme="custom" data-color="#12ab9f"/);

    const bad = await save({ shop_theme: '"><script>', shop_color: 'red;"' });
    assert.equal(bad.shop_theme, 'burgundy');
    assert.equal(bad.shop_color, '#6B1F2E');
  } finally {
    s.stop();
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch {}
  }
});

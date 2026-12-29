import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SEED_PRODUCTS, DEFAULT_SETTINGS } from './seed.js';

/**
 * Storage: menu, orders, settings and uploaded photos.
 *
 * With DATABASE_URL set (e.g. libsql://your-db.turso.io plus DATABASE_AUTH_TOKEN)
 * everything lives in that hosted database, so the app server itself can be
 * thrown away and restarted freely (as free hosting does). Without it, a local
 * SQLite file in DATA_DIR is used, which is what development and tests do.
 *
 * Returns a small async wrapper: get / all / run / batch / close.
 */
export async function openDb({ dataDir, url, authToken } = {}) {
  const local = !url;
  if (local) fs.mkdirSync(dataDir, { recursive: true });
  const client = createClient(local
    ? { url: pathToFileURL(path.join(dataDir, 'sweet-sin.db')).href }
    : { url, authToken });

  const plain = (rs) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c) => [c, r[c]])));
  const db = {
    client,
    async all(sql, args = []) { return plain(await client.execute({ sql, args })); },
    async get(sql, args = []) { return (await db.all(sql, args))[0]; },
    async run(sql, args = []) { return client.execute({ sql, args }); },
    /** Several writes that succeed or fail together. statements: [[sql, args], ...] */
    async batch(statements) {
      if (statements.length) await client.batch(statements.map(([sql, args = []]) => ({ sql, args })), 'write');
    },
    close() { client.close(); },
  };

  if (local) await client.execute('PRAGMA journal_mode = WAL');

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS products (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      section     TEXT NOT NULL DEFAULT 'cookies',   -- an id from the menu_sections setting
      price       REAL,                              -- NULL = "Price coming soon"
      image       TEXT NOT NULL DEFAULT '',
      image_alt   TEXT NOT NULL DEFAULT '',
      tag         TEXT NOT NULL DEFAULT '',
      available   INTEGER NOT NULL DEFAULT 1,        -- 0 = sold out
      visible     INTEGER NOT NULL DEFAULT 1,        -- 0 = hidden from the menu
      sort        INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      code           TEXT NOT NULL UNIQUE,
      customer_name  TEXT NOT NULL,
      phone          TEXT NOT NULL,
      email          TEXT NOT NULL DEFAULT '',
      fulfilment     TEXT NOT NULL,                  -- 'pickup' | 'delivery'
      address        TEXT NOT NULL DEFAULT '',
      preferred_date TEXT NOT NULL,
      notes          TEXT NOT NULL DEFAULT '',
      items          TEXT NOT NULL,                  -- JSON snapshot of lines
      total          REAL,                           -- NULL when an item had no price
      status         TEXT NOT NULL DEFAULT 'new',
      admin_note     TEXT NOT NULL DEFAULT '',
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS orders_status ON orders(status, created_at);

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- Phones that get a notification for every new order (see push.js).
    CREATE TABLE IF NOT EXISTS push_subs (
      endpoint   TEXT PRIMARY KEY,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      device     TEXT NOT NULL DEFAULT '',
      site       TEXT NOT NULL DEFAULT '',             -- the shop's https address, sent to push services
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- People who can sign in to see orders only. version changes with their password.
    CREATE TABLE IF NOT EXISTS staff (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      hash       TEXT NOT NULL,
      version    TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Who changed each order, and how.
    CREATE TABLE IF NOT EXISTS order_events (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      who      TEXT NOT NULL,
      what     TEXT NOT NULL,
      at       TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS order_events_order ON order_events(order_id, id);
    CREATE INDEX IF NOT EXISTS orders_date ON orders(preferred_date);

    -- Uploaded photos live in the database too, so nothing is lost when the
    -- server's own disk is wiped.
    CREATE TABLE IF NOT EXISTS images (
      name       TEXT PRIMARY KEY,                   -- e.g. 3f9c...e1.webp
      type       TEXT NOT NULL,                      -- image/jpeg | image/png | image/webp
      data       BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Migration: sizes (options) and the "message on the cake" flag arrived with the
  // Cakes section. Older databases get the columns plus the starter cakes, once.
  const cols = (await db.all('PRAGMA table_info(products)')).map((c) => c.name);
  if (!cols.includes('options')) {
    await db.batch([
      ["ALTER TABLE products ADD COLUMN options TEXT NOT NULL DEFAULT '[]'"], // [{label, price}]
      ['ALTER TABLE products ADD COLUMN allows_message INTEGER NOT NULL DEFAULT 0'],
    ]);
  }

  // Which login turned notifications on, so removing the staff login stops theirs.
  if (!(await db.all('PRAGMA table_info(push_subs)')).some((c) => c.name === 'role')) {
    await db.run("ALTER TABLE push_subs ADD COLUMN role TEXT NOT NULL DEFAULT 'owner'");
  }

  // What delivery cost and which area, for orders placed since delivery prices existed.
  if (!(await db.all('PRAGMA table_info(orders)')).some((c) => c.name === 'delivery_fee')) {
    await db.batch([
      ['ALTER TABLE orders ADD COLUMN delivery_fee REAL'], // NULL = pickup, or agreed on the phone
      ["ALTER TABLE orders ADD COLUMN delivery_area TEXT NOT NULL DEFAULT ''"],
    ]);
  }

  // When and how an order was paid for. '' = not recorded.
  if (!(await db.all('PRAGMA table_info(orders)')).some((c) => c.name === 'paid_on')) {
    await db.batch([
      ["ALTER TABLE orders ADD COLUMN paid_on TEXT NOT NULL DEFAULT ''"],
      ["ALTER TABLE orders ADD COLUMN paid_via TEXT NOT NULL DEFAULT ''"],
    ]);
  }

  // The first staff login was one shared password in settings; each person has their own now.
  const shared = (await db.get("SELECT value FROM settings WHERE key = 'staff_login'"))?.value;
  if (shared) {
    const { hash, version } = JSON.parse(shared);
    await db.batch([
      ['INSERT INTO staff (id, name, hash, version) VALUES (?,?,?,?)', [version, 'Staff', hash, version]],
      ["UPDATE push_subs SET role = ? WHERE role = 'staff'", [`staff:${version}`]],
      ["DELETE FROM settings WHERE key = 'staff_login'"],
    ]);
  }

  const insertSeed = (list) => db.batch(list.map((p, i) => {
    const r = { price: null, tag: '', allows_message: 0, ...p, options: JSON.stringify(p.options || []), sort: i };
    return [`INSERT OR IGNORE INTO products (id,name,description,section,price,image,image_alt,tag,sort,options,allows_message)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [r.id, r.name, r.description, r.section, r.price, r.image, r.image_alt, r.tag, r.sort, r.options, r.allows_message]];
  }));

  const { n: count } = await db.get('SELECT COUNT(*) AS n FROM products');
  const cakesSeeded = await db.get("SELECT 1 FROM settings WHERE key = 'starter_cakes_added'");
  if (count === 0) await insertSeed(SEED_PRODUCTS);
  else if (!cakesSeeded) await insertSeed(SEED_PRODUCTS.filter((p) => p.section === 'cakes'));
  // Recorded once, so deleting the starter cakes later doesn't bring them back.
  await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('starter_cakes_added', '1')");
  // Migration: the default currency changed from "Rs." to "NPR". Shops still on the
  // old default switch once; a currency chosen in admin is left alone after that.
  if (!await db.get("SELECT 1 FROM settings WHERE key = 'currency_npr_default'")) {
    await db.batch([
      ["UPDATE settings SET value = 'NPR' WHERE key = 'currency' AND value = 'Rs.'"],
      ["INSERT INTO settings (key, value) VALUES ('currency_npr_default', '1')"],
    ]);
  }

  await db.batch(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => ['INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)', [k, String(v)]]));

  // Migration: photos used to be files in DATA_DIR/uploads. Copy any into the database.
  const oldUploads = dataDir && path.join(dataDir, 'uploads');
  if (oldUploads && fs.existsSync(oldUploads)) {
    const TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
    for (const name of fs.readdirSync(oldUploads)) {
      const type = TYPES[path.extname(name).toLowerCase()];
      if (!type || await db.get('SELECT 1 FROM images WHERE name = ?', [name])) continue;
      await db.run('INSERT INTO images (name, type, data) VALUES (?,?,?)', [name, type, fs.readFileSync(path.join(oldUploads, name))]);
    }
  }

  return db;
}

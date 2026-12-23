import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_PRODUCTS, DEFAULT_SETTINGS } from './seed.js';

/**
 * SQLite storage. The database file lives in DATA_DIR (default ./data) so it can
 * sit on a persistent disk when deployed. Schema is created on first run and the
 * menu is seeded with the starting items.
 */
export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, 'sweet-sin.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      section     TEXT NOT NULL DEFAULT 'cookies',   -- 'cookies' | 'boxes' | 'cakes'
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
  `);

  // Migration: sizes (options) and the "message on the cake" flag arrived with the
  // Cakes section. Older databases get the columns plus the starter cakes, once.
  const cols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
  const addingCakes = !cols.includes('options');
  if (addingCakes) {
    db.exec(`ALTER TABLE products ADD COLUMN options TEXT NOT NULL DEFAULT '[]';   -- [{label, price}]
             ALTER TABLE products ADD COLUMN allows_message INTEGER NOT NULL DEFAULT 0;`);
  }

  const ins = db.prepare(`INSERT OR IGNORE INTO products (id,name,description,section,price,image,image_alt,tag,sort,options,allows_message)
    VALUES (@id,@name,@description,@section,@price,@image,@image_alt,@tag,@sort,@options,@allows_message)`);
  const insertSeed = (list) => db.transaction(() => list.forEach((p, i) => ins.run({
    price: null, tag: '', allows_message: 0, ...p, options: JSON.stringify(p.options || []), sort: i,
  })))();

  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  const cakesSeeded = db.prepare("SELECT 1 FROM settings WHERE key = 'starter_cakes_added'").get();
  if (count === 0) insertSeed(SEED_PRODUCTS);
  else if (!cakesSeeded) insertSeed(SEED_PRODUCTS.filter((p) => p.section === 'cakes'));
  // Recorded once, so deleting the starter cakes later doesn't bring them back.
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('starter_cakes_added', '1')").run();
  // Migration: the default currency changed from "Rs." to "NPR". Shops still on the
  // old default switch once; a currency chosen in admin is left alone after that.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'currency_npr_default'").get()) {
    db.prepare("UPDATE settings SET value = 'NPR' WHERE key = 'currency' AND value = 'Rs.'").run();
    db.prepare("INSERT INTO settings (key, value) VALUES ('currency_npr_default', '1')").run();
  }

  const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insSetting.run(k, String(v));

  return db;
}

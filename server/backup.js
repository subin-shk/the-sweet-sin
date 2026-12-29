import { isRealImage } from './security.js';
import { ORDER_STATUSES, UPLOAD_NAME } from './rules.js';
import { isColor } from '../src/brand.js';

/**
 * Backups. The full one is a JSON file with the menu, orders, settings and photos,
 * put back in Settings → Backup (or `npm run restore -- file.json`). It leaves out passwords, signing keys
 * and phones, so a lost file can't be used to sign in. The orders one opens in Excel.
 */

/** A problem with the file itself, worded for the owner. */
export class BackupError extends Error {}

const PRIVATE = ['vapid_public', 'vapid_private', 'session_epoch', 'staff_login'];
// About this database, not the shop: one-time upgrades done, and what the scheduled tasks last did.
const KEEP = ['currency_npr_default', 'starter_cakes_added', 'last_morning', 'last_backup'];
const TABLES = {
  products: ['id', 'name', 'description', 'section', 'price', 'image', 'image_alt', 'tag', 'available', 'visible', 'sort', 'options', 'allows_message', 'created_at', 'updated_at'],
  orders: ['id', 'code', 'customer_name', 'phone', 'email', 'fulfilment', 'address', 'preferred_date', 'notes', 'items', 'total', 'status', 'admin_note', 'delivery_fee', 'delivery_area', 'paid_on', 'paid_via', 'created_at', 'updated_at'],
  order_events: ['id', 'order_id', 'who', 'what', 'at'],
};

/** Yields the file in pieces, one photo at a time, so a big shop doesn't fill the server's memory. */
export async function* fullBackup(db) {
  yield `{"app":"sweet-sin-backup","version":1,"made":${JSON.stringify(new Date().toISOString())}`;
  const settings = (await db.all('SELECT key, value FROM settings')).filter((r) => !PRIVATE.includes(r.key));
  yield `,\n"settings":${JSON.stringify(Object.fromEntries(settings.map((r) => [r.key, r.value])))}`;
  for (const [table, cols] of Object.entries(TABLES)) yield `,\n"${table}":${JSON.stringify(await db.all(`SELECT ${cols.join(', ')} FROM ${table} ORDER BY rowid`))}`;
  yield ',\n"images":[';
  let first = true;
  for (const { name } of await db.all('SELECT name FROM images')) {
    const r = await db.get('SELECT name, type, data FROM images WHERE name = ?', [name]);
    if (!r) continue; // deleted meanwhile
    yield (first ? '\n' : ',\n') + JSON.stringify({ name: r.name, type: r.type, data: Buffer.from(r.data).toString('base64') });
    first = false;
  }
  yield ']}\n';
}

const NOT_OURS = "This isn't a backup from the shop's admin. Choose a file that starts with shop-backup.";
const DAMAGED = 'This backup is damaged, so nothing was changed. Try another one.';
const isList = (json) => { try { return Array.isArray(JSON.parse(json)); } catch { return false; } };
const LISTS = ['menu_sections', 'closed_days', 'closed_dates', 'delivery_areas']; // settings that hold a list
const DATE = /^\d{4}-\d\d-\d\d$/;

/** Checks the whole file before anything is touched, since bad data could stop the shop from loading. */
function checkBackup(file) {
  if (file?.app !== 'sweet-sin-backup' || file.version !== 1) throw new BackupError(NOT_OURS);
  const ok = Object.keys(TABLES).every((t) => Array.isArray(file[t]) && file[t].every((r) => r && Object.values(r).every((v) => v === null || ['string', 'number'].includes(typeof v))))
    && Array.isArray(file.images) && file.settings && typeof file.settings === 'object'
    && file.products.every((p) => p.id && p.name && isList(p.options ?? '[]') && (!p.image || /^(https:\/\/|\/uploads\/|\/images\/)/.test(p.image)))
    && file.orders.every((o) => o.code && o.customer_name && typeof o.phone === 'string' && isList(o.items) && DATE.test(o.preferred_date) && ORDER_STATUSES.includes(o.status))
    && Object.values(file.settings).every((v) => typeof v === 'string')
    && LISTS.every((k) => file.settings[k] === undefined || isList(file.settings[k]))
    && (!file.settings.shop_color || isColor(file.settings.shop_color));
  if (!ok) throw new BackupError(DAMAGED);
  return file.images.map((i) => {
    const data = Buffer.from(String(i?.data ?? ''), 'base64');
    // Same rules as uploading a photo, so a changed file can't slip in something that isn't one.
    if (!UPLOAD_NAME.test(i?.name) || !isRealImage(data, i.type)) throw new BackupError(DAMAGED);
    return { name: i.name, type: i.type, data };
  });
}

/**
 * Puts a backup into a database. Without `replace` it refuses one that already has orders.
 * With it, the menu, orders, photos and settings are swapped for the backup's, all or nothing.
 * Staff logins, passwords and phones stay as they are.
 */
export async function restoreBackup(db, file, { replace = false } = {}) {
  const images = checkBackup(file);
  if (!replace && (await db.get('SELECT 1 FROM orders LIMIT 1'))) throw new BackupError('This database already has orders. Restore into a new, empty one.');
  const rows = (table) => file[table].map((r) => {
    const cols = TABLES[table].filter((c) => r[c] !== undefined);
    return [`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => r[c])];
  });
  // Photos go first, one at a time: together they could be too big to send at once. Nothing shows them until the swap.
  const had = new Set((await db.all('SELECT name FROM images')).map((r) => r.name));
  const added = images.filter((i) => !had.has(i.name));
  const drop = async (names) => { for (const n of names) await db.run('DELETE FROM images WHERE name = ?', [n]); };
  const settings = Object.entries(file.settings).filter(([k]) => !PRIVATE.includes(k) && !KEEP.includes(k));
  const stay = [...PRIVATE, ...KEEP];
  try {
    for (const i of added) await db.run('INSERT INTO images (name, type, data) VALUES (?,?,?)', [i.name, i.type, i.data]);
    await db.batch([
      ['DELETE FROM products'], ['DELETE FROM order_events'], ['DELETE FROM orders'],
      [`DELETE FROM settings WHERE key NOT IN (${stay.map(() => '?').join(', ')})`, stay],
      ...Object.keys(TABLES).flatMap(rows),
      ...settings.map(([k, v]) => ['INSERT INTO settings (key, value) VALUES (?,?)', [k, v]]),
    ]);
  } catch (e) {
    await drop(added.map((i) => i.name)).catch(() => {});
    throw e;
  }
  const wanted = new Set(images.map((i) => i.name));
  await drop([...had].filter((n) => !wanted.has(n))).catch((e) => console.error('[restore] Old photos:', e.message)); // only untidy, not broken
  return { products: file.products.length, orders: file.orders.length, photos: images.length };
}

/** One spreadsheet cell. Text that a spreadsheet would run as a formula gets a ' in front. */
const cell = (v) => {
  let s = v == null ? '' : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const STATUS_NAMES = { new: 'New', confirmed: 'Confirmed', ready: 'Ready', completed: 'Sold', cancelled: 'Cancelled' };
export async function ordersCsv(db, today) {
  const head = ['Order', 'Placed (UTC)', 'For date', 'Status', 'Overdue', 'Customer', 'Phone', 'Email', 'Pickup or delivery', 'Area', 'Address', 'Items', 'Delivery price', 'Total', 'Payment received on', 'Paid by', 'Customer note', 'Private note'];
  const lines = (await db.all('SELECT * FROM orders ORDER BY id')).map((o) => [o.code, o.created_at, o.preferred_date, STATUS_NAMES[o.status], o.preferred_date < today && ['new', 'confirmed', 'ready'].includes(o.status) ? 'Yes' : '', o.customer_name, o.phone, o.email, o.fulfilment, o.delivery_area, o.address,
    JSON.parse(o.items).map((l) => `${l.qty} x ${l.name}${l.size ? ` (${l.size})` : ''}${l.message ? ` "${l.message}"` : ''}`).join('; '), o.delivery_fee, o.total, o.paid_on, o.paid_via, o.notes, o.admin_note]);
  return '\ufeff' + [head, ...lines].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'; // the first mark tells Excel it's UTF-8
}

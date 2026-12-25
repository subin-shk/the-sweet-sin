/**
 * Backups. The full one is a JSON file with the menu, orders, settings and photos,
 * put back with `npm run restore -- file.json`. It leaves out passwords, signing keys
 * and phones, so a lost file can't be used to sign in. The orders one opens in Excel.
 */
const PRIVATE = ['vapid_public', 'vapid_private', 'session_epoch', 'staff_login'];
const TABLES = {
  products: ['id', 'name', 'description', 'section', 'price', 'image', 'image_alt', 'tag', 'available', 'visible', 'sort', 'options', 'allows_message', 'created_at', 'updated_at'],
  orders: ['id', 'code', 'customer_name', 'phone', 'email', 'fulfilment', 'address', 'preferred_date', 'notes', 'items', 'total', 'status', 'admin_note', 'delivery_fee', 'delivery_area', 'created_at', 'updated_at'],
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

/** Puts a backup into a database. Refuses one that already has orders, so it can't wipe a working shop. */
export async function restoreBackup(db, file) {
  if (file?.app !== 'sweet-sin-backup' || file.version !== 1) throw new Error("This isn't a backup from the shop's admin.");
  for (const key of ['orders', 'products', 'order_events', 'images']) if (!Array.isArray(file[key])) throw new Error(`The backup is incomplete: ${key} is missing.`);
  if ((await db.get('SELECT COUNT(*) n FROM orders')).n) throw new Error('This database already has orders. Restore into a new, empty one.');
  const rows = (table) => file[table].map((r) => {
    const cols = TABLES[table].filter((c) => r[c] !== undefined);
    return [`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => r[c])];
  });
  for (const i of file.images) await db.run('INSERT OR REPLACE INTO images (name, type, data) VALUES (?,?,?)', [i.name, i.type, Buffer.from(i.data, 'base64')]);
  await db.batch([
    ['DELETE FROM products'], ['DELETE FROM order_events'], // the starter menu
    ...Object.keys(TABLES).flatMap(rows),
    ...Object.entries(file.settings || {}).filter(([k]) => !PRIVATE.includes(k))
      .map(([k, v]) => ['INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, String(v)]]),
  ]);
  return { products: file.products.length, orders: file.orders.length, photos: file.images.length };
}

/** One spreadsheet cell. Text that a spreadsheet would run as a formula gets a ' in front. */
const cell = (v) => {
  let s = v == null ? '' : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export async function ordersCsv(db) {
  const head = ['Order', 'Placed (UTC)', 'For date', 'Status', 'Customer', 'Phone', 'Email', 'Pickup or delivery', 'Area', 'Address', 'Items', 'Delivery price', 'Total', 'Customer note', 'Private note'];
  const lines = (await db.all('SELECT * FROM orders ORDER BY id')).map((o) => [o.code, o.created_at, o.preferred_date, o.status, o.customer_name, o.phone, o.email, o.fulfilment, o.delivery_area, o.address,
    JSON.parse(o.items).map((l) => `${l.qty} x ${l.name}${l.size ? ` (${l.size})` : ''}${l.message ? ` "${l.message}"` : ''}`).join('; '), o.delivery_fee, o.total, o.notes, o.admin_note]);
  return '\ufeff' + [head, ...lines].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'; // the first mark tells Excel it's UTF-8
}

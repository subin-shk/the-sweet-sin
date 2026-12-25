// npm run restore -- backup.json     (uses DATABASE_URL and DATABASE_AUTH_TOKEN, or the local file)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreBackup } from './backup.js';
import { openDb } from './db.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
if (!file) { console.error('Usage: npm run restore -- backup.json'); process.exit(1); }
const db = await openDb({ dataDir: path.resolve(root, process.env.DATA_DIR || 'data'), url: process.env.DATABASE_URL || undefined, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
try {
  const n = await restoreBackup(db, JSON.parse(fs.readFileSync(file, 'utf8')));
  console.log(`Restored ${n.products} menu items, ${n.orders} orders and ${n.photos} photos. Restart the server, then add staff logins and phone notifications again.`);
} catch (e) { console.error(`Nothing was restored: ${e.message}`); process.exitCode = 1; }
finally { db.close(); }

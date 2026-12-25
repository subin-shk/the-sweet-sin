import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMailer } from './mailer.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// `--dev` (used by npm run dev) wins even if NODE_ENV=production is set machine-wide.
const isProd = process.env.NODE_ENV === 'production' && !process.argv.includes('--dev');

let adminPassword = process.env.ADMIN_PASSWORD;
let sessionSecret = process.env.SESSION_SECRET;
if (!adminPassword || !sessionSecret) {
  if (isProd) {
    console.error('Set ADMIN_PASSWORD and SESSION_SECRET before starting in production.');
    process.exit(1);
  }
  adminPassword ||= 'sweetsin';
  sessionSecret ||= crypto.randomBytes(32).toString('hex');
  console.warn('[dev] ADMIN_PASSWORD not set — using "sweetsin". Set it in .env before going live.');
}

if (isProd && (adminPassword.length < 12 || sessionSecret.length < 32)) {
  console.error('ADMIN_PASSWORD must be at least 12 characters and SESSION_SECRET at least 32 in production.');
  process.exit(1);
}

let app, jobs;
try {
  ({ app, jobs } = await createApp({
    dataDir: path.resolve(root, process.env.DATA_DIR || 'data'),
    databaseUrl: process.env.DATABASE_URL || undefined,
    databaseToken: process.env.DATABASE_AUTH_TOKEN || undefined,
    distDir: path.join(root, 'dist'),
    adminPassword,
    sessionSecret,
    secureCookies: isProd,
    mailer: createMailer(),
    siteUrl: process.env.SITE_URL || '',
    awakeUrl: process.env.RENDER_EXTERNAL_URL || process.env.SITE_URL || '', // Render sets the first one itself
    trustProxy: process.env.TRUST_PROXY === undefined ? 1 : Number(process.env.TRUST_PROXY),
  }));
} catch (err) {
  console.error(`Couldn't open the database${process.env.DATABASE_URL ? ` at ${process.env.DATABASE_URL}` : ''}: ${err.message}`);
  console.error('Check DATABASE_URL and DATABASE_AUTH_TOKEN (see README → Go live).');
  process.exit(1);
}

const port = Number(process.env.PORT) || 3001;
const server = app.listen(port, () => console.log(`The Sweet Sin API listening on http://localhost:${port}`
  + (process.env.DATABASE_URL ? ' (hosted database)' : ' (local database file)')));
// Hosting proxies reuse idle connections; outlast them so a reused one is never already closed (random 502s).
if (isProd) jobs.start(); // not in development, so testing never messages the owner
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

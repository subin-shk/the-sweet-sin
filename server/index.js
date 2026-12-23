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

const { app } = createApp({
  dataDir: path.resolve(root, process.env.DATA_DIR || 'data'),
  distDir: path.join(root, 'dist'),
  adminPassword,
  sessionSecret,
  secureCookies: isProd,
  mailer: createMailer(),
  siteUrl: process.env.SITE_URL || '',
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => console.log(`The Sweet Sin API listening on http://localhost:${port}`));

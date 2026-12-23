import crypto from 'node:crypto';
import fs from 'node:fs';

/**
 * Hashes of the small inline <script>s in the built index.html, so the Content
 * Security Policy can allow exactly those and no other inline code.
 */
export function inlineScriptHashes(indexHtmlPath) {
  if (!indexHtmlPath || !fs.existsSync(indexHtmlPath)) return [];
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
}

/**
 * Security headers for every response.
 * - CSP: scripts only from this site (plus the hashed inline snippet), fonts from
 *   Google Fonts, images from this site or https, no plugins, no framing.
 * - HSTS once the site runs on https in production.
 */
export function securityHeaders({ production, scriptHashes = [] }) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' https: data: blob:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(production ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  return (req, res, next) => {
    res.set({
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    });
    if (production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // Keep the admin area and the API out of search engines.
    if (req.path.startsWith('/admin') || req.path.startsWith('/api')) res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  };
}

/**
 * Blocks cross-site form posts and scripted requests to the API: any request that
 * changes something must come from this site's own pages. (Browsers always send
 * Origin on such requests; tools like curl send none and are left to the other checks.)
 */
export function sameOriginWrites(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let host;
  try { host = new URL(origin).host; } catch { host = null; }
  if (host && host === req.get('host')) return next();
  res.status(403).json({ error: 'Requests must come from the shop itself.' });
}

/** Checks the first bytes of an uploaded file really are a JPEG, PNG or WebP. */
export async function looksLikeImage(file, mimetype) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(12), 0, 12, 0);
    if (bytesRead < 12) return false;
    const b = buffer;
    if (mimetype === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (mimetype === 'image/png') return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (mimetype === 'image/webp') return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
    return false;
  } finally {
    await fh.close();
  }
}

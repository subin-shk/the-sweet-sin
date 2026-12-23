import crypto from 'node:crypto';

/**
 * Single-owner admin login. The password comes from ADMIN_PASSWORD; a signed,
 * httpOnly cookie keeps the session (no session table needed).
 */
const COOKIE = 'tss_admin';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const sign = (payload, secret) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export function createAuth({ password, secret, secureCookies }) {
  const pwHash = sha(password);

  function passwordMatches(candidate) {
    return crypto.timingSafeEqual(sha(candidate ?? ''), pwHash);
  }

  function issue(res) {
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() + MAX_AGE_MS })).toString('base64url');
    res.cookie(COOKIE, `${payload}.${sign(payload, secret)}`, {
      httpOnly: true, sameSite: 'strict', secure: secureCookies, maxAge: MAX_AGE_MS, path: '/',
    });
  }

  function clear(res) {
    res.clearCookie(COOKIE, { path: '/' });
  }

  function isAuthed(req) {
    const raw = readCookie(req, COOKIE);
    if (!raw) return false;
    const [payload, sig] = raw.split('.');
    if (!payload || !sig) return false;
    const expected = sign(payload, secret);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
    try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); }
    catch { return false; }
  }

  function requireAdmin(req, res, next) {
    if (isAuthed(req)) return next();
    res.status(401).json({ error: 'Please sign in.' });
  }

  return { passwordMatches, issue, clear, isAuthed, requireAdmin };
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/** Tiny fixed-window rate limiter keyed by IP, for login and order endpoints. */
export function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return next(); }
    if (++h.n > max) return res.status(429).json({ error: message });
    next();
  };
}

import crypto from 'node:crypto';

/**
 * Single-owner admin login. The password comes from ADMIN_PASSWORD; a signed,
 * httpOnly cookie keeps the session (no session table needed).
 */
// On https the "__Host-" prefix makes browsers refuse the cookie unless it is
// Secure, host-only and path=/ — so no subdomain or plain-http page can plant one.
const cookieName = (secure) => (secure ? '__Host-tss_admin' : 'tss_admin');
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
const sign = (payload, secret) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

/**
 * getEpoch/bumpEpoch store a counter (in the database) that is baked into every
 * session: bumping it signs out every device at once. Sessions are also signed with
 * the password, so changing ADMIN_PASSWORD signs everyone out too.
 */
export function createAuth({ password, secret, secureCookies, getEpoch = () => '0', bumpEpoch = () => {} }) {
  const pwHash = sha(password);
  const key = crypto.createHash('sha256').update(String(secret)).update(pwHash).digest();
  const COOKIE = cookieName(secureCookies);

  function passwordMatches(candidate) {
    return crypto.timingSafeEqual(sha(candidate ?? ''), pwHash);
  }

  function issue(res) {
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() + MAX_AGE_MS, epoch: getEpoch() })).toString('base64url');
    res.cookie(COOKIE, `${payload}.${sign(payload, key)}`, {
      httpOnly: true, sameSite: 'strict', secure: secureCookies, maxAge: MAX_AGE_MS, path: '/',
    });
  }

  function clear(res) {
    res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'strict', secure: secureCookies });
  }

  function signOutEverywhere(res) {
    bumpEpoch();
    clear(res);
  }

  function isAuthed(req) {
    const raw = readCookie(req, COOKIE);
    if (!raw) return false;
    const [payload, sig] = raw.split('.');
    if (!payload || !sig) return false;
    const expected = sign(payload, key);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return data.exp > Date.now() && String(data.epoch) === String(getEpoch());
    } catch { return false; }
  }

  function requireAdmin(req, res, next) {
    if (isAuthed(req)) return next();
    res.status(401).json({ error: 'Please sign in.' });
  }

  return { passwordMatches, issue, clear, isAuthed, requireAdmin, signOutEverywhere };
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; } // malformed cookie
    }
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

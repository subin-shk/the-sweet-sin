import crypto from 'node:crypto';

/**
 * Admin login. The owner's password comes from ADMIN_PASSWORD. The owner can also give
 * staff their own passwords in Settings, which only open the orders. A signed, httpOnly
 * cookie keeps the session (no session table needed).
 */
// On https the "__Host-" prefix makes browsers refuse the cookie unless it is
// Secure, host-only and path=/ — so no subdomain or plain-http page can plant one.
const cookieName = (secure) => (secure ? '__Host-tss_admin' : 'tss_admin');
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();
/** Staff passwords are chosen in admin and kept in the database, so only a slow, salted hash is stored. */
const scrypt = (password, salt) => new Promise((resolve, reject) => {
  crypto.scrypt(String(password), salt, 32, (err, key) => (err ? reject(err) : resolve(key)));
});
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt)).toString('hex')}`;
}
export async function checkPassword(candidate, stored) {
  const [salt, hash] = String(stored || '').split(':').map((x) => Buffer.from(x, 'hex'));
  if (typeof candidate !== 'string' || !salt?.length || hash?.length !== 32) return false;
  return crypto.timingSafeEqual(await scrypt(candidate, salt), hash);
}

const sign = (payload, secret) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

/**
 * getEpoch/bumpEpoch store a counter (in the database) that is baked into every
 * session: bumping it signs out every device at once. Sessions are also signed with
 * the password, so changing ADMIN_PASSWORD signs everyone out too.
 * findStaff looks a person up by their version, which changes with their password, so
 * changing or removing one person signs out only them.
 */
export function createAuth({ password, secret, secureCookies, getEpoch = () => '0', bumpEpoch = () => {}, findStaff = () => undefined }) {
  const pwHash = sha(password);
  const key = crypto.createHash('sha256').update(String(secret)).update(pwHash).digest();
  const COOKIE = cookieName(secureCookies);

  function passwordMatches(candidate) {
    return crypto.timingSafeEqual(sha(candidate ?? ''), pwHash);
  }

  function issue(res, staffVersion) {
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() + MAX_AGE_MS, epoch: getEpoch(), role: staffVersion ? 'staff' : 'owner', sv: staffVersion })).toString('base64url');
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

  /** { role: 'owner' | 'staff', name, id }, or null when signed out. */
  function sessionOf(req) {
    const raw = readCookie(req, COOKIE);
    if (!raw) return null;
    const [payload, sig] = raw.split('.');
    if (!payload || !sig) return null;
    const expected = sign(payload, key);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (!(data.exp > Date.now()) || String(data.epoch) !== String(getEpoch())) return null;
      if (data.role === 'staff') {
        const person = findStaff(data.sv);
        return person ? { role: 'staff', name: person.name, id: person.id } : null;
      }
      // Sessions from before staff logins existed have no role; they were all the owner's.
      return data.role === undefined || data.role === 'owner' ? { role: 'owner', name: 'Owner', id: '' } : null;
    } catch { return null; }
  }

  function requireAdmin(req, res, next) {
    req.user = sessionOf(req);
    if (req.user) return next();
    res.status(401).json({ error: 'Please sign in.' });
  }
  function requireOwner(req, res, next) {
    requireAdmin(req, res, () => (req.user.role === 'owner' ? next() : res.status(403).json({ error: 'Only the owner can do this.' })));
  }

  return { passwordMatches, issue, clear, sessionOf, requireAdmin, requireOwner, signOutEverywhere };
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

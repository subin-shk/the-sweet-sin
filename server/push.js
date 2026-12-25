import * as webpush from 'web-push';

/**
 * Phone notifications for new orders (Web Push). Each phone that turns them on in
 * admin is stored in push_subs. The signing keys (VAPID) are made on first use and
 * kept in the settings table, so there is nothing to set up on the server.
 */
export async function createPush(db, { send = webpush.sendNotification } = {}) {
  const get = async (k) => (await db.get('SELECT value FROM settings WHERE key = ?', [k]))?.value;
  if (!await get('vapid_public')) {
    const k = webpush.generateVAPIDKeys();
    await db.batch([
      ["INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid_public', ?)", [k.publicKey]],
      ["INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid_private', ?)", [k.privateKey]],
    ]);
  }
  const publicKey = await get('vapid_public');
  const privateKey = await get('vapid_private');

  return {
    publicKey,
    async count() { return (await db.get('SELECT COUNT(*) n FROM push_subs')).n; },
    async has(endpoint) { return !!await db.get('SELECT 1 FROM push_subs WHERE endpoint = ?', [endpoint]); },
    async subscribe({ endpoint, keys }, device, site, role = 'owner') {
      await db.run(`INSERT INTO push_subs (endpoint, p256dh, auth, device, site, role) VALUES (?,?,?,?,?,?)
        ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, site = excluded.site, role = excluded.role`,
      [endpoint, keys.p256dh, keys.auth, device, site, role]);
    },
    async unsubscribe(endpoint) { await db.run('DELETE FROM push_subs WHERE endpoint = ?', [endpoint]); },
    async clearRole(role) { await db.run('DELETE FROM push_subs WHERE role = ?', [role]); },
    async clear() { await db.run('DELETE FROM push_subs'); },
    /** Sends to every phone (or just one, or only the owner's or staff's); forgets phones that have turned notifications off. */
    async notify(message, { endpoint, role } = {}) {
      const subs = endpoint
        ? await db.all('SELECT * FROM push_subs WHERE endpoint = ?', [endpoint])
        : role ? await db.all('SELECT * FROM push_subs WHERE role = ?', [role])
        : await db.all('SELECT * FROM push_subs');
      const results = await Promise.all(subs.map(async (s) => {
        try {
          await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
            TTL: 24 * 60 * 60, urgency: 'high', timeout: 10_000,
            // The "subject" tells push services who to contact; the shop's own address.
            vapidDetails: { subject: s.site || 'mailto:orders@example.com', publicKey, privateKey },
          });
          return true;
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) await db.run('DELETE FROM push_subs WHERE endpoint = ?', [s.endpoint]);
          else console.error(`[push] Couldn't notify ${s.device || 'a device'}: ${err.statusCode || ''} ${err.message}`);
          return false;
        }
      }));
      return { sent: results.filter(Boolean).length, failed: results.filter((r) => !r).length };
    },
  };
}

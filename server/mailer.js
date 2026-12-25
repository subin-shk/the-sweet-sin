import nodemailer from 'nodemailer';

/**
 * Outgoing email for new-order alerts, with fallback.
 *
 * Accounts are read from the environment in order: SMTP_* (main), then SMTP2_*
 * and SMTP3_* (backups). Each needs at least *_HOST; *_PORT, *_USER, *_PASS and
 * *_FROM are optional. An email goes through the first account that accepts it.
 * With no account set up, email is simply switched off (orders still work).
 *
 * BREVO_API_KEY adds one more account that sends over HTTPS instead of SMTP. Use
 * it on hosting that blocks SMTP (Render's free plan does). BREVO_FROM sets the
 * sender, e.g. "The Sweet Sin <you@gmail.com>" (an address verified in Brevo).
 */
const PREFIXES = [['SMTP_', 'main'], ['SMTP2_', 'backup'], ['SMTP3_', 'backup 2']];

function readAccounts(env) {
  const accounts = [];
  for (const [prefix, name] of PREFIXES) {
    const host = env[prefix + 'HOST'];
    if (!host) continue;
    const user = env[prefix + 'USER'];
    const pass = env[prefix + 'PASS'];
    if (user && !pass) { console.warn(`[email] ${name} account (${host}) has no password yet; skipping it.`); continue; }
    const port = Number(env[prefix + 'PORT']) || 587;
    accounts.push({
      name,
      label: `${name}: ${user || host}`,
      from: env[prefix + 'FROM'] || user,
      transport: nodemailer.createTransport({
        host, port, secure: port === 465,
        auth: user ? { user, pass } : undefined,
        // Fail fast so the backup gets its turn quickly.
        connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      }),
    });
  }
  if (env.BREVO_API_KEY) {
    const from = parseAddress(env.BREVO_FROM || env.SMTP_FROM || '');
    if (!from.email) console.warn('[email] BREVO_API_KEY is set but BREVO_FROM is not; skipping Brevo.');
    else accounts.push({ name: 'brevo', label: `brevo: ${from.email}`, from: env.BREVO_FROM || env.SMTP_FROM,
      transport: brevoTransport(env.BREVO_API_KEY, from, env.BREVO_API_URL) });
  }
  return accounts;
}

/** "The Sweet Sin <a@b.com>" -> { name: 'The Sweet Sin', email: 'a@b.com' } */
function parseAddress(s) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(s);
  return m ? { name: m[1].trim() || undefined, email: m[2].trim() } : { email: s.trim() };
}

/** Same sendMail() shape as nodemailer, but over Brevo's HTTPS API. */
function brevoTransport(apiKey, sender, url = 'https://api.brevo.com/v3/smtp/email') {
  return {
    async sendMail(mail) {
      const to = String(mail.to).split(/\s*,\s*/).filter(Boolean).map((email) => ({ email }));
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender, to, subject: mail.subject, textContent: mail.text, htmlContent: mail.html,
          ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const detail = await res.json().then((j) => j.message, () => '').catch(() => '');
        throw new Error(`Brevo said ${res.status}${detail ? `: ${detail}` : ''}`);
      }
    },
  };
}

export function createMailer(env = process.env) {
  const accounts = readAccounts(env);
  if (!accounts.length) {
    return { configured: false, accounts: [], send: async () => { throw new Error('Email is not set up on the server.'); } };
  }

  const via = (a, mail) => a.transport.sendMail({ ...mail, from: a.from }).then(() => a.label);

  return {
    configured: true,
    accounts: accounts.map((a) => a.label),
    /** Try each account in turn; resolves with the label of the one that worked. */
    async send(mail) {
      const failures = [];
      for (const a of accounts) {
        try { return await via(a, mail); }
        catch (err) {
          failures.push(`${a.label}: ${err.message}`);
          console.error(`[email] ${a.label} failed, ${a === accounts.at(-1) ? 'no more accounts to try' : 'trying the next account'}: ${err.message}`);
        }
      }
      throw new Error(failures.join(' | '));
    },
    /** Send through every account separately (for the admin "test" button). */
    async sendEach(mail) {
      return Promise.all(accounts.map((a) => via(a, mail)
        .then(() => ({ account: a.label, ok: true }))
        .catch((err) => ({ account: a.label, ok: false, error: err.message }))));
    },
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, currency) => (n == null ? 'to be confirmed' : `${currency ? currency + ' ' : ''}${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`);
const niceDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** The new-order alert: a plain-text version and a simple HTML version. */
export function orderEmail(order, { currency, adminUrl }) {
  const how = order.fulfilment === 'delivery' ? 'Delivery' : 'Pickup';
  const itemLine = (l) => `${l.qty} × ${l.name}${l.size ? ` (${l.size})` : ''} — ${l.price == null ? 'no price' : money(l.price * l.qty, currency)}`
    + (l.message ? `\n    Message on cake: "${l.message}"` : '');

  const opt = (cond, line) => (cond ? [line] : []); // optional lines
  const text = [
    `New order ${order.code}`,
    '',
    order.customer_name,
    `Phone: ${order.phone}`,
    ...opt(order.email, `Email: ${order.email}`),
    `${how}: ${niceDate(order.preferred_date)}`,
    ...opt(order.address, `Address: ${order.address}`),
    '',
    ...order.items.map(itemLine),
    '',
    ...opt(order.delivery_fee != null, `Delivery${order.delivery_area ? ` (${order.delivery_area})` : ''}: ${order.delivery_fee ? money(order.delivery_fee, currency) : 'Free'}`),
    `Total: ${money(order.total, currency)}`,
    ...opt(order.notes, `\nCustomer note: ${order.notes}`),
    ...opt(adminUrl, `\nOpen in admin: ${adminUrl}`),
  ].join('\n');

  const row = (k, v) => `<tr><td style="padding:4px 16px 4px 0;color:#76604F;font-size:13px;vertical-align:top">${k}</td><td style="padding:4px 0;font-size:15px">${v}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#FAF5EC;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#3B2620">
  <div style="max-width:560px;margin:0 auto;padding:28px 20px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;color:#6B1F2E;font-weight:600">NEW ORDER · ${esc(order.code)}</p>
    <h1 style="margin:0 0 18px;font-family:Georgia,serif;font-weight:500;font-size:28px">${esc(order.customer_name)}</h1>
    <table style="border-collapse:collapse;margin-bottom:18px">
      ${row('Phone', `<a href="tel:${esc(order.phone.replace(/\s/g, ''))}" style="color:#6B1F2E">${esc(order.phone)}</a>`)}
      ${order.email ? row('Email', `<a href="mailto:${esc(order.email)}" style="color:#6B1F2E">${esc(order.email)}</a>`) : ''}
      ${row(how, esc(niceDate(order.preferred_date)))}
      ${order.address ? row('Address', esc(order.address)) : ''}
    </table>
    <table style="border-collapse:collapse;width:100%;border-top:1px solid #E5D9C8">
      ${order.items.map((l) => `<tr><td style="padding:10px 0;border-bottom:1px solid #E5D9C8;font-size:15px">${l.qty} × ${esc(l.name)}${l.size ? ` <b style="color:#6B1F2E">${esc(l.size)}</b>` : ''}${
        l.message ? `<br><i style="color:#5B4137;font-size:13px">Message on cake: “${esc(l.message)}”</i>` : ''}</td>
        <td style="padding:10px 0;border-bottom:1px solid #E5D9C8;text-align:right;white-space:nowrap;font-size:15px">${l.price == null ? 'no price' : esc(money(l.price * l.qty, currency))}</td></tr>`).join('')}
      ${order.delivery_fee != null ? `<tr><td style="padding:10px 0;border-bottom:1px solid #E5D9C8;font-size:15px">Delivery${order.delivery_area ? ` (${esc(order.delivery_area)})` : ''}</td><td style="padding:10px 0;border-bottom:1px solid #E5D9C8;text-align:right;font-size:15px">${order.delivery_fee ? esc(money(order.delivery_fee, currency)) : 'Free'}</td></tr>` : ''}
      <tr><td style="padding:12px 0;font-weight:600">Total</td><td style="padding:12px 0;text-align:right;font-weight:600">${esc(money(order.total, currency))}</td></tr>
    </table>
    ${order.notes ? `<p style="margin:16px 0 0;padding:12px 14px;background:#F5E6DF;border-radius:4px;font-size:14px"><b>Customer note:</b> ${esc(order.notes)}</p>` : ''}
    ${adminUrl ? `<p style="margin:24px 0 0"><a href="${esc(adminUrl)}" style="display:inline-block;background:#6B1F2E;color:#FDFAF5;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">Open orders in admin</a></p>` : ''}
  </div></body></html>`;

  const subject = `New order ${order.code}: ${order.customer_name}, ${how.toLowerCase()} ${niceDate(order.preferred_date)}`;
  return { subject, text, html };
}

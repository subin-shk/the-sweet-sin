import nodemailer from 'nodemailer';

/**
 * Outgoing email for new-order alerts. Reads SMTP_* from the environment; when
 * SMTP_HOST is missing, email is simply switched off (orders still work).
 */
export function createMailer(env = process.env) {
  if (!env.SMTP_HOST) return { configured: false, send: async () => { throw new Error('Email is not set up on the server.'); } };

  const port = Number(env.SMTP_PORT) || 587;
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  const from = env.SMTP_FROM || env.SMTP_USER;

  return {
    configured: true,
    send: ({ to, subject, text, html, replyTo }) => transport.sendMail({ from, to, subject, text, html, replyTo }),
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
      <tr><td style="padding:12px 0;font-weight:600">Total</td><td style="padding:12px 0;text-align:right;font-weight:600">${esc(money(order.total, currency))}</td></tr>
    </table>
    ${order.notes ? `<p style="margin:16px 0 0;padding:12px 14px;background:#F5E6DF;border-radius:4px;font-size:14px"><b>Customer note:</b> ${esc(order.notes)}</p>` : ''}
    ${adminUrl ? `<p style="margin:24px 0 0"><a href="${esc(adminUrl)}" style="display:inline-block;background:#6B1F2E;color:#FDFAF5;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px">Open orders in admin</a></p>` : ''}
  </div></body></html>`;

  const subject = `New order ${order.code}: ${order.customer_name}, ${how.toLowerCase()} ${niceDate(order.preferred_date)}`;
  return { subject, text, html };
}

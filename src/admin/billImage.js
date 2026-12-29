import { formatPrice } from '../api.js';
import { billOf, paidLine } from '../bill.js';

const loadImage = (src) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("The logo didn't load. Try again.")); i.src = src; });

/** Draws the bill as a JPG, 1080 pixels wide, so it can be sent like any photo. Shows the same as Bill.jsx. */
export async function billImage({ o, title, date, contact, logo, currency }) {
  const W = 1080, P = 80, R = W - P, INK = '#3B2620', SOFT = '#76604F', LINE = '#D9CBBE';
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size, weight = 400) => `${weight} ${size}px ${family}`;
  await Promise.all([document.fonts.load(font(30)), document.fonts.load(font(30, 600))]).catch(() => {});
  const pic = await loadImage(logo);
  const { sum, total, gap } = billOf(o);
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');

  const wrap = (text, width) => {
    const lines = [''];
    for (const word of String(text).split(/\s+/)) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (c.measureText(next).width <= width || !lines.at(-1)) lines[lines.length - 1] = next; else lines.push(word);
    }
    return lines;
  };
  // Drawn twice: once to find the height, then for real.
  const draw = () => {
    let y = 60;
    const text = (t, x, f, { color = INK, align = 'left', at = y } = {}) => { c.font = f; c.fillStyle = color; c.textAlign = align; c.fillText(t, x, at); };
    const rule = (color = LINE) => { c.fillStyle = color; c.fillRect(P, y, W - 2 * P, 2); };
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, canvas.height);
    const lw = 460, lh = (lw * pic.height) / pic.width;
    c.drawImage(pic, (W - lw) / 2, y, lw, lh); y += lh + 50;
    if (contact) { c.font = font(26); for (const l of wrap(contact, W - 2 * P)) { text(l, W / 2, font(26), { color: SOFT, align: 'center' }); y += 38; } }
    rule(); y += 60;

    const top = y;
    text(`${title} ${o.code}`, R, font(32, 600), { align: 'right' });
    text(date, R, font(27), { color: SOFT, align: 'right', at: y + 42 });
    text(o.customer_name === 'No name' ? 'Customer' : '', P, font(32, 600));
    if (o.customer_name !== 'No name') { c.font = font(32, 600); wrap(o.customer_name, 500).forEach((l, i) => { if (i) y += 40; text(l, P, font(32, 600)); }); }
    for (const extra of [o.phone, o.address].filter(Boolean)) { c.font = font(27); for (const l of wrap(extra, 500)) { y += 40; text(l, P, font(27), { color: SOFT }); } }
    y = Math.max(y, top + 42) + 75;

    const QTY = 640, PRICE = 800;
    text('Item', P, font(24, 600), { color: SOFT });
    [['Qty', QTY], ['Price', PRICE], ['Amount', R]].forEach(([t, x]) => text(t, x, font(24, 600), { color: SOFT, align: 'right' }));
    y += 22; rule('#A8978A'); y += 50;
    for (const l of o.items) {
      const f = font(30);
      text(String(l.qty), QTY, f, { align: 'right' });
      text(l.price != null ? formatPrice(l.price) : '–', PRICE, f, { align: 'right' });
      text(l.price != null ? formatPrice(l.price * l.qty) : '–', R, f, { align: 'right' });
      wrap(l.name + (l.size ? ` (${l.size})` : ''), QTY - P - 80).forEach((line, i) => { if (i) y += 40; text(line, P, f); });
      y += 24; rule(); y += 50;
    }
    const row = (name, amount, f = font(30)) => { text(name, P, f); text(amount, R, f, { align: 'right' }); y += 52; };
    if (o.delivery_fee != null) row(`Delivery${o.delivery_area ? ` (${o.delivery_area})` : ''}`, o.delivery_fee ? formatPrice(o.delivery_fee) : 'Free');
    if (gap) { row('Subtotal', formatPrice(sum)); row(gap < 0 ? 'Discount' : 'Extra charge', (gap < 0 ? '−' : '') + formatPrice(Math.abs(gap))); }
    y -= 24; rule('#A8978A'); y += 62;
    row('Total', total != null ? formatPrice(total, currency) : '–', font(40, 600));
    if (paidLine(o)) { y += 12; text(paidLine(o), R, font(30, 600), { color: '#2F5A36', align: 'right' }); y += 50; }
    y += 45; text('Thank you!', W / 2, font(30), { color: SOFT, align: 'center' });
    return Math.ceil(y + 65);
  };
  canvas.width = W; canvas.height = 100;
  canvas.height = draw(); // changing the size clears it
  draw();
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!blob) throw new Error("The picture couldn't be made. Try Print or PDF instead.");
  return new File([blob], `${title}-${o.code}.jpg`, { type: 'image/jpeg' });
}

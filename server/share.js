import { shareInfo } from '../src/content.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\s+/g, ' ');

/** Puts the shop's name, description and photo in the page's head, for search engines and link previews (WhatsApp, Facebook…). */
export function shareTags(html, shop, site) {
  const { title, text, image } = shareInfo(shop);
  const og = { 'og:type': 'website', 'og:site_name': shop.shop_name, 'og:title': title, 'og:description': text, 'og:url': `${site}/`,
    'og:image': image.startsWith('/') ? site + image : image };
  const tags = Object.entries(og).map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n') + '\n<meta name="twitter:card" content="summary_large_image">';
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(text)}">\n${tags}`);
}

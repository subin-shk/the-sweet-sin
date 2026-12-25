import { fontStyle } from '../src/brand.js';
import { HERO_SIZES, photoProps, shareInfo } from '../src/content.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\s+/g, ' ');

/**
 * Tells the browser what the shop page will need, so it downloads those while the scripts load
 * instead of after: the menu, the main photo (not shown on phones) and the owner's fonts.
 * The photo is "low" because at "high" it slows the scripts down, and the words appear later.
 */
export function headStart(html, shop) {
  const hero = photoProps(shop.content, 'hero');
  const font = fontStyle(shop.shop_font);
  const links = [
    '<link rel="preload" href="/api/menu" as="fetch" crossorigin>',
    `<link rel="preload" as="image" href="${esc(hero.src)}"${hero.srcSet ? ` imagesrcset="${esc(hero.srcSet)}" imagesizes="${HERO_SIZES}"` : ''} media="(min-width:561px)" fetchpriority="low">`,
  ];
  if (font.href) links.push(`<link rel="stylesheet" href="${esc(font.href)}" data-font="${font.id}">`);
  // The original fonts aren't needed when the owner's pair replaces both of them.
  if (font.href && font.body !== 'DM Sans') html = html.replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, '');
  return html.replace('</head>', () => `${links.join('\n')}\n</head>`);
}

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

/**
 * Everything on the shop page the owner can change: words, photos, which parts
 * show, the logo and the announcement. This list drives the shop, the admin forms
 * and the server's checks. Only changes from these originals are stored.
 *
 * Words between *stars* are shown in the main colour, like bold in WhatsApp.
 */
const f = (key, label, value, max, more = {}) => ({ key, label, value, max, ...more });
const OPTIONAL = { optional: true };
const LONG = { rows: 3 };

export const WORDS = [
  { id: 'hero', title: 'Top of the page', about: 'The first thing customers read.', fields: [
    f('hero_eyebrow', 'Small line above the headline', 'Soft-baked cookies · Ordered online', 60, OPTIONAL),
    f('hero_line1', 'Headline, first line', 'Baked soft.', 40),
    f('hero_line2', 'Headline, second line', 'Loved *deeply.*', 40, OPTIONAL),
    f('hero_text', 'Text under the headline', 'Thick, tender cookies with golden edges, soft centres and generous pools of chocolate — the kind you think about the next day.', 300, LONG),
    f('slogan', 'Slogan', 'Little moments, beautifully baked.', 60, { ...OPTIONAL, hint: 'Also shown at the bottom of the page.' }),
    f('badge', 'Words around the round photo', 'Soft in the middle, Golden at the edge, Little moments', 60, { hint: 'Put commas between them.' }),
  ] },
  { id: 'menu', title: 'Menu heading', about: 'Shown above your items.', fields: [
    f('menu_title', 'Heading', 'Ways to fall *soft.*', 60),
    f('menu_text', 'Text', 'Each one is thick, tender and baked to that just-set middle. Pair them with something from our boxes, then build your order.', 300, { ...LONG, ...OPTIONAL }),
  ] },
  { id: 'texture', title: 'Close-up', about: 'The part with the big photo and three short notes.', fields: [
    f('soft_eyebrow', 'Small line', 'The soft centre', 40),
    f('soft_quote', 'Big quote', 'Golden at the edge,\n*soft* all the way through.', 120, { rows: 2 }),
    f('soft_1_title', 'Note 1, title', 'Edge', 20), f('soft_1_text', 'Note 1, text', 'Gently crisp and caramelised, with a little snap.', 120),
    f('soft_2_title', 'Note 2, title', 'Centre', 20), f('soft_2_text', 'Note 2, text', 'Thick, tender and just set — never dry, never cakey.', 120),
    f('soft_3_title', 'Note 3, title', 'Chocolate', 20), f('soft_3_text', 'Note 3, text', 'Generous chunks that melt into soft pools.', 120),
  ] },
  { id: 'story', title: 'Our Story', about: 'Tell customers who you are.', fields: [
    f('story_title', 'Heading', 'A small bakery with a *soft spot.*', 80),
    f('story_text', 'Your story', "We're an online bakery that starts with texture — a tender middle, a golden edge, and chocolate that melts rather than snaps. Cookies first, and a few desserts we couldn't resist.\n\nWe believe a good bake can turn an ordinary afternoon into a little occasion. Here you'll find the things we love most, ready to share with the people you love.", 1500,
      { rows: 9, hint: 'Leave an empty line to start a new paragraph.' }),
  ] },
  { id: 'order', title: 'How to order', about: 'Explains ordering in three steps.', fields: [
    f('order_title', 'Heading', "Build a box, *we'll do the rest.*", 80),
    f('order_text', 'Text', "Order here in a minute. There's nothing to pay online. We call to confirm, and you pay when you collect or when it arrives.", 300, LONG),
    f('order_step1', 'Step 1', 'Choose your favourites from the menu.', 100),
    f('order_step2', 'Step 2', 'Pick pickup or delivery and a date.', 100),
    f('order_step3', 'Step 3', 'We call to confirm. Pay on pickup or delivery.', 100),
  ] },
  { id: 'contact', title: 'Contact heading', about: 'Shown above your contact details.', fields: [
    f('contact_title', 'Heading', 'Questions, gifts or a *special* order?', 80),
    f('contact_text', 'Text', "Send a message and we'll get back to you.", 200, OPTIONAL),
  ] },
];
// What people see when the shop's link is shared. It has its own settings page.
export const SHARE_FIELDS = [
  f('share_title', 'Title, after your shop name', 'Soft-baked cookies and desserts, ordered online', 70),
  f('share_text', 'Description', 'An online bakery for thick, soft-baked cookies, tiramisu, brownies and bento cheesecakes.', 200, { rows: 2 }),
];
const FIELDS = [...WORDS.flatMap((g) => g.fields), ...SHARE_FIELDS];
export const DEFAULT_TEXT = Object.fromEntries(FIELDS.map((x) => [x.key, x.value]));

const p = (key, label, shape, id, w, h, alt) => ({ key, label, shape, id, w, h, alt });
export const PHOTOS = [
  p('hero', 'Main photo', 'Upright photo', '1634188023615-7e08901193b6', 900, 1190, 'Thick chocolate chip cookies with golden edges scattered on a cream surface'),
  p('hero_pill', 'Tiny photo in the headline', 'Wide photo', '1584369372650-359b4003e743', 300, 150, ''),
  p('badge', 'Round photo', 'Square photo', '1519682214708-973477a2529a', 320, 320, ''),
  p('texture', 'Close-up, big photo', 'Upright photo', '1761673912837-9f35cfe7f6e4', 900, 1125, 'Two hands pulling a thick chocolate chip cookie apart to reveal its soft, tender centre'),
  p('texture_small', 'Close-up, round photo', 'Square photo', '1584369372650-359b4003e743', 500, 500, 'Close-up of a soft-baked cookie with glossy melted chocolate on top'),
  p('story', 'Our Story, big photo', 'Upright photo', '1639678111962-88fffeb071cb', 900, 1035, 'Freshly baked chocolate chunk cookies beside a wooden spoon of flour on a light surface'),
  p('story_small', 'Our Story, small photo', 'Upright photo', '1506184341422-6cc152ae474b', 500, 667, 'Scoops of chocolate chip cookie dough lined up on a tray, ready for the oven'),
  p('order', 'How to order photo', 'Square photo', '1622467827417-bbe2237067a9', 800, 800, 'An open kraft box filled with assorted soft cookies'),
];

const PHOTO_KEYS = [...PHOTOS.map((x) => x.key), 'share'];

export const PARTS = [
  { key: 'badge', label: 'Round photo badge', about: 'The small spinning circle on the main photo (not shown on phones).' },
  { key: 'band', label: 'Moving line of item names', about: 'Slides across the page under the main photo.' },
  { key: 'texture', label: 'Close-up', about: 'The big photo with a quote and three short notes.' },
  { key: 'story', label: 'Our Story', about: 'Who you are.' },
  { key: 'order', label: 'How to order', about: 'The three steps.' },
  { key: 'contact', label: 'Contact', about: 'Instagram, WhatsApp and email.' },
];

/** Stored changes laid over the originals: always complete, whatever was saved. */
export function fullContent(saved) {
  const c = saved && typeof saved === 'object' ? saved : {};
  return {
    text: { ...DEFAULT_TEXT, ...c.text },
    photos: Object.fromEntries(PHOTO_KEYS.map((key) => [key, c.photos?.[key] || ''])), // '' = the original photo
    show: Object.fromEntries(PARTS.map(({ key }) => [key, c.show?.[key] !== false])),
    logo: c.logo || '',
    announcement: { on: !!c.announcement?.on, text: c.announcement?.text || '' },
  };
}

const UPLOAD = /^\/uploads\/[0-9a-f]{24}\.(jpg|png|webp)$/;
const upload = (v) => (typeof v === 'string' && UPLOAD.test(v) ? v : '');

/** Checks what admin sent and keeps only real changes. Anything not sent stays as it was. */
export function cleanContent(input, saved) {
  const old = fullContent(saved);
  if (!input || typeof input !== 'object') input = {};
  const text = {};
  for (const { key, value, max, optional } of FIELDS) {
    const sent = input.text?.[key];
    let v = typeof sent === 'string' ? sent.replace(/\r\n?/g, '\n').trim().slice(0, max) : old.text[key];
    if (!v && !optional) v = value; // an empty heading goes back to the original
    if (v !== value) text[key] = v;
  }
  const ann = { ...old.announcement, ...input.announcement };
  return {
    text,
    photos: Object.fromEntries(PHOTO_KEYS.map((key) => [key, upload(input.photos?.[key] ?? old.photos[key])]).filter(([, v]) => v)),
    show: Object.fromEntries(PARTS.map(({ key }) => [key, !!(input.show?.[key] ?? old.show[key])]).filter(([, v]) => !v)),
    logo: upload(input.logo ?? old.logo),
    announcement: { on: !!ann.on, text: typeof ann.text === 'string' ? ann.text.replace(/\s+/g, ' ').trim().slice(0, 140) : '' },
  };
}

/** What <Photo> needs for one of the page's photos: the owner's upload, or the original in several sizes. */
export function photoProps(content, key) {
  const x = PHOTOS.find((y) => y.key === key);
  const size = { width: x.w, height: x.h };
  if (content.photos[key]) return { ...size, src: content.photos[key], alt: x.alt ? 'A photo of our baking' : '' };
  const at = (w) => `https://images.unsplash.com/photo-${x.id}?auto=format&fit=crop&w=${w}&h=${Math.round((w * x.h) / x.w)}&q=76`;
  return { ...size, src: at(x.w), alt: x.alt, srcSet: x.w >= 900 ? [560, 900, 1300].map((w) => `${at(w)} ${w}w`).join(', ') : undefined };
}

export const HERO_SIZES = '(max-width:900px) 86vw, 470px'; // how wide the main photo is shown

/** The link preview: the owner's preview photo, else their main photo, else the original. */
export function shareInfo({ shop_name, content }) {
  return {
    title: `${shop_name} — ${content.text.share_title}`,
    text: content.text.share_text,
    image: content.photos.share || content.photos.hero || `https://images.unsplash.com/photo-${PHOTOS[0].id}?auto=format&fit=crop&w=1200&h=630&fm=jpg&q=75`,
  };
}

export const DEFAULT_SECTIONS = [
  { id: 'cookies', name: 'Cookies', title: '', note: '' },
  { id: 'boxes', name: 'Boxes & bento', title: 'Something to *share.*', note: '' },
  { id: 'cakes', name: 'Celebration cakes', title: 'Made for the *big days.*', note: 'Choose a size, and add a message for the top of the cake in your box.' },
];

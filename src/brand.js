/**
 * The shop's look that admin can change: name, the line under it, the fonts and the colours.
 * Fonts come in tested pairs (headings + body text) so any choice still looks designed.
 * Shared by the server (to validate) and the browser (to apply).
 */
const G = 'https://fonts.googleapis.com/css2?display=swap&family=';

export const FONT_STYLES = [
  { id: 'classic', label: 'Classic & elegant', heading: 'Cormorant Garamond', body: 'DM Sans', href: null }, // loaded by index.html
  { id: 'luxe', label: 'Luxury', heading: 'Playfair Display', body: 'Jost',
    href: G + 'Playfair+Display:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Jost:ital,wght@0,400;0,500;0,600;1,400' },
  { id: 'warm', label: 'Warm & friendly', heading: 'Fraunces', body: 'Nunito Sans',
    href: G + 'Fraunces:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Nunito+Sans:wght@400;500;600' },
  { id: 'bold', label: 'Bold & classic', heading: 'DM Serif Display', body: 'DM Sans',
    href: G + 'DM+Serif+Display:ital@0;1' },
  { id: 'cosy', label: 'Cosy bookshop', heading: 'Lora', body: 'Karla',
    href: G + 'Lora:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Karla:wght@400;500;600' },
  { id: 'modern', label: 'Clean & modern', heading: 'Poppins', body: 'Poppins',
    href: G + 'Poppins:ital,wght@0,400;0,500;0,600;1,400;1,500' },
  { id: 'boutique', label: 'Boutique', heading: 'Italiana', body: 'Montserrat',
    href: G + 'Italiana&family=Montserrat:wght@400;500;600' },
  { id: 'playful', label: 'Playful', heading: 'Fredoka', body: 'Nunito',
    href: G + 'Fredoka:wght@400;500;600&family=Nunito:wght@400;500;600' },
];

export const DEFAULT_BRAND = { shop_name: 'The Sweet Sin', shop_tagline: 'Patisserie', shop_font: 'classic', shop_theme: 'burgundy', shop_color: '#6B1F2E' };

export const fontStyle = (id) => FONT_STYLES.find((f) => f.id === id) || FONT_STYLES[0];

const SERIF_FALLBACK = '"Iowan Old Style", "Palatino Linotype", Georgia, serif';
const SANS_FALLBACK = '"Segoe UI", system-ui, sans-serif';
export const headingFont = (f) => `"${f.heading}", ${SERIF_FALLBACK}`;
export const bodyFont = (f) => `"${f.body}", ${SANS_FALLBACK}`;

/** Adds a font pair's stylesheet to the page once. */
export function loadFonts(f) {
  if (typeof document === 'undefined' || !f.href || document.querySelector(`link[data-font="${f.id}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = f.href; link.dataset.font = f.id;
  document.head.append(link);
}

/** Switches the whole page (both font variables) to a font pair. */
export function applyFonts(id) {
  const f = fontStyle(id);
  loadFonts(f);
  document.documentElement.style.setProperty('--serif', headingFont(f));
  document.documentElement.style.setProperty('--sans', bodyFont(f));
}

/* ---------------- colours ---------------- */
// The CSS variables (site.css) a theme sets, in the order the lists below use.
const TOKENS = ['burgundy', 'burgundy-ink', 'cream', 'cream-2', 'paper', 'blush', 'blush-soft', 'rose', 'cocoa', 'cocoa-2', 'muted'];
//               main      pressed   page      band      card      accent    soft band detail    text      text 2    captions
const theme = (id, label, ...colors) => ({ id, label, colors });

// Every pairing here is checked for readable contrast in tests/brand.test.js.
export const THEMES = [
  theme('burgundy', 'Burgundy & cream', '#6B1F2E', '#521724', '#FAF5EC', '#F3EADB', '#FDFAF5', '#EBD3CB', '#F5E6DF', '#B98880', '#3B2620', '#5B4137', '#76604F'),
  theme('rose', 'Rose & blush', '#A03457', '#7E2743', '#FDF6F5', '#F8E8E7', '#FFFBFA', '#F2CDD2', '#FAE6E8', '#D08C99', '#3D2029', '#62404B', '#7A5963'),
  theme('chocolate', 'Chocolate & caramel', '#7A4320', '#5C3116', '#FBF5EC', '#F3E7D6', '#FEFBF6', '#EBD0AE', '#F6E8D5', '#C4955F', '#33211A', '#573F33', '#735B4B'),
  theme('peach', 'Peach & terracotta', '#A1452A', '#7F341E', '#FDF6F0', '#F8E7DB', '#FFFBF8', '#F4CDB8', '#FBE6DA', '#D9977A', '#3B241C', '#60443A', '#7B5D50'),
  theme('sage', 'Sage green', '#3F5B41', '#2E4530', '#F8F7F0', '#ECEEDF', '#FDFDF8', '#D2DDC9', '#E9EFE2', '#8FA588', '#26302A', '#465348', '#5F6B5E'),
  theme('blueberry', 'Blueberry', '#2B4A7F', '#1F3761', '#F6F8FB', '#E6ECF4', '#FCFDFE', '#CBD9EA', '#E4ECF6', '#8BA3C4', '#1F2A3B', '#41506A', '#5C6980'),
  theme('lavender', 'Lavender', '#5E4086', '#483068', '#F9F6FB', '#EFE8F4', '#FDFBFE', '#DCCFE9', '#EFE7F5', '#A48FBD', '#2E2538', '#51445F', '#6C5F79'),
  theme('mono', 'Black & white', '#1F1F1F', '#000000', '#FAFAF9', '#EFEFED', '#FFFFFF', '#DCDCD9', '#F1F1EF', '#9A9A96', '#1C1C1C', '#474745', '#666663'),
];
export const CUSTOM_THEME = 'custom'; // built from the owner's own colour (shop_color)

export const isTheme = (id) => id === CUSTOM_THEME || THEMES.some((t) => t.id === id);
export const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast between two colours; 4.5 or more is readable body text. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function toHsl(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** A full set of theme colours from one colour, darkened if needed so it stays readable. */
function fromColor(hex) {
  const [h, s, start] = toHsl(hex);
  const k = Math.min(s / 0.5, 1); // greys get grey backgrounds, not tinted ones
  const cream2 = fromHsl(h, 0.36 * k, 0.92), soft = fromHsl(h, 0.45 * k, 0.935);
  let l = start;
  while (l > 0 && Math.min(contrast(fromHsl(h, s, l), cream2), contrast(fromHsl(h, s, l), soft)) < 5) l = Math.max(0, l - 0.01);
  return [fromHsl(h, s, l), fromHsl(h, s, l * 0.76), fromHsl(h, 0.4 * k, 0.97), cream2, fromHsl(h, 0.5 * k, 0.988),
    fromHsl(h, 0.45 * k, 0.86), soft, fromHsl(h, 0.3 * k, 0.63), fromHsl(h, 0.28 * k, 0.16), fromHsl(h, 0.18 * k, 0.29), fromHsl(h, 0.12 * k, 0.38)];
}

/** The CSS variables for a theme. The -rgb ones are for see-through versions. */
export function themeVars(id, color) {
  const colors = id === CUSTOM_THEME && isColor(color) ? fromColor(color) : (THEMES.find((t) => t.id === id) || THEMES[0]).colors;
  const vars = Object.fromEntries(TOKENS.map((t, i) => [`--${t}`, colors[i]]));
  for (const t of ['burgundy', 'cream', 'paper', 'cocoa']) vars[`--${t}-rgb`] = rgb(vars[`--${t}`]).join(',');
  return vars;
}

/** The colours the server wrote on <html>, so the page starts in the right ones. {} in development. */
export function pageTheme() {
  const { theme, color } = document.documentElement.dataset;
  return theme ? { shop_theme: theme, shop_color: color } : {};
}

/** Recolours the whole page, and the phone browser's bar to match. */
export function applyTheme(id, color) {
  const vars = themeVars(id, color);
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--cream']);
}

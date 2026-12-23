/**
 * The shop's look that admin can change: name, the line under it, and the fonts.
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

export const DEFAULT_BRAND = { shop_name: 'The Sweet Sin', shop_tagline: 'Patisserie', shop_font: 'classic' };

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

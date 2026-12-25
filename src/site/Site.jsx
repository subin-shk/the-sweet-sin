import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../styles/site.css';
import '../styles/checkout.css';
import { DEFAULT_BRAND, applyFonts, applyTheme } from '../brand.js';
import { api } from '../api.js';
import { useReveal } from './effects.js';
import { Header, Hero, Band, Texture, Story, OrderSection, Contact, Footer } from './Sections.jsx';
import Menu from './Menu.jsx';
import Basket from './Basket.jsx';

const BOX_KEY = 'tss-box';
// The last name, tagline, fonts and colours seen, so a renamed shop doesn't flash its old look while loading.
const savedBrand = () => { try { return JSON.parse(localStorage.getItem('tss-brand')) || {}; } catch { return {}; } };
// The server writes the current colours on <html>, so even a first visit starts in the right ones.
const pageTheme = () => { const { theme, color } = document.documentElement.dataset; return theme ? { shop_theme: theme, shop_color: color } : {}; };
const DEFAULT_SETTINGS = { ...DEFAULT_BRAND, ...savedBrand(), ...pageTheme(), currency: 'NPR', instagram: '', whatsapp: '', email: '', ordering_open: true, closed_message: '', delivery_note: '', min_notice_days: 2 };

// The box maps a line key (item id, plus size if it has one) to { id, size, qty, message }.
const lineKey = (id, size) => (size ? `${id}|${size}` : id);

function loadBox() {
  try {
    const b = JSON.parse(localStorage.getItem(BOX_KEY) || '{}');
    if (!b || typeof b !== 'object') return {};
    // Older boxes stored { id: qty }.
    return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? { id: k, qty: v } : v]));
  } catch { return {}; }
}

export default function Site() {
  const [menu, setMenu] = useState({ products: [], settings: DEFAULT_SETTINGS });
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [box, setBox] = useState(loadBox);
  const [basketOpen, setBasketOpen] = useState(false);
  const [bump, setBump] = useState(0);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef();

  const load = useCallback(() => {
    setStatus('loading');
    api('/api/menu')
      .then((data) => {
        setMenu(data); setStatus('ready');
        const { shop_name, shop_tagline, shop_font, shop_theme, shop_color } = data.settings;
        try { localStorage.setItem('tss-brand', JSON.stringify({ shop_name, shop_tagline, shop_font, shop_theme, shop_color })); } catch {}
      })
      .catch(() => setStatus('error'));
  }, []);
  useEffect(load, [load]);

  useReveal(status + menu.products.length);

  // Keep the box in step with the live menu: drop anything removed or sold out.
  const lines = useMemo(() => Object.entries(box).map(([key, l]) => {
    const product = menu.products.find((p) => p.id === l.id);
    if (!product || !product.available || !(l.qty > 0)) return null;
    let unitPrice = product.price;
    if (product.options.length) {
      const opt = product.options.find((o) => o.label === l.size);
      if (!opt) return null; // that size was removed
      unitPrice = opt.price;
    }
    return { key, product, size: product.options.length ? l.size : undefined, unitPrice, qty: l.qty,
      message: product.allows_message ? l.message || '' : '' };
  }).filter(Boolean), [box, menu.products]);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const brand = { name: menu.settings.shop_name || 'The Sweet Sin', tagline: menu.settings.shop_tagline ?? '' };
  useEffect(() => {
    document.title = document.title.replace(/^[^—]*—/, `${brand.name} —`);
  }, [brand.name]);
  useEffect(() => { applyFonts(menu.settings.shop_font); }, [menu.settings.shop_font]);
  const { shop_theme, shop_color } = menu.settings;
  useLayoutEffect(() => { applyTheme(shop_theme, shop_color); }, [shop_theme, shop_color]);

  useEffect(() => {
    if (status !== 'ready') return;
    const clean = Object.fromEntries(lines.map((l) => [l.key, { id: l.product.id, size: l.size, qty: l.qty, message: l.message }]));
    try { localStorage.setItem(BOX_KEY, JSON.stringify(clean)); } catch { /* storage full or blocked */ }
  }, [lines, status]);

  const add = (p, size) => {
    const key = lineKey(p.id, size);
    setBox((b) => ({ ...b, [key]: { ...b[key], id: p.id, size, qty: Math.min((b[key]?.qty || 0) + 1, 99) } }));
    setBump((n) => n + 1);
    setToast(`${p.name}${size ? ` (${size})` : ''} added to your box`);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };
  const setQty = (key, qty) => setBox((b) => {
    const next = { ...b };
    if (qty <= 0) delete next[key]; else next[key] = { ...next[key], qty: Math.min(qty, 99) };
    return next;
  });
  const setMessage = (key, message) => setBox((b) => (b[key] ? { ...b, [key]: { ...b[key], message } } : b));
  const remove = (id) => setQty(id, 0);
  const clear = () => setBox({});
  const openBasket = () => { setToast(null); setBasketOpen(true); };

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header count={count} bump={bump} onOpenBasket={openBasket} brand={brand} />
      <main id="main">
        <Hero />
        <Band names={menu.products.map((p) => p.name)} />
        <Menu products={menu.products} currency={menu.settings.currency} onAdd={add}
          loading={status === 'loading'} error={status === 'error'} onRetry={load} />
        <Texture />
        <Story brand={brand} />
        <OrderSection onOpenBasket={openBasket} />
        <Contact settings={menu.settings} />
      </main>
      <Footer brand={brand} />

      <Basket open={basketOpen} onClose={() => setBasketOpen(false)} lines={lines} settings={menu.settings}
        setQty={setQty} setMessage={setMessage} remove={remove} clear={clear} />

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">
        <span>{toast}</span>
        <button type="button" onClick={openBasket}>View box</button>
      </div>
    </>
  );
}

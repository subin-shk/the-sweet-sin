import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import '../styles/site.css';
import '../styles/checkout.css';
import { DEFAULT_BRAND, applyFonts, applyTheme, pageSettings } from '../brand.js';
import { DEFAULT_SECTIONS, fullContent } from '../content.js';
import { api } from '../api.js';
import { useReveal } from './effects.js';
import { Announcement, Header, Hero, Band, Texture, Story, OrderSection, Contact, Footer } from './Sections.jsx';
import Menu from './Menu.jsx';
import Basket from './Basket.jsx';

const BOX_KEY = 'tss-box';
// The last look seen. The server puts the current one in the page (pageSettings), so this only matters without it.
const savedBrand = () => { try { return JSON.parse(localStorage.getItem('tss-brand')) || {}; } catch { return {}; } };
const DEFAULT_SETTINGS = { ...DEFAULT_BRAND, currency: 'NPR', instagram: '', whatsapp: '', email: '', ordering_open: true, closed_message: '', delivery_note: '', min_notice_days: 2,
  closed_days: [], closed_dates: [], full_dates: [], delivery_mode: 'ask', delivery_fee: 0, delivery_areas: [], sections: DEFAULT_SECTIONS,
  content: fullContent(), ...savedBrand(), ...pageSettings() };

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
        const { shop_name, shop_tagline, shop_font, shop_theme, shop_color, content } = data.settings;
        try { localStorage.setItem('tss-brand', JSON.stringify({ shop_name, shop_tagline, shop_font, shop_theme, shop_color, content })); } catch {}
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
  const brand = { name: menu.settings.shop_name || 'The Sweet Sin', tagline: menu.settings.shop_tagline ?? '', logo: menu.settings.content.logo };
  const { content } = menu.settings;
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

  const add = useCallback((p, size) => {
    const key = lineKey(p.id, size);
    setBox((b) => ({ ...b, [key]: { ...b[key], id: p.id, size, qty: Math.min((b[key]?.qty || 0) + 1, 99) } }));
    setBump((n) => n + 1);
    setToast(`${p.name}${size ? ` (${size})` : ''} added to your box`);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);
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
      <Announcement announcement={content.announcement} />
      <Header count={count} bump={bump} onOpenBasket={openBasket} brand={brand} show={content.show} />
      <main id="main">
        <Hero content={content} />
        {content.show.band && <Band names={menu.products.map((p) => p.name)} />}
        <Menu products={menu.products} sections={menu.settings.sections} text={content.text} currency={menu.settings.currency} onAdd={add}
          loading={status === 'loading'} error={status === 'error'} onRetry={load} />
        {content.show.texture && <Texture content={content} />}
        {content.show.story && <Story content={content} />}
        {content.show.order && <OrderSection onOpenBasket={openBasket} content={content} />}
        {content.show.contact && <Contact settings={menu.settings} />}
      </main>
      <Footer brand={brand} content={content} />

      <Basket open={basketOpen} onClose={() => setBasketOpen(false)} lines={lines} settings={menu.settings}
        setQty={setQty} setMessage={setMessage} remove={remove} clear={clear} />

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">
        <span>{toast}</span>
        <button type="button" onClick={openBasket}>View box</button>
      </div>
    </>
  );
}

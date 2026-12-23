import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../styles/site.css';
import '../styles/checkout.css';
import { api } from '../api.js';
import { useReveal } from './effects.js';
import { Header, Hero, Band, Texture, Story, OrderSection, Contact, Footer } from './Sections.jsx';
import Menu from './Menu.jsx';
import Basket from './Basket.jsx';

const BOX_KEY = 'tss-box';
const DEFAULT_SETTINGS = { currency: 'Rs.', instagram: '', whatsapp: '', email: '', ordering_open: true, closed_message: '', delivery_note: '' };

function loadBox() {
  try { const b = JSON.parse(localStorage.getItem(BOX_KEY) || '{}'); return b && typeof b === 'object' ? b : {}; }
  catch { return {}; }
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
      .then((data) => { setMenu(data); setStatus('ready'); })
      .catch(() => setStatus('error'));
  }, []);
  useEffect(load, [load]);

  useReveal(status + menu.products.length);

  // Keep the box in step with the live menu: drop anything removed or sold out.
  const lines = useMemo(() => Object.entries(box)
    .map(([id, qty]) => ({ product: menu.products.find((p) => p.id === id), qty }))
    .filter((l) => l.product && l.product.available && l.qty > 0), [box, menu.products]);
  const count = lines.reduce((s, l) => s + l.qty, 0);

  useEffect(() => {
    if (status !== 'ready') return;
    const clean = Object.fromEntries(lines.map((l) => [l.product.id, l.qty]));
    try { localStorage.setItem(BOX_KEY, JSON.stringify(clean)); } catch { /* storage full or blocked */ }
  }, [lines, status]);

  const add = (p) => {
    setBox((b) => ({ ...b, [p.id]: Math.min((b[p.id] || 0) + 1, 99) }));
    setBump((n) => n + 1);
    setToast(`${p.name} added to your box`);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  };
  const setQty = (id, qty) => setBox((b) => {
    const next = { ...b };
    if (qty <= 0) delete next[id]; else next[id] = Math.min(qty, 99);
    return next;
  });
  const remove = (id) => setQty(id, 0);
  const clear = () => setBox({});
  const openBasket = () => { setToast(null); setBasketOpen(true); };

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Header count={count} bump={bump} onOpenBasket={openBasket} />
      <main id="main">
        <Hero />
        <Band names={menu.products.map((p) => p.name)} />
        <Menu products={menu.products} currency={menu.settings.currency} onAdd={add}
          loading={status === 'loading'} error={status === 'error'} onRetry={load} />
        <Texture />
        <Story />
        <OrderSection onOpenBasket={openBasket} />
        <Contact settings={menu.settings} />
      </main>
      <Footer />

      <Basket open={basketOpen} onClose={() => setBasketOpen(false)} lines={lines} settings={menu.settings}
        setQty={setQty} remove={remove} clear={clear} />

      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">
        <span>{toast}</span>
        <button type="button" onClick={openBasket}>View box</button>
      </div>
    </>
  );
}

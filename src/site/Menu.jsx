import { memo, useEffect, useRef, useState } from 'react';
import Rich from './Rich.jsx';
import Photo from './Photo.jsx';
import { formatPrice, imageProps } from '../api.js';
import { tiltHandlers } from './effects.js';

const PlusIcon = () => <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M7 2v10M2 7h10" /></svg>;
const CheckIcon = () => <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path className="tick" pathLength="1" d="M2.5 7.5l3 3 6-7" /></svg>;

function ProductCard({ p, index, currency, onAdd, wide }) {
  const [added, setAdded] = useState(false);
  const [size, setSize] = useState(p.options[0]?.label);
  const [touched, setTouched] = useState(false); // the price only animates after a size is picked
  const timer = useRef();
  const option = p.options.find((o) => o.label === size);
  const price = p.options.length ? option?.price : p.price;
  // Show "from" the cheapest size until one is picked differently.
  const priced = p.options.filter((o) => o.price != null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const add = () => {
    onAdd(p, p.options.length ? size : undefined);
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 1400);
  };

  const img = imageProps(p.image, 700, 875);
  const tag = !p.available ? 'Sold out' : p.tag;

  return (
    <article className="product reveal" style={{ transitionDelay: `${(index % 4) * 90}ms` }}>
      <Photo className="product-media" label={p.name} frameProps={tiltHandlers}
        {...img} loading="lazy" alt={p.image_alt || p.name} width="700" height="875"
        sizes={wide ? '(max-width:560px) 92vw, (max-width:1080px) 45vw, 400px' : '(max-width:560px) 92vw, (max-width:1080px) 45vw, 300px'}>
        {tag && <span className="product-tag">{tag}</span>}
      </Photo>
      <div className="product-body">
        <h3>{p.name}</h3>
        <p>{p.description}</p>
        {p.options.length > 0 && (
          <div className="sizes" role="radiogroup" aria-label={`Size of ${p.name}`}>
            {p.options.map((o) => (
              <button key={o.label} type="button" role="radio" aria-checked={size === o.label}
                className={`size ${size === o.label ? 'on' : ''}`} onClick={() => { setSize(o.label); setTouched(true); }}>{o.label}</button>
            ))}
          </div>
        )}
        <div className="product-foot">
          <span key={size} className={`price ${touched ? 'swap' : ''} ${price != null ? 'set' : ''}`}>
            {price != null ? formatPrice(price, currency)
              : p.options.length && priced.length ? 'Ask for this size' : 'Price coming soon'}
          </span>
          {p.available ? (
            <button className={`add-btn ${added ? 'added' : ''}`} type="button" onClick={add}>
              {added ? <CheckIcon /> : <PlusIcon />}{added ? 'Added' : 'Add'}<span className="sr-only"> {p.name}{size ? `, ${size},` : ''} to box</span>
            </button>
          ) : (
            <button className="add-btn" type="button" disabled aria-disabled="true">Sold out</button>
          )}
        </div>
      </div>
    </article>
  );
}

// memo: adding to the box or showing a message doesn't redraw the whole menu.
export default memo(Menu);

function Menu({ products, sections, text, currency, onAdd, loading, error, onRetry }) {
  const filled = sections.map((s) => ({ ...s, items: products.filter((p) => p.section === s.id) })).filter((s) => s.items.length);

  return (
    <section className="section" id="menu" aria-labelledby="menu-title">
      <div className="wrap">
        <div className="section-head">
          <div className="reveal">
            <span className="eyebrow">The menu</span>
            <h2 id="menu-title"><Rich text={text.menu_title} /></h2>
          </div>
          {text.menu_text && <p className="lede reveal"><Rich text={text.menu_text} /></p>}
        </div>

        {loading && <p className="menu-state is-loading">Warming up the oven…</p>}
        {error && (
          <div className="menu-state" role="alert">
            <p>We couldn't load the menu just now.</p>
            <button className="btn btn-ghost" type="button" onClick={onRetry}>Try again</button>
          </div>
        )}

        {filled.map((s) => {
          const three = s.items.length === 3; // three cards share one row instead of leaving a gap
          return (
            <div key={s.id} className="menu-block">
              {/* With a big heading, the section's name sits above it; without one, the name is the heading. */}
              <div className="menu-sub reveal">
                {s.title && <span className="eyebrow">{s.name}</span>}
                <h3 className="menu-sub-title"><Rich text={s.title || s.name} /></h3>
                {s.note && <p className="menu-sub-note"><Rich text={s.note} /></p>}
              </div>
              <div className={`menu-grid ${three ? 'menu-grid-3' : ''}`}>
                {s.items.map((p, i) => <ProductCard key={p.id} p={p} index={i} currency={currency} onAdd={onAdd} wide={three} />)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

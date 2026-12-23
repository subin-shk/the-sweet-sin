import NoticeAhead from './NoticeAhead.jsx';
import { useEffect, useRef, useState } from 'react';
import Photo from './Photo.jsx';
import { formatPrice, imageProps } from '../api.js';
import { tiltHandlers } from './effects.js';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const countWord = (n) => WORDS[n] ?? String(n);

const PlusIcon = () => <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M7 2v10M2 7h10" /></svg>;
const CheckIcon = () => <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" /></svg>;

function ProductCard({ p, index, currency, onAdd, wide }) {
  const [added, setAdded] = useState(false);
  const [size, setSize] = useState(p.options[0]?.label);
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
                className={`size ${size === o.label ? 'on' : ''}`} onClick={() => setSize(o.label)}>{o.label}</button>
            ))}
          </div>
        )}
        <div className="product-foot">
          <span className={`price ${price != null ? 'set' : ''}`}>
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

export default function Menu({ products, currency, noticeDays, onAdd, loading, error, onRetry }) {
  const cookies = products.filter((p) => p.section === 'cookies');
  const boxes = products.filter((p) => p.section === 'boxes');
  const cakes = products.filter((p) => p.section === 'cakes');

  return (
    <section className="section" id="menu" aria-labelledby="menu-title">
      <div className="wrap">
        <div className="section-head">
          <div className="reveal">
            <span className="eyebrow">The menu</span>
            <h2 id="menu-title">{cookies.length ? `${countWord(cookies.length)} ${cookies.length === 1 ? 'way' : 'ways'} to fall ` : 'Ways to fall '}<em>soft.</em></h2>
          </div>
          <p className="lede reveal">Each one is thick, tender and baked to that just-set middle. Pair them with something from our boxes, then build your order.</p>
        </div>
        <NoticeAhead days={noticeDays} className="reveal" />

        {loading && <p className="menu-state">Warming up the oven…</p>}
        {error && (
          <div className="menu-state" role="alert">
            <p>We couldn't load the menu just now.</p>
            <button className="btn btn-ghost" type="button" onClick={onRetry}>Try again</button>
          </div>
        )}

        {cookies.length > 0 && (
          <div className="menu-grid">
            {cookies.map((p, i) => <ProductCard key={p.id} p={p} index={i} currency={currency} onAdd={onAdd} />)}
          </div>
        )}

        {boxes.length > 0 && (
          <>
            <div className="menu-sub reveal">
              <span className="eyebrow">Boxes &amp; bento</span>
              <h3 className="menu-sub-title">Something to <em>share.</em></h3>
            </div>
            <div className={`menu-grid ${boxes.length === 3 ? 'menu-grid-3' : ''}`}>
              {boxes.map((p, i) => <ProductCard key={p.id} p={p} index={i} currency={currency} onAdd={onAdd} wide={boxes.length === 3} />)}
            </div>
          </>
        )}

        {cakes.length > 0 && (
          <>
            <div className="menu-sub reveal" id="cakes">
              <span className="eyebrow">Celebration cakes</span>
              <h3 className="menu-sub-title">Made for the <em>big days.</em></h3>
              <p className="menu-sub-note">Choose a size, and add a message for the top of the cake in your box.</p>
            </div>
            <div className={`menu-grid ${cakes.length === 3 ? 'menu-grid-3' : ''}`}>
              {cakes.map((p, i) => <ProductCard key={p.id} p={p} index={i} currency={currency} onAdd={onAdd} wide={cakes.length === 3} />)}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

import NoticeAhead from './NoticeAhead.jsx';
import Wordmark from '../Wordmark.jsx';
import { useEffect, useRef, useState } from 'react';
import Photo from './Photo.jsx';
import { imageProps } from '../api.js';
import { useActiveSection, useHeroDepth, useScrolled, useScrub } from './effects.js';

const NAV = [['home', 'Home'], ['menu', 'Menu'], ['story', 'Our Story'], ['contact', 'Contact']];

export const ArrowIcon = () => (
  <span className="btn-icon" aria-hidden="true">
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
  </span>
);

/* ---------------- Header ---------------- */
export function Header({ count, bump, onOpenBasket, brand }) {
  const scrolled = useScrolled();
  const active = useActiveSection(NAV.map(([id]) => id));
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width:900px)').matches);
  const linksRef = useRef(null), toggleRef = useRef(null), navRef = useRef(null);

  useEffect(() => {
    const mq = matchMedia('(max-width:900px)');
    const sync = () => { setMobile(mq.matches); if (!mq.matches) setOpen(false); };
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => linksRef.current?.querySelector('a')?.focus(), 60);
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); toggleRef.current?.focus(); } };
    const click = (e) => { if (!navRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', key); document.addEventListener('click', click);
    return () => { clearTimeout(t); document.removeEventListener('keydown', key); document.removeEventListener('click', click); };
  }, [open]);

  const openBasket = () => { setOpen(false); onOpenBasket(); };

  return (
    <header className={`site-header ${scrolled ? 'scrolled' : ''}`} id="top">
      <nav className="nav wrap" aria-label="Primary" ref={navRef}>
        <Wordmark as="a" href="#home" aria-label={`${brand.name}, home`} name={brand.name} tagline={brand.tagline} />

        <ul className={`nav-links ${open ? 'open' : ''}`} id="nav-links" ref={linksRef} onClick={(e) => e.target.closest('a') && setOpen(false)}>
          {NAV.map(([id, label]) => (
            <li key={id}><a href={`#${id}`} aria-current={active === id ? 'true' : undefined}>{label}</a></li>
          ))}
          <li className="mobile-order" hidden={!mobile}><a className="btn btn-primary" href="#menu">Order now</a></li>
        </ul>

        <div className="nav-actions">
          <a className="btn btn-primary nav-cta" href="#menu">Order now <ArrowIcon /></a>
          <button className="basket-btn" type="button" onClick={openBasket} aria-haspopup="dialog" aria-controls="basket">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="M4 8h16l-1.5 11.5a1.5 1.5 0 0 1-1.5 1.3H7a1.5 1.5 0 0 1-1.5-1.3z" /><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" /></svg>
            <span className="sr-only">Open your box, {count} item{count === 1 ? '' : 's'}</span>
            <span key={bump} className={`basket-count ${count > 0 ? 'show' : ''} ${bump ? 'bump' : ''}`} aria-hidden="true">{count}</span>
          </button>
          <button className="menu-toggle" type="button" ref={toggleRef} aria-expanded={open} aria-controls="nav-links"
            onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
            <span></span><b className="sr-only">Menu</b>
          </button>
        </div>
      </nav>
    </header>
  );
}

/* ---------------- Hero ---------------- */
const HERO = 'https://images.unsplash.com/photo-1634188023615-7e08901193b6?auto=format&fit=crop';
export function Hero() {
  const heroRef = useRef(null), imgRef = useRef(null), badgeRef = useRef(null);
  useHeroDepth(heroRef, imgRef, badgeRef);
  return (
    <section className="hero" id="home" aria-labelledby="hero-title" ref={heroRef}>
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <span className="eyebrow">Soft-baked cookies · Ordered online</span>
          <h1 id="hero-title">
            <span className="line"><span className="li">Baked soft.<Photo as="span" className="h1-pill"
              src="https://images.unsplash.com/photo-1584369372650-359b4003e743?auto=format&fit=crop&w=300&h=150&q=70" width="300" height="150" /></span></span>
            <span className="line"><span className="li">Loved <em>deeply.</em></span></span>
          </h1>
          <p className="lede">Thick, tender cookies with golden edges, soft centres and generous pools of chocolate — the kind you think about the next day.</p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#menu">Order now <ArrowIcon /></a>
            <a className="link-arrow" href="#story">Our story <span aria-hidden="true">→</span></a>
          </div>
          <p className="hero-note">Little moments, beautifully baked.</p>
        </div>

        <div className="hero-visual">
          <Photo as="figure" className="hero-arch" label="Soft-baked chocolate chip cookies" frameProps={{ style: { margin: 0 } }}
            imgRef={imgRef}
            src={`${HERO}&w=900&q=78`}
            srcSet={`${HERO}&w=560&q=75 560w, ${HERO}&w=900&q=78 900w, ${HERO}&w=1300&q=78 1300w`}
            sizes="(max-width:900px) 86vw, 470px" width="900" height="1190" fetchPriority="high"
            alt="Thick chocolate chip cookies with golden edges scattered on a cream surface" />

          <div className="hero-badge" aria-hidden="true" ref={badgeRef}>
            <svg className="ring" viewBox="0 0 200 200">
              <defs><path id="ring-path" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0" /></defs>
              <text><textPath href="#ring-path" textLength="500" lengthAdjust="spacing">SOFT IN THE MIDDLE ✦ GOLDEN AT THE EDGE ✦ LITTLE MOMENTS ✦&#160;</textPath></text>
            </svg>
            <Photo className="badge-photo" src="https://images.unsplash.com/photo-1519682214708-973477a2529a?auto=format&fit=crop&w=320&h=320&q=75" width="320" height="320" />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Flavour band ---------------- */
export function Band({ names }) {
  if (!names.length) return null;
  // Two identical runs so the marquee loops seamlessly at -50%.
  const run = (copy) => names.flatMap((n, i) => [
    <span key={`${copy}s${i}`}>{i % 2 ? <em>{n}</em> : n}</span>, <i key={`${copy}i${i}`} />,
  ]);
  return (
    <div className="band" aria-hidden="true">
      <div className="band-track">{run('a')}{run('b')}</div>
    </div>
  );
}

/* ---------------- Texture ---------------- */
const TEX = 'https://images.unsplash.com/photo-1761673912837-9f35cfe7f6e4?auto=format&fit=crop';
export function Texture() {
  const texRef = useRef(null);
  useScrub(texRef);
  return (
    <section className="section texture" id="texture" aria-labelledby="texture-title">
      <div className="wrap texture-grid">
        <Photo as="figure" ref={texRef} className="texture-main reveal" label="A soft cookie broken in half" frameProps={{ style: { margin: 0 } }}
          loading="lazy" src={`${TEX}&w=900&h=1125&q=76`}
          srcSet={`${TEX}&w=560&h=700&q=75 560w, ${TEX}&w=900&h=1125&q=76 900w, ${TEX}&w=1300&h=1625&q=76 1300w`}
          sizes="(max-width:900px) 92vw, 50vw" width="900" height="1125"
          alt="Two hands pulling a thick chocolate chip cookie apart to reveal its soft, tender centre" />
        <div className="texture-copy reveal">
          <span className="eyebrow" id="texture-title">The soft centre</span>
          <p className="pull">Golden at the edge,<br /><span>soft</span> all the way through.</p>
          <ul className="notes">
            <li><b>Edge</b><span>Gently crisp and caramelised, with a little snap.</span></li>
            <li><b>Centre</b><span>Thick, tender and just set — never dry, never cakey.</span></li>
            <li><b>Chocolate</b><span>Generous chunks that melt into soft pools.</span></li>
          </ul>
          <Photo as="figure" className="texture-inset" label="Melted chocolate close-up" frameProps={{ style: { marginTop: '2.6rem', marginBottom: 0 } }}
            loading="lazy" src="https://images.unsplash.com/photo-1584369372650-359b4003e743?auto=format&fit=crop&w=500&h=500&q=75"
            width="500" height="500" alt="Close-up of a soft-baked cookie with glossy melted chocolate on top" />
        </div>
      </div>
    </section>
  );
}

/* ---------------- Story ---------------- */
const STORY = 'https://images.unsplash.com/photo-1639678111962-88fffeb071cb?auto=format&fit=crop';
export function Story({ brand }) {
  return (
    <section className="section" id="story" aria-labelledby="story-title">
      <div className="wrap story-grid">
        <div className="story-copy reveal">
          <span className="eyebrow">Our story</span>
          <h2 id="story-title">A small bakery with a <em>soft spot.</em></h2>
          <p>{brand.name} is an online bakery that starts with texture — a tender middle, a golden edge, and chocolate that melts rather than snaps. Cookies first, and a few desserts we couldn't resist.</p>
          <p>We believe a good bake can turn an ordinary afternoon into a little occasion. Here you'll find the things we love most, ready to share with the people you love.</p>
        </div>
        <div className="story-media reveal">
          <Photo as="figure" className="story-big" label="Freshly baked cookies with flour" frameProps={{ style: { margin: '0 0 0 auto' } }}
            loading="lazy" src={`${STORY}&w=900&h=1035&q=76`}
            srcSet={`${STORY}&w=560&h=644&q=75 560w, ${STORY}&w=900&h=1035&q=76 900w`}
            sizes="(max-width:900px) 76vw, 40vw" width="900" height="1035"
            alt="Freshly baked chocolate chunk cookies beside a wooden spoon of flour on a light surface" />
          <Photo as="figure" className="story-small" label="Cookie dough on a baking tray" frameProps={{ style: { margin: 0 } }}
            loading="lazy" src="https://images.unsplash.com/photo-1506184341422-6cc152ae474b?auto=format&fit=crop&w=500&h=667&q=75"
            width="500" height="667" alt="Scoops of chocolate chip cookie dough lined up on a tray, ready for the oven" />
        </div>
      </div>
    </section>
  );
}

/* ---------------- How to order ---------------- */
export function OrderSection({ onOpenBasket, noticeDays }) {
  return (
    <section className="section order" id="order" aria-labelledby="order-title">
      <div className="wrap order-grid">
        <Photo as="figure" className="order-media reveal" label="A box of assorted cookies" frameProps={{ style: { margin: 0 } }}
          loading="lazy" src="https://images.unsplash.com/photo-1622467827417-bbe2237067a9?auto=format&fit=crop&w=800&h=800&q=75"
          width="800" height="800" alt="An open kraft box filled with assorted soft cookies" />
        <div className="order-copy reveal">
          <span className="eyebrow">How to order</span>
          <h2 id="order-title">Build a box, <em>we'll do the rest.</em></h2>
          <p className="lede">Order here in a minute. There's nothing to pay online. We call to confirm, and you pay when you collect or when it arrives.</p>
          <ol className="steps">
            <li>Choose your favourites from the menu.</li>
            <li>Pick pickup or delivery and a date.</li>
            <li>We call to confirm. Pay on pickup or delivery.</li>
          </ol>
          <NoticeAhead days={noticeDays} />
          <div className="order-actions">
            <a className="btn btn-primary" href="#menu">Choose treats <ArrowIcon /></a>
            <button className="btn btn-ghost" type="button" onClick={onOpenBasket} aria-haspopup="dialog" aria-controls="basket">View your box</button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Contact ---------------- */
export function contactLinks(s) {
  return {
    instagram: s.instagram && { href: `https://instagram.com/${s.instagram}`, text: '@' + s.instagram },
    whatsapp: s.whatsapp && { href: `https://wa.me/${s.whatsapp}`, text: '+' + s.whatsapp },
    email: s.email && { href: `mailto:${s.email}`, text: s.email },
  };
}

export function Contact({ settings }) {
  const links = contactLinks(settings);
  const row = (key, label) => {
    const c = links[key];
    return (
      <li key={key}><span className="label">{label}</span>
        {c ? <a href={c.href} {...(c.href.startsWith('http') ? { target: '_blank', rel: 'noopener' } : {})}>{c.text}</a>
           : <span className="pending">Coming soon</span>}
      </li>
    );
  };
  return (
    <section className="section" id="contact" aria-labelledby="contact-title">
      <div className="wrap contact-grid">
        <div className="contact-head reveal">
          <span className="eyebrow">Say hello</span>
          <h2 id="contact-title">Questions, gifts or a <em>special</em> order?</h2>
          <p className="lede">Send a message and we'll get back to you.</p>
        </div>
        <ul className="contact-list reveal">
          {row('instagram', 'Instagram')}{row('whatsapp', 'WhatsApp')}{row('email', 'Email')}
        </ul>
      </div>
    </section>
  );
}

/* ---------------- Footer ---------------- */
// The header is sticky, so "#top" is always "in view" and the browser won't scroll to it.
// Scroll the window instead, then move focus to the page start for keyboard users.
function backToTop(e) {
  e.preventDefault();
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
  history.replaceState(null, '', location.pathname + location.search);
  document.querySelector('.wordmark')?.focus({ preventScroll: true });
}

export function Footer({ brand }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-top">
          <Wordmark as="p" className="footer-word" small="small" name={brand.name} tagline={brand.tagline} />
          <p className="footer-tag">Little moments, beautifully baked.</p>
        </div>
        <ul className="footer-links">
          <li><a href="#menu">Menu</a></li>
          <li><a href="#story">Our Story</a></li>
          <li><a href="#order">How to order</a></li>
          <li><a href="#contact">Contact</a></li>
          <li><a href="#top" onClick={backToTop}>Back to top ↑</a></li>
        </ul>
        <div className="footer-meta">
          <span>© {new Date().getFullYear()} {brand.name}</span>
          <span>Baked to order</span>
        </div>
      </div>
    </footer>
  );
}

export { imageProps };

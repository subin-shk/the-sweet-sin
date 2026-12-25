import Wordmark from '../Wordmark.jsx';
import { useEffect, useRef, useState } from 'react';
import Photo from './Photo.jsx';
import Rich from './Rich.jsx';
import { HERO_SIZES, photoProps } from '../content.js';
import { useActiveSection, useHeroDepth, usePauseOffscreen, useScrolled, useScrub } from './effects.js';

const NAV = [['home', 'Home'], ['menu', 'Menu'], ['story', 'Our Story'], ['contact', 'Contact']];
// Links only to parts the owner shows.
const navFor = (show) => NAV.filter(([id]) => show[id] !== false);

export const ArrowIcon = () => (
  <span className="btn-icon" aria-hidden="true">
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
  </span>
);

/* ---------------- Header ---------------- */
export function Announcement({ announcement: a }) {
  return a.on && a.text ? <p className="announce" role="note">{a.text}</p> : null;
}

export function Header({ count, bump, onOpenBasket, brand, show }) {
  const nav = navFor(show);
  const scrolled = useScrolled();
  const active = useActiveSection(nav.map(([id]) => id));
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
        <Wordmark as="a" href="#home" aria-label={`${brand.name}, home`} name={brand.name} tagline={brand.tagline} logo={brand.logo} />

        <ul className={`nav-links ${open ? 'open' : ''}`} id="nav-links" ref={linksRef} onClick={(e) => e.target.closest('a') && setOpen(false)}>
          {nav.map(([id, label]) => (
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
/** The badge's words, repeated if short, so they always fill the circle. */
function ringText(words) {
  const once = words.split(',').map((w) => w.trim()).filter(Boolean).map((w) => `${w.toUpperCase()} ✦ `).join('');
  return once.repeat(Math.max(1, Math.round(58 / Math.max(once.length, 1))));
}

export function Hero({ content }) {
  const { text: t, show } = content;
  const plain = (s) => s.replace(/\*/g, '').length;
  const long = Math.max(plain(t.hero_line1), plain(t.hero_line2)) > 15; // longer headlines get smaller and may wrap
  const heroRef = useRef(null), imgRef = useRef(null), badgeRef = useRef(null);
  useHeroDepth(heroRef, imgRef, badgeRef);
  usePauseOffscreen(heroRef);
  // Phones don't show the big photo and badge; "lazy" stops them downloading it anyway.
  const [loading] = useState(() => (matchMedia('(max-width:560px)').matches ? 'lazy' : undefined));
  return (
    <section className="hero" id="home" aria-labelledby="hero-title" ref={heroRef}>
      <div className="wrap hero-grid">
        <div className="hero-copy">
          {t.hero_eyebrow && <span className="eyebrow">{t.hero_eyebrow}</span>}
          <h1 id="hero-title" className={long ? 'long' : undefined}>
            <span className="line"><span className="li"><Rich text={t.hero_line1} /><Photo as="span" className="h1-pill"
              {...photoProps(content, 'hero_pill')} /></span></span>
            {t.hero_line2 && <span className="line"><span className="li"><Rich text={t.hero_line2} /></span></span>}
          </h1>
          <p className="lede"><Rich text={t.hero_text} /></p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#menu">Order now <ArrowIcon /></a>
            {show.story && <a className="link-arrow" href="#story">Our story <span aria-hidden="true">→</span></a>}
          </div>
          {t.slogan && <p className="hero-note">{t.slogan}</p>}
        </div>

        <div className="hero-visual">
          <Photo as="figure" className="hero-arch" label="Freshly baked treats" frameProps={{ style: { margin: 0 } }}
            imgRef={imgRef} {...photoProps(content, 'hero')} sizes={HERO_SIZES} loading={loading} fetchPriority="high" />

          {show.badge && <div className="hero-badge" aria-hidden="true" ref={badgeRef}>
            <svg className="ring" viewBox="0 0 200 200">
              <defs><path id="ring-path" d="M100,100 m-80,0 a80,80 0 1,1 160,0 a80,80 0 1,1 -160,0" /></defs>
              <text><textPath href="#ring-path" textLength="500" lengthAdjust="spacing">{ringText(t.badge)}&#160;</textPath></text>
            </svg>
            <Photo className="badge-photo" loading={loading} {...photoProps(content, 'badge')} />
          </div>}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Flavour band ---------------- */
export function Band({ names }) {
  const ref = useRef(null);
  usePauseOffscreen(ref, names.length > 0);
  if (!names.length) return null;
  // Two identical runs so the marquee loops seamlessly at -50%.
  const run = (copy) => names.flatMap((n, i) => [
    <span key={`${copy}s${i}`}>{i % 2 ? <em>{n}</em> : n}</span>, <i key={`${copy}i${i}`} />,
  ]);
  return (
    <div className="band" aria-hidden="true" ref={ref}>
      <div className="band-track">{run('a')}{run('b')}</div>
    </div>
  );
}

/* ---------------- Texture ---------------- */
export function Texture({ content }) {
  const t = content.text;
  const texRef = useRef(null);
  useScrub(texRef);
  return (
    <section className="section texture" id="texture" aria-labelledby="texture-title">
      <div className="wrap texture-grid">
        <Photo as="figure" ref={texRef} className="texture-main reveal" label="A soft cookie broken in half" frameProps={{ style: { margin: 0 } }}
          loading="lazy" {...photoProps(content, 'texture')} sizes="(max-width:900px) 92vw, 50vw" />
        <div className="texture-copy reveal">
          <span className="eyebrow" id="texture-title">{t.soft_eyebrow}</span>
          <p className="pull"><Rich text={t.soft_quote} /></p>
          <ul className="notes">
            {[1, 2, 3].map((n) => <li key={n}><b>{t[`soft_${n}_title`]}</b><span>{t[`soft_${n}_text`]}</span></li>)}
          </ul>
          <Photo as="figure" className="texture-inset" label="Melted chocolate close-up" frameProps={{ style: { marginTop: '2.6rem', marginBottom: 0 } }}
            loading="lazy" {...photoProps(content, 'texture_small')} />
        </div>
      </div>
    </section>
  );
}

/* ---------------- Story ---------------- */
export function Story({ content }) {
  const t = content.text;
  return (
    <section className="section" id="story" aria-labelledby="story-title">
      <div className="wrap story-grid">
        <div className="story-copy reveal">
          <span className="eyebrow">Our story</span>
          <h2 id="story-title"><Rich text={t.story_title} /></h2>
          {t.story_text.split(/\n\s*\n/).map((para, i) => <p key={i}><Rich text={para} /></p>)}
        </div>
        <div className="story-media reveal">
          <Photo as="figure" className="story-big" label="Freshly baked cookies with flour" frameProps={{ style: { margin: '0 0 0 auto' } }}
            loading="lazy" {...photoProps(content, 'story')} sizes="(max-width:900px) 76vw, 40vw" />
          <Photo as="figure" className="story-small" label="Cookie dough on a baking tray" frameProps={{ style: { margin: 0 } }}
            loading="lazy" {...photoProps(content, 'story_small')} />
        </div>
      </div>
    </section>
  );
}

/* ---------------- How to order ---------------- */
export function OrderSection({ onOpenBasket, content }) {
  const t = content.text;
  return (
    <section className="section order" id="order" aria-labelledby="order-title">
      <div className="wrap order-grid">
        <Photo as="figure" className="order-media reveal" label="A box of assorted cookies" frameProps={{ style: { margin: 0 } }}
          loading="lazy" {...photoProps(content, 'order')} />
        <div className="order-copy reveal">
          <span className="eyebrow">How to order</span>
          <h2 id="order-title"><Rich text={t.order_title} /></h2>
          <p className="lede"><Rich text={t.order_text} /></p>
          <ol className="steps">
            {[1, 2, 3].map((n) => <li key={n}>{t[`order_step${n}`]}</li>)}
          </ol>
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
  const t = settings.content.text;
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
          <h2 id="contact-title"><Rich text={t.contact_title} /></h2>
          {t.contact_text && <p className="lede"><Rich text={t.contact_text} /></p>}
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

export function Footer({ brand, content }) {
  const { text: t, show } = content;
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-top">
          <Wordmark as="p" className="footer-word" small="small" name={brand.name} tagline={brand.tagline} logo={brand.logo} />
          {t.slogan && <p className="footer-tag">{t.slogan}</p>}
        </div>
        <ul className="footer-links">
          <li><a href="#menu">Menu</a></li>
          {show.story && <li><a href="#story">Our Story</a></li>}
          {show.order && <li><a href="#order">How to order</a></li>}
          {show.contact && <li><a href="#contact">Contact</a></li>}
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

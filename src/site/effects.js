import { useEffect, useState } from 'react';

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Fade/slide `.reveal` elements in as they scroll into view. Re-runs when `key` changes (e.g. menu loaded). */
export function useReveal(key) {
  useEffect(() => {
    const els = [...document.querySelectorAll('.reveal:not(.in)')];
    if (!('IntersectionObserver' in window) || reduceMotion()) { els.forEach((r) => r.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    els.forEach((r) => io.observe(r));
    return () => io.disconnect();
  }, [key]);
}

/** Header border once the page scrolls. */
export function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 8);
    on(); addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  return scrolled;
}

/** Which section is in the middle of the viewport, for the nav underline. */
export function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const so = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) setActive(en.target.id);
    }), { rootMargin: '-45% 0px -50% 0px' });
    ids.forEach((id) => { const s = document.getElementById(id); if (s) so.observe(s); });
    return () => so.disconnect();
  }, [ids.join()]);
  return active;
}

/** Pauses endless animations (spinning badge, moving names) while they're off screen, to save battery. */
export function usePauseOffscreen(ref, ready = true) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([en]) => el.toggleAttribute('data-offscreen', !en.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [ready]);
}

/** Hero photo and badge drift apart with the pointer and on scroll. */
export function useHeroDepth(heroRef, imgRef, badgeRef) {
  useEffect(() => {
    const hero = heroRef.current, img = imgRef.current, badge = badgeRef.current;
    if (!hero || !img || reduceMotion()) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = null;
    const tick = () => {
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      const s = Math.min(scrollY, innerHeight);
      img.style.translate = `${(-cx * 8).toFixed(1)}px ${(-cy * 8 + s * 0.06).toFixed(1)}px`;
      if (badge) badge.style.translate = `${(cx * 10).toFixed(1)}px ${(cy * 10 - s * 0.12).toFixed(1)}px`;
      raf = (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) ? requestAnimationFrame(tick) : null;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
    const move = (e) => {
      const r = hero.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      kick();
    };
    const leave = () => { tx = 0; ty = 0; kick(); };
    const scroll = () => { if (scrollY < innerHeight * 1.2) kick(); };
    if (finePointer()) { hero.addEventListener('pointermove', move); hero.addEventListener('pointerleave', leave); }
    addEventListener('scroll', scroll, { passive: true });
    return () => {
      hero.removeEventListener('pointermove', move); hero.removeEventListener('pointerleave', leave);
      removeEventListener('scroll', scroll); if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}

/** The texture close-up widens as it scrolls into view. */
export function useScrub(ref) {
  useEffect(() => {
    const tex = ref.current;
    if (!tex || reduceMotion()) return;
    tex.classList.add('scrub');
    let raf = null;
    const update = () => {
      raf = null;
      const r = tex.getBoundingClientRect();
      const p = Math.min(Math.max((innerHeight - r.top) / (innerHeight * 0.9), 0), 1);
      const e = 1 - Math.pow(1 - p, 3);
      tex.style.setProperty('--ci', (9 * (1 - e)).toFixed(2) + '%');
      tex.style.setProperty('--cs', (1.18 - 0.18 * e).toFixed(3));
    };
    const scroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    addEventListener('scroll', scroll, { passive: true }); addEventListener('resize', update); update();
    return () => { removeEventListener('scroll', scroll); removeEventListener('resize', update); };
  }, []);
}

/** Subtle 3D tilt on product photos (desktop pointers only). */
export const tiltHandlers = {
  onPointerMove(e) {
    if (!finePointer() || reduceMotion()) return;
    const m = e.currentTarget, r = m.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    m.style.transform = `perspective(900px) rotateY(${x * 5}deg) rotateX(${-y * 5}deg)`;
  },
  onPointerLeave(e) { e.currentTarget.style.transform = ''; },
};

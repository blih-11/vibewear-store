import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HERO_SLIDES, HERO_TEXT, HERO_SETTINGS } from '../data/hero';

// Home page hero: full-width photos that crossfade on their own, each with a small label,
// a headline and an outlined SHOP NOW button. On phones you can also swipe.
// All wording, photos and timing live in src/data/hero.js.
export default function HeroImageSlider() {
  const slides = HERO_SLIDES;
  const [current, setCurrent] = useState(0);
  const timerRef = useRef(null);
  const touchX = useRef(null);
  const sectionRef = useRef(null);

  // The pinned hero stays behind the page. Hide it once the page has fully covered it, so it can't
  // show through if the phone is slow to paint the content on top (seen on iPhone Safari).
  useEffect(() => {
    if (!HERO_SETTINGS.pinned) return;
    const update = () => {
      const el = sectionRef.current;
      if (el) el.style.visibility = window.scrollY >= el.offsetHeight ? 'hidden' : '';
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, []);

  const startAutoplay = useCallback(() => {
    clearInterval(timerRef.current);
    if (slides.length <= 1) return;
    timerRef.current = setInterval(() => setCurrent(c => (c + 1) % slides.length), HERO_SETTINGS.autoplayMs);
  }, [slides.length]);

  useEffect(() => {
    startAutoplay();
    return () => clearInterval(timerRef.current);
  }, [startAutoplay]);

  const go = (dir) => {
    setCurrent(c => (c + dir + slides.length) % slides.length);
    startAutoplay();
  };
  const onTouchStart = (e) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touchX.current == null || slides.length <= 1) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
  };

  return (
    <section ref={sectionRef} className={`hs${HERO_SETTINGS.pinned ? ' hs--pinned' : ''}`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {slides.map((s, i) => (
        <picture key={i} className={`hs__slide${i === current ? ' is-on' : ''}`} aria-hidden={i !== current}>
          <source media="(min-width: 768px)" srcSet={s.image} />
          <img
            src={s.mobileImage || s.image} alt=""
            style={{ '--pos': s.position || 'center top', '--pos-d': s.positionDesktop || s.position || 'center top' }}
            loading={i === 0 ? 'eager' : 'lazy'}
          />
        </picture>
      ))}
      <div className="hs__shade" />

      <div className="hs__text">
        {slides.map((s, i) => {
          const t = { ...HERO_TEXT, ...s };
          const active = i === current;
          return (
            <div key={i} className={`hs__block${active ? ' is-on' : ''}`} aria-hidden={!active}>
              <p className="hs__label">{t.label}</p>
              {active ? <h1 className="hs__title">{t.title}</h1> : <p className="hs__title">{t.title}</p>}
              <Link to={t.href} className="hs__cta" tabIndex={active ? 0 : -1}>{t.cta}</Link>
            </div>
          );
        })}
      </div>

      <style>{`
        .hs { position: relative; width: 100%; height: 100vh; height: 100svh; min-height: 520px; overflow: hidden; background: #0b0b0b;
          font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #fff; }
        .hs__slide { position: absolute; inset: 0; opacity: 0; transition: opacity 0.9s ease; }
        .hs__slide.is-on { opacity: 1; }
        .hs__slide img { width: 100%; height: 100%; object-fit: cover; object-position: var(--pos); display: block; }
        .hs__shade { position: absolute; inset: 0; pointer-events: none;
          background: linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 48%, rgba(0,0,0,0.55) 72%, rgba(0,0,0,0.7) 100%); }

        .hs__text { position: absolute; left: 0; right: 0; bottom: clamp(36px, 8%, 84px); z-index: 3; pointer-events: none; }
        .hs__block { position: absolute; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; text-align: center;
          padding: 0 1rem; opacity: 0; transition: opacity 0.9s ease; }
        .hs__block.is-on { opacity: 1; }
        .hs__label { margin: 0 0 14px; font-size: 10px; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase; }
        .hs__title { margin: 0; max-width: 92vw; font-size: clamp(28px, 3.5vw, 56px); line-height: 1.05; font-weight: 500; letter-spacing: -0.045em; text-wrap: balance; }
        .hs__cta { pointer-events: auto; margin-top: 22px; display: inline-block; padding: 14px 34px; border: 1px solid rgba(255,255,255,0.75);
          color: #fff; text-decoration: none; font-size: 12px; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase;
          transition: background 0.25s, color 0.25s; }
        .hs__cta:hover, .hs__cta:focus-visible { background: #fff; color: #000; outline: none; }


        /* Pinned: the hero stays put while the page scrolls up over it.
           - 'isolation' keeps the hero's own layers below the content that slides over it.
           - Everything after the hero gets 'position: relative' so it paints above, and a white
             background so the photo can't show through. :where() makes that rule weak, so a
             section's own background colour still wins. */
        .hs--pinned { position: sticky; top: 0; isolation: isolate; }
        :where(.hs--pinned ~ *) { position: relative; background-color: #fff; }

        @media (min-width: 768px) {
          .hs__slide img { object-position: var(--pos-d); }
          .hs__label { font-size: 11px; margin-bottom: 18px; }
          .hs__cta { margin-top: 28px; padding: 15px 40px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .hs__slide, .hs__block { transition: none; }
        }
      `}</style>
    </section>
  );
}
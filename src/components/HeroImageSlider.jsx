import { useCallback, useEffect, useRef, useState } from 'react';
import { HERO_SLIDES, HERO_SETTINGS } from '../data/hero';

// Home page hero: a sliding row of photos on white, with no text or buttons on top.
// Phones show one photo at a time, big screens show three. It moves on its own; phones can swipe.
// Photos and timing live in src/data/hero.js.
const COPIES = 3; // the first photos are repeated at the end so the loop has no visible jump

export default function HeroImageSlider() {
  const slides = HERO_SLIDES;
  const count = slides.length;
  const [current, setCurrent] = useState(0);
  const [animate, setAnimate] = useState(true);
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

  const go = useCallback((dir) => {
    if (count <= 1) return;
    setCurrent(c => {
      if (dir > 0) { setAnimate(true); return c >= count ? 1 : c + 1; }
      if (c > 0) { setAnimate(true); return c - 1; }
      // Going back from the first photo: jump to its copy at the end, then slide back
      setAnimate(false);
      requestAnimationFrame(() => requestAnimationFrame(() => { setAnimate(true); setCurrent(count - 1); }));
      return count;
    });
  }, [count]);

  const startAutoplay = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => { if (!document.hidden) go(1); }, HERO_SETTINGS.autoplayMs);
  }, [go]);

  useEffect(() => {
    startAutoplay();
    return () => clearInterval(timerRef.current);
  }, [startAutoplay]);

  // Reached the copy of the first photo: swap to the real one without moving
  const onSlid = (e) => {
    if (e.target === e.currentTarget && current >= count) { setAnimate(false); setCurrent(0); }
  };

  const onTouchStart = (e) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 50) { go(dx < 0 ? 1 : -1); startAutoplay(); }
  };

  return (
    <section ref={sectionRef} className={`hs${HERO_SETTINGS.pinned ? ' hs--pinned' : ''}`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* For search engines and screen readers only */}
      <h1 className="hs__sr">Vibewear: new looks</h1>

      <div
        className={`hs__track${animate ? '' : ' is-still'}`}
        style={{ '--i': current }}
        onTransitionEnd={onSlid}
      >
        {[...slides, ...slides.slice(0, COPIES)].map((s, i) => (
          <div key={i} className="hs__slide" aria-hidden={i >= count}>
            <img src={s.image} alt="" draggable="false" loading={i < COPIES ? 'eager' : 'lazy'} />
          </div>
        ))}
      </div>
      {/* Darkens the top so the white logo and menu icons stand out */}
      <div className="hs__shade" />

      <style>{`
        .hs { position: relative; width: 100%; height: 100vh; height: 100svh; min-height: 520px; overflow: hidden; background: #fff; touch-action: pan-y; }
        .hs__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
        .hs__track { --step: 100%; display: flex; height: 100%; box-sizing: border-box; padding: 76px 0 12px;
          transform: translateX(calc(var(--i) * -1 * var(--step))); transition: transform 0.8s cubic-bezier(0.65, 0, 0.35, 1); }
        .hs__track.is-still { transition: none; }
        .hs__slide { flex: 0 0 var(--step); min-width: 0; height: 100%; }
        .hs__slide img { width: 100%; height: 100%; object-fit: contain; object-position: center bottom; display: block; user-select: none; }
        .hs__shade { position: absolute; top: 0; left: 0; right: 0; height: 180px; pointer-events: none;
          background: linear-gradient(to bottom, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.5) 36%, rgba(0,0,0,0.16) 68%, rgba(0,0,0,0) 100%); }

        /* Pinned: the hero stays put while the page scrolls up over it.
           - 'isolation' keeps the hero's own layers below the content that slides over it.
           - Everything after the hero gets 'position: relative' so it paints above, and a white
             background so the photo can't show through. :where() makes that rule weak, so a
             section's own background colour still wins. */
        .hs--pinned { position: sticky; top: 0; isolation: isolate; }
        :where(.hs--pinned ~ *) { position: relative; background-color: #fff; }

        @media (min-width: 768px) {
          .hs__track { --step: 33.3333%; padding-top: 96px; }
          .hs__shade { height: 200px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .hs__track { transition: none; }
        }
      `}</style>
    </section>
  );
}

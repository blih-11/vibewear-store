import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import HeroImageSlider from './HeroImageSlider';
import { HERO_SETTINGS } from '../data/hero';
import { useCurrency } from '../context/CurrencyContext';
import { optimizeImage } from '../lib/optimizeImage';
import { GarmentController } from '../lib/rack/controller';
import { rackPositions, slideStep } from '../lib/rack/rack-layout';
import { mobileRailPositions, mobileSwipeDestination } from '../lib/rack/mobile-rail';
import { cutout } from '../lib/rack/cutout';
import { setLightHero } from '../lib/heroTone';

// Home page hero: a clothing rack.
//   Desktop: garments hang on a rail, turned side-on. Hover one and it turns to face you while its neighbours slide
//            apart; click to open the product.
//   Phones:  swipe along the rail, tap the garment in focus to open it.
// Which products hang here: new arrivals first, then top products, then the rest (see Home.jsx). Only photos on a plain
// or transparent background work; others are skipped. If fewer than 2 products qualify, the normal photo hero shows.
// The turn/spacing/swipe code in lib/rack/ is adapted from "interactive-garment-starter" (MIT, Amir Mušić).

const TITLE = 'Specially Curated';
const EYEBROW_R = 'Vibewear / Accra';
const MAX_ITEMS = 7;
const REST_ANGLE = -72; // degrees: how far a hanging garment is turned away from you
const TIMING = { intentMs: 80, turnMs: 420, returnMs: 320, endpointWindow: 0.3 };
const WIRE = 34;        // px of wire between the rail and the hanger
const HOOK = 40;        // px height of the hanger drawing (leather tab + wooden hook)
const RAIL_TOP = 22;    // px from the top of the rack to the rail

export default function GarmentRackHero({ products = [], loading = false }) {
  const { formatPrice } = useCurrency();
  const [items, setItems] = useState([]);          // [{ product, src, w, h }]
  const [phase, setPhase] = useState('loading');   // loading | ready | fallback
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState(null);          // index of the garment open in the quick view, or null
  const rackRef = useRef(null);
  const refs = useRef([]);                         // per item: { el, card, img }
  const api = useRef({ browse: () => {} });

  // the navbar needs dark text while this cream hero is showing
  useEffect(() => { setLightHero(phase !== 'fallback'); return () => setLightHero(false); }, [phase]);

  // 1) cut the garments out of their photos
  const key = products.map((p) => p._id).join(',');
  useEffect(() => {
    if (loading) return undefined;
    let cancelled = false;
    const made = [];
    (async () => {
      const candidates = products.filter((p) => p.image).slice(0, 14);
      const results = await Promise.all(candidates.map((p) => cutout(optimizeImage(p.images?.[0] || p.image, { width: 700 }))));
      const ok = [];
      results.forEach((r, i) => { if (r) { made.push(r.src); if (ok.length < MAX_ITEMS) ok.push({ product: candidates[i], ...r }); } });
      if (cancelled) return;
      if (ok.length < 2) { setPhase('fallback'); return; }
      refs.current = [];
      setItems(ok); setSelected(0); setPhase('ready');
    })();
    return () => { cancelled = true; made.forEach((u) => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loading]);

  // 2) the rack itself (imperative: it animates every frame, so it stays out of React state)
  useEffect(() => {
    if (phase !== 'ready') return undefined;
    const rack = rackRef.current;
    const mobileMQ = window.matchMedia('(max-width: 700px)');
    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const nodes = refs.current;
    const states = items.map((it) => ({
      pos: 0, vel: 0, displayW: 300,
      ctrl: new GarmentController({ frameCount: 100, durationMs: TIMING.turnMs, returnDurationMs: TIMING.returnMs, endpointWindow: TIMING.endpointWindow }),
    }));
    let active = -1, sel = 0, pending = -1, intentTimer, raf = 0, last = 0, drag = null, railOffset = 0, railVel = 0, suppressUntil = 0, disposed = false;

    const setSel = (i) => { sel = i; setSelected(i); };
    const targets = () => {
      const width = rack.clientWidth;
      if (mobileMQ.matches) {
        return mobileRailPositions({ width, items: states.map((s) => ({ half: s.displayW * (0.08 + 0.35 * s.ctrl.position) })), focus: sel, offset: railOffset, gap: 12 });
      }
      return rackPositions({ count: states.length, width, garmentWidth: states[0]?.displayW || 320, active, minimumSpread: 35 });
    };
    const paintCards = () => states.forEach((s, i) => {
      nodes[i].card.style.transform = `rotateY(${REST_ANGLE * (1 - s.ctrl.position)}deg)`;
      nodes[i].el.style.zIndex = String(10 + Math.round(s.ctrl.position * 10));
    });
    const tick = (time) => {
      const dt = last ? Math.min(50, time - last) : 0; last = time;
      let moving = false;
      if (mobileMQ.matches && !drag) {
        const nx = slideStep(railOffset, railVel, 0, dt, 23); railOffset = nx.position; railVel = nx.velocity;
        moving ||= Math.abs(railOffset) > 0.03 || Math.abs(railVel) > 0.2;
        if (!moving && active !== sel) intend(sel);
      }
      for (const s of states) moving = s.ctrl.step(dt) || moving;
      const positions = targets();
      states.forEach((s, i) => {
        const nx = reducedMQ.matches ? { position: positions[i], velocity: 0 } : slideStep(s.pos, s.vel, positions[i], dt, active < 0 ? 22 : 20);
        s.pos = nx.position; s.vel = nx.velocity;
        nodes[i].el.style.transform = `translate3d(${s.pos - s.displayW / 2}px,0,0)`;
        moving ||= Math.abs(s.pos - positions[i]) > 0.03 || Math.abs(s.vel) > 0.2;
      });
      paintCards();
      if (moving) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
    };
    const wake = () => { if (!raf && !document.hidden && !disposed) raf = requestAnimationFrame(tick); };
    const activate = (index) => {
      active = index;
      states.forEach((s, i) => s.ctrl.setTarget(i === index ? 1 : 0, { immediate: reducedMQ.matches }));
      if (index >= 0) setSel(index);
      wake();
    };
    const cancelIntent = () => { clearTimeout(intentTimer); intentTimer = undefined; pending = -1; };
    function intend(index) {
      if (pending === index || active === index) return;
      cancelIntent(); pending = index;
      if (index < 0) { activate(-1); return; }
      intentTimer = setTimeout(() => { pending = -1; activate(index); }, TIMING.intentMs);
    }
    const browse = (index) => {
      index = Math.max(0, Math.min(states.length - 1, index)); cancelIntent();
      if (mobileMQ.matches) {
        const p = targets(); railOffset = p[index] - rack.clientWidth / 2; railVel = 0; setSel(index); activate(-1);
        if (reducedMQ.matches) railOffset = 0; wake();
      } else activate(index);
    };
    api.current.browse = browse;

    const layout = () => {
      const W = mobileMQ.matches ? Math.min(250, rack.clientWidth * 0.68) : Math.min(380, Math.max(240, rack.clientWidth * 0.25));
      const gh = Math.max(180, rack.clientHeight - RAIL_TOP - WIRE - HOOK - 44);
      states.forEach((s, i) => {
        s.displayW = W;
        const it = items[i], k = Math.min(W / it.w, gh / it.h);
        nodes[i].el.style.width = W + 'px';
        nodes[i].img.style.width = it.w * k + 'px';
        nodes[i].img.style.height = it.h * k + 'px';
        nodes[i].hanger.style.width = Math.max(70, it.w * k * 0.5) + 'px';
      });
      cancelIntent(); drag = null; railOffset = 0; railVel = 0;
      const pos = targets(); states.forEach((s, i) => { s.pos = pos[i]; s.vel = 0; });
      activate(mobileMQ.matches ? sel : -1);
      paintCards(); wake();
    };
    const hitAt = (x) => {
      let nearest = -1, best = Infinity;
      states.forEach((s, i) => { const d = Math.abs(x - s.pos), half = i === active ? s.displayW * 0.43 : 34; if (d <= half && d < best) { nearest = i; best = d; } });
      return nearest;
    };

    const onMove = (e) => {
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
        if (!drag.horizontal && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.2) { drag.horizontal = true; rack.setPointerCapture(e.pointerId); cancelIntent(); activate(-1); }
        if (!drag.horizontal) return;
        const now = performance.now(); drag.velocity = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastTime); drag.lastX = e.clientX; drag.lastTime = now;
        railOffset = dx; railVel = 0; wake(); return;
      }
      if (!mobileMQ.matches && e.pointerType !== 'touch') intend(hitAt(e.clientX - rack.getBoundingClientRect().left));
    };
    const onLeave = () => { if (!mobileMQ.matches && !drag) { cancelIntent(); activate(-1); } };
    const onDown = (e) => {
      if (!mobileMQ.matches || e.button !== 0) return;
      drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastTime: performance.now(), velocity: 0, horizontal: false };
    };
    const onUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const prev = drag; drag = null;
      if (prev.horizontal) {
        const width = rack.clientWidth, positions = targets();
        const next = mobileSwipeDestination({ positions, width, focus: sel, delta: railOffset, velocity: prev.velocity });
        railOffset = positions[next] - width / 2; sel = next; railVel = 0; setSelected(next); suppressUntil = performance.now() + 450;
        if (rack.hasPointerCapture(e.pointerId)) rack.releasePointerCapture(e.pointerId);
        if (reducedMQ.matches) railOffset = 0;
        wake();
      }
    };
    const onCancel = (e) => { if (drag?.id === e.pointerId) { drag = null; railOffset = 0; railVel = 0; wake(); } };
    const onClick = (e) => {
      if (performance.now() < suppressUntil) return;
      const btn = e.target.closest('.gr__item'); if (!btn) return;
      const index = Number(btn.dataset.index);
      if (mobileMQ.matches && index !== sel) { browse(index); return; }
      setView(index);
    };
    const onVis = () => { if (document.hidden) { cancelIntent(); cancelAnimationFrame(raf); raf = 0; last = 0; } else wake(); };
    const onKey = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = Math.max(0, Math.min(states.length - 1, sel + (e.key === 'ArrowRight' ? 1 : -1)));
      nodes[next].el.focus(); browse(next);
    };
    const onFocus = (e) => { const b = e.target.closest?.('.gr__item'); if (b && b.matches(':focus-visible')) browse(Number(b.dataset.index)); };

    rack.addEventListener('pointermove', onMove); rack.addEventListener('pointerleave', onLeave);
    rack.addEventListener('pointerdown', onDown); rack.addEventListener('pointerup', onUp); rack.addEventListener('pointercancel', onCancel);
    rack.addEventListener('click', onClick); rack.addEventListener('keydown', onKey); rack.addEventListener('focusin', onFocus);
    window.addEventListener('resize', layout); mobileMQ.addEventListener('change', layout);
    document.addEventListener('visibilitychange', onVis);
    layout();
    requestAnimationFrame(() => rack.classList.add('is-ready'));

    return () => {
      disposed = true; cancelAnimationFrame(raf); clearTimeout(intentTimer);
      rack.removeEventListener('pointermove', onMove); rack.removeEventListener('pointerleave', onLeave);
      rack.removeEventListener('pointerdown', onDown); rack.removeEventListener('pointerup', onUp); rack.removeEventListener('pointercancel', onCancel);
      rack.removeEventListener('click', onClick); rack.removeEventListener('keydown', onKey); rack.removeEventListener('focusin', onFocus);
      window.removeEventListener('resize', layout); mobileMQ.removeEventListener('change', layout);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [phase, items]);

  if (phase === 'fallback') return <HeroImageSlider />;

  const cur = items[selected]?.product;
  const typeLine = (p) => [Array.isArray(p.category) ? p.category.find((c) => !/new-arrivals|top-products|curated-for-you/i.test(c)) : p.category, p.colors?.[0]].filter(Boolean).join(' · ');
  return (
    <section className={`gr${HERO_SETTINGS.pinned ? ' gr--pinned' : ''}`} aria-label="New arrivals">
      <h1 className="gr__sr">{TITLE}</h1>
      <p className="gr__eyebrow"><span>On the rail</span><i aria-hidden="true" /><span className="gr__eyebrow-2">{EYEBROW_R}</span></p>

      <div className="gr__rack" ref={rackRef} aria-busy={phase !== 'ready'}>
        <div className="gr__rail" aria-hidden="true"><b /><b /></div>
        {items.map((it, i) => (
          <button
            key={it.product._id} type="button" data-index={i} className="gr__item"
            aria-label={`${it.product.name}. Open quick view`}
            ref={(el) => { if (el) refs.current[i] = { el, card: el.querySelector('.gr__card'), img: el.querySelector('img'), hanger: el.querySelector('.gr__hanger') }; }}
          >
            <span className="gr__wire" aria-hidden="true" />
            <span className="gr__card">
              <svg className="gr__hanger" viewBox="0 0 220 44" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id={`w${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b97a45" /><stop offset="1" stopColor="#7d4a24" /></linearGradient>
                </defs>
                <rect x="104" y="0" width="12" height="15" rx="2.5" fill="#8b4a2c" />
                <path d="M110 14 C 110 14 110 20 110 22" stroke="#6b6660" strokeWidth="2" fill="none" />
                <path d="M6 43 C 40 40 82 28 110 22 C 138 28 180 40 214 43 L214 44 L6 44 Z" fill={`url(#w${i})`} />
              </svg>
              <img src={it.src} alt="" draggable="false" />
            </span>
          </button>
        ))}
        {phase !== 'ready' && <span className="gr__loading">Hanging the rack…</span>}
      </div>

      <div className="gr__below">
        <h2 className="gr__name" aria-live="polite">{cur?.name || '\u00a0'}</h2>
        <p className="gr__hint"><span className="gr__hint-d">Hover to turn. Click to explore.</span><span className="gr__hint-m">Swipe to browse. Tap to explore.</span></p>
        <div className="gr__nav">
          <button type="button" className="gr__arrow" aria-label="Previous garment" disabled={selected === 0} onClick={() => api.current.browse(selected - 1)}>←</button>
          <span className="gr__counter">{String(selected + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span>
          <button type="button" className="gr__arrow" aria-label="Next garment" disabled={selected >= items.length - 1} onClick={() => api.current.browse(selected + 1)}>→</button>
        </div>
        <Link to="/products" className="gr__pill">Explore Vibewear <span aria-hidden="true">↗</span></Link>
      </div>

      {view !== null && items[view] && (
        <QuickView
          item={items[view]} index={view} total={items.length} typeLine={typeLine(items[view].product)}
          formatPrice={formatPrice} onClose={() => setView(null)}
        />
      )}

      <style>{CSS}</style>
    </section>
  );
}

function QuickView({ item, index, total, typeLine, formatPrice, onClose }) {
  const { product } = item;
  const photos = [product.images?.[0] || product.image, product.images?.[1]].filter(Boolean);
  const [side, setSide] = useState(0);
  const closeRef = useRef(null);
  useEffect(() => {
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey); closeRef.current?.focus();
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <div className="grq" role="dialog" aria-modal="true" aria-label={product.name} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="grq__panel">
        <div className="grq__top"><span className="grq__eyebrow">Quick view</span><button ref={closeRef} type="button" className="grq__close" onClick={onClose}>Close <b aria-hidden="true">×</b></button></div>
        <div className="grq__stage"><img key={side} src={optimizeImage(photos[side] || photos[0], { width: 900 })} alt={`${product.name}, ${side ? 'back' : 'front'}`} /></div>
        <div className="grq__copy">
          <span className="grq__count">{String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
          <h2 className="grq__name">{product.name}</h2>
          {typeLine && <p className="grq__type">{typeLine}</p>}
          {photos.length > 1 && (
            <div className="grq__tabs" role="group" aria-label="Photo side">
              <button type="button" aria-pressed={side === 0} onClick={() => setSide(0)}>Front</button>
              <button type="button" aria-pressed={side === 1} onClick={() => setSide(1)}>Back</button>
            </div>
          )}
          <div className="grq__row"><span>{formatPrice(product.price)}</span><Link to={`/products/${product._id}`} onClick={onClose}>View in the shop <span aria-hidden="true">↗</span></Link></div>
        </div>
      </div>
    </div>
  );
}

const CSS = `
  .gr { --paper:#f5f3ee; --ink:#161513; --muted:#837e75; --line:#dcd8cf; --accent:#cf4a28;
    position: relative; width: 100%; height: 100vh; height: 100svh; min-height: 620px; overflow: hidden; display: flex; flex-direction: column;
    background: var(--paper); color: var(--ink); padding-top: 72px; box-sizing: border-box; letter-spacing: -.02em; }
  .gr--pinned { position: sticky; top: 0; isolation: isolate; }
  :where(.gr--pinned ~ *) { position: relative; background-color: #fff; }
  .gr button, .gr a { -webkit-tap-highlight-color: transparent; }
  .gr__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  .gr__eyebrow { flex: none; display: flex; align-items: center; justify-content: center; gap: 18px; margin: clamp(20px, 4.2vh, 44px) 0 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; }
  .gr__eyebrow i { width: 1px; height: 12px; background: var(--line); }
  .gr__eyebrow-2 { color: var(--muted); }

  .gr__rack { position: relative; flex: 1 1 0; min-height: 0; margin: clamp(10px, 2vh, 24px) clamp(14px, 4.5vw, 72px) 0; touch-action: pan-y; user-select: none; -webkit-user-select: none; overflow: hidden; }
  .gr__rail { position: absolute; left: 12px; right: 12px; top: ${RAIL_TOP}px; height: 7px; z-index: 40; border-radius: 4px;
    background: linear-gradient(#f1efe9, #b9b5aa 48%, #8d897f); box-shadow: 0 1px 0 #fff inset, 0 6px 10px rgba(70,60,40,.18); }
  .gr__rail b { position: absolute; top: -10px; width: 16px; height: 27px; border-radius: 5px; background: linear-gradient(90deg, #e9e6de, #bcb8ad 55%, #a29e93); box-shadow: 0 3px 6px rgba(70,60,40,.25); }
  .gr__rail b::before, .gr__rail b::after { content: ''; position: absolute; left: 50%; width: 3px; height: 3px; border-radius: 50%; background: #6d695f; transform: translateX(-50%); }
  .gr__rail b::before { top: 5px; } .gr__rail b::after { bottom: 5px; }
  .gr__rail b:first-child { left: -12px; } .gr__rail b:last-child { right: -12px; }

  .gr__item { position: absolute; top: 0; left: 0; height: 100%; padding: 0; margin: 0; background: none; border: 0; color: inherit; cursor: pointer;
    perspective: 1500px; opacity: 0; transition: opacity .6s ease; will-change: transform; outline: none; }
  .gr__rack.is-ready .gr__item { opacity: 1; }
  .gr__item:focus-visible .gr__card img { outline: 1px dashed rgba(0,0,0,.4); outline-offset: 6px; }
  .gr__wire { position: absolute; left: 50%; top: ${RAIL_TOP + 7}px; width: 1px; height: ${WIRE}px; background: #8c8a83; transform: translateX(-50%); }
  .gr__card { position: absolute; left: 0; right: 0; top: ${RAIL_TOP + 7 + WIRE}px; display: flex; flex-direction: column; align-items: center; transform-origin: 50% 0; transform-style: preserve-3d; will-change: transform; }
  .gr__hanger { position: relative; z-index: 0; display: block; height: ${HOOK}px; margin-bottom: -${HOOK - 14}px; filter: drop-shadow(0 3px 3px rgba(60,40,20,.2)); }
  .gr__card img { position: relative; z-index: 1; display: block; max-width: none; filter: drop-shadow(0 22px 20px rgba(80,66,40,.2)); pointer-events: none; }
  .gr__loading { position: absolute; left: 50%; top: 45%; transform: translateX(-50%); font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }

  .gr__below { flex: none; display: flex; flex-direction: column; align-items: center; text-align: center; padding: clamp(14px, 3vh, 28px) 1rem clamp(22px, 5vh, 48px); }
  .gr__name { margin: 0; font-size: clamp(16px, 1.3vw, 19px); font-weight: 400; letter-spacing: -.03em; min-height: 1.3em; }
  .gr__hint { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
  .gr__hint-m { display: none; }
  .gr__nav { display: none; align-items: center; gap: 28px; margin-top: 22px; }
  .gr__arrow { background: none; border: 0; padding: 6px 10px; font-size: 22px; color: var(--ink); cursor: pointer; transition: opacity .2s; }
  .gr__arrow:disabled { opacity: .25; cursor: default; }
  .gr__counter { font-size: 12px; color: var(--muted); letter-spacing: .1em; font-variant-numeric: tabular-nums; }
  .gr__pill { display: inline-flex; align-items: center; gap: 18px; margin-top: clamp(16px, 3vh, 30px); padding: 13px 28px; border: 1px solid #aaa59a; border-radius: 999px; background: rgba(255,255,255,.35);
    color: var(--ink); text-decoration: none; font-size: 13px; transition: background .25s, border-color .25s; }
  .gr__pill:hover, .gr__pill:focus-visible { background: var(--ink); color: #fff; border-color: var(--ink); outline: none; }
  .gr__pill span { font-size: 11px; }

  @media (max-width: 767px) { .gr { padding-top: 64px; } }
  @media (max-width: 700px) {
    .gr__hint-d { display: none; } .gr__hint-m { display: inline; }
    .gr__nav { display: flex; }
    .gr__rack { margin-left: 0; margin-right: 0; }
    .gr__rail { left: 18px; right: 18px; } .gr__rail b:first-child { left: -10px; } .gr__rail b:last-child { right: -10px; }
  }
  @media (prefers-reduced-motion: reduce) { .gr__item { transition: none; } }

  /* quick view */
  .grq { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(22,21,19,.42); animation: grqIn .22s ease; }
  @keyframes grqIn { from { opacity: 0; } to { opacity: 1; } }
  .grq__panel { width: min(920px, 100%); max-height: 100%; overflow: auto; display: grid; grid-template-columns: 1.15fr 1fr; grid-template-rows: auto 1fr; background: #f8f6f1; color: #161513; border: 1px solid #dcd8cf; letter-spacing: -.02em; }
  .grq__top { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; padding: 16px 26px; border-bottom: 1px solid #dcd8cf; }
  .grq__eyebrow { font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: #837e75; }
  .grq__close { background: none; border: 0; font-size: 13px; cursor: pointer; padding: 6px; color: inherit; } .grq__close b { margin-left: 8px; font-size: 16px; font-weight: 500; }
  .grq__stage { background: #eeebe4; display: flex; align-items: center; justify-content: center; min-height: 380px; padding: 18px; }
  .grq__stage img { max-width: 100%; max-height: 520px; object-fit: contain; animation: grqIn .25s ease; }
  .grq__copy { align-self: center; padding: 30px 34px; }
  .grq__count { font-size: 12px; color: #837e75; font-variant-numeric: tabular-nums; }
  .grq__name { margin: 8px 0 0; font-size: clamp(26px, 3vw, 36px); font-weight: 400; line-height: 1.08; letter-spacing: -.04em; }
  .grq__type { margin: 10px 0 0; font-size: 14px; color: #837e75; }
  .grq__tabs { display: flex; gap: 22px; margin-top: 26px; border-bottom: 1px solid #dcd8cf; }
  .grq__tabs button { background: none; border: 0; padding: 0 2px 10px; font-size: 14px; color: #837e75; cursor: pointer; border-bottom: 1px solid transparent; margin-bottom: -1px; }
  .grq__tabs button[aria-pressed=true] { color: #161513; border-bottom-color: #161513; }
  .grq__row { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 26px; font-size: 15px; }
  .grq__row a { color: #cf4a28; text-decoration: none; font-size: 14px; } .grq__row a:hover { text-decoration: underline; text-underline-offset: 4px; }
  @media (max-width: 700px) {
    .grq { padding: 0; align-items: stretch; }
    .grq__panel { grid-template-columns: 1fr; grid-template-rows: auto auto 1fr; border: 0; }
    .grq__stage { min-height: 0; height: 52vh; padding: 12px; } .grq__stage img { max-height: 100%; }
    .grq__copy { padding: 22px 22px 30px; text-align: center; align-self: start; }
    .grq__tabs { justify-content: center; } .grq__row { justify-content: space-between; }
  }
`;
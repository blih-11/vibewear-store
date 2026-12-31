import { useEffect, useRef, useState } from 'react';
import { optimizeImage } from '../lib/optimizeImage';

// Shared product card layout for the home page sections (New Arrivals, Top Products,
// Curated For You).
//   Phone:   plain 2-column grid. Square grey tile, name and price underneath.
//   Desktop: one horizontal slider row, 4 cards in view. Portrait grey tile, with the
//            name on the left and the price on the right, underneath.

// Every home section shows at most this many products.
export const HOME_SECTION_LIMIT = 6;

export function ProductGrid({ children, layout = 'slider', mobileColumns = 2, desktopColumns = 4 }) {
  // layout 'slider': desktop is one scrolling row, 4 cards in view, with a thin progress line under it.
  // layout 'wrap'  : desktop is a normal grid, 4 per row, nothing scrolls.
  const rowRef = useRef(null);
  const [bar, setBar] = useState({ show: false, width: 100, left: 0 });

  useEffect(() => {
    if (layout !== 'slider') return;
    const el = rowRef.current;
    if (!el) return;
    const update = () => {
      const overflow = el.scrollWidth - el.clientWidth;
      if (overflow <= 2) { setBar(b => (b.show ? { show: false, width: 100, left: 0 } : b)); return; }
      const width = (el.clientWidth / el.scrollWidth) * 100;
      const left = (el.scrollLeft / overflow) * (100 - width);
      setBar({ show: true, width, left });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => { el.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, [layout, children]);

  return (
    <div className={`pgw pgw--${layout}`}>
      <div ref={rowRef} className={`pg pg--${layout}${mobileColumns === 1 ? ' pg--one' : ''}${desktopColumns === 7 ? ' pg--d7' : ''}`}>
        {children}
      </div>
      {layout === 'slider' && bar.show && (
        <div className="pg-track" aria-hidden="true">
          <div className="pg-thumb" style={{ width: `${bar.width}%`, left: `${bar.left}%` }} />
        </div>
      )}
      <style>{`
        .pg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 7px; max-width: 1400px; margin: 0 auto; }

        .pt { cursor: pointer; min-width: 0; margin-bottom: 36px; }
        .pt__img { aspect-ratio: 1 / 1; background: #f7f7f7; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .pt__img img { width: 100%; height: 100%; object-fit: contain; padding: 6%; box-sizing: border-box; display: block; }
        .pt__info { padding: 13px 16px 0; font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; }
        .pt__name { margin: 0; overflow-wrap: anywhere; font-size: 11px; line-height: 15px; font-weight: 400; color: #111; letter-spacing: 0; text-transform: none; text-align: left; }
        .pt__price { margin: 8px 0 0; font-size: 11px; line-height: 15px; font-weight: 400; color: #111; text-align: left; letter-spacing: 0; }
        .pt__price s { color: #999; margin-left: 8px; }
        .pt__price small { color: #999; font-size: inherit; }

        .pg--one { grid-template-columns: minmax(0, 1fr); }
        .pg--one .pt__img { aspect-ratio: 4 / 5; }
        .pg-track { display: none; }

        .pt__img--gallery { position: relative; display: block; }
        .pt__img--gallery img { padding-bottom: 11%; }  /* room under the photo for the dots */
        .pt__track { display: flex; width: 100%; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain;
          scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .pt__track::-webkit-scrollbar { display: none; }
        .pt__slide { flex: 0 0 100%; height: 100%; scroll-snap-align: center; scroll-snap-stop: always; display: flex; align-items: center; justify-content: center; }
        .pt__dots { position: absolute; left: 0; right: 0; bottom: 10px; display: flex; justify-content: center; gap: 6px; pointer-events: none; }
        .pt__dot { pointer-events: auto; position: relative; width: 7px; height: 7px; padding: 0; border: none; border-radius: 50%; background: #b8b8b8; cursor: pointer; }
        .pt__dot::after { content: ''; position: absolute; inset: -7px; }
        .pt__dot.is-on { background: #000; }

        .pt__skel { background: linear-gradient(90deg, #ececec 25%, #f4f4f4 37%, #ececec 63%); background-size: 400% 100%; animation: pt-shimmer 1.4s ease infinite; }
        @keyframes pt-shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }

        @media (min-width: 900px) {
          .pg { display: flex; gap: 22px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; padding-bottom: 4px; }
          .pg::-webkit-scrollbar { display: none; }
          .pt { flex: 0 0 auto; width: calc((100% - 66px) / 4); scroll-snap-align: start; margin-bottom: 0; }
          .pt__img { aspect-ratio: 4 / 5; }
          .pt__img img { padding: 12%; }
          .pt__dots { bottom: 16px; gap: 7px; }
          .pt__img--gallery img { padding-bottom: 14%; }
          .pt__info { padding: 28px 0 0; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 6px 16px; }
          .pt__name { flex: 1 1 130px; min-width: 0; font-size: 15px; line-height: 20px; }
          .pt__price { margin: 0 0 0 auto; font-size: 15px; line-height: 20px; white-space: nowrap; text-align: right; }

          /* Slider progress line: a thin grey line with a black piece showing where you are */
          .pg-track { display: block; position: relative; width: 64px; height: 2px; background: #dcdcdc; margin: 26px auto 0; }
          .pg-thumb { position: absolute; top: 0; height: 2px; background: #000; transition: left 0.1s linear; }

          /* Wrap layout: a plain grid, 4 per row, no scrolling */
          .pg--wrap { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); column-gap: 22px; row-gap: 0; overflow: visible; }
          .pg--wrap .pt { width: auto; margin-bottom: 48px; }
          .pg--wrap .pt__img { aspect-ratio: 4 / 5; }

          /* Compact view (7 per row): smaller cards with the name and price stacked */
          .pg--wrap.pg--d7 { grid-template-columns: repeat(7, minmax(0, 1fr)); column-gap: 8px; }
          .pg--d7 .pt { margin-bottom: 36px; }
          .pg--d7 .pt__img img { padding: 8%; }
          .pg--d7 .pt__info { display: block; padding-top: 12px; }
          .pg--d7 .pt__name { font-size: 11px; line-height: 15px; }
          .pg--d7 .pt__price { margin: 6px 0 0; font-size: 11px; line-height: 15px; text-align: left; }
        }
      `}</style>
    </div>
  );
}

// One card. `price` can be text or JSX. `soldOut` swaps the price for SOLD OUT.
// Pass `images` (the product's photo list): with 2 or more, the card becomes a swipeable
// carousel with small dots under the photo. With 0 or 1, it shows `image` as before.
export function ProductTile({ image, images, name, price, soldOut = false, onClick }) {
  const list = images && images.length ? images : null;
  const single = list && list.length === 1 ? optimizeImage(list[0], { width: 600 }) : image;

  return (
    <div className="pt" onClick={onClick}>
      {list && list.length > 1
        ? <TileGallery images={list.map(src => optimizeImage(src, { width: 600 }))} name={name} />
        : <div className="pt__img"><img src={single} alt={name} loading="lazy" /></div>}
      <div className="pt__info">
        <p className="pt__name">{name}</p>
        <p className="pt__price">{soldOut ? 'SOLD OUT' : price}</p>
      </div>
    </div>
  );
}

// Swipe sideways (or tap a dot) to move between a product's photos.
function TileGallery({ images, name }) {
  const trackRef = useRef(null);
  const raf = useRef(0);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const el = trackRef.current;
      if (el && el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
    });
  };
  const goTo = (e, i) => {
    e.stopPropagation(); // tapping a dot must not open the product
    const el = trackRef.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <div className="pt__img pt__img--gallery">
      <div className="pt__track" ref={trackRef} onScroll={onScroll}>
        {images.map((src, i) => (
          <div className="pt__slide" key={i}>
            <img src={src} alt={i === 0 ? name : ''} loading="lazy" draggable="false" />
          </div>
        ))}
      </div>
      <div className="pt__dots">
        {images.map((_, i) => (
          <button key={i} type="button" className={`pt__dot${i === active ? ' is-on' : ''}`}
            aria-label={`Show photo ${i + 1} of ${images.length}`} onClick={e => goTo(e, i)} />
        ))}
      </div>
    </div>
  );
}

export function ProductTileSkeleton() {
  return (
    <div className="pt">
      <div className="pt__img pt__skel" />
      <div className="pt__info"><p className="pt__name">&nbsp;</p></div>
    </div>
  );
}
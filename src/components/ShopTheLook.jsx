import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useCurrency } from '../context/CurrencyContext';
import { optimizeImage } from '../lib/optimizeImage';
import { DEFAULT_LOOKS } from '../data/looks';
import { getSizes } from '../lib/sizes';

// "Shop the Look": big photos of outfits, each with a + button. Tapping a look opens a
// side panel listing every piece in it, with a size picker and Add to Cart per piece,
// and a fixed View Cart button at the bottom.
// Looks come from the admin's Fits (a photo plus the products in it).
const LOOKS_LIMIT = 4; // 2x2 on phones, one row of 4 on desktop

// Turns the names in data/looks.js into real products from the store's catalog.
const findProducts = (names = [], catalog = []) => {
  const out = [];
  names.forEach(n => {
    const hit = catalog.find(p => p.name?.toLowerCase().includes(String(n).toLowerCase()));
    if (hit && !out.includes(hit)) out.push(hit);
  });
  return out;
};

export default function ShopTheLook({ looks = [], catalog = [], loading = false }) {
  const [open, setOpen] = useState(null);

  // Outfits made in the admin win. If there are none yet, show the built-in photos.
  const source = looks.length > 0
    ? looks
    : DEFAULT_LOOKS.map(l => ({ _id: l.id, name: l.name, image: l.image, items: findProducts(l.items, catalog) }));
  const shown = source.slice(0, LOOKS_LIMIT);

  return (
    <section className="stl">
      <div className="stl__grid">
        {loading
          ? Array.from({ length: LOOKS_LIMIT }).map((_, i) => <div key={i} className="stl__tile stl__skel" />)
          : shown.map(look => (
              <button key={look._id} type="button" className="stl__tile" onClick={() => setOpen(look)} aria-label="Shop this look">
                <img src={optimizeImage(look.image, { width: 900 })} alt="" loading="lazy" />
                <span className="stl__plus" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </button>
            ))}
      </div>

      {open && <LookDrawer look={open} onClose={() => setOpen(null)} />}

      <style>{`
        .stl { margin: 2.5rem auto 2.5rem; padding: 0 1rem; max-width: 1400px; }
        .stl__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .stl__tile { position: relative; display: block; width: 100%; padding: 0; border: none; background: #8b8178; cursor: pointer; aspect-ratio: 3 / 4; overflow: hidden; }
        .stl__tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .stl__skel { background: linear-gradient(90deg, #ececec 25%, #f4f4f4 37%, #ececec 63%); background-size: 400% 100%; animation: stl-shimmer 1.4s ease infinite; cursor: default; }
        @keyframes stl-shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
        .stl__plus { position: absolute; right: 8px; bottom: 8px; width: 36px; height: 36px; border-radius: 50%; background: #fff; color: #000; display: flex; align-items: center; justify-content: center; transition: transform 0.2s; }
        .stl__plus svg { width: 16px; height: 16px; }
        .stl__tile:hover .stl__plus, .stl__tile:focus-visible .stl__plus { transform: scale(1.08); }

        @media (min-width: 900px) {
          .stl { padding: 0 1.5rem; margin-bottom: 4rem; }
          .stl__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 27px; }
          .stl__plus { right: 14px; bottom: 14px; width: 40px; height: 40px; }
          .stl__plus svg { width: 16px; height: 16px; }
        }
      `}</style>
    </section>
  );
}

// ── Side panel ───────────────────────────────────────────────────────────────
function LookDrawer({ look, onClose }) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { formatPrice } = useCurrency();
  const items = look.items || [];
  const [sizes, setSizes] = useState({});     // chosen size per product
  const [added, setAdded] = useState({});     // products already added from this panel
  const [missing, setMissing] = useState({}); // products where the shopper forgot to pick a size

  // Close with Esc, and stop the page behind from scrolling while the panel is open.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  const add = (p) => {
    const needsSize = getSizes(p).length > 0;
    if (needsSize && !sizes[p._id]) { setMissing(m => ({ ...m, [p._id]: true })); return; }
    addToCart(p, sizes[p._id] || null, null, 1);
    setAdded(a => ({ ...a, [p._id]: true }));
  };

  const goToCart = () => { onClose(); navigate('/cart'); };

  return createPortal(
    <div className="lk" onClick={onClose}>
      <aside className="lk__panel" role="dialog" aria-modal="true" aria-label="Shop the Look" onClick={e => e.stopPropagation()}>
        <header className="lk__head">
          <h2 className="lk__title">Shop the Look</h2>
          <button type="button" className="lk__close" onClick={onClose} aria-label="Close">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
        </header>

        <div className="lk__list">
          {items.length === 0 && (
            <div className="lk__empty">
              <p>The pieces in this look are coming soon.</p>
              <button type="button" onClick={() => { onClose(); navigate('/products'); }}>Shop all products</button>
            </div>
          )}
          {items.map(p => {
            const out = p.inStock === false;
            const done = !!added[p._id];
            const hasSizes = getSizes(p).length > 0;
            return (
              <article key={p._id} className="lk__item">
                <div className="lk__row">
                  <div className="lk__img"><img src={optimizeImage(p.image, { width: 500 })} alt={p.name} /></div>
                  <div className="lk__info">
                    <h3 className="lk__name">{p.name}</h3>
                    <p className="lk__price">{formatPrice(p.price)}</p>
                  </div>
                </div>

                <div className="lk__controls">
                  {hasSizes && (
                    <label className={`lk__select${missing[p._id] ? ' is-missing' : ''}${sizes[p._id] ? '' : ' is-empty'}`}>
                      <select value={sizes[p._id] || ''} disabled={out}
                        onChange={e => { setSizes(s => ({ ...s, [p._id]: e.target.value })); setMissing(m => ({ ...m, [p._id]: false })); }}>
                        <option value="" disabled>Size</option>
                        {getSizes(p).map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2"><path d="m5 9 7 7 7-7" /></svg>
                    </label>
                  )}
                  <button type="button" className={`lk__add${done || out ? ' is-off' : ''}`} disabled={done || out} onClick={() => add(p)}>
                    {out ? 'Sold out' : done ? 'Added to cart' : 'Add to cart'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <footer className="lk__foot">
          <button type="button" className="lk__cart" onClick={goToCart}>View cart</button>
        </footer>
      </aside>

      <style>{`
        .lk { position: fixed; top: 0; right: 0; bottom: 0; left: 0; width: 100vw; height: 100vh; height: 100dvh; z-index: 1000; background: rgba(0,0,0,0.55); display: flex; justify-content: flex-end; animation: lk-fade 0.2s ease; }
        .lk__panel { width: 100%; max-width: 100%; height: 100%; max-height: 100dvh; background: #fff; display: flex; flex-direction: column; animation: lk-slide 0.28s cubic-bezier(.2,.8,.2,1);
          font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #222; }
        @keyframes lk-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes lk-slide { from { transform: translateX(40px); opacity: 0.6; } to { transform: none; opacity: 1; } }

        .lk__head { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px; border-bottom: 1px solid #111; flex-shrink: 0; }
        .lk__title { margin: 0; font-family: 'Libre Caslon Text', Georgia, 'Times New Roman', serif; font-weight: 400; font-size: 21px; letter-spacing: 0.01em; color: #222; }
        .lk__close { background: none; border: none; padding: 0; cursor: pointer; color: #111; display: flex; }

        .lk__list { flex: 1; overflow-y: auto; }
        .lk__empty { padding: 40px 20px; text-align: center; font-size: 14px; color: #555; }
        .lk__empty p { margin: 0 0 18px; }
        .lk__empty button { background: none; border: none; padding: 0; font: inherit; color: #222; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
        .lk__item { padding: 20px; border-bottom: 1px solid #ddd; }
        .lk__row { display: flex; gap: 18px; align-items: flex-start; }
        .lk__img { width: 43%; aspect-ratio: 1 / 1; background: #ebebeb; flex-shrink: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .lk__img img { width: 100%; height: 100%; object-fit: contain; mix-blend-mode: darken; display: block; }
        .lk__info { min-width: 0; }
        .lk__name { margin: 0; font-family: 'Libre Caslon Text', Georgia, 'Times New Roman', serif; font-weight: 400; font-size: 14px; line-height: 1.3; color: #222; }
        .lk__price { margin: 8px 0 0; font-size: 12px; letter-spacing: 0.03em; color: #444; }

        .lk__controls { display: flex; gap: 14px; margin-top: 20px; }
        .lk__select { position: relative; flex: 0 0 43%; display: block; }
        .lk__select select { width: 100%; height: 46px; appearance: none; -webkit-appearance: none; background: #fff; border: 1px solid #222; border-radius: 0; padding: 0 40px 0 16px; font: inherit; font-size: 13px; letter-spacing: 0.08em; color: #222; cursor: pointer; }
        .lk__select.is-empty select { color: #888; }
        .lk__select svg { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; color: #444; }
        .lk__select.is-missing select { border-color: #c0392b; }
        .lk__add { flex: 1; height: 46px; background: #333; color: #fff; border: none; border-radius: 0; font: inherit; font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
        .lk__add.is-off { background: #888; cursor: default; }
        .lk__select:only-child, .lk__controls > .lk__add:only-child { flex: 1; }

        .lk__foot { padding: 16px 20px; border-top: 1px solid #ddd; background: #fff; flex-shrink: 0; }
        .lk__cart { width: 100%; height: 46px; background: #fff; color: #222; border: 1px solid #222; border-radius: 0; font: inherit; font-size: 13px; font-weight: 500; letter-spacing: 0.14em; text-transform: uppercase; cursor: pointer; transition: background 0.2s, color 0.2s; }
        .lk__cart:hover, .lk__cart:focus-visible { background: #222; color: #fff; outline: none; }

        @media (min-width: 768px) {
          .lk__panel { max-width: 560px; }
          .lk__head { padding: 26px 27px; }
          .lk__title { font-size: 26px; }
          .lk__item { padding: 27px; }
          .lk__row { gap: 27px; }
          .lk__name { font-size: 17px; line-height: 22px; }
          .lk__price { margin-top: 10px; font-size: 15px; }
          .lk__controls { gap: 18px; margin-top: 27px; }
          .lk__select select { height: 60px; font-size: 15px; }
          .lk__add { height: 60px; font-size: 15px; letter-spacing: 0.1em; }
          .lk__foot { padding: 27px; }
          .lk__cart { height: 60px; font-size: 15px; }
        }
      `}</style>
    </div>,
    document.body
  );
}
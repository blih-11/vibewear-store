import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrency } from '../context/CurrencyContext';
import { optimizeImage } from '../lib/optimizeImage';
import { ProductGrid, ProductTile, ProductTileSkeleton, HOME_SECTION_LIMIT } from './ProductGrid';
import FitQuickAddModal from './FitQuickAddModal';

// "Curated For You" — each card is a whole outfit (bundle of existing products).
// Tapping a card opens a quick-add sheet instead of navigating away; after adding,
// a toast shows the per-item breakdown and total.
export default function FitsShowcase({ fits = [], products = [], loading = false, title = 'Curated For You' }) {
  const navigate = useNavigate();
  const { formatPrice } = useCurrency();
  const [openFit, setOpenFit] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  // Bundles first, then the existing single products tagged "Full Fits" so nothing that
  // used to show here disappears when bundles are introduced.
  const entries = [
    ...fits.map(f => ({ kind: 'fit', data: f })),
    ...products.map(p => ({ kind: 'product', data: p })),
  ].slice(0, HOME_SECTION_LIMIT); // max 6 per section

  const fitTotal = (f) => (f.items || []).reduce((s, i) => s + i.price, 0);

  const renderEntry = (e) => {
    if (e.kind === 'fit') {
      const f = e.data;
      return (
        <ProductTile key={f._id} image={optimizeImage(f.image, { width: 700 })} name={f.name}
          price={<>{formatPrice(fitTotal(f))} <small>· {f.items.length} pieces</small></>}
          onClick={() => setOpenFit(f)} />
      );
    }
    const p = e.data;
    return (
      <ProductTile key={p._id} image={optimizeImage(p.image, { width: 700 })} images={p.images} name={p.name}
        soldOut={p.inStock === false} price={formatPrice(p.price)}
        onClick={() => navigate(`/products/${p._id || p.id}`)} />
    );
  };

  return (
    <section className="fit-showcase">
      <h2 className="fit-showcase__title">{title}</h2>

      <ProductGrid>
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <ProductTileSkeleton key={`fit-sk-${i}`} />)
          : entries.map(renderEntry)}
      </ProductGrid>

      {openFit && (
        <FitQuickAddModal
          fit={openFit}
          onClose={() => setOpenFit(null)}
          onAdded={(summary) => { setOpenFit(null); setToast(summary); }}
        />
      )}

      {toast && (
        <div className="fit-toast" role="status">
          <div className="fit-toast__head">
            <strong>Added to cart · {toast.name}</strong>
            <button onClick={() => setToast(null)} aria-label="Dismiss">×</button>
          </div>
          {toast.lines.map((l, idx) => (
            <div key={idx} className="fit-toast__line">
              <span>{l.name}{l.size ? ` (${l.size})` : ''}</span><span>{formatPrice(l.price)}</span>
            </div>
          ))}
          <div className="fit-toast__line fit-toast__total"><span>Total</span><span>{formatPrice(toast.total)}</span></div>
          <button className="fit-toast__cta" onClick={() => navigate('/cart')}>View Cart</button>
        </div>
      )}

      <style>{`
        .fit-showcase { padding: 3rem 1.5rem; }
        .fit-showcase__title { text-align: center; font-size: clamp(1.3rem, 3vw, 1.9rem); letter-spacing: 0.05em; text-transform: uppercase; color: #000; margin: 0 0 2rem; }

        .fit-toast { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 95; width: min(92vw, 380px); background: #000; color: #fff; padding: 14px 16px; box-shadow: 0 10px 30px rgba(0,0,0,.35); font-size: 0.8rem; }
        .fit-toast__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .fit-toast__head button { background: none; border: none; color: #aaa; font-size: 1.2rem; cursor: pointer; }
        .fit-toast__line { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; color: #ddd; }
        .fit-toast__total { border-top: 1px solid #333; margin-top: 6px; padding-top: 6px; color: #fff; font-weight: 700; }
        .fit-toast__cta { width: 100%; margin-top: 10px; background: #fff; color: #000; border: none; padding: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 0.72rem; cursor: pointer; }

        @media (max-width: 899px) {
          .fit-showcase { padding: 2.2rem 1rem; }
          .fit-showcase__title { text-align: left; font-size: 1.1rem; margin: 0 0 1.2rem 0.25rem; }
        }
      `}</style>
    </section>
  );
}
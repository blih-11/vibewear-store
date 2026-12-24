import { useNavigate } from 'react-router-dom';
import { useCurrency } from '../context/CurrencyContext';
import { optimizeImage } from '../lib/optimizeImage';
import { ProductGrid, ProductTile, ProductTileSkeleton } from './ProductGrid';
import { productPath } from '../lib/productUrl';

export default function NewArrivalsShowcase({
  products = [],
  loading = false,
  title = 'New Arrivals',
  viewAllLink = '/products',
  limit = 8, // most products shown; null = show everything passed in
  brandLabel = 'Vibe Wear', // shown as the small line above each product name — currently unused, see below
  showOriginalPrice = false, // pass true (used by "Sales") to show the struck-through original price alongside the current one
}) {
  const navigate = useNavigate();
  const { formatPrice } = useCurrency();
  const shown = limit ? products.slice(0, limit) : products;

  return (
    <section className="na-showcase">
      <h2 className="na-showcase__title">{title}</h2>

      <ProductGrid>
        {loading
          ? Array.from({ length: limit || 8 }).map((_, i) => <ProductTileSkeleton key={`na-sk-${i}`} />)
          : shown.map(p => (
              <ProductTile
                key={p._id}
                image={optimizeImage(p.image, { width: 600 })}
                images={p.images}
                name={p.name}
                soldOut={p.inStock === false}
                price={showOriginalPrice && p.originalPrice > p.price
                  ? <>{formatPrice(p.price)}<s>{formatPrice(p.originalPrice)}</s></>
                  : formatPrice(p.price)}
                onClick={() => navigate(productPath(p))}
              />
            ))}
      </ProductGrid>

      <div className="na-showcase__viewall-wrap">
        <button className="na-showcase__viewall" onClick={() => navigate(viewAllLink)}>
          <u>View All</u>
        </button>
      </div>

      <style>{`
        .na-showcase {
         
          padding: 3rem 1.5rem;
        }

        .na-showcase__title {
          text-align: center;
          font-size: clamp(1.3rem, 3vw, 1.9rem);
          font-weight: 00;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #000;
          margin: 0 0 2rem;
        }

        .na-showcase__viewall-wrap {
          text-align: center;
          margin-top: 2.4rem;
        }
        .na-showcase__viewall {
          background: none;
          border: none;
          color: #000;
          padding: 0.9rem 2.4rem;
          font-size: 0.78rem;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          font-weight: 700;
          cursor: pointer;
        }

        @media (max-width: 899px) {
          .na-showcase { padding: 2.2rem 1rem; }
          .na-showcase__title {
            text-align: left;
            font-size: 1.1rem;
            margin: 0 0 1.2rem 0.25rem;
          }
          .na-showcase__viewall-wrap { margin-top: 1.6rem; }
          .na-showcase__viewall { width: 100%; max-width: 320px; }

        }

        /* Small phones specifically — trims the top padding and title spacing a bit
           more so the first row of the carousel sits fully above the fold, right
           under the (now shorter) hero. */
        @media (max-width: 640px) {
          .na-showcase { padding: 1.4rem 1rem 2.2rem; }
          .na-showcase__title { margin: 0 0 0.8rem 0.25rem; }
        }
      `}</style>
    </section>
  );
}
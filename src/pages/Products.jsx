import { visibleTags } from '../lib/sectionOrder';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import Seo from '../components/Seo';
import { ProductGrid, ProductTile, ProductTileSkeleton } from '../components/ProductGrid';
import { useCurrency } from '../context/CurrencyContext';
import { optimizeImage } from '../lib/optimizeImage';
import { productPath } from '../lib/productUrl';
import { fetchProducts, fetchShopOrder } from '../lib/api';
import { applyShopOrder } from '../lib/shopOrder';
import { allProductsEntry } from '../data/categories';
import { useShopCategories } from '../hooks/useShopCategories';

const sortOptions = [
  { id: 'default',    label: 'Featured' },
  { id: 'best',       label: 'Best Selling' },
  { id: 'price-asc',  label: 'Price, Low To High' },
  { id: 'price-desc', label: 'Price, High To Low' },
  { id: 'date-old',   label: 'Date, Old To New' },
  { id: 'date-new',   label: 'Date, New To Old' },
];

export default function Products() {
  const [searchParams] = useSearchParams();
  const shopCategories = useShopCategories();
  const allCategories = useMemo(() => [allProductsEntry, ...shopCategories], [shopCategories]);
  const [activeFilter, setActiveFilter] = useState(searchParams.get('filter') || 'all');
  const [sort, setSort] = useState('default');
  const navigate = useNavigate();
  const { formatPrice } = useCurrency();
  const [filterOpen, setFilterOpen] = useState(false);
  const [cols, setCols] = useState(2); // phone view: 1 or 2 products per row
  const [dcols, setDcols] = useState(4); // desktop view: 4 or 7 products per row
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef(null);
  const [localSearch, setLocalSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [productsLoading, setLoading] = useState(true);
  const [shopOrder, setShopOrder] = useState(undefined); // undefined until the server answers
  // Wait for both, so products don't jump around after they appear
  const loading = productsLoading || shopOrder === undefined;

  useEffect(() => {
    // If the order can't be fetched, show the normal newest-first list
    const giveUp = setTimeout(() => setShopOrder(o => (o === undefined ? null : o)), 6000);
    fetchShopOrder()
      .then(d => setShopOrder(d?.success ? d : null))
      .catch(() => setShopOrder(null));
    return () => clearTimeout(giveUp);
  }, []);

  useEffect(() => {
    if (!sortOpen) return;
    const onClick = (e) => { if (sortRef.current && !sortRef.current.contains(e.target)) setSortOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [sortOpen]);

  useEffect(() => {
    const f = searchParams.get('filter');
    setActiveFilter(f || 'all');
  }, [searchParams]);

  useEffect(() => {
    fetchProducts({}, {
      onStale: d => { if (d?.success && d.products) { setProducts(d.products); setLoading(false); } },
    })
      .then(data => { if (data.success && data.products) setProducts(data.products); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let list = [...products];
    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      list = list.filter(p =>
        p.name?.toLowerCase().includes(q) ||
        visibleTags(p).some(t => t.toLowerCase().includes(q)) ||
        p.category?.some(c => c.toLowerCase().includes(q))
      );
    }
    if (activeFilter === 'sale' || activeFilter === 'sales') list = list.filter(p => p.isSale);
    else if (activeFilter === 'new-arrivals') list = list.filter(p => p.isNew);
    else if (activeFilter !== 'all') list = list.filter(p => p.category?.includes(activeFilter));
    if (sort === 'default' && activeFilter === 'all') list = applyShopOrder(list, shopOrder);
    else if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sort === 'best') list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else if (sort === 'alpha-asc') list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    else if (sort === 'alpha-desc') list.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    else if (sort === 'date-old') list.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    else if (sort === 'date-new') list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return list;
  }, [activeFilter, sort, localSearch, products, shopOrder]);

  return (
    <div style={{ background: '#fff', minHeight: '100vh', paddingTop: '64px', paddingBottom: '80px' }}>
      <Seo
        title="Shop All Products"
        description="Browse Vibewear's full collection of tees, shirts, hoodies, bottoms, and accessories. New arrivals every week."
        path="/products"
      />
      <div className="shop-wrap">

        {/* Heading: title + small count, then filter on the left and view buttons on the right */}
        <div className="shop-head">
          <h1 className="shop-head__title">
            {(activeFilter === 'sale' || activeFilter === 'sales')
              ? 'Sales'
              : (allCategories.find(c => c.id === activeFilter)?.label || 'Shop')}
            {!loading && <span className="shop-head__count">{filtered.length}</span>}
          </h1>

          <div className="shop-head__bar">
            <button type="button" className="shop-head__filter" onClick={() => setFilterOpen(o => !o)} aria-expanded={filterOpen}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 7h16M7 12h10M10 17h4" />
              </svg>
              filter
            </button>

            <div className="shop-head__views">
              <button type="button" className={`shop-head__view${cols === 1 ? ' is-on' : ''}`} onClick={() => setCols(1)} aria-label="One product per row">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="16" height="16" rx="1" /></svg>
              </button>
              <button type="button" className={`shop-head__view${cols === 2 ? ' is-on' : ''}`} onClick={() => setCols(2)} aria-label="Two products per row">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
              </button>
            </div>
          </div>

          {/* Big screen only: Sort on the left; item count and view buttons on the right */}
          <div className="shop-head__deskbar">
            <div ref={sortRef} className="shop-head__sortwrap">
              <button type="button" className="shop-head__sort" onClick={() => setSortOpen(o => !o)} aria-expanded={sortOpen}>
                Sort
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
                  style={{ transform: sortOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {sortOpen && (
                <div className="shop-head__menu">
                  {sortOptions.map(o => (
                    <button key={o.id} type="button" onClick={() => { setSort(o.id); setSortOpen(false); }}
                      className={`shop-head__menuopt${sort === o.id ? ' is-on' : ''}`}>{o.label}</button>
                  ))}
                </div>
              )}
            </div>

            <div className="shop-head__right">
              {!loading && <span className="shop-head__items">{filtered.length} items</span>}
              <button type="button" className={`shop-head__dview${dcols === 4 ? ' is-on' : ''}`} onClick={() => setDcols(4)} aria-label="Four products per row">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></svg>
              </button>
              <button type="button" className={`shop-head__dview${dcols === 7 ? ' is-on' : ''}`} onClick={() => setDcols(7)} aria-label="Seven products per row">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  {[5, 12, 19].flatMap(y => [5, 12, 19].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}
                </svg>
              </button>
            </div>
          </div>

          {filterOpen && (
            <div className="shop-filter">
              <input
                type="text" value={localSearch} onChange={e => setLocalSearch(e.target.value)}
                placeholder="Search products..." className="shop-filter__search"
              />
              <div className="shop-filter__sort">
                {sortOptions.map(o => (
                  <button key={o.id} type="button" onClick={() => setSort(o.id)}
                    className={`shop-filter__opt${sort === o.id ? ' is-on' : ''}`}>{o.label}</button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Products: phone 1 or 2 per row, desktop 4 per row (no slider) */}
        <ProductGrid layout="wrap" mobileColumns={cols} desktopColumns={dcols}>
          {loading
            ? Array.from({ length: 8 }).map((_, i) => <ProductTileSkeleton key={`sk-${i}`} />)
            : filtered.map(p => (
                <ProductTile
                  key={p._id}
                  image={optimizeImage(p.image, { width: 600 })}
                  images={p.images}
                  name={p.name}
                  soldOut={p.inStock === false}
                  price={formatPrice(p.price)}
                  onClick={() => navigate(productPath(p))}
                />
              ))}
        </ProductGrid>

        {!loading && filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '5rem 0', color: '#aaa', fontSize: '0.9rem' }}>
            No products found.
          </div>
        )}
      </div>

      <style>{`
        .shop-wrap { max-width: 1400px; margin: 0 auto; padding: 1.2rem 1rem 0; }
        .shop-head { margin-bottom: 18px; font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; }
        .shop-head__title { margin: 0 0 22px; font-size: 17px; line-height: 1.1; font-weight: 600; letter-spacing: 0.01em; text-transform: uppercase; color: #222; display: flex; align-items: flex-start; gap: 8px; }
        .shop-head__count { font-size: 9px; font-weight: 400; letter-spacing: 0.08em; color: #8a8a8a; margin-top: 1px; }
        .shop-head__bar { display: flex; align-items: center; justify-content: space-between; padding-bottom: 12px; border-bottom: 1px solid #efefef; }
        .shop-head__filter { display: inline-flex; align-items: center; gap: 8px; background: none; border: none; padding: 0; cursor: pointer; font: inherit; font-size: 11px; color: #444; }
        .shop-head__views { display: flex; align-items: center; gap: 10px; }
        .shop-head__view { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; border: none; border-radius: 3px; background: transparent; color: #222; cursor: pointer; padding: 0; }
        .shop-head__view.is-on { background: #efefef; }

        .shop-filter { padding: 16px 0 4px; }
        .shop-filter__search { width: 100%; border: none; border-bottom: 1px solid #ddd; padding: 8px 0; font: inherit; font-size: 13px; color: #111; outline: none; background: transparent; }
        .shop-filter__search:focus { border-bottom-color: #000; }
        .shop-filter__sort { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-top: 14px; }
        .shop-filter__opt { background: none; border: none; padding: 2px 0; font: inherit; font-size: 12px; color: #888; cursor: pointer; }
        .shop-filter__opt.is-on { color: #000; text-decoration: underline; text-underline-offset: 4px; }


        .shop-head__deskbar { display: none; }

        @media (min-width: 900px) {
          .shop-head { padding: 0 2.25rem; margin-bottom: 36px; }
          .shop-head__title { font-size: 28px; line-height: 1; font-weight: 700; margin: 0 0 56px; letter-spacing: -0.01em; gap: 6px; }
          .shop-head__count { font-size: 10px; margin-top: 0; letter-spacing: 0.06em; }
          .shop-head__bar, .shop-filter { display: none; }
          .shop-head__deskbar { display: flex; align-items: center; justify-content: space-between; }
          .shop-head__sortwrap { position: relative; }
          .shop-head__sort { display: inline-flex; align-items: center; gap: 10px; background: none; border: none; padding: 0; cursor: pointer; font: inherit; font-size: 16px; color: #222; }
          .shop-head__menu { position: absolute; top: calc(100% + 14px); left: 0; z-index: 120; background: #fff; border: 1px solid #e5e5e5; min-width: 240px; padding: 8px 0; box-shadow: 0 12px 32px rgba(0,0,0,0.1); }
          .shop-head__menuopt { display: block; width: 100%; text-align: left; background: transparent; border: none; padding: 10px 20px; font: inherit; font-size: 14px; color: #222; cursor: pointer; }
          .shop-head__menuopt:hover, .shop-head__menuopt.is-on { background: rgba(0,0,0,0.045); }
          .shop-head__right { display: flex; align-items: center; gap: 12px; }
          .shop-head__items { font-size: 16px; color: #777; margin-right: 18px; }
          .shop-head__dview { width: 42px; height: 40px; display: flex; align-items: center; justify-content: center; border: none; border-radius: 3px; background: transparent; color: #222; cursor: pointer; padding: 0; }
          .shop-head__dview.is-on { background: #f0f0f0; }
        }

        .shop-head + .pgw { margin-top: 22px; }

        @media (min-width: 900px) {
          .shop-wrap { padding: 2rem 1.5rem 0; }
          .shop-head + .pgw { margin-top: 0; }
        }
      `}</style>
    </div>
  );
}
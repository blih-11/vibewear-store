import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useCurrency } from '../context/CurrencyContext';
import ProductCard from '../components/ProductCard';
import PageLoader from '../components/PageLoader';
import Seo from '../components/Seo';
import { optimizeImage } from '../lib/optimizeImage';
import { productPath, extractProductId } from '../lib/productUrl';
import { fetchProducts } from '../lib/api';

const SITE_URL = 'https://vibewear.online';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
import { getSizes } from '../lib/sizes';
import { getMaxQty } from '../lib/stock';
import { visibleTags } from '../lib/sectionOrder';
import ImageLightbox from '../components/ImageLightbox';
const BRAND_LABEL = 'Vibe Wear';

export default function ProductDetail() {
  const { id: routeParam } = useParams();
  const id = extractProductId(routeParam); // works for both /products/<id> and /products/<slug>-<id>
  const navigate = useNavigate();
  const { requestAddToCart } = useCart();
  const { formatPrice } = useCurrency();

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSize, setSelectedSize] = useState(null);
  const [selectedImg, setSelectedImg] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(false);
  const [selectedColor, setSelectedColor] = useState(null);
  const [colorError, setColorError] = useState(false);
  const imgRefs = useRef([]);
  const sliderRef = useRef(null);
  const [lightbox, setLightbox] = useState(null); // index of the photo open full screen, or null

  // Mobile slider: keep the thumbnail highlight in step with the swipe
  const onSliderScroll = (e) => {
    const el = e.currentTarget;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== selectedImg) setSelectedImg(i);
  };
  const slideTo = (i) => {
    setSelectedImg(i);
    const el = sliderRef.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  const closeLightbox = (i) => {
    setLightbox(null);
    setSelectedImg(i);
    const el = sliderRef.current;
    if (el) el.scrollLeft = i * el.clientWidth; // phones; harmless on desktop
  };

  useEffect(() => {
    setLoading(true);
    setSelectedSize(null); setSelectedImg(0); setQuantity(1); setSizeError(false);
    setSelectedColor(null); setColorError(false);

    const applyProduct = (prod, allProds) => {
      setProduct(prod);
      const rel = allProds
        .filter(p => String(p._id || p.id) !== String(prod._id || prod.id) &&
          p.category?.some(c => prod.category?.includes(c)))
        .slice(0, 4);
      setRelated(rel);
    };

    // Show the product as soon as ITS request returns; the "related" list loads
    // afterwards from the shared cached list instead of blocking the whole page.
    let cancelled = false;
    fetch(`${BASE}/products/${id}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        if (data.success && data.product) {
          applyProduct(data.product, []);
          setLoading(false);
          fetchProducts()
            .then(all => { if (!cancelled && all.success) applyProduct(data.product, all.products); })
            .catch(() => {});
          return;
        }
        setProduct(null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setProduct(null);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [id]);

  // Old links (bare id, or a slug from before the product was renamed) → redirect to the canonical address
  useEffect(() => {
    if (!product || String(product._id || product.id) !== id) return;
    const canonical = productPath(product);
    if (canonical !== `/products/${routeParam}`) navigate(canonical, { replace: true });
  }, [product, id, routeParam, navigate]);

  if (loading) return <PageLoader />;

  if (!product) return (
    <div style={{ minHeight: '100vh', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
      <Seo title="Product Not Found" path={`/products/${routeParam}`} noindex />
      <h2 style={{ fontWeight: 800, fontSize: '1.5rem' }}>Product not found</h2>
      <button onClick={() => navigate('/products')} style={{ color: '#aaa', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.9rem', textDecoration: 'underline' }}>Browse Products</button>
    </div>
  );

  const maxQty = getMaxQty(product);
  const soldOut = maxQty === 0;
  const images = product.images?.length > 0 ? product.images : [product.image];

  const colors = product.colors || [];
  const color = colors.length === 1 ? colors[0] : selectedColor; // a single color needs no choosing

  const jumpToImage = (i) => {
    setSelectedImg(i);
    imgRefs.current[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAddToCart = () => {
    const needsSize = getSizes(product).length > 0 && !selectedSize;
    const needsColor = colors.length > 0 && !color;
    setSizeError(needsSize);
    setColorError(needsColor);
    if (needsSize || needsColor) return;
    requestAddToCart(product, selectedSize, color || null, quantity);
  };

  // Bullet-point description lines, e.g. "*100% Cotton" / "*Boxy Fit" — split on newlines,
  // falling back to sentence-splitting if the admin entered it as one paragraph.
  const descLines = (product.description || '')
    .split(/\r?\n/)
    .flatMap(line => line.trim() ? line.split(/(?<=[.])\s+(?=[A-Z*])/) : [])
    .map(l => l.trim())
    .filter(Boolean);

  const productId = product._id || product.id;
  const productImage = images[0]?.startsWith('http') ? images[0] : `${SITE_URL}${images[0]}`;
  const plainDescription = (product.description || `${product.name} — available now at Vibewear.`)
    .replace(/[*\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  const canonicalPath = productPath(product);
  const absImages = images.filter(Boolean).map(i => (i.startsWith('http') ? i : `${SITE_URL}${i}`));

  // Structured data so Google can show price + availability under the listing
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      image: absImages,
      description: plainDescription,
      sku: String(productId),
      offers: {
        '@type': 'Offer',
        url: `${SITE_URL}${canonicalPath}`,
        priceCurrency: 'GHS',
        price: Number(product.price).toFixed(2),
        availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Shop', item: `${SITE_URL}/products` },
        { '@type': 'ListItem', position: 3, name: product.name, item: `${SITE_URL}${canonicalPath}` },
      ],
    },
  ];

  return (
    <div style={{ background: '#fff', minHeight: '100vh', paddingTop: '64px' }}>
      <Seo
        title={product.name}
        description={plainDescription}
        path={canonicalPath}
        image={productImage}
        ogType="product"
        jsonLd={jsonLd}
      />
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '2rem 1.5rem 0' }}>
        {/* Breadcrumb */}
        <nav style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '1.5rem', fontSize: '0.75rem', color: '#aaa' }}>
          <button onClick={() => navigate('/')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#aaa', padding: 0 }}
            onMouseEnter={e => e.target.style.color = '#000'} onMouseLeave={e => e.target.style.color = '#aaa'}>Home</button>
          <span>/</span>
          <button onClick={() => navigate('/products')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#aaa', padding: 0 }}
            onMouseEnter={e => e.target.style.color = '#000'} onMouseLeave={e => e.target.style.color = '#aaa'}>Shop</button>
          <span>/</span>
          <span style={{ color: '#000', fontWeight: 500 }}>{product.name}</span>
        </nav>
      </div>

      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 1.5rem 5rem' }}>
        <div className="pd-grid">

          {/* ── Desktop gallery: vertical thumbnail rail (one per photo) + stacked full images ── */}
          <div className="pd-gallery pd-gallery-desktop">
            {images.length > 1 && (
              <div className="pd-thumbs">
                {images.map((img, i) => (
                  <button key={i} onClick={() => jumpToImage(i)}
                    style={{
                      width: '100%', aspectRatio: '3/4', overflow: 'hidden', padding: 0, cursor: 'pointer',
                      border: '2px solid', borderColor: selectedImg === i ? '#000' : '#e5e5e5', background: '#f8f8f8',
                    }}>
                    <img src={optimizeImage(img, { width: 300 })} alt={`${product.name} thumbnail`} style={{ width: '100%', height: '100%', objectFit: 'contain', mixBlendMode: 'multiply' }} />
                  </button>
                ))}
              </div>
            )}

            <div className="pd-main-images">
              {images.map((img, i) => (
                <div key={i} ref={el => imgRefs.current[i] = el} onClick={() => setLightbox(i)}
                  style={{
                    width: '100%', aspectRatio: '4/5', maxHeight: '80vh', overflow: 'hidden', background: '#f8f8f8',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-in',
                  }}>
                  <img src={optimizeImage(img, { width: 1000 })} alt={product.name}
                    style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', mixBlendMode: 'multiply' }} />
                </div>
              ))}
            </div>
          </div>

          {/* ── Mobile gallery: one large main image + horizontal thumbnail strip below ── */}
          <div className="pd-gallery-mobile">
            <div style={{ position: 'relative' }}>
              <div className="pd-slider" ref={sliderRef} onScroll={onSliderScroll}>
                {images.map((img, i) => (
                  <div key={i} className="pd-slide" onClick={() => setLightbox(i)}>
                    <img src={optimizeImage(img, { width: 900 })} alt={product.name} draggable={false}
                      loading={i === 0 ? 'eager' : 'lazy'}
                      style={{ maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto', objectFit: 'contain', mixBlendMode: 'multiply' }} />
                  </div>
                ))}
              </div>
              {images.length > 1 && <span className="pd-slider-count">{selectedImg + 1} / {images.length}</span>}
            </div>
            {images.length > 1 && (
              <div className="pd-thumbs-mobile">
                {images.map((img, i) => (
                  <button key={i} onClick={() => slideTo(i)}
                    style={{
                      width: '64px', height: '80px', flexShrink: 0, overflow: 'hidden', padding: 0, cursor: 'pointer',
                      border: '2px solid', borderColor: selectedImg === i ? '#000' : '#e5e5e5', background: '#f8f8f8',
                    }}>
                    <img src={optimizeImage(img, { width: 200 })} alt={`${product.name} thumbnail`} style={{ width: '100%', height: '100%', objectFit: 'contain', mixBlendMode: 'multiply' }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {lightbox !== null && (
            <ImageLightbox images={images} index={lightbox} name={product.name} onClose={closeLightbox} />
          )}

          {/* ── Info ── */}
          <div className="pd-info">
            <p style={{ fontSize: '0.72rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#888', marginBottom: '6px' }}>{BRAND_LABEL}</p>
            <h1 style={{ fontSize: '1.15rem', fontWeight: 700, letterSpacing: '0.02em', textTransform: 'uppercase', color: '#000', lineHeight: 1.3, marginBottom: '10px' }}>{product.name}</h1>
            <p style={{ fontSize: '1rem', color: '#000', marginBottom: '18px' }}>
              {formatPrice(product.price)}
            </p>

            <div style={{ borderTop: '1px solid #eee', marginBottom: '20px' }} />

            {/* Color */}
            {colors.length > 0 && (
              <div style={{ marginBottom: '22px' }}>
                <p style={{ fontSize: '0.8rem', color: colorError ? '#e53e3e' : '#000', marginBottom: '10px' }}>
                  Color{color ? `: ${color}` : ''}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {colors.map(c => (
                    <button key={c} type="button" aria-pressed={color === c}
                      onClick={() => { setSelectedColor(c); setColorError(false); }}
                      style={{
                        minWidth: '48px', height: '40px', padding: '0 12px',
                        border: '1px solid', borderColor: color === c ? '#000' : (colorError ? '#e53e3e' : '#e5e5e5'),
                        background: color === c ? '#000' : '#fff',
                        color: color === c ? '#fff' : '#000',
                        fontSize: '0.8rem', fontWeight: 500, cursor: 'pointer',
                      }}>
                      {c}
                    </button>
                  ))}
                </div>
                {colorError && (
                  <p style={{ fontSize: '0.74rem', color: '#e53e3e', marginTop: '8px' }}>Please select a color</p>
                )}
              </div>
            )}

            {/* Size */}
            {getSizes(product).length > 0 && (
              <div style={{ marginBottom: '22px' }}>
                <p style={{ fontSize: '0.8rem', color: sizeError ? '#e53e3e' : '#000', marginBottom: '10px' }}>
                  Size{selectedSize ? `: ${selectedSize}` : ''} <span style={{ color: sizeError ? '#e53e3e' : '#aaa' }}>(required)</span>
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {getSizes(product).map(size => {
                    const selected = selectedSize === size;
                    return (
                      <button key={size}
                        onClick={() => { setSelectedSize(size); setSizeError(false); }}
                        style={{
                          minWidth: '48px', height: '40px', padding: '0 10px',
                          border: '1px solid', borderColor: sizeError && !selected ? '#e53e3e' : (selected ? '#000' : '#e5e5e5'),
                          background: selected ? '#000' : '#fff',
                          color: selected ? '#fff' : '#000',
                          fontSize: '0.8rem', fontWeight: 500,
                          cursor: 'pointer',
                        }}>
                        {size}
                      </button>
                    );
                  })}
                </div>
                {sizeError && (
                  <p style={{ fontSize: '0.74rem', color: '#e53e3e', marginTop: '8px' }}>Please select a size</p>
                )}
              </div>
            )}

            {/* Quantity */}
            <div style={{ marginBottom: '22px' }}>
              <p style={{ fontSize: '0.8rem', color: '#000', marginBottom: '10px' }}>Quantity</p>
              <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid #e5e5e5' }}>
                <button onClick={() => setQuantity(q => Math.max(1, q - 1))}
                  style={{ width: '38px', height: '38px', border: 'none', background: 'none', cursor: 'pointer', fontSize: '1rem', color: '#000' }}>−</button>
                <span style={{ width: '36px', textAlign: 'center', fontSize: '0.9rem', color: '#000' }}>{quantity}</span>
                <button onClick={() => setQuantity(q => Math.min(maxQty, q + 1))} disabled={quantity >= maxQty}
                  style={{ width: '38px', height: '38px', border: 'none', background: 'none', cursor: quantity >= maxQty ? 'default' : 'pointer', opacity: quantity >= maxQty ? 0.3 : 1, fontSize: '1rem', color: '#000' }}>+</button>
              </div>
            </div>

            {/* Add to cart */}
            <button onClick={handleAddToCart} disabled={soldOut}
              style={{
                width: '100%', background: '#000', color: '#fff', border: 'none', padding: '15px',
                fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase',
                cursor: soldOut ? 'not-allowed' : 'pointer', opacity: soldOut ? 0.4 : 1,
                marginBottom: '10px', transition: 'opacity 0.2s',
              }}
              onMouseEnter={e => { if (!soldOut) e.target.style.opacity = '0.85'; }}
              onMouseLeave={e => { if (!soldOut) e.target.style.opacity = '1'; }}>
              {soldOut ? 'Out of Stock' : 'Add to Cart'}
            </button>
            <button onClick={() => navigate('/cart')}
              style={{ width: '100%', padding: '13px', border: '1px solid #e5e5e5', background: '#fff', color: '#555', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, marginBottom: '28px' }}
              onMouseEnter={e => e.target.style.borderColor = '#000'}
              onMouseLeave={e => e.target.style.borderColor = '#e5e5e5'}>
              View Cart
            </button>

            {/* Description — bullet lines */}
            {descLines.length > 0 && (
              <div style={{ borderTop: '1px solid #eee', paddingTop: '18px' }}>
                {descLines.map((line, i) => (
                  <p key={i} style={{ fontSize: '0.82rem', color: '#555', lineHeight: 1.9 }}>
                    {line.startsWith('*') ? line : `*${line}`}
                  </p>
                ))}
              </div>
            )}
            {visibleTags(product).length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '14px' }}>
                {visibleTags(product).map(tag => (
                  <span key={tag} style={{ background: '#f5f5f5', color: '#888', fontSize: '10px', padding: '4px 10px', textTransform: 'capitalize', letterSpacing: '0.06em' }}>{tag}</span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Related */}
        {related.length > 0 && (
          <div style={{ borderTop: '1px solid #f0f0f0', paddingTop: '3rem', marginTop: '4rem' }}>
            <h2 style={{ fontSize: '1rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '1.5rem' }}>You May Also Like</h2>

            <div className="pd-related__grid">
              {related.map(p => <ProductCard key={p._id} product={p} />)}
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }

        .pd-grid {
          display: grid;
          grid-template-columns: 1fr 420px;
          gap: 4rem;
          align-items: start;
        }
        /* Flex, not grid — a single child (main images) must be free to take the
           full width when there's no thumbnail rail (single-image products).
           With a 2-column grid, a lone child gets auto-placed into the first
           (80px) track and the image effectively disappears. */
        .pd-gallery {
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
        .pd-thumbs {
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex: 0 0 80px;
          position: sticky;
          top: 84px;
        }
        .pd-main-images {
          flex: 1 1 0%;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .pd-info {
          position: sticky;
          top: 84px;
        }

        /* Mobile photo slider: swipe sideways, tap a photo to open it full screen */
        .pd-slider { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none;
          -webkit-overflow-scrolling: touch; background: #f8f8f8; }
        .pd-slider::-webkit-scrollbar { display: none; }
        .pd-slide { flex: 0 0 100%; aspect-ratio: 4/5; max-height: 65vh; scroll-snap-align: start; scroll-snap-stop: always;
          overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: zoom-in; }
        .pd-slider-count { position: absolute; right: 10px; bottom: 10px; padding: 3px 9px; border-radius: 999px;
          background: rgba(255,255,255,0.85); font-size: 11px; letter-spacing: 0.08em; pointer-events: none; }

        /* Mobile gallery hidden on desktop by default */
        .pd-gallery-mobile { display: none; }

        /* Related ("You May Also Like") */
        .pd-related__grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 16px;
        }

        @media (max-width: 900px) {
          .pd-grid { grid-template-columns: 1fr; gap: 2rem; }
          .pd-info { position: static; }
        }

        @media (max-width: 640px) {
          .pd-gallery-desktop { display: none; }
          .pd-gallery-mobile { display: block; }
          .pd-thumbs-mobile {
            display: flex;
            gap: 8px;
            margin-top: 10px;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            padding-bottom: 2px;
          }
          .pd-thumbs-mobile::-webkit-scrollbar { display: none; }

          /* Always exactly 2 columns on small screens — no collapsing to a single big card */
          .pd-related__grid {
            grid-template-columns: repeat(2, 1fr);
            gap: 12px;
          }
        }
      `}</style>
    </div>
  );
}
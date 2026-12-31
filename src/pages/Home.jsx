import { useNavigate } from 'react-router-dom';
import { useEffect, useState, useRef } from 'react';
import Seo from '../components/Seo';
import { useCart } from '../context/CartContext';
import { useCurrency } from '../context/CurrencyContext';
import HeroImageSlider from '../components/HeroImageSlider';
import NewArrivalsShowcase from '../components/NewArrivalsShowcase';
import FeatureBanner from '../components/FeatureBanner';
import FitsShowcase from '../components/FitsShowcase';
import InstagramEmbed from '../components/InstagramEmbed';
import StoreShowcase from '../components/StoreShowcase';
import CategoryShowcase from '../components/CategoryShowcase';
import ShopTheLook from '../components/ShopTheLook';
import BuildYourFitSection from '../components/BuildYourFitSection';
import { igSliderImages } from '../data/products';
import { fetchProducts, fetchFits, fetchLooks, fetchInstagramPosts, bookAppointment, fetchShopOrder } from '../lib/api';
import { sortBySection } from '../lib/sectionOrder';
import { applyShopOrder } from '../lib/shopOrder';

// ═══════════════════════════════════════════════════════════════════════════
// STORE SHOWCASE PHOTO — edit this path, not StoreShowcase.jsx.
// File must exist in /public/images/. Leave as null to show the placeholder.
// ═══════════════════════════════════════════════════════════════════════════
const SHOWCASE_1_IMAGE = '/images/store.jpg';

const IG_GRID_DESKTOP = igSliderImages.slice(0, 12);

// Manual (no autoplay) paged slider — drag/swipe or click the dots to move between pages.
// Used for the Instagram section on both mobile (1 item/page) and desktop (3 items/page).
function IgSlider({ items, pageSize, columns, renderItem }) {
  const pages = [];
  for (let i = 0; i < items.length; i += pageSize) pages.push(items.slice(i, i + pageSize));

  const [index, setIndex] = useState(0);
  const dragRef = useRef({ startX: 0, dragging: false, delta: 0, pointerId: null });
  const wasDragging = useRef(false);

  useEffect(() => {
    if (index > pages.length - 1) setIndex(Math.max(0, pages.length - 1));
  }, [pages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (pages.length === 0) return null;

  const clamp = (i) => Math.max(0, Math.min(pages.length - 1, i));

  // Pointer Events + setPointerCapture so dragging keeps tracking even if the cursor leaves
  // the track's bounds mid-swipe — plain onMouseLeave-based drags break for mouse users
  // (touch doesn't have this problem, which is why it can look like "only touch works").
  const onPointerDown = (e) => {
    if (pages.length <= 1) return;
    dragRef.current = { startX: e.clientX, dragging: true, delta: 0, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragRef.current.dragging) return;
    dragRef.current.delta = e.clientX - dragRef.current.startX;
  };
  const endDrag = (e) => {
    if (!dragRef.current.dragging) return;
    const { delta, pointerId } = dragRef.current;
    dragRef.current.dragging = false;
    wasDragging.current = Math.abs(delta) > 8;
    if (Math.abs(delta) > 40) setIndex(i => clamp(i + (delta < 0 ? 1 : -1)));
    try { e.currentTarget.releasePointerCapture(pointerId); } catch { /* already released */ }
  };
  const onClickCapture = (e) => {
    if (wasDragging.current) { e.preventDefault(); e.stopPropagation(); wasDragging.current = false; }
  };

  return (
    <div style={{ overflow: 'hidden' }}>
      <div
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        onDragStart={e => e.preventDefault()}
        style={{
          display: 'flex',
          transform: `translateX(-${index * 100}%)`,
          transition: 'transform 0.4s cubic-bezier(0.4,0,0.2,1)',
          cursor: pages.length > 1 ? 'grab' : 'default',
          touchAction: 'pan-y',
          userSelect: 'none',
        }}
      >
        {pages.map((page, pi) => (
          <div key={pi} style={{
            flexShrink: 0, width: '100%',
            display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: columns === 1 ? 0 : '16px',
          }}>
            {page.map((item, ii) => renderItem(item, `${pi}-${ii}`))}
          </div>
        ))}
      </div>
      {pages.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '14px', marginTop: '14px' }}>
          <button onClick={() => setIndex(i => clamp(i - 1))} disabled={index === 0}
            aria-label="Previous"
            style={{
              width: '30px', height: '30px', borderRadius: '50%', border: '1px solid #ddd',
              background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: index === 0 ? 'default' : 'pointer', opacity: index === 0 ? 0.3 : 1,
              transition: 'opacity 0.2s', flexShrink: 0, padding: 0,
            }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.5"><path d="M15 18l-6-6 6-6"/></svg>
          </button>

          <div style={{ display: 'flex', gap: '6px' }}>
            {pages.map((_, i) => (
              <button key={i} onClick={() => setIndex(i)}
                style={{
                  width: i === index ? '20px' : '6px',
                  height: '6px',
                  borderRadius: '3px',
                  border: 'none',
                  background: i === index ? '#000' : '#ccc',
                  cursor: 'pointer',
                  padding: 0,
                  transition: 'all 0.3s ease',
                }}
              />
            ))}
          </div>

          <button onClick={() => setIndex(i => clamp(i + 1))} disabled={index === pages.length - 1}
            aria-label="Next"
            style={{
              width: '30px', height: '30px', borderRadius: '50%', border: '1px solid #ddd',
              background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: index === pages.length - 1 ? 'default' : 'pointer', opacity: index === pages.length - 1 ? 0.3 : 1,
              transition: 'opacity 0.2s', flexShrink: 0, padding: 0,
            }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.5"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        </div>
      )}
    </div>
  );
}

// Book An Appointment — Full Name / Email / Message. Mirrors the Contact page's
// form styling/pattern (client-side only for now — no dedicated backend endpoint
// exists yet, so this shows a success state locally like Contact.jsx does).
function BookAppointment() {
  const [formData, setFormData] = useState({ name: '', email: '', message: '' });
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const inputStyle = {
    width: '100%', border: '1px solid #e5e5e5', borderRadius: '2px',
    padding: '12px 14px', fontSize: '0.85rem', color: '#000',
    outline: 'none', fontFamily: 'inherit', background: '#fff',
    transition: 'border-color 0.2s',
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await bookAppointment(formData);
      if (res.success) {
        setSubmitted(true);
        setTimeout(() => setSubmitted(false), 5000);
        setFormData({ name: '', email: '', message: '' });
      } else {
        setError(res.message || 'Something went wrong. Please try again.');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section style={{ borderTop: '1px solid #f0f0f0', padding: '4rem 0', background: '#fafafa' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '0 1.5rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#000', marginBottom: '6px' }}>Book An Appointment</h2>
          <p style={{ color: '#888', fontSize: '0.85rem' }}>In-person shopping experience</p>
        </div>

        <div style={{ border: '1px solid #f0f0f0', borderRadius: '4px', padding: '2rem', background: '#fff' }}>
          {submitted ? (
            <div style={{ textAlign: 'center', padding: '2rem 0' }}>
              <div style={{ width: '48px', height: '48px', background: '#000', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
                <svg width="20" height="20" fill="none" stroke="#fff" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="m5 12 5 5 9-9"/></svg>
              </div>
              <h3 style={{ fontWeight: 700, fontSize: '1.1rem', marginBottom: '6px' }}>Request Sent!</h3>
              <p style={{ color: '#888', fontSize: '0.85rem' }}>We'll get back to you shortly to confirm your appointment.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#555', display: 'block', marginBottom: '6px' }}>Full Name</label>
                <input name="name" type="text" value={formData.name}
                  onChange={e => setFormData(p => ({ ...p, name: e.target.value }))}
                  required placeholder="Your full name" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = '#000'}
                  onBlur={e => e.target.style.borderColor = '#e5e5e5'} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#555', display: 'block', marginBottom: '6px' }}>Email</label>
                <input name="email" type="email" value={formData.email}
                  onChange={e => setFormData(p => ({ ...p, email: e.target.value }))}
                  required placeholder="you@email.com" style={inputStyle}
                  onFocus={e => e.target.style.borderColor = '#000'}
                  onBlur={e => e.target.style.borderColor = '#e5e5e5'} />
              </div>
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#555', display: 'block', marginBottom: '6px' }}>Message</label>
                <textarea name="message" value={formData.message}
                  onChange={e => setFormData(p => ({ ...p, message: e.target.value }))}
                  required rows={4} placeholder="Tell us when you'd like to come in..."
                  style={{ ...inputStyle, resize: 'vertical' }}
                  onFocus={e => e.target.style.borderColor = '#000'}
                  onBlur={e => e.target.style.borderColor = '#e5e5e5'} />
              </div>
              {error && (
                <p style={{ color: '#c0392b', fontSize: '0.8rem', margin: 0 }}>{error}</p>
              )}
              <button type="submit" disabled={submitting}
                style={{
                  background: '#000', color: '#fff', border: 'none', padding: '14px', fontSize: '0.8rem',
                  fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase',
                  cursor: submitting ? 'default' : 'pointer', borderRadius: '2px', transition: 'opacity 0.2s',
                  opacity: submitting ? 0.6 : 1,
                }}
                onMouseEnter={e => { if (!submitting) e.target.style.opacity = '0.85'; }}
                onMouseLeave={e => { if (!submitting) e.target.style.opacity = '1'; }}>
                {submitting ? 'Sending…' : 'Request Appointment'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [productsLoaded, setServerLoaded] = useState(false);
  const [shopOrder, setShopOrder] = useState(undefined); // shuffles made in admin; undefined until the server answers
  // Wait for both, so products don't jump around after they appear
  const serverLoaded = productsLoaded && shopOrder !== undefined;

  // Single products ticked into the "Curated For You" section in the admin panel
  const curatedSorted = sortBySection(products.filter(p => p.category?.includes('curated-for-you')), 'curated-for-you');
  const [fitBundles, setFitBundles] = useState([]); // admin-curated outfits for "Curated For You"
  const [fitsLoaded, setFitsLoaded] = useState(false);
  const [lookItems, setLookItems] = useState([]); // admin-made looks for "Shop the Look"
  const [looksLoaded, setLooksLoaded] = useState(false);

  const [igPosts, setIgPosts] = useState([]); // real posts added via the admin panel
  const [igLoaded, setIgLoaded] = useState(false);

  useEffect(() => {
    fetchProducts()
      .then(data => {
        if (data.success && data.products) setProducts(data.products);
      })
      .catch(() => {})
      .finally(() => setServerLoaded(true));
  }, []);

  useEffect(() => {
    // If the order can't be fetched, show the normal order
    const giveUp = setTimeout(() => setShopOrder(o => (o === undefined ? null : o)), 6000);
    fetchShopOrder()
      .then(d => setShopOrder(d?.success ? d : null))
      .catch(() => setShopOrder(null));
    return () => clearTimeout(giveUp);
  }, []);

  // A section that was shuffled in admin shows in its shuffled order
  const arranged = (list, section) => applyShopOrder(list, shopOrder?.sections?.[section]);

  useEffect(() => {
    fetchFits()
      .then(data => { if (data.success) setFitBundles((data.fits || []).filter(f => f.items?.length >= 2)); })
      .catch(() => {})
      .finally(() => setFitsLoaded(true));

    fetchLooks()
      .then(d => { if (d.success) setLookItems(d.looks); })
      .catch(() => {})
      .finally(() => setLooksLoaded(true));
  }, []);

  useEffect(() => {
    fetchInstagramPosts()
      .then(data => { if (data.success) setIgPosts(data.posts || []); })
      .catch(() => {}) // fall back to the static placeholder grid below
      .finally(() => setIgLoaded(true));
  }, []);

  // ── Section caps + New Arrivals → Top Products overflow ──────────────────────
  // Both sections cap at 8 products. New Arrivals shows the 8 most recently
  // created products (createdAt, newest first). Once a 9th is added, the
  // oldest one that falls off gets picked up by Top Products (on top of
  // whatever's manually tagged there) — filling its remaining slots, oldest
  // overflow first. Once Top Products itself has 8, anything further simply
  // isn't shown anywhere — no further cascading past that.
  const SECTION_CAP = 8;

  // New Arrivals — admin-curated via the "New Arrivals" section tag. Falls back to
  // the isNew flag (existing behavior) until something's tagged.
  const newArrivalsRaw = products.filter(p => p.category?.includes('new-arrivals'));
  // Positions set in Admin > Home Sections come first in that order; products without a
  // position lead the list, newest first.
  // Shuffled before the cut to 8, so a shuffle also brings different products into view
  const newArrivalsAll = arranged(sortBySection(
    newArrivalsRaw.length > 0 ? newArrivalsRaw : products.filter(p => p.isNew),
    'new-arrivals'
  ), 'new-arrivals');
  const curatedProducts = arranged(curatedSorted, 'curated-for-you');

  const newArrivals = newArrivalsAll.slice(0, SECTION_CAP);
  const newArrivalsOverflow = newArrivalsAll.slice(SECTION_CAP); // the ones bumped off, oldest-of-the-newest first

  // Note: "Sales" no longer has a homepage section — it now lives as its own
  // link in the nav bar (see Navbar.jsx), pointing straight to
  // /products?filter=sales, which does its own isSale/category filtering.

  // Top Products — manually-tagged products first, then New Arrivals overflow
  // fills any remaining slots (deduped), capped at SECTION_CAP total.
  const topProductsManual = sortBySection(products.filter(p => p.category?.includes('top-products')), 'top-products');
  const manualIds = new Set(topProductsManual.map(p => p._id));
  const overflowToAdd = newArrivalsOverflow.filter(p => !manualIds.has(p._id));
  const topProducts = arranged([...topProductsManual, ...overflowToAdd], 'top-products').slice(0, SECTION_CAP);

  return (
    <div style={{ background: '#fff', minHeight: '100vh' }}>
      <Seo
        title="Vibewear | Streetwear & Fits Online"
        description="Shop Vibewear for tees, hoodies, shirts, bottoms, and accessories. Streetwear fits shipped from Accra, Ghana. New drops weekly."
        path="/"
      />

      {/* Hero */}
      <HeroImageSlider />

      {/* Everything after the hero sits in one white layer. The hero is pinned behind the page, so any
          gap between sections (margins, e.g. around Shop the Look) would otherwise show it through.
          flow-root stops child margins from escaping this layer. */}
      <div style={{ position: 'relative', background: '#fff', display: 'flow-root' }}>

      {!serverLoaded && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '8px', background: '#f8f8f8', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ width: '12px', height: '12px', border: '1.5px solid #ccc', borderTopColor: '#000', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <span style={{ fontSize: '11px', color: '#aaa', letterSpacing: '0.12em', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>Syncing inventory...</span>
        </div>
      )}

      {/* New Arrivals — light gray showcase strip, matches the reference design */}
      {(!serverLoaded || newArrivals.length > 0) && (
        <NewArrivalsShowcase products={newArrivals} loading={!serverLoaded} />
      )}

      {/* Top Products — admin-curated only, hidden until products are assigned to this section */}
      {(!serverLoaded || topProducts.length > 0) && (
        <NewArrivalsShowcase products={topProducts} loading={!serverLoaded} title="Top Products" limit={null} />
      )}

      {/* Build Your Fit — the live 3D studio, embedded (loads when scrolled near). Move this block to put it elsewhere on the page. */}
      <BuildYourFitSection />

      {/* Feature banner ("THE SUEDE BAG") — switched off for now. To bring it back, delete the comment markers around the line below. */}
      {/* <FeatureBanner /> */}

      {/* Curated For You — outfit bundles (Admin > Fits) first, then products in the "Curated For You" section */}
      {(!fitsLoaded || !serverLoaded || fitBundles.length > 0 || curatedProducts.length > 0) && (
        <FitsShowcase fits={arranged(fitBundles, 'curated-for-you')} products={curatedProducts} loading={!fitsLoaded || !serverLoaded} title="Curated For You" />
      )}

      {/* Second feature banner */}
      <FeatureBanner
        title="NEW SEASON"
        to="/products"
        desktopImage="/images/fit-banner-desktop.jpg"
        mobileImage="/images/fit-banner-mobile.jpg"
        shade={0.4}
        tone="dark"
      />

      {/* Shop the Look — outfit photos with a + button that opens a side panel (managed in Admin > Shop the Look) */}
      <ShopTheLook looks={lookItems} catalog={products} loading={!looksLoaded || !serverLoaded} />

      {/* ── Store showcase — VISIT US IN PERSON ── */}
      <StoreShowcase
        imageSide="left"
        imageWidth={60}
        image={SHOWCASE_1_IMAGE}
        title="VISIT US IN PERSON"
        lines={[
          'In-person shopping experience at: ', ' Third gate traffic light, Ashale Botwe. Accra,Ghana  .',
          'Monday – Saturday  11:00 AM – 8:00 PM',
        ]}
        buttonLabel="SHOP NOW"
        buttonHref="/products"
      />

      {/* ── Category showcase — "Discover more" ── */}
      <CategoryShowcase />

      {/* ── Book An Appointment — sits right after Curated For You ── */}
      <BookAppointment />

      {/* ── Follow Us on Instagram ── */}
      <section style={{ borderTop: '1px solid #f0f0f0', padding: '4rem 0' }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 1.5rem' }}>
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <p style={{ fontSize: '0.65rem', letterSpacing: '0.2em', textTransform: 'uppercase', color: '#aaa', fontFamily: 'var(--font-mono)', marginBottom: '6px' }}>Social</p>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#000', marginBottom: '6px' }}>Follow Us on Instagram</h2>
            <a href="https://instagram.com/vibewear_" target="_blank" rel="noreferrer"
              style={{ color: '#aaa', fontSize: '0.82rem', fontFamily: 'var(--font-mono)', textDecoration: 'none', letterSpacing: '0.1em' }}
              onMouseEnter={e => e.target.style.color = '#000'}
              onMouseLeave={e => e.target.style.color = '#aaa'}>
              @vibewear_
            </a>
          </div>

          {!igLoaded ? (
            <>
              <div className="ig-desktop-grid ig-skeleton-grid">
                {Array.from({ length: 3 }).map((_, i) => <div key={`ig-sk-d-${i}`} className="ig-skeleton" />)}
              </div>
              <div className="ig-mobile-slider ig-skeleton-grid">
                <div className="ig-skeleton" />
              </div>
            </>
          ) : (() => {
            const hasRealPosts = igPosts.length > 0;
            const igItems = hasRealPosts ? igPosts : IG_GRID_DESKTOP;
            const renderIgItem = (item, key) => hasRealPosts ? (
              <div key={key} style={{ background: '#f5f5f5', padding: '8px', display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
                <InstagramEmbed url={item.url} />
              </div>
            ) : (
              <a key={key} href="https://instagram.com/vibewear_" target="_blank" rel="noreferrer" draggable={false}
                style={{ position: 'relative', aspectRatio: '1', overflow: 'hidden', display: 'block', background: '#f5f5f5' }}>
                <img src={item} alt="Instagram" draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', mixBlendMode: 'multiply' }}
                />
              </a>
            );
            return (
              <>
                {/* Desktop: 3-per-page grid, drag or dots to see more */}
                <div className="ig-desktop-grid">
                  <IgSlider items={igItems} pageSize={3} columns={3} renderItem={renderIgItem} />
                </div>
                {/* Mobile: 1-per-page, drag or dots to see more */}
                <div className="ig-mobile-slider">
                  <IgSlider items={igItems} pageSize={1} columns={1} renderItem={renderIgItem} />
                </div>
              </>
            );
          })()}

          <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
            <a href="https://instagram.com/vibewear_" target="_blank" rel="noreferrer" className="btn-outline"
              style={{ fontSize: '0.72rem', letterSpacing: '0.12em', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
              </svg>
              Follow
            </a>
          </div>
        </div>
      </section>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }

        @keyframes home-shimmer {
          0% { background-position: 100% 50%; }
          100% { background-position: 0 50%; }
        }

        /* IG — IgSlider handles its own per-page grid layout inline; these just toggle visibility */
        .ig-desktop-grid { display: block; }
        .ig-mobile-slider { display: none; }

        .ig-skeleton-grid.ig-desktop-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; }
        .ig-skeleton-grid.ig-mobile-slider { display: none; }
        .ig-skeleton {
          aspect-ratio: 1;
          background: linear-gradient(90deg, #f0f0f0 25%, #f7f7f7 37%, #f0f0f0 63%);
          background-size: 400% 100%;
          animation: home-shimmer 1.4s ease infinite;
        }

        @media (max-width: 767px) {
          .ig-desktop-grid { display: none; }
          .ig-mobile-slider { display: block; }
          .ig-skeleton-grid.ig-desktop-grid { display: none; }
          .ig-skeleton-grid.ig-mobile-slider { display: block; }
        }
      `}</style>
    </div>
  );
}
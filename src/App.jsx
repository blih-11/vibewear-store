import { BrowserRouter, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from 'react';
import { CartProvider } from './context/CartContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CountryProvider } from './context/CountryContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import SearchModal from './components/SearchModal';
import PageLoader from './components/PageLoader';
import OrderConfirmedToast from './components/OrderConfirmedToast';

import AuthGate from './pages/AuthGate';
import Home from './pages/Home';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Contact from './pages/Contact';
import Checkout from './pages/Checkout';
import OrderSuccess from './pages/OrderSuccess';
import Auth from './pages/Auth';
import Orders from './pages/Orders';
import { trackActivity } from './lib/api';
import { getGuestId } from './lib/guestId';

// three.js is a big download, so the studio is its own chunk: only loaded when someone opens /studio.
const FitStudio = lazy(() => import('./pages/FitStudio'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function AppContent() {
  const { user, loading } = useAuth();
  const [isGuest, setIsGuest] = useState(() => sessionStorage.getItem('vw_guest') !== 'false');

  useEffect(() => {
    if (loading) return;
    if (user) {
      trackActivity(user);
    } else if (isGuest) {
      const guestId = getGuestId();
      trackActivity({ uid: guestId, email: null, displayName: 'Guest' });
    }
  }, [user, loading, isGuest]);

  if (loading) return <PageLoader />;

  if (!user && !isGuest) return (
    <AuthGate onContinueAsGuest={() => {
      sessionStorage.setItem('vw_guest', 'true');
      setIsGuest(true);
    }} />
  );

  if (user && isGuest) sessionStorage.removeItem('vw_guest');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <ScrollToTop />
      <Navbar onSignOut={() => { setIsGuest(true); }} />
      <main style={{ flex: 1 }}>
        <Routes>
          <Route path="/"              element={<Home />} />
          <Route path="/products"      element={<Products />} />
          <Route path="/products/:id"  element={<ProductDetail />} />
          <Route path="/cart"          element={<Cart />} />
          <Route path="/checkout"      element={<Checkout />} />
          <Route path="/order-success" element={<OrderSuccess />} />
          <Route path="/auth"          element={<Auth />} />
          <Route path="/orders"        element={<Orders />} />
          <Route path="/studio"        element={<Suspense fallback={<PageLoader />}><FitStudio /></Suspense>} />
          <Route path="/contact"       element={<Contact />} />
          <Route path="*"              element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <SearchModal />
      <OrderConfirmedToast />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CurrencyProvider>
          <CountryProvider>
            <CartProvider>
              <AppContent />
            </CartProvider>
          </CountryProvider>
        </CurrencyProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
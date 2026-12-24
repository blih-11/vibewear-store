import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { getSavedCart, saveCart, clearSavedCart, fetchProducts } from '../lib/api';
import { getMaxQty } from '../lib/stock';

const CartContext = createContext(null);

const productIdOf = (item) => String(item._id || item.id || item.productId);
// Units of one product already in the cart, across all its sizes/colours.
const unitsInCart = (items, id) => items.reduce((sum, i) => (productIdOf(i) === id ? sum + i.quantity : sum), 0);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [cartItems, setCartItems]   = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [liveProducts, setLiveProducts] = useState({}); // current quantities from the shop, by product id
  const saveTimer = useRef(null);
  const prevUid   = useRef(null);

  // ── When user logs in → restore their saved cart ──────────────────────────
  useEffect(() => {
    if (!user) {
      // User logged out — clear cart (it's saved in DB)
      if (prevUid.current) setCartItems([]);
      prevUid.current = null;
      return;
    }
    if (user.uid === prevUid.current) return; // same user, skip
    prevUid.current = user.uid;

    getSavedCart(user.uid)
      .then(data => {
        if (data.success && data.items?.length > 0) {
          // Merge saved cart with any current guest items
          setCartItems(prev => {
            const merged = [...data.items];
            prev.forEach(guestItem => {
              const exists = merged.find(i => i.key === guestItem.key);
              if (!exists) merged.push(guestItem);
              else {
                const idx = merged.findIndex(i => i.key === guestItem.key);
                merged[idx] = { ...merged[idx], quantity: merged[idx].quantity + guestItem.quantity };
              }
            });
            return merged;
          });
        }
      })
      .catch(() => {});
  }, [user]);

  // ── Auto-save cart to DB when it changes (debounced 800ms) ───────────────
  useEffect(() => {
    if (!user) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveCart(user.uid, cartItems).catch(() => {});
    }, 800);
    return () => clearTimeout(saveTimer.current);
  }, [cartItems, user]);

  // ── Keep the cart within the quantities set in the admin ──────────────────
  // Saved carts can hold old numbers, so check them against the current product list.
  useEffect(() => {
    if (!cartItems.length) return;
    fetchProducts()
      .then(data => {
        if (data.success) setLiveProducts(Object.fromEntries(data.products.map(p => [String(p._id || p.id), p])));
      })
      .catch(() => {});
  }, [cartItems.length]);

  useEffect(() => {
    setCartItems(prev => {
      const used = {};
      let changed = false;
      const next = prev.map(item => {
        const id = productIdOf(item);
        const max = liveProducts[id] ? getMaxQty(liveProducts[id]) : 0;
        if (!max) return item; // unknown or sold out: leave it, the server refuses sold-out orders
        const quantity = Math.min(item.quantity, max - (used[id] || 0));
        used[id] = (used[id] || 0) + quantity;
        if (quantity === item.quantity) return item;
        changed = true;
        return { ...item, quantity };
      }).filter(item => item.quantity > 0);
      return changed ? next : prev;
    });
  }, [liveProducts, cartItems]);

  // ── Cart actions ──────────────────────────────────────────────────────────
  const addToCart = useCallback((product, size, color, quantity = 1) => {
    setCartItems(prev => {
      const key = `${product._id || product.id}-${size}-${color}`;
      const existing = prev.find(i => i.key === key);
      const room = getMaxQty(product) - unitsInCart(prev, productIdOf(product));
      const added = Math.min(quantity, room);
      if (added <= 0) return prev;
      if (existing) {
        return prev.map(i => i.key === key ? { ...i, ...product, quantity: i.quantity + added } : i);
      }
      return [...prev, { ...product, key, size, color, quantity: added }];
    });
  }, []);

  const removeFromCart = useCallback((key) => {
    setCartItems(prev => prev.filter(i => i.key !== key));
  }, []);

  const canIncrease = useCallback((item) => {
    const id = productIdOf(item);
    return unitsInCart(cartItems, id) < getMaxQty(liveProducts[id] || item);
  }, [cartItems, liveProducts]);

  const updateQuantity = useCallback((key, quantity) => {
    if (quantity <= 0) setCartItems(prev => prev.filter(i => i.key !== key));
    else setCartItems(prev => prev.map(i => {
      if (i.key !== key) return i;
      if (quantity <= i.quantity) return { ...i, quantity }; // lowering is always allowed
      const id = productIdOf(i);
      const room = getMaxQty(liveProducts[id] || i) - unitsInCart(prev, id);
      return { ...i, quantity: Math.min(quantity, i.quantity + Math.max(0, room)) };
    }));
  }, [liveProducts]);

  const clearCart = useCallback(() => {
    setCartItems([]);
    if (user) clearSavedCart(user.uid).catch(() => {});
  }, [user]);

  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

  // Adds straight to cart and takes the user to the cart page — no preview drawer, no popup.
  const requestAddToCart = useCallback((product, size, color, quantity = 1) => {
    addToCart(product, size, color, quantity);
    navigate('/cart');
  }, [addToCart, navigate]);

  return (
    <CartContext.Provider value={{
      cartItems, cartCount, cartTotal,
      searchOpen, setSearchOpen,
      searchQuery, setSearchQuery,
      addToCart, removeFromCart, updateQuantity, canIncrease, clearCart,
      requestAddToCart,
    }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
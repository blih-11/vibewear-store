const BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

// ── Token helpers ─────────────────────────────────────────────────────────────
export const getAdminToken  = ()        => localStorage.getItem('vw_admin_token');
export const setAdminToken  = (token)   => localStorage.setItem('vw_admin_token', token);
export const clearAdminToken = ()       => localStorage.removeItem('vw_admin_token');

function adminHeaders(extra = {}) {
  const token = getAdminToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

// ── Admin auth ────────────────────────────────────────────────────────────────
export async function adminLogin(username, password) {
  const res = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return res.json();
}

export async function verifyAdminToken(token) {
  const res = await fetch(`${BASE}/admin/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return res.json();
}

// ── Products ──────────────────────────────────────────────────────────────────
// Product list: cached in memory + sessionStorage for 30s, one shared request
// when several components ask at once (Home, Search, Fit Studio all do), and the
// long `description` is left out (?lite=1) because only the product page needs it.
//   onStale(data) — called straight away with the last known list (even if old)
//                   so the page can paint instantly while fresh data loads.
//   force         — skip the cache (e.g. right after checkout).
const PRODUCTS_TTL_MS = 30_000;
const productCache = new Map();    // key -> { at, data }
const productInflight = new Map(); // key -> Promise

const readStored = (key) => { try { const r = sessionStorage.getItem(key); return r ? JSON.parse(r) : null; } catch { return null; } };
const writeStored = (key, val) => { try { sessionStorage.setItem(key, JSON.stringify(val)); } catch { /* storage full / blocked */ } };

export async function fetchProducts(params = {}, { force = false, onStale } = {}) {
  const qs = new URLSearchParams({ lite: '1', ...params }).toString();
  const key = `vw:products:${qs}`;

  const entry = productCache.get(key) || readStored(key);
  if (entry) productCache.set(key, entry);

  if (entry && !force && Date.now() - entry.at < PRODUCTS_TTL_MS) return entry.data;
  if (entry && onStale) onStale(entry.data);

  if (productInflight.has(key)) return productInflight.get(key);

  const req = fetch(`${BASE}/products?${qs}`)
    .then(r => r.json())
    .then(data => {
      if (data?.success) {
        const fresh = { at: Date.now(), data };
        productCache.set(key, fresh);
        writeStored(key, fresh);
      }
      return data;
    })
    .catch(err => { if (entry) return entry.data; throw err; }) // offline / server asleep: show last known list
    .finally(() => productInflight.delete(key));

  productInflight.set(key, req);
  return req;
}

export async function createProduct(formData) {
  const res = await fetch(`${BASE}/products`, {
    method: 'POST',
    headers: adminHeaders(), // JWT — no Content-Type, let browser set multipart boundary
    body: formData,
  });
  return res.json();
}

export async function updateProduct(id, formData) {
  const res = await fetch(`${BASE}/products/${id}`, {
    method: 'PUT',
    headers: adminHeaders(),
    body: formData,
  });
  return res.json();
}

export async function deleteProduct(id) {
  const res = await fetch(`${BASE}/products/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  return res.json();
}

// ── Categories & Sections ─────────────────────────────────────────────────────
export async function fetchCategories(params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/categories${qs ? '?' + qs : ''}`);
  return res.json();
}

// ── Analytics ─────────────────────────────────────────────────────────────────
export async function fetchAnalytics() {
  const res = await fetch(`${BASE}/analytics/summary`, {
    headers: adminHeaders(),
  });
  return res.json();
}

export async function trackActivity(user) {
  if (!user || navigator.webdriver) return; // automated browsers are not visitors
  await fetch(`${BASE}/analytics/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid: user.uid, email: user.email, name: user.displayName }),
  }).catch(() => {}); // silent fail — analytics should never break the app
}

// ── Cart persistence ──────────────────────────────────────────────────────────
export async function getSavedCart(uid) {
  const res = await fetch(`${BASE}/cart/${uid}`);
  return res.json();
}

export async function saveCart(uid, items) {
  const res = await fetch(`${BASE}/cart/${uid}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  return res.json();
}

export async function clearSavedCart(uid) {
  await fetch(`${BASE}/cart/${uid}`, { method: 'DELETE' });
}

// ── Orders ────────────────────────────────────────────────────────────────────
export async function createOrder(orderData) {
  const res = await fetch(`${BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(orderData),
  });
  return res.json();
}

export async function getUserOrders(uid, idToken) {
  const res = await fetch(`${BASE}/orders/${uid}`, {
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
  });
  return res.json();
}

// ── Appointments (public) ─────────────────────────────────────────────────────
export async function bookAppointment({ name, email, message }) {
  const res = await fetch(`${BASE}/appointments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, message }),
  });
  return res.json();
}

// ── Payments (public) — Paystack ─────────────────────────────────────────────
export async function verifyPayment({ reference, orderId }) {
  const res = await fetch(`${BASE}/payments/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference, orderId }),
  });
  return res.json();
}

// ── Instagram posts (public) ─────────────────────────────────────────────────
export async function fetchInstagramPosts() {
  const res = await fetch(`${BASE}/instagram`);
  return res.json();
}
// ── Fits (curated bundles shown in "Curated For You") ─────────────────────────
export async function fetchFits() {
  const res = await fetch(`${BASE}/fits`, { cache: 'no-store' });
  return res.json();
}

// ── Shipping prices (set in the admin panel) ────────────────────────────────
export async function fetchShipping() {
  const res = await fetch(`${BASE}/shipping`, { cache: 'no-store' });
  return res.json();
}

// ── Shop the Look (looks made in the admin: a photo + the products in it) ───
export async function fetchLooks() {
  const res = await fetch(`${BASE}/looks`, { cache: 'no-store' });
  return res.json();
}

// Order of the "All products" page, set by the Shuffle button in admin
export async function fetchShopOrder() {
  const res = await fetch(`${BASE}/shop-order`);
  return res.json();
}

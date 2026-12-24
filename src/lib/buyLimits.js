// Limited-quantity helpers (set in Admin > Products: "Units available" and "Max per order").
// stockQty: units left (null/undefined = not tracked). maxPerOrder: most per order (null/undefined = no cap).
// The server enforces these at checkout; the store uses them so shoppers never hit that error by surprise.
export const SHOW_LEFT_AT = 10; // show "Only N left" at or below this many units

const idOf = (p) => p?._id || p?.id;

// Most of this product one order can hold (Infinity = no limit).
export function buyLimit(p) {
  const caps = [p?.stockQty, p?.maxPerOrder].filter((v) => typeof v === 'number');
  return caps.length ? Math.min(...caps) : Infinity;
}

// How many of this product (any size/colour) are already in the cart, optionally ignoring one cart line.
export function inCartCount(items, p, exceptKey) {
  const id = idOf(p);
  return (items || []).reduce((n, i) => (idOf(i) === id && i.key !== exceptKey ? n + i.quantity : n), 0);
}

// How many more can this cart line grow to.
export function lineMax(item, items) {
  return Math.max(1, buyLimit(item) - inCartCount(items, item, item.key));
}

export function isSoldOut(p) {
  return !p || p.inStock === false || p.stockQty === 0;
}

// Small label for product cards: "LAST ONE", "3 LEFT", "LIMITED" or '' (sold out is shown on the price line).
export function tileBadge(p) {
  if (isSoldOut(p)) return '';
  const q = p?.stockQty;
  if (typeof q === 'number' && q > 0 && q <= 5) return q === 1 ? 'LAST ONE' : `${q} LEFT`;
  return p?.limitedEdition ? 'LIMITED' : '';
}

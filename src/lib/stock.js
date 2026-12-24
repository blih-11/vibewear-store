// How many of a product one shopper can have, from the admin's quantity fields.
// Blank "Units available" means 1. "Max per order", if set, caps it further.
const toNumber = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

export function getMaxQty(product) {
  if (!product || product.inStock === false) return 0;
  const stock = toNumber(product.stockQty) ?? 1;
  const cap = toNumber(product.maxPerOrder) ?? stock;
  return Math.max(0, Math.min(stock, cap));
}

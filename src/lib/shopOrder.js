// Order of the "All products" page.
// The admin's Shuffle button sets a seed: the same order for everyone until it is pressed again.
// Products uploaded after the last shuffle stay at the top (newest first) until the next one.

function shuffleKey(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  // extra mixing, so ids that differ only in the last characters don't stay together
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

// A MongoDB id starts with the time it was created (in seconds)
const createdMs = (p) => parseInt(String(p._id).slice(0, 8), 16) * 1000;

export function applyShopOrder(list, order) {
  if (!order?.seed) return list; // never shuffled: keep newest first
  const since = new Date(order.shuffledAt).getTime();
  const fresh = list.filter(p => createdMs(p) > since);
  const rest = list.filter(p => !(createdMs(p) > since));
  rest.sort((a, b) => shuffleKey(order.seed + a._id) - shuffleKey(order.seed + b._id));
  return [...fresh, ...rest];
}

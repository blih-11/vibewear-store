// Orders waiting for confirmation, kept in the browser so the "Order confirmed" pop-up still
// appears if the shopper switches apps (Mobile Money), refreshes, or closes the page.
const KEY = 'vw_pending_orders';
const HOURS = { paid: 72, manual: 72 };
export const CONFIRMED_EVENT = 'vw:order-confirmed';
export const ADDED_EVENT = 'vw:order-pending';
export const RECEIVED_EVENT = 'vw:order-received'; // an Order ID was just created (not paid yet)

export function listPending() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY)) || [];
    return all.filter(o => Date.now() - o.at < (o.manual ? HOURS.manual : HOURS.paid) * 3600_000);
  } catch { return []; }
}
const save = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(-5))); } catch { /* storage blocked */ } };

// { orderId, orderNumber, keys: cart lines bought, manual: true for WhatsApp orders }
export function addPending(order) {
  save([...listPending().filter(o => o.orderId !== order.orderId), { ...order, at: Date.now() }]);
  window.dispatchEvent(new Event(ADDED_EVENT));
}
export const removePending = (orderId) => save(listPending().filter(o => o.orderId !== orderId));

// True while Paystack's window is open, so the pop-up doesn't interrupt the payment.
let paying = false;
export const setPaying = (v) => { paying = v; };
export const isPaying = () => paying;

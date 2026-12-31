import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { verifyPayment } from '../lib/api';
import { useCart } from '../context/CartContext';
import { useCurrency } from '../context/CurrencyContext';
import { ADDED_EVENT, CONFIRMED_EVENT, RECEIVED_EVENT, isPaying, listPending, removePending } from '../lib/pendingPayment';

// The "Order confirmed" pop-up on the side. It keeps asking the server about orders that
// aren't confirmed yet: every 5s for the first 2 minutes, then once a minute.
export default function OrderConfirmedToast() {
  const { removeFromCart } = useCart();
  const { formatPrice } = useCurrency();
  const [order, setOrder] = useState(null);
  const [received, setReceived] = useState(false); // "received" rather than "confirmed"
  const lastTry = useRef({});
  const busy = useRef(false);

  const check = useCallback(async (now = false) => {
    if (busy.current || isPaying()) return;
    busy.current = true;
    for (const p of listPending()) {
      const gap = !p.manual && Date.now() - p.at < 120_000 ? 5_000 : 60_000;
      if (!now && Date.now() - (lastTry.current[p.orderId] || 0) < gap) continue;
      lastTry.current[p.orderId] = Date.now();
      try {
        const res = await verifyPayment({ reference: p.orderNumber, orderId: p.orderId });
        if (!res.success) continue;
        removePending(p.orderId);
        (p.keys || []).forEach(removeFromCart);
        setReceived(false);
        setOrder(res.order);
        window.dispatchEvent(new CustomEvent(CONFIRMED_EVENT, { detail: res.order.orderNumber }));
      } catch { /* offline: try again later */ }
    }
    busy.current = false;
  }, [removeFromCart]);

  useEffect(() => {
    const soon = () => check(true);
    const back = () => { if (document.visibilityState === 'visible') check(true); };
    soon();
    const timer = setInterval(() => check(), 2_000);
    window.addEventListener(ADDED_EVENT, soon);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(timer);
      window.removeEventListener(ADDED_EVENT, soon);
      document.removeEventListener('visibilitychange', back);
    };
  }, [check]);

  useEffect(() => {
    const show = (e) => { setReceived(true); setOrder(e.detail); };
    window.addEventListener(RECEIVED_EVENT, show);
    return () => window.removeEventListener(RECEIVED_EVENT, show);
  }, []);

  useEffect(() => {
    if (!order) return undefined;
    const hide = setTimeout(() => setOrder(null), 12_000);
    return () => clearTimeout(hide);
  }, [order]);

  if (!order) return null;

  return (
    <div role="status" className="order-toast fixed top-20 right-4 left-4 sm:left-auto sm:w-80 z-[1000] bg-white border border-gray-200 rounded-xl shadow-2xl p-4 flex gap-3">
      <span className="w-9 h-9 rounded-full bg-green-500 flex items-center justify-center shrink-0">
        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="m5 13 4 4L19 7" />
        </svg>
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-black font-bold text-sm">{received ? 'Order received' : 'Order confirmed'}</p>
        <p className="text-gray-500 text-xs mt-0.5">{order.orderNumber}{order.shippingPending ? '' : ` · ${formatPrice(order.total)}`}</p>
        {received
          ? <p className="text-gray-500 text-xs mt-1.5">Send us your Order ID so we can process it.</p>
          : <Link to="/orders" onClick={() => setOrder(null)} className="text-black text-xs underline underline-offset-2 mt-1.5 inline-block">View my orders</Link>}
      </div>
      <button type="button" onClick={() => setOrder(null)} aria-label="Close" className="self-start text-gray-400 hover:text-black text-lg leading-none">×</button>
      <style>{`.order-toast { animation: order-toast-in .35s ease; } @keyframes order-toast-in { from { transform: translateX(110%); opacity: 0; } }`}</style>
    </div>
  );
}

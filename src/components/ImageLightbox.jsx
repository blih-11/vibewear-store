import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { optimizeImage } from '../lib/optimizeImage';

// Full-screen photo viewer. Swipe (or use the arrows / arrow keys) to change photo,
// pinch to zoom on a phone, and close with the X, the Escape key or the back button.
export default function ImageLightbox({ images, index, name, onClose }) {
  const trackRef = useRef(null);
  const [current, setCurrent] = useState(index);
  const currentRef = useRef(index);
  currentRef.current = current;

  // Open on the photo that was tapped
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollLeft = index * el.clientWidth;
  }, [index]);

  // Stop the page behind from scrolling
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const goTo = (i) => {
    const el = trackRef.current;
    if (!el || i < 0 || i >= images.length) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose(currentRef.current);
      if (e.key === 'ArrowRight') goTo(currentRef.current + 1);
      if (e.key === 'ArrowLeft') goTo(currentRef.current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = (e) => {
    const el = e.currentTarget;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== currentRef.current) setCurrent(i);
  };

  const many = images.length > 1;

  return (
    <div className="lb" role="dialog" aria-modal="true" aria-label={`${name} photos`}>
      <div className="lb__track" ref={trackRef} onScroll={onScroll}>
        {images.map((img, i) => (
          <div key={i} className="lb__slide">
            <img src={optimizeImage(img, { width: 1600 })} alt={`${name} ${i + 1}`} draggable={false}
              loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'} />
          </div>
        ))}
      </div>

      <button type="button" className="lb__close" aria-label="Close" onClick={() => onClose(current)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg>
      </button>
      {many && <div className="lb__count">{current + 1} / {images.length}</div>}
      {many && current > 0 && (
        <button type="button" className="lb__arrow lb__arrow--prev" aria-label="Previous photo" onClick={() => goTo(current - 1)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
      )}
      {many && current < images.length - 1 && (
        <button type="button" className="lb__arrow lb__arrow--next" aria-label="Next photo" onClick={() => goTo(current + 1)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      )}

      <style>{`
        .lb { position: fixed; inset: 0; z-index: 2000; background: #fff; color: #000; }
        .lb__track { position: absolute; inset: 0; display: flex; overflow-x: auto; overflow-y: hidden;
          scroll-snap-type: x mandatory; overscroll-behavior: contain; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .lb__track::-webkit-scrollbar { display: none; }
        .lb__slide { flex: 0 0 100%; height: 100%; scroll-snap-align: center; scroll-snap-stop: always;
          display: flex; align-items: center; justify-content: center; padding: 56px 0; box-sizing: border-box; }
        .lb__slide img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; -webkit-user-select: none; }
        .lb__close, .lb__arrow { position: absolute; z-index: 2; display: flex; align-items: center; justify-content: center;
          width: 44px; height: 44px; border: none; border-radius: 50%; background: rgba(255,255,255,0.9); color: #000; cursor: pointer; }
        .lb__close { top: max(12px, env(safe-area-inset-top)); right: 12px; }
        .lb__count { position: absolute; z-index: 2; top: max(12px, env(safe-area-inset-top)); left: 0; right: 0; height: 44px; display: flex;
          align-items: center; justify-content: center; pointer-events: none; font-size: 12px; letter-spacing: 0.14em; }
        .lb__arrow { top: 50%; transform: translateY(-50%); display: none; border: 1px solid #e5e5e5; }
        .lb__arrow--prev { left: 16px; } .lb__arrow--next { right: 16px; }
        @media (hover: hover) and (min-width: 768px) { .lb__arrow { display: flex; } .lb__arrow:hover { background: #000; color: #fff; } }
      `}</style>
    </div>
  );
}
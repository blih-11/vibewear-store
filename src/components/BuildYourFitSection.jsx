import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import BuildYourFitBanner from './BuildYourFitBanner';

// Home page, Build Your Fit.
//   Phones & tablets (up to 900px wide): the live studio right on the page.
//   Bigger screens: the simple banner that links to the full /studio page.
// The studio (three.js + 3D models) is a big download, so it only loads when the shopper scrolls close to this
// section; until then, and while it loads, a poster picture holds the space.
const Studio = lazy(() => import('../pages/FitStudio').then((m) => ({ default: m.FitStudioView })));

const KICKER = 'NEW · 3D FIT STUDIO';
const TITLE = 'BUILD YOUR FIT';
const COPY = 'Mix any top with any bottom on a 3D model, try different skin tones, then add the whole fit to your bag.';
const POSTER = '/images/build-your-fit.webp';

const SMALL = '(max-width: 900px)';
function useSmallScreen() {
  const [small, setSmall] = useState(() => typeof window !== 'undefined' && window.matchMedia(SMALL).matches);
  useEffect(() => {
    const mq = window.matchMedia(SMALL);
    const on = () => setSmall(mq.matches);
    on();
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on);
    return () => (mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on));
  }, []);
  return small;
}

export default function BuildYourFitSection(props) {
  const small = useSmallScreen();
  return small ? <LiveStudio {...props} /> : <BuildYourFitBanner />;
}

function LiveStudio({ kicker = KICKER, title = TITLE, copy = COPY, poster = POSTER }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section className="byf" aria-label={title}>
      <div className="byf__head">
        <span className="byf__kicker">{kicker}</span>
        <h2 className="byf__title">{title}</h2>
        <p className="byf__copy">{copy}</p>
        <Link to="/studio" className="byf__full">Open full screen →</Link>
      </div>

      <div className="byf__stage" ref={ref}>
        {near ? (
          <Suspense fallback={<Poster poster={poster} />}>
            <Studio embedded />
          </Suspense>
        ) : (
          <Poster poster={poster} />
        )}
      </div>

      <style>{`
        .byf { margin-top: 2.5rem; padding: 0 0 2.5rem; background: #fff; font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; }
        .byf__head { max-width: 1400px; margin: 0 auto; padding: 0 1.5rem 1.25rem; text-align: center; display: flex; flex-direction: column; align-items: center; }
        .byf__kicker { font-size: 10px; letter-spacing: .18em; color: #777; font-weight: 600; }
        .byf__title { margin: .5rem 0 0; font-size: 26px; line-height: 1.1; font-weight: 800; letter-spacing: .02em; color: #000; }
        .byf__copy { margin: .8rem 0 0; max-width: 34rem; font-size: 13px; line-height: 1.6; color: #444; }
        .byf__full { margin-top: .9rem; font-size: 11px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #000; text-decoration: underline; text-underline-offset: 4px; }
        .byf__stage { max-width: 1400px; margin: 0 auto; padding: 0 1.5rem; }
        .byf__poster { height: 780px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; background: #f4f3f0; border: 1px solid #e6e6e6; }
        .byf__poster img { height: 78%; width: auto; max-width: 90%; object-fit: contain; }
        .byf__poster span { font-size: 10px; letter-spacing: .18em; text-transform: uppercase; color: #888; }
        @media (max-width: 900px) { .byf__poster { height: 720px; } .byf__stage { padding: 0 .75rem; } }
        @media (min-width: 768px) {
          .byf__title { font-size: clamp(34px, 4vw, 52px); }
          .byf__copy { font-size: 15px; }
        }
      `}</style>
    </section>
  );
}

function Poster({ poster }) {
  return (
    <div className="byf__poster">
      <img src={poster} alt="" width="800" height="1000" />
      <span>Loading the studio…</span>
    </div>
  );
}
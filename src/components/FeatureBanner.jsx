import { Link } from 'react-router-dom';

// Full-width feature banner: one big photo with a bold title and a "Shop now" link
// at the bottom. Uses a wide photo on big screens and a tall photo on phones.
// To change the text, link or photos, edit the values below.
const TITLE = 'THE SUEDE BAG';
const CTA = 'SHOP NOW';
const LINK = '/products';
const IMAGE_DESKTOP = '/images/feature-banner-desktop.jpg'; // wide, 2:1
const IMAGE_MOBILE = '/images/feature-banner-mobile.jpg';   // tall, 3:4

export default function FeatureBanner({
  title = TITLE, cta = CTA, to = LINK,
  desktopImage = IMAGE_DESKTOP, mobileImage = IMAGE_MOBILE,
  shade = 0.38,   // how dark the bottom fade is (0 to 1). Raise it if the text is hard to read.
  tone = 'light', // 'light' = white text (for dark photos), 'dark' = black text (for light photos)
}) {
  return (
    <section className={`fb${tone === 'dark' ? ' fb--dark' : ''}`} aria-label={title}>
      <Link to={to} className="fb__link">
        <picture>
          <source media="(min-width: 768px)" srcSet={desktopImage} />
          <img className="fb__img" src={mobileImage} alt={title} loading="lazy" />
        </picture>
        <span className="fb__shade" aria-hidden="true" style={{ background: tone === 'dark' ? `linear-gradient(to top, rgba(255,255,255,${shade}), rgba(255,255,255,0) 45%)` : `linear-gradient(to top, rgba(0,0,0,${shade}), rgba(0,0,0,0) 45%)` }} />
        <span className="fb__text">
          <span className="fb__title">{title}</span>
          <span className="fb__cta">{cta}</span>
        </span>
      </Link>

      <style>{`
        .fb { width: 100%; margin-top: 2.5rem; }
        .fb__link { position: relative; display: block; width: 100%; overflow: hidden; color: #fff; text-decoration: none;
          font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; background: #e9e2d6; }
        /* Phones: the photo fills the whole screen below the header */
        .fb__img { display: block; width: 100%; height: calc(100svh - 64px); min-height: 460px; object-fit: cover; }
        .fb__shade { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,0.38), rgba(0,0,0,0) 42%); pointer-events: none; }
        .fb__text { position: absolute; left: 0; right: 0; bottom: 6%; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 0 1rem; text-shadow: 0 1px 14px rgba(0,0,0,0.35); }
        .fb__title { font-size: 16px; line-height: 1.15; font-weight: 700; text-transform: uppercase; letter-spacing: 0; }
        .fb__cta { margin-top: 12px; font-size: 11px; font-weight: 400; text-transform: uppercase; letter-spacing: 0.02em; }
        .fb__link:hover .fb__cta, .fb__link:focus-visible .fb__cta { text-decoration: underline; text-underline-offset: 4px; }
        .fb__link:focus-visible { outline: 3px solid #000; outline-offset: -3px; }
        .fb--dark .fb__link { color: #111; }
        .fb--dark .fb__text { text-shadow: 0 1px 14px rgba(255,255,255,0.35); }

        @media (min-width: 768px) {
          .fb__img { height: auto; min-height: 0; aspect-ratio: 2 / 1; max-height: 100svh; }
          .fb__text { bottom: 8%; }
          .fb__title { font-size: 28px; }
          .fb__cta { margin-top: 18px; font-size: 14px; }
        }
      `}</style>
    </section>
  );
}
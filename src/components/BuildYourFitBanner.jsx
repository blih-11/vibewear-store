import { Link } from 'react-router-dom';

// Home page promo for the Build Your Fit studio (/studio).
// To change the wording or the picture, edit the values below. The image lives in /public/images/.
// Tip: a screenshot of your best fit from the studio itself makes the best picture (portrait, about 4:5).
const KICKER = 'NEW · 3D FIT STUDIO';
const TITLE = 'BUILD YOUR FIT';
const COPY = 'Mix any top with any bottom on a 3D model, try different skin tones, then add the whole fit to your bag in one tap.';
const CTA = 'START BUILDING';
const IMAGE = '/images/build-your-fit.webp';

export default function BuildYourFitBanner({ kicker = KICKER, title = TITLE, copy = COPY, cta = CTA, image = IMAGE, to = '/studio' }) {
  return (
    <section className="byf" aria-label={title}>
      <div className="byf__inner">
        <div className="byf__text">
          <span className="byf__kicker">{kicker}</span>
          <h2 className="byf__title">{title}</h2>
          <p className="byf__copy">{copy}</p>
          <Link to={to} className="byf__cta">{cta}</Link>
        </div>
        <Link to={to} className="byf__media" aria-label={title} tabIndex={-1}>
          <img src={image} alt="A 3D model wearing a Vibewear fit" loading="lazy" width="800" height="1000" />
        </Link>
      </div>

      <style>{`
        .byf { margin-top: 2.5rem; background: #f4f3f0; font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; overflow: hidden; }
        .byf__inner { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column-reverse; align-items: center; }
        .byf__text { padding: 1.75rem 1.5rem 2.75rem; text-align: center; display: flex; flex-direction: column; align-items: center; }
        .byf__kicker { font-size: 10px; letter-spacing: .18em; color: #777; font-weight: 600; }
        .byf__title { margin: .6rem 0 0; font-size: 26px; line-height: 1.1; font-weight: 800; letter-spacing: .02em; color: #000; }
        .byf__copy { margin: .9rem 0 0; max-width: 30rem; font-size: 13px; line-height: 1.6; color: #444; }
        .byf__cta { margin-top: 1.4rem; display: inline-block; background: #000; color: #fff; text-decoration: none; font-size: 11px; font-weight: 700; letter-spacing: .14em; padding: 15px 30px; border: 1px solid #000; transition: background .2s, color .2s; }
        .byf__cta:hover, .byf__cta:focus-visible { background: #fff; color: #000; }
        .byf__media { display: block; width: min(78vw, 360px); margin-top: 1.5rem; }
        .byf__media img { display: block; width: 100%; height: auto; }

        @media (min-width: 768px) {
          .byf__inner { flex-direction: row; justify-content: space-between; gap: 2rem; padding: 0 2rem; min-height: 560px; }
          .byf__text { flex: 1 1 50%; align-items: flex-start; text-align: left; padding: 3rem 0 3rem 2rem; }
          .byf__title { font-size: clamp(34px, 4.2vw, 56px); }
          .byf__copy { font-size: 15px; }
          .byf__media { flex: 1 1 45%; width: auto; max-width: 480px; margin: 0; align-self: flex-end; }
        }
      `}</style>
    </section>
  );
}
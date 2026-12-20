import { Link } from 'react-router-dom';

// "Discover more" category tiles: light grey tiles, product photo in the middle,
// category name in capitals at the bottom left.
//   Phone: 2 per row.   Desktop: 4 per row.
// Each tile goes to /products?filter=<id>. The id must match the category's slug in the admin.
export default function CategoryShowcase({
  heading = 'DISCOVER MORE',
  categories = [
    { id: 'tees',        label: 'Graphic Tees', image: '/images/products/img_72.png' },
    { id: 'bottoms',     label: 'Bottoms',      image: '/images/products/img_70.png' },
    { id: 'shoes',       label: 'SHOES',        image: '/images/products/img_73.png' },
    { id: 'accessories', label: 'Accessories',  image: '/images/products/img_68.jpg' },
  ],
}) {
  return (
    <section className="cs">
      <div className="cs__inner">
        <h2 className="cs__heading">{heading}</h2>

        <div className="cs__grid">
          {categories.map(cat => (
            <Link key={cat.id} to={`/products?filter=${cat.id}`} className="cs__tile">
              <span className="cs__imgwrap">
                {cat.image && <img src={cat.image} alt="" loading="lazy" />}
              </span>
              <span className="cs__label">{cat.label}</span>
            </Link>
          ))}
        </div>
      </div>

      <style>{`
        .cs { background: #fff; padding: 2.5rem 0 1rem; font-family: 'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif; }
        .cs__inner { max-width: 1400px; margin: 0 auto; padding: 0 1rem; }
        .cs__heading { margin: 0 0 14px; font-size: 12px; line-height: 1.2; font-weight: 400; letter-spacing: 0.03em; text-transform: uppercase; color: #111; }
        .cs__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
        .cs__tile { position: relative; display: flex; flex-direction: column; aspect-ratio: 2 / 3; background: #f2f2f2; overflow: hidden; text-decoration: none; color: #111; }
        /* 'darken' lets a photo's light background disappear into the tile, so no box shows round the product. */
        .cs__imgwrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 9% 12% 0; }
        .cs__imgwrap img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; mix-blend-mode: darken; }
        .cs__label { padding: 0 12px 12px; font-size: 12px; line-height: 1.2; letter-spacing: 0.05em; text-transform: uppercase; }
        .cs__tile:hover .cs__label, .cs__tile:focus-visible .cs__label { text-decoration: underline; text-underline-offset: 4px; }

        @media (min-width: 900px) {
          .cs { padding: 3.5rem 0 1rem; }
          .cs__inner { padding: 0 1.5rem; }
          .cs__heading { font-size: 16px; margin-bottom: 18px; }
          .cs__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 15px; }
          .cs__label { padding: 0 15px 18px; font-size: 17px; }
        }
      `}</style>
    </section>
  );
}
import { useEffect, useRef, useState } from 'react';
import { useCountry } from '../context/CountryContext';
import { COUNTRIES } from '../data/countries';

const Flag = ({ code }) => (
  <img src={`https://flagcdn.com/24x18/${code.toLowerCase()}.png`} alt="" width="18" height="13.5" loading="lazy"
    style={{ display: 'block', borderRadius: 2 }} />
);

// Footer button showing the delivery country. Every country pays in cedis.
export default function CountryPicker() {
  const { country, setCountry } = useCountry();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const q = search.trim().toLowerCase();
  const matches = q ? COUNTRIES.filter(c => c.name.toLowerCase().includes(q)) : COUNTRIES;

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => { setOpen(o => !o); setSearch(''); }} aria-expanded={open}
        aria-label={`Country: ${country.name}. Currency: Ghana cedis. Change country`}
        className="flex items-center gap-2 text-gray-400 hover:text-black transition-colors"
        style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }}>
        <Flag code={country.code} />
        <span>{country.name} · GHS ₵</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div className="absolute bottom-full mb-2 left-0 sm:left-auto sm:right-0 z-40 w-72 max-w-[85vw] bg-white border border-gray-200 rounded-xl shadow-xl p-2">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search country"
            aria-label="Search country"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-base sm:text-sm text-black outline-none focus:border-black" />
          <ul className="max-h-60 overflow-y-auto mt-1">
            {matches.map(c => (
              <li key={c.code}>
                <button type="button" onClick={() => { setCountry(c.code); setOpen(false); }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-sm hover:bg-gray-100 ${c.code === country.code ? 'bg-gray-100 font-medium' : ''}`}>
                  <Flag code={c.code} />
                  <span className="flex-1 min-w-0 text-black truncate">{c.name}</span>
                  <span className="text-gray-400 text-xs shrink-0">GHS ₵</span>
                </button>
              </li>
            ))}
            {!matches.length && <li className="px-3 py-3 text-sm text-gray-400">No country found</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

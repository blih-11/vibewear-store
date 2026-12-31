import { useEffect, useRef, useState } from 'react';

// Address box with suggestions from Geoapify. Typing by hand always works:
// without a key, or when nothing matches, it is an ordinary input.
const KEY = import.meta.env.VITE_GEOAPIFY_KEY;

const toAddress = (r) => ({
  address: r.address_line1 || r.formatted || '',
  city: r.city || r.town || r.village || r.suburb || r.county || '',
  stateRegion: r.state || '',
  postalCode: r.postcode || '',
});

export default function AddressInput({ value, countryCode, onType, onPick, className }) {
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState(''); // only set by typing, so autofill and picks don't search

  useEffect(() => {
    if (!KEY || !query.trim()) { setResults([]); return; }
    const stop = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        text: query.trim(), filter: `countrycode:${countryCode.toLowerCase()}`,
        format: 'json', limit: '5', apiKey: KEY,
      });
      fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, { signal: stop.signal })
        .then(r => (r.ok ? r.json() : { results: [] }))
        .then(d => { setResults(d.results || []); setActive(-1); })
        .catch(() => {});
    }, 300);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [query, countryCode]);

  const close = () => { setResults([]); setQuery(''); };
  const pick = (r) => { onPick(toAddress(r)); close(); };

  const onKeyDown = (e) => {
    if (!results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => (a + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a <= 0 ? results.length - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(results[active]); }
    else if (e.key === 'Escape') close();
  };

  return (
    <>
      <div className="flex items-center gap-2">
      <input value={value} onChange={e => { onType(e.target.value); setQuery(e.target.value); }}
        onKeyDown={onKeyDown} onBlur={close} className={className}
        autoComplete={KEY ? 'off' : 'address-line1'} placeholder="Start typing your address" />
        <svg className="w-4 h-4 text-gray-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" strokeWidth="1.8"/><path strokeLinecap="round" strokeWidth="1.8" d="m20 20-3.5-3.5"/>
        </svg>
      </div>
      {results.length > 0 && (
        <div className="absolute z-30 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl overflow-hidden">
          <p className="px-3.5 pt-2.5 pb-1 text-[11px] text-gray-400">Suggestions</p>
          {results.map((r, i) => (
            <button type="button" key={r.place_id || i}
              // keep the input focused, otherwise it closes the list before the click lands
              onPointerDown={e => e.preventDefault()} onClick={() => pick(r)}
              className={`block w-full text-left px-3.5 py-2.5 text-sm ${i === active ? 'bg-gray-100' : 'hover:bg-gray-50'}`}>
              <span className="text-black">{r.address_line1 || r.formatted}</span>
              {r.address_line2 && <span className="text-gray-400"> {r.address_line2}</span>}
            </button>
          ))}
          <p className="px-3.5 py-1.5 text-[10px] text-gray-400 border-t border-gray-100">
            <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer" onPointerDown={e => e.preventDefault()}>Powered by Geoapify</a>
            {' · © '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" onPointerDown={e => e.preventDefault()}>OpenStreetMap contributors</a>
          </p>
        </div>
      )}
    </>
  );
}

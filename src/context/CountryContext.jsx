import { createContext, useContext, useEffect, useState } from 'react';
import { findCountry } from '../data/countries';

// The customer's delivery country. It starts from where they are browsing from and
// they can change it (footer or checkout). Prices stay in cedis everywhere.
const KEY = 'vw_country';
const read = () => { try { return findCountry(localStorage.getItem(KEY))?.code || null; } catch { return null; } };

const CountryContext = createContext(null);

export function CountryProvider({ children }) {
  const [chosen, setChosen] = useState(read);
  const [detected, setDetected] = useState(null);

  useEffect(() => {
    if (chosen) return;
    fetch('/api/geo')
      .then(r => r.json())
      .then(d => setDetected(findCountry(d.country)?.code || null))
      .catch(() => {}); // not on Netlify (local testing) or blocked: stays Ghana
  }, []);

  const setCountry = (code) => {
    setChosen(code);
    try { localStorage.setItem(KEY, code); } catch { /* private window: lasts until reload */ }
  };

  const country = findCountry(chosen || detected || 'GH');

  return <CountryContext.Provider value={{ country, setCountry }}>{children}</CountryContext.Provider>;
}

export const useCountry = () => useContext(CountryContext);

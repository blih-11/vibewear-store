import { useState, useEffect } from 'react';
import { shopCategories as staticCategories } from '../data/categories';
import { fetchCategories } from '../lib/api';

// Live shop categories — fetched from the server so categories created in the
// admin panel show up here without a redeploy. Falls back to the static list
// in data/categories.js only if the request fails, so deleted categories don't flash up.
export function useShopCategories() {
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    fetchCategories({ type: 'category' })
      .then(res => {
        if (!res.success) return setCategories(staticCategories);
        setCategories(res.categories.map(c => ({ id: c.slug, label: c.name })));
      })
      .catch(() => setCategories(staticCategories));
  }, []);

  return categories;
}
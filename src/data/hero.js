// Home page hero: a sliding row of photos with nothing written on top.
// To change the photos, put them in /public/images/hero/ and edit this list.
// They look best as full-length shots on a plain white background, all the same size.
export const HERO_SLIDES = [3, 4, 1, 2, 5, 6].map(n => ({ image: `/images/hero/look-${n}.webp` }));

// Used by every slide unless the slide sets its own.
export const HERO_TEXT = {
  label: 'VIBEWEAR',
  cta: 'SHOP NOW',
  href: '/products',
};

export const HERO_SETTINGS = {
  autoplayMs: 5500, // how long each slide stays on screen
  pinned: true,     // true = the photo stays in place and the page scrolls over it. false = it scrolls away normally.
};
// Home page hero slider. Each slide is a full-width photo with a small label, a headline and a
// SHOP NOW button. To change the wording, edit `title` on a slide. To add a slide, copy one block.
//
//   image        photo for big screens      (put files in /public/images/hero/)
//   mobileImage  photo for phones (optional, falls back to `image`)
//   position     which part of the photo stays in view on phones ("center top", "center 35%" ...)
//   positionDesktop  same, for big screens (optional, falls back to `position`)
//   title        the headline for this slide
//   label / cta / href   optional per-slide overrides of the defaults in HERO_TEXT

export const HERO_SLIDES = [
  
  {
    image: '/images/hero/shini-wide.webp', // wide version: the whole figure to the waist on big screens
    mobileImage: '/images/hero/shini-mobile-2.jpg', // tighter crop for phones: figure larger, shoulders to the edges
    position: 'center 30%',
    positionDesktop: 'center 35%',
    title: 'Specially Curated',
  },
  {
    image: '/images/hero/mix-desktop.jpg',
    mobileImage: '/images/hero/mix-mobile.png',
    position: 'center top',
    positionDesktop: 'center center',
    title: 'For Those With An Eye For Style',
  },
];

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
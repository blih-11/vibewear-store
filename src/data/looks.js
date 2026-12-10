// Shop the Look: the photos shown on the home page when no outfits have been created
// in the admin yet (Admin > Fits). Once the admin has Fits, those are shown instead.
//
// `items` are the products worn in each photo. Write each one as part of the product's
// NAME exactly as it appears in your store (capitals don't matter). The first product
// whose name contains that text is used. Leave `items` empty and the panel will say the
// pieces are coming soon.
//
// What is in each photo, to help you pick the products:
//   look-1: Def Leppard tee, washed black denim shorts, black Project cap, green Blackarmada bag, sage Converse high-tops
//   look-2: yellow textured camp shirt, blue-grey carpenter shorts, black retro sneakers, black sunglasses
//   look-3: yellow Rivington "Metanoia" tee, black pleated shorts, red sneakers, navy "Drive Time" cap
//   look-4: grey printed portrait tee, washed black jeans with chain, black and white sneakers
export const DEFAULT_LOOKS = [
  { id: 'look-1', name: 'Look 1', image: '/images/looks/look-1.jpg', items: [] },
  { id: 'look-2', name: 'Look 2', image: '/images/looks/look-2.jpg', items: [] },
  { id: 'look-3', name: 'Look 3', image: '/images/looks/look-3.jpg', items: [] },
  { id: 'look-4', name: 'Look 4', image: '/images/looks/look-4.jpg', items: [] },
];
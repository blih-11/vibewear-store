// Tells the Navbar whether the hero behind it is light (so it should use dark text and logo) or dark/photo (white text).
// The rack hero turns this on while it is showing; if it falls back to the photo slider it turns it off again.
import { useSyncExternalStore } from 'react';

let light = false;
const listeners = new Set();
export function setLightHero(value) {
  if (light === value) return;
  light = value;
  listeners.forEach((l) => l());
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function useLightHero() {
  return useSyncExternalStore(subscribe, () => light, () => false);
}
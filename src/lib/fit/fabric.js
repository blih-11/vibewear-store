// fabric.js: gives a garment the surface of real cloth.
//
// Flat colour + a photo looks like a sticker on a mannequin. Real cloth has a knit or woven surface, a soft
// fuzzy sheen where it turns away from the light, and its own shininess. This file makes that, with no image
// files to ship: the weave is generated in code (a 128 x 128 normal map, about 64 KB).
//
//   const fabric = createFabric('denim');          // or 'jersey' | 'twill' | 'corduroy'; null if the name is unknown
//   applyFabric(material, fabric, { channel: 1 }); // once per material of the garment
//
// Scale: the garment GLBs from CLO have their original UVs in MILLIMETRES of flat fabric, so one weave tile
// (tileMm) really is that many millimetres of cloth, the same size on every panel.
//   channel 1 = the garment's original UVs kept in the "uv1" attribute (used by photoDress, which replaces
//               the main UVs with photo coordinates)
//   channel 0 = the garment's own UVs (used when the garment is not wrapped with photos)
// Needs three r151 or newer (per-texture UV channels). On older versions the weave is skipped and only the
// roughness / sheen change.
//
// To tune a fabric, edit FABRICS below:
//   tileMm       size of one weave tile in mm. Bigger = a coarser, more visible weave.
//   normalScale  how strongly the weave catches the light (0 = none).
//   roughness    0 = glossy, 1 = matte.
//   sheen        soft fuzz at glancing angles (0 = off). Only on MeshPhysicalMaterial. Off for every fabric
//                because it greyed dark clothes, and the colour has to match the product.

import * as THREE from 'three';

export const FABRICS = {
  jersey: { pattern: 'knit',  tileMm: 36, normalScale: 0.55, roughness: 0.90, sheen: 0, sheenRoughness: 0.70, sheenColor: 0xd8d8d8 },
  denim:  { pattern: 'twill', tileMm: 40, normalScale: 0.90, roughness: 0.82, sheen: 0, sheenRoughness: 0.80, sheenColor: 0xbfc8d8 },
  twill:  { pattern: 'twill', tileMm: 40, normalScale: 0.70, roughness: 0.86, sheen: 0, sheenRoughness: 0.80, sheenColor: 0xd8d8d8 },
  // Corduroy: vertical ribs (wales), 6 mm apart, a little chunkier than real so they show at full-fit view.
  corduroy: { pattern: 'cord', tileMm: 48, normalScale: 1.30, roughness: 0.92, sheen: 0, sheenRoughness: 0.60, sheenColor: 0xd8d8d8 },
};

const SIZE = 128;      // weave tile resolution in pixels (power of two)
const BUMP = 2.0;      // slope strength baked into the normal map; fabric.normalScale then scales it at run time
const GRAIN = 0.18;    // fine random grain, so the weave isn't machine-perfect

// Deterministic hash noise, 0..1. Per pixel, so it tiles perfectly.
const rand = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const tri = (t) => Math.abs(t - Math.floor(t) - 0.5) * 2; // triangle wave, period 1, range 0..1

// Height patterns, u and v in [0, 1). Whole numbers of repeats, so every pattern tiles seamlessly.
const PATTERNS = {
  // Corduroy: rounded ribs running down the length of the cloth (v), 8 per tile across it (u).
  cord: (u) => Math.pow(Math.sin(Math.PI * ((8 * u) % 1)), 0.6),
  // Jersey knit: columns of small V-shaped stitches.
  knit: (u, v) => 0.5 + 0.5 * Math.cos((10 * v + 0.5 * tri(8 * u)) * Math.PI * 2),
  // Twill (denim, cargo): fine diagonal ribs plus the over/under of the threads.
  twill: (u, v) => {
    const n = 20, tau = Math.PI * 2;
    const rib = 0.5 + 0.5 * Math.sin(n * (u + v) * tau);
    const thread = 0.5 + 0.5 * Math.sin(n * u * tau) * Math.sin(n * v * tau);
    return 0.65 * rib + 0.35 * thread;
  },
};

const cache = new Map(); // pattern name -> Uint8Array (shared data; each garment still gets its own texture object)

function buildNormalData(pattern) {
  if (cache.has(pattern)) return cache.get(pattern);
  const fn = PATTERNS[pattern];
  const h = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      h[y * SIZE + x] = fn(x / SIZE, y / SIZE) + (rand(x, y) - 0.5) * GRAIN;
    }
  }
  const at = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]; // wraps: tileable
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * 0.5 * BUMP;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * 0.5 * BUMP;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * SIZE + x) * 4;
      data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  cache.set(pattern, data);
  return data;
}

// A fabric for one garment: its look profile plus a weave normal map. Dispose fabric.normalMap if the garment
// is thrown away before the material takes it (once on a material, disposing the material disposes it).
export function createFabric(name) {
  const profile = FABRICS[name];
  if (!profile) return null;
  const tex = new THREE.DataTexture(buildNormalData(profile.pattern), SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { name, profile, normalMap: tex };
}

export function applyFabric(material, fabric, { channel = 0 } = {}) {
  if (!material || !fabric) return;
  const p = fabric.profile;
  material.roughness = p.roughness;
  if (material.isMeshPhysicalMaterial) {
    material.sheen = p.sheen;
    material.sheenRoughness = p.sheenRoughness;
    material.sheenColor = new THREE.Color(p.sheenColor);
  }
  const tex = fabric.normalMap;
  if ('channel' in tex) {                      // three r151+
    tex.channel = channel;
    tex.repeat.set(1 / p.tileMm, 1 / p.tileMm);
    material.normalMap = tex;
    material.normalScale.set(p.normalScale, p.normalScale);
  }
  material.needsUpdate = true;
}
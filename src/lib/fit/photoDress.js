// photoDress.js: dress a template garment from a product's own photos, automatically.
//
//   await dressFromPhotos(garmentGroup, { frontUrl, backUrl })
//
// No per-product 3D work and no hand-cut artwork. What it does:
//   1. Loads the front (and optionally back) product photo.
//   2. If the photo has no transparency, removes a plain background (flood fill from the edges).
//   3. Finds the garment's outline in each photo and its main fabric colour.
//   4. Wraps the photo around the template: every point on the 3D garment looks up the matching
//      point in the photo (front photo on the front half, back photo on the back half), so graphics,
//      patches, prints, washes and colour all come across. Anywhere the photo has nothing (template
//      is bigger than the product) is filled with the fabric colour, so the garment is never see-through.
//
// The template only has to be modelled once per garment type (tee, hoodie, pants...). It is fitted to
// the avatar by construction; the product photos supply everything else.

import * as THREE from 'three';

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';           // Cloudinary & co. send CORS headers; required to read pixels
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`photoDress: could not load ${url}`));
    img.src = url;
  });
}

// Remove a plain studio background when the photo has no alpha: flood fill inward from the border,
// treating colours close to the border colour as background.
function removePlainBackground(px, w, h, tol = 36) {
  let r = 0, g = 0, b = 0, n = 0;
  const sample = (x, y) => { const i = (y * w + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; };
  for (let x = 0; x < w; x += 8) { sample(x, 0); sample(x, h - 1); }
  for (let y = 0; y < h; y += 8) { sample(0, y); sample(w - 1, y); }
  r /= n; g /= n; b /= n;
  // tol is the allowed total RGB difference from the border colour. Kept small so a white tee on a white
  // backdrop isn't eaten (for those, upload a transparent cut-out).
  const near = (i) => Math.abs(px[i] - r) + Math.abs(px[i + 1] - g) + Math.abs(px[i + 2] - b) < tol;
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = y * w + x;
    if (seen[k] || !near(k * 4)) return;
    seen[k] = 1; stack.push(k);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const k = stack.pop(), x = k % w, y = (k / w) | 0;
    px[k * 4 + 3] = 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
}

// Outline + main colour of the garment in a photo.
function analyse(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;

  let minA = 255;
  for (let i = 3; i < px.length; i += 4 * 37) if (px[i] < minA) minA = px[i];
  if (minA > 250) { removePlainBackground(px, w, h); ctx.putImageData(data, 0, 0); }

  // Clean the cut-out edge: background removal leaves a 1-2px fringe of half-background pixels, so peel
  // them off, remember the clean silhouette (used to fit the template to the product's shape), then bleed
  // the fabric's own colours a few pixels outward so a lookup that lands just outside never shows flat fill.
  const mask = cleanEdges(px, w, h);
  ctx.putImageData(data, 0, 0);

  // Rows that really belong to the garment body (ignores drawcords, tags, hangers: thin things).
  const rows = new Uint32Array(h);
  for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) n++; rows[y] = n; }
  const maxRow = Math.max(...rows);
  let y0 = 0, y1 = h - 1;
  while (y0 < h && rows[y0] < maxRow * 0.3) y0++;
  while (y1 > 0 && rows[y1] < maxRow * 0.3) y1--;
  let x0 = w, x1 = 0;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; }

  // Main fabric colour: the most common colour (quantised) among opaque pixels in the body.
  const bins = new Map();
  for (let y = y0; y <= y1; y += 3) for (let x = x0; x <= x1; x += 3) {
    const i = (y * w + x) * 4;
    if (px[i + 3] < 200) continue;
    const key = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
    const b = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    b.n++; b.r += px[i]; b.g += px[i + 1]; b.b += px[i + 2];
    bins.set(key, b);
  }
  let best = null;
  bins.forEach((b) => { if (!best || b.n > best.n) best = b; });
  const fill = best ? `rgb(${Math.round(best.r / best.n)},${Math.round(best.g / best.n)},${Math.round(best.b / best.n)})` : '#222';

  return { canvas: c, w, h, body: { x0, x1, y0, y1 }, fill, mask };
}


// Peel the fringe, keep the clean silhouette as a mask, then bleed colour outward. Edits px in place.
function cleanEdges(px, w, h, peel = 2, bleed = 8) {
  const n = w * h;
  let mask = new Uint8Array(n);
  for (let k = 0; k < n; k++) mask[k] = px[k * 4 + 3] > 128 ? 1 : 0;
  for (let it = 0; it < peel; it++) {
    const next = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = y * w + x;
      next[k] = mask[k] && mask[k - 1] && mask[k + 1] && mask[k - w] && mask[k + w] ? 1 : 0;
    }
    mask = next;
  }
  for (let k = 0; k < n; k++) if (!mask[k]) px[k * 4 + 3] = 0;
  // bleed: each pass gives transparent pixels that touch a filled one the average of their filled neighbours
  let have = Uint8Array.from(mask);
  for (let it = 0; it < bleed; it++) {
    const add = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = y * w + x;
      if (have[k]) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (const j of [k - 1, k + 1, k - w, k + w]) if (have[j]) { r += px[j * 4]; g += px[j * 4 + 1]; b += px[j * 4 + 2]; c++; }
      if (c) add.push(k, r / c, g / c, b / c);
    }
    if (!add.length) break;
    for (let i = 0; i < add.length; i += 4) {
      const k = add[i]; px[k * 4] = add[i + 1]; px[k * 4 + 1] = add[i + 2]; px[k * 4 + 2] = add[i + 3]; px[k * 4 + 3] = 255; have[k] = 1;
    }
  }
  return mask;
}

// Horizontal runs [left, right] of "garment" pixels on one row, ignoring specks and healing hairline gaps.
function rowRuns(mask, w, y, minW, gap) {
  const runs = [];
  let start = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && mask[y * w + x];
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      if (runs.length && start - runs[runs.length - 1][1] <= gap) runs[runs.length - 1][1] = x - 1;
      else runs.push([start, x - 1]);
      start = -1;
    }
  }
  return runs.filter((r) => r[1] - r[0] >= minW);
}

// The template's front silhouette as rows of runs, in 0..1 coordinates across its bounding box.
function templateRuns(group, box, rows = 420, W = 360) {
  const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y;
  const H = rows;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  group.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index;
    const count = idx ? idx.count : pos.count;
    for (let t = 0; t + 2 < count; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(mesh.matrixWorld);
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const X = ((v[k].x - box.min.x) / sx) * W, Y = (1 - (v[k].y - box.min.y) / sy) * H;
        if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  });
  const d = ctx.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) m[k] = d[k * 4 + 3] > 110 ? 1 : 0;
  const out = [];
  for (let y = 0; y < H; y++) out.push(rowRuns(m, W, y, 2, 3).map(([l, r]) => [l / (W - 1), r / (W - 1)]));
  return out;
}
const mirrorRuns = (runs) => runs.map((row) => row.map(([l, r]) => [1 - r, 1 - l]).reverse());

/**
 * @param {THREE.Object3D} group  the garment template, already in the scene (so its world matrices are right)
 * @param {{frontUrl:string, backUrl?:string}} photos
 * @returns {Promise<{ colour:string, texture:THREE.Texture } | null>}  null if it was superseded (isStale)
 */
export async function dressFromPhotos(group, { frontUrl, backUrl }, { isStale, warp } = {}) {
  const [fImg, bImg] = await Promise.all([
    loadImage(frontUrl),
    backUrl ? loadImage(backUrl).catch(() => null) : null,   // a missing back photo just means the front is used
  ]);
  if (isStale?.()) return null;
  const F = analyse(fImg);
  const B = bImg ? analyse(bImg) : null;

  // One atlas texture: front photo on the left, back photo on the right (a single material, no seams to manage).
  const H = 1024, gutter = 16;
  const fw = Math.round(F.w * (H / F.h));
  const bw = B ? Math.round(B.w * (H / B.h)) : 0;
  const AW = fw + (B ? gutter + bw : 0);
  const atlas = document.createElement('canvas'); atlas.width = AW; atlas.height = H;
  const actx = atlas.getContext('2d');
  actx.fillStyle = F.fill; actx.fillRect(0, 0, AW, H);
  actx.drawImage(F.canvas, 0, 0, fw, H);
  if (B) actx.drawImage(B.canvas, fw + gutter, 0, bw, H);

  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;

  const side = (S, x0px) => {
    const k = H / S.h;                                   // photo px -> atlas px
    return (nx, ny) => {                                // nx: 0 left..1 right (as seen), ny: 0 bottom..1 top
      const px = S.body.x0 + nx * (S.body.x1 - S.body.x0);
      const py = S.body.y1 - ny * (S.body.y1 - S.body.y0);
      return [(x0px + px * k) / AW, 1 - (py * k) / H];
    };
  };

  // "silhouette" warp (pants, skirts: anything whose outline differs from the template's): instead of one
  // box-to-box stretch, each row of the template is stretched onto the same row of the photo's garment, leg by
  // leg, so the template's edges always land on the product's edges (flares, tapers, wide legs).
  group.updateMatrixWorld(true);
  const tBox = new THREE.Box3().setFromObject(group);
  const tRows = warp === 'silhouette' ? templateRuns(group, tBox) : null;
  const sideWarp = (S, x0px, tpl) => {
    const k = H / S.h;
    const minW = S.w * 0.012, gap = S.w * 0.012;
    const cache = new Map();
    const photoRuns = (py) => {
      if (!cache.has(py)) cache.set(py, rowRuns(S.mask, S.w, py, minW, gap));
      return cache.get(py);
    };
    return (nx, ny) => {
      const py = Math.max(S.body.y0, Math.min(S.body.y1, Math.round(S.body.y1 - ny * (S.body.y1 - S.body.y0))));
      const T = tpl[Math.max(0, Math.min(tpl.length - 1, Math.round((1 - ny) * (tpl.length - 1))))];
      const P = photoRuns(py);
      let px;
      if (T.length && P.length) {
        let tl, tr, pl, pr;
        if (T.length === P.length) {
          let best = 0, bd = Infinity;                   // the template leg this point belongs to (nearest if outside)
          T.forEach(([l, r], i) => { const d = nx < l ? l - nx : nx > r ? nx - r : 0; if (d < bd) { bd = d; best = i; } });
          [tl, tr] = T[best]; [pl, pr] = P[best];
        } else {                                         // legs touch in one but not the other: use the outer edges
          tl = T[0][0]; tr = T[T.length - 1][1]; pl = P[0][0]; pr = P[P.length - 1][1];
        }
        const t = tr > tl ? Math.max(0, Math.min(1, (nx - tl) / (tr - tl))) : 0.5;
        px = pl + t * (pr - pl);
      } else {
        px = S.body.x0 + nx * (S.body.x1 - S.body.x0);
      }
      return [(x0px + px * k) / AW, 1 - (py * k) / H];
    };
  };
  const front = tRows ? sideWarp(F, 0, tRows) : side(F, 0);
  const back = B ? (tRows ? sideWarp(B, fw + gutter, mirrorRuns(tRows)) : side(B, fw + gutter)) : null;

  const box = tBox;
  const zMid = (box.min.z + box.max.z) / 2;
  const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y;

  const v = new THREE.Vector3();
  const materials = [];
  group.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let t = 0; t + 2 < pos.count; t += 3) {
      const w3 = [0, 1, 2].map((k) => v.fromBufferAttribute(pos, t + k).applyMatrix4(mesh.matrixWorld).clone());
      const isBack = !!back && (w3[0].z + w3[1].z + w3[2].z) / 3 < zMid;
      for (let k = 0; k < 3; k++) {
        let nx = (w3[k].x - box.min.x) / sx;
        const ny = (w3[k].y - box.min.y) / sy;
        const [u, vv] = isBack ? back(1 - nx, ny) : front(nx, ny);   // seen from behind, left/right swap
        uv[(t + k) * 2] = u; uv[(t + k) * 2 + 1] = vv;
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    mesh.geometry.dispose();
    mesh.geometry = geo;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose()); else mesh.material?.dispose();
    mesh.material = mat;
    materials.push(mat);
  });
  return { colour: F.fill, texture: tex };
}

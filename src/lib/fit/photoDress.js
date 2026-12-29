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
//      patches, prints, washes and colour all come across. With no back photo the back is plain fabric
//      colour (reusing the front would mirror its print). Anywhere the photo has nothing (template
//      is bigger than the product) is filled with the fabric colour, so the garment is never see-through.
//
// Options: { isStale, fabric, atlasHeight, mode }.  mode: 'wrap' (default) wraps the photo as described above; 'colour' skips the
// wrapping and just uses the photo's main fabric colour on the template, with the fabric surface. Use it for plain
// fabrics (corduroy, chinos): a flat-lay photo has creases and shading baked in, and stretching it over legs looks blotchy.  fabric = createFabric(...) from fabric.js gives the cloth a knit/woven
// surface and soft sheen (the garment's original millimetre UVs are kept in the 'uv1' attribute for it).
// atlasHeight = pixel height of the photo atlas (default 1280; higher = sharper prints, more GPU memory).
//
// The template only has to be modelled once per garment type (tee, hoodie, pants...). It is fitted to
// the avatar by construction; the product photos supply everything else.

import * as THREE from 'three';
import { applyFabric } from './fabric.js';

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

  return { canvas: c, w, h, body: { x0, x1, y0, y1 }, fill };
}

// Cut every triangle that crosses the front/back divide, so the two photos meet in a clean line instead of a
// zigzag of whole triangles. All attributes (position, normal, UVs) are interpolated at the cut.
function splitAtZ(geo, matrixWorld, zMid, axis = 'z') {
  const names = Object.keys(geo.attributes);
  const out = Object.fromEntries(names.map((n) => [n, []]));
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  const read = (i) => ({
    d: p.fromBufferAttribute(pos, i).applyMatrix4(matrixWorld)[axis] - zMid,
    at: Object.fromEntries(names.map((n) => {
      const a = geo.attributes[n];
      return [n, Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c))];
    })),
  });
  const mix = (a, b) => {
    const t = a.d / (a.d - b.d);
    return { d: 0, at: Object.fromEntries(names.map((n) => [n, a.at[n].map((v, c) => v + (b.at[n][c] - v) * t)])) };
  };
  const emit = (...verts) => verts.forEach((v) => names.forEach((n) => out[n].push(...v.at[n])));

  for (let t = 0; t + 2 < pos.count; t += 3) {
    const v = [read(t), read(t + 1), read(t + 2)];
    // the corner that is alone on its side of the divide
    const k = [0, 1, 2].find((i) => v[i].d * v[(i + 1) % 3].d < 0 && v[i].d * v[(i + 2) % 3].d < 0);
    if (k === undefined) { emit(...v); continue; }
    const a = v[k], b = v[(k + 1) % 3], c = v[(k + 2) % 3];
    const ab = mix(a, b), ac = mix(a, c);
    emit(a, ab, ac);
    emit(ab, b, c);
    emit(ab, c, ac);
  }

  const result = new THREE.BufferGeometry();
  names.forEach((n) => result.setAttribute(n, new THREE.Float32BufferAttribute(out[n], geo.attributes[n].itemSize)));
  return result;
}

// Bottoms only: fit the photo to the template's outline, row by row and leg by leg, so a narrow photo still
// reaches the sides of a wider template (no flat panels there).
// photoRows(S)(ny, side) -> [left, right] in photo pixels for that height (ny: 0 bottom..1 top), side 0 = left leg.
function photoRows(S) {
  const { x0, x1, y0, y1 } = S.body;
  const px = S.canvas.getContext('2d').getImageData(0, 0, S.w, S.h).data;
  const ROWS = 96;
  const mid = (x0 + x1) / 2, reach = (x1 - x0) * 0.2;
  const table = [];
  for (let r = 0; r <= ROWS; r++) {
    const y = Math.min(y1, Math.max(y0, Math.round(y1 - (r / ROWS) * (y1 - y0))));
    const solid = (x) => px[(y * S.w + x) * 4 + 3] > 128;
    let left = x0, right = x1;
    while (left < x1 && !solid(left)) left++;
    while (right > left && !solid(right)) right--;
    // widest see-through gap near the middle = the space between the legs
    let gs = 0, ge = 0, start = -1;
    for (let x = Math.round(mid - reach); x <= Math.round(mid + reach); x++) {
      if (!solid(x)) { if (start < 0) start = x; if (x - start > ge - gs) { gs = start; ge = x; } } else start = -1;
    }
    const split = ge - gs > 2;
    const inset = (a, b) => [a + (b - a) * 0.02, b - (b - a) * 0.02];
    table.push([inset(left, split ? gs : (left + right) / 2), inset(split ? ge : (left + right) / 2, right)]);
  }
  return (ny, side) => table[Math.round(Math.min(1, Math.max(0, ny)) * ROWS)][side];
}

// The template's own outline at each height: rows(ny, side) -> [minX, maxX] in world units.
function templateRows(group, box, cx) {
  const ROWS = 48;
  const height = box.max.y - box.min.y;
  const table = Array.from({ length: ROWS + 1 }, () => [[Infinity, -Infinity], [Infinity, -Infinity]]);
  const v = new THREE.Vector3();
  group.traverse((mesh) => {
    const pos = mesh.isMesh && mesh.geometry?.attributes?.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const cell = table[Math.round(((v.y - box.min.y) / height) * ROWS)]?.[v.x < cx ? 0 : 1];
      if (cell) { cell[0] = Math.min(cell[0], v.x); cell[1] = Math.max(cell[1], v.x); }
    }
  });
  return (ny, side) => {
    const r = Math.round(Math.min(1, Math.max(0, ny)) * ROWS);
    for (let d = 0; d <= ROWS; d++) {            // an empty row borrows its nearest neighbour
      const cell = table[r - d]?.[side][0] !== Infinity ? table[r - d]?.[side] : null;
      if (cell) return cell;
      if (table[r + d]?.[side][0] < Infinity) return table[r + d][side];
    }
    return [box.min.x, box.max.x];
  };
}

// Long sleeves: find each sleeve in the flat photo (shoulder to cuff) and lay it along the 3D arm, so the photo's
// sleeve follows the arm whatever way it was lying. photoSleeve(S, side) -> (t, s) => [px, py] or null.
// side: -1 = left of the picture, 1 = right. t: 0 shoulder .. 1 cuff. s: -1 underside .. 1 top of the arm.
function photoSleeve(S, side) {
  const { x0, x1, y0, y1 } = S.body;
  const px = S.canvas.getContext('2d').getImageData(0, 0, S.w, S.h).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < S.w && y < S.h && px[((y | 0) * S.w + (x | 0)) * 4 + 3] > 128;
  const W = x1 - x0, H = y1 - y0, cx = (x0 + x1) / 2;
  const shoulder = [cx + side * 0.24 * W, y0 + 0.17 * H];
  let cuff = null, best = 0;                       // the cuff is the outer point farthest from the shoulder
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      if (side * (x - cx) < 0.36 * W || !solid(x, y)) continue;
      const d = Math.hypot(x - shoulder[0], y - shoulder[1]);
      if (d > best) { best = d; cuff = [x, y]; }
    }
  }
  if (!cuff || best < 0.25 * H) return null;       // no long sleeve visible in this photo

  // the sleeve's width across the line shoulder -> point, measured at fraction t
  const across = (end, t) => {
    const dx = end[0] - shoulder[0], dy = end[1] - shoulder[1], len = Math.hypot(dx, dy);
    let n = [-dy / len, dx / len];
    if (n[0] * side < 0) n = [-n[0], -n[1]];       // n points to the outside (top of the arm)
    const c = [shoulder[0] + dx * t, shoulder[1] + dy * t];
    const reach = (sign) => { let k = 0; while (k < W * 0.2 && solid(c[0] + sign * n[0] * (k + 1), c[1] + sign * n[1] * (k + 1))) k++; return k; };
    return { c, n, out: reach(1), in: reach(-1) };
  };
  const tip = across(cuff, 0.9);                   // move the cuff point from the corner to the middle of the sleeve
  const mid = (tip.out - tip.in) / 2;
  const end = [cuff[0] + tip.n[0] * mid, cuff[1] + tip.n[1] * mid];
  const m = across(end, 0.65);
  const half = Math.max(4, Math.min((m.out + m.in) / 2, W * 0.12)) * 0.82;
  return (t, k) => {
    const { c, n } = across(end, 0.04 + t * 0.92);
    return [c[0] + n[0] * k * half, c[1] + n[1] * k * half];
  };
}

// 'colour' mode: keep the template's own UVs (millimetres) and give every panel the photo's main colour + the fabric surface.
async function dressPlain(group, frontUrl, { isStale, fabric }) {
  const img = await loadImage(frontUrl);
  if (isStale?.()) return null;
  const { fill } = analyse(img);
  const colour = new THREE.Color(fill);
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const mat = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    if (fabric) applyFabric(mat, fabric, { channel: 0 });
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose()); else mesh.material?.dispose();
    mesh.material = mat;
  });
  return { colour: fill, texture: null };
}

/**
 * @param {THREE.Object3D} group  the garment template, already in the scene (so its world matrices are right)
 * @param {{frontUrl:string, backUrl?:string}} photos
 * @returns {Promise<{ colour:string, texture:THREE.Texture } | null>}  null if it was superseded (isStale)
 */
export async function dressFromPhotos(group, { frontUrl, backUrl }, { isStale, fabric = null, atlasHeight = 1280, mode = 'wrap' } = {}) {
  if (mode === 'colour') return dressPlain(group, frontUrl, { isStale, fabric });
  const [fImg, bImg] = await Promise.all([
    loadImage(frontUrl),
    backUrl ? loadImage(backUrl).catch(() => null) : null,   // a missing back photo just means the front is used
  ]);
  if (isStale?.()) return null;
  const F = analyse(fImg);
  const B = bImg ? analyse(bImg) : null;

  // One atlas texture: front photo on the left, back photo on the right (a single material, no seams to manage).
  const H = atlasHeight, gutter = 16;
  const fw = Math.round(F.w * (H / F.h));
  const bw = B ? Math.round(B.w * (H / B.h)) : 0;
  const AW = fw + gutter + (B ? bw : 64);              // no back photo: a small plain patch for the back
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
  const front = side(F, 0);
  const back = B ? side(B, fw + gutter) : null;

  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const zMid = (box.min.z + box.max.z) / 2;
  const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y;

  // A garment whose top edge is below chest height is a bottom: fit its photos to its outline.
  const isBottom = box.max.y < 1.3;
  const cx = (box.min.x + box.max.x) / 2;
  const model = isBottom ? templateRows(group, box, cx) : null;
  const warp = (S, x0px) => {
    const rows = photoRows(S), k = H / S.h;
    return (x, ny, side, mirrored) => {
      const [a, b] = model(ny, side);
      let f = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
      if (mirrored) f = 1 - f;
      const [l, r] = rows(ny, mirrored ? 1 - side : side);
      const py = S.body.y1 - ny * (S.body.y1 - S.body.y0);
      return [(x0px + (l + f * (r - l)) * k) / AW, 1 - (py * k) / H];
    };
  };
  const frontWarp = isBottom ? warp(F, 0) : null;
  const backWarp = isBottom && B ? warp(B, fw + gutter) : null;

  // Long-sleeved template? (its sleeves reach far out) Then map the sleeves along the arms.
  const longSleeves = !isBottom && box.max.x > 0.45;
  const ARM = 0.235;                               // beyond this distance from the middle is sleeve
  const arms = longSleeves ? [-1, 1].map((sg) => {
    const from = [sg * 0.19, 1.49];
    const to = [sg * (Math.min(Math.abs(box.min.x), box.max.x) - 0.02), 1.08];
    const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy);
    let n = [-dy / len, dx / len];
    if (n[1] < 0) n = [-n[0], -n[1]];
    return { from, dx, dy, len, n };
  }) : null;
  const sleeveMaps = (S) => (S && longSleeves ? [photoSleeve(S, -1), photoSleeve(S, 1)] : [null, null]);
  const frontArms = sleeveMaps(F), backArms = sleeveMaps(B);
  // u,v for a sleeve point, or null to fall back to the normal wrap
  const sleeveUV = (w, sg, isBack) => {
    const i = sg < 0 ? 0 : 1;
    const S = isBack ? B : F, x0px = isBack ? fw + gutter : 0;
    // seen from behind, the left arm is on the right of the back photo
    const map = isBack ? backArms[1 - i] : frontArms[i];
    if (!map) return null;
    const a = arms[i], rx = w.x - a.from[0], ry = w.y - a.from[1];
    const t = Math.min(1, Math.max(0, (rx * a.dx + ry * a.dy) / (a.len * a.len)));
    const k = Math.min(1, Math.max(-1, (rx * a.n[0] + ry * a.n[1]) / 0.065));
    const [px, py] = map(t, k);
    return [(x0px + px * H / S.h) / AW, 1 - (py * H / S.h) / H];
  };

  const v = new THREE.Vector3();
  const materials = [];
  group.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    let geo = splitAtZ(flat, mesh.matrixWorld, zMid);
    flat.dispose();
    if (longSleeves) {
      for (const at of [-ARM, ARM]) { const cut = splitAtZ(geo, mesh.matrixWorld, at, 'x'); geo.dispose(); geo = cut; }
    }
    const pos = geo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let t = 0; t + 2 < pos.count; t += 3) {
      const w3 = [0, 1, 2].map((k) => v.fromBufferAttribute(pos, t + k).applyMatrix4(mesh.matrixWorld).clone());
      const isBack = (w3[0].z + w3[1].z + w3[2].z) / 3 < zMid;
      // which leg this triangle belongs to (decided once, so no triangle stretches across both)
      const leg = (w3[0].x + w3[1].x + w3[2].x) / 3 < cx ? 0 : 1;
      const midX = (w3[0].x + w3[1].x + w3[2].x) / 3;
      const armSide = longSleeves && Math.abs(midX) > ARM ? Math.sign(midX) : 0;
      for (let k = 0; k < 3; k++) {
        let nx = (w3[k].x - box.min.x) / sx;
        const ny = (w3[k].y - box.min.y) / sy;
        const [u, vv] = isBack && !back ? [(fw + gutter + 32) / AW, 0.5]          // plain fabric colour
          : isBottom ? (isBack ? backWarp(w3[k].x, ny, leg, true) : frontWarp(w3[k].x, ny, leg, false))
            : isBack ? back(1 - nx, ny) : front(nx, ny);                       // seen from behind, left/right swap
        const arm = armSide && !(isBack && !back) ? sleeveUV(w3[k], armSide, isBack) : null;
        uv[(t + k) * 2] = arm ? arm[0] : u; uv[(t + k) * 2 + 1] = arm ? arm[1] : vv;
      }
    }
    // Keep the garment's own millimetre UVs for the fabric weave before the photo coordinates replace them.
    if (fabric && geo.attributes.uv) geo.setAttribute('uv1', geo.attributes.uv.clone());
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    mesh.geometry.dispose();
    mesh.geometry = geo;
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    if (fabric) applyFabric(mat, fabric, { channel: 1 });
    if (/collar_edge/i.test(mesh.name)) {          // thin outline round a shirt collar: a shade off the fabric colour
      const c = new THREE.Color(F.fill);
      const hsl = c.getHSL({});
      c.setHSL(hsl.h, hsl.s, hsl.l < 0.3 ? hsl.l + 0.16 : hsl.l - 0.16);
      mat.map = null; mat.color.copy(c);
    }
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose()); else mesh.material?.dispose();
    mesh.material = mat;
    materials.push(mat);
  });
  return { colour: F.fill, texture: tex };
}
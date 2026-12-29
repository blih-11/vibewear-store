import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { getLoader, loadTexture, loadImageTexture } from './loaderFactory.js';
import { dressFromPhotos } from './photoDress.js';
import { createFabric } from './fabric.js';

const AVATAR_URL = '/models/avatar-base-web.glb'; // the 1.2 MB web version. Pass avatarUrl to override.

// Frees GPU memory for everything under `root`. Only disposes geometry, materials, textures and
// each mesh's own skeleton — never the shared avatar bones.
function disposeObject(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(disposeMaterial);
    }
    if (o.isSkinnedMesh) o.skeleton?.dispose();
  });
}

function disposeMaterial(m) {
  if (!m) return;
  for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
  m.dispose();
}

// Drops decal triangles whose cloth turns away from the projector by more than maxAngleDeg. Without this a graphic
// stretches into a smear where the garment curves round the side (the classic projected-decal artefact);
// with it the graphic just ends cleanly there. Uses |dot| because these cloth panels are double-sided.
function cullGrazing(geo, dir, maxAngleDeg = 70) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  if (!nor) return geo;
  const minCos = Math.cos(THREE.MathUtils.degToRad(maxAngleDeg));
  const keep = [];
  const n = new THREE.Vector3();
  for (let t = 0; t + 2 < pos.count; t += 3) {
    n.set(0, 0, 0);
    for (let k = 0; k < 3; k++) n.add(new THREE.Vector3(nor.getX(t + k), nor.getY(t + k), nor.getZ(t + k)));
    if (Math.abs(n.normalize().dot(dir)) >= minCos) keep.push(t, t + 1, t + 2);
  }
  if (keep.length === pos.count) return geo;
  const pick = (attr, size) => {
    const a = new Float32Array(keep.length * size);
    keep.forEach((v, i) => { for (let c = 0; c < size; c++) a[i * size + c] = attr.array[v * size + c]; });
    return new THREE.BufferAttribute(a, size);
  };
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', pick(pos, 3));
  out.setAttribute('normal', pick(nor, 3));
  if (uv) out.setAttribute('uv', pick(uv, 2));
  geo.dispose();
  return out;
}

// Average colour of a texture (linear), from a small downscaled copy. null if it can't be read.
function averageColour(tex) {
  try {
    const img = tex.image;
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    if (!n) return null;
    return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
  } catch {
    return null;
  }
}

// How a garment is attached to the avatar:
//   'direct' (default) — the garment GLB is added to the scene as-is, with its own skeleton, exactly
//                        like tryon-test.html. This is the mode that was checked in the browser with
//                        your real files. Right for a static pose.
//   'rebind'           — the garment's skinned meshes are moved onto the AVATAR's bones. Only needed if
//                        you later animate/pose the avatar. Not checked against real files yet.
export class FitManager {
  // scene: THREE.Scene the avatar is added to.  Call init() before equipSlot().
  // widen: 0.04 = clothes 4% wider (x and z) so skin doesn't poke through. Same as the test page slider.
  constructor({ scene, avatarUrl = AVATAR_URL, mode = 'direct', widen = 0 }) {
    this.scene = scene;
    this.avatarUrl = avatarUrl;
    this.mode = mode;
    this.widen = widen;
    this.root = null;               // avatar scene root
    this.bones = new Map();         // bone name -> THREE.Bone (used by 'rebind' mode)
    this.slots = { top: null, bottom: null, outer: null }; // { group, product, variant, texture }
    this._tokens = { top: 0, bottom: 0, outer: 0 };     // newest garment request wins when clicks overlap
    this._vtokens = { top: 0, bottom: 0, outer: 0 };    // same, for colour/texture changes (a swatch click never cancels a garment load)
    this._ptokens = { top: 0, bottom: 0, outer: 0 };    // same, for the chest print
    this._initPromise = null;
    this._disposed = false;
    this._skinTone = null;          // '#rrggbb' target skin colour, or null = the avatar's own
  }

  // Loads the avatar once.
  init() {
    if (!this._initPromise) this._initPromise = this._loadAvatar();
    return this._initPromise;
  }

  async _loadAvatar() {
    const gltf = await getLoader().loadAsync(this.avatarUrl);
    if (this._disposed) { disposeObject(gltf.scene); return null; }
    this.root = gltf.scene;
    this.root.traverse((o) => {
      if (o.isBone) this.bones.set(o.name, o);
      if (o.isSkinnedMesh) o.frustumCulled = false; // bind-pose bounds can cull posed meshes
    });
    this.scene.add(this.root);
    this._applySkin();
    return this.root;
  }

  // Loads the garment, attaches it, applies the variant and swaps the slot.
  async equipSlot(slot, product, variant = product.variants?.[0]) {
    if (!(slot in this.slots)) throw new Error(`Unknown slot "${slot}"`);
    const token = ++this._tokens[slot];
    await this.init();
    if (this._disposed) return null;

    const gltf = await getLoader().loadAsync(product.modelUrl);
    let texture = null;
    try {
      if (variant?.textureUrl) texture = await loadTexture(variant.textureUrl);
    } catch (e) {
      console.warn('FitManager: variant texture failed, using colour only', e);
    }

    // A newer click arrived while loading (or we were disposed): throw this one away.
    if (this._disposed || token !== this._tokens[slot]) {
      disposeObject(gltf.scene);
      texture?.dispose();
      return null;
    }

    const meshes = [];
    gltf.scene.traverse((o) => {
      if (o.isSkinnedMesh) o.frustumCulled = false;
      if (o.isMesh) meshes.push(o);
    });
    if (!meshes.length) {
      disposeObject(gltf.scene);
      texture?.dispose();
      throw new Error(`${product.modelUrl} has no meshes.`);
    }

    let group;
    if (this.mode === 'rebind') {
      group = this._buildRebound(gltf, product, texture);
      if (!group) return null;
      // (rebind builds its own group and attaches to the avatar root)
    } else {
      group = new THREE.Group();
      group.name = `slot-${slot}`;
      group.add(gltf.scene);
      group.scale.set(1 + this.widen, 1, 1 + this.widen);
    }

    group.traverse((o) => { if (o.isMesh) this._applyVariant(o, product, variant, texture); });

    // product.photos = { frontUrl, backUrl? }: wrap the product's own photos onto the template (see photoDress.js).
    // Done BEFORE the garment goes into the scene, so the shopper never sees the bare template flash up.
    if (product.photos?.frontUrl && this.mode !== 'rebind') {
      try {
        await dressFromPhotos(group, product.photos, { isStale: () => this._disposed || token !== this._tokens[slot], warp: product.warp, fabric: createFabric(product.fabric) });
      } catch (e) {
        console.warn('FitManager: could not dress the garment from its photos; showing the plain template.', e);
      }
      if (this._disposed || token !== this._tokens[slot]) { disposeObject(group); texture?.dispose(); return null; }
    }

    // Add the new garment first, then dispose the old one (no flash of a bare avatar).
    const previous = this.slots[slot];
    (this.mode === 'rebind' ? this.root : this.scene).add(group);
    this.slots[slot] = { group, product, variant, texture, decal: null };
    if (previous) this._disposeSlot(previous);
    this._applyPrint(slot, this.slots[slot], variant).catch((e) => console.warn('FitManager: print failed', e));
    return group;
  }

  // Colour/texture change on the garment already worn (no GLB reload).
  async setVariant(slot, variant) {
    const entry = this.slots[slot];
    if (!entry) return;
    const token = ++this._vtokens[slot];
    let texture = null;
    try {
      if (variant?.textureUrl) texture = await loadTexture(variant.textureUrl);
    } catch (e) {
      console.warn('FitManager: variant texture failed, using colour only', e);
    }
    if (this._disposed || token !== this._vtokens[slot] || this.slots[slot] !== entry) { texture?.dispose(); return; }

    entry.group.traverse((o) => { if (o.isMesh) this._applyVariant(o, entry.product, variant, texture); });
    const oldTexture = entry.texture;
    entry.texture = texture;
    entry.variant = variant;
    if (oldTexture && oldTexture !== texture) oldTexture.dispose();
    this._applyPrint(slot, entry, variant).catch((e) => console.warn('FitManager: print failed', e));
  }

  // Avatar skin tone: hex like '#c68642', or null for the avatar's own. The skin textures are tinted
  // (not replaced), so freckles, shading and lips stay; the tint is worked out relative to each texture's
  // average colour, so "#c68642" really lands near that colour whatever the original was.
  setSkinTone(hex) {
    this._skinTone = hex || null;
    this._applySkin();
  }

  _applySkin() {
    if (!this.root) return;
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || !/^(face|body|arm|leg)/i.test(m.name || '') || !m.map) continue;
        if (!m.userData.skinBase) m.userData.skinBase = averageColour(m.map);
        const base = m.userData.skinBase;
        if (!this._skinTone || !base) { m.color.set(0xffffff); continue; }
        const t = new THREE.Color(this._skinTone);               // converted to linear, like the texture
        m.color.setRGB(t.r / Math.max(base.r, 1e-3), t.g / Math.max(base.g, 1e-3), t.b / Math.max(base.b, 1e-3));
      }
    });
  }

  // Wider/narrower clothes without reloading ('direct' mode).
  setWiden(widen) {
    this.widen = widen;
    for (const entry of Object.values(this.slots)) {
      if (entry && this.mode !== 'rebind') entry.group.scale.set(1 + widen, 1, 1 + widen);
    }
  }

  clearSlot(slot) {
    this._tokens[slot]++;
    const entry = this.slots[slot];
    if (!entry) return;
    this.slots[slot] = null;
    this._disposeSlot(entry);
  }

  getSelected(slot) {
    const e = this.slots[slot];
    return e ? { product: e.product, variant: e.variant } : null;
  }

  // Remove everything (avatar included). Call on unmount.
  dispose() {
    this._disposed = true;
    Object.keys(this.slots).forEach((s) => this.clearSlot(s));
    if (this.root) {
      this.scene.remove(this.root);
      disposeObject(this.root);
      this.root = null;
    }
    this.bones.clear();
    this._initPromise = null;
  }

  // ── internals ────────────────────────────────────────────────────────────
  // 'rebind' mode: move the garment's skinned meshes onto the avatar's bones.
  _buildRebound(gltf, product, texture) {
    const skinned = [];
    gltf.scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
    if (!skinned.length) {
      disposeObject(gltf.scene);
      texture?.dispose();
      throw new Error(`${product.modelUrl} has no SkinnedMesh.`);
    }
    // Fail loudly if the garment uses a bone the avatar doesn't have.
    const missing = new Set();
    skinned.forEach((m) => m.skeleton.bones.forEach((b) => { if (!this.bones.has(b.name)) missing.add(b.name); }));
    if (missing.size) {
      disposeObject(gltf.scene);
      texture?.dispose();
      throw new Error(`${product.modelUrl}: bones not found on avatar: ${[...missing].join(', ')}`);
    }
    const group = new THREE.Group();
    for (const mesh of skinned) {
      this._rebind(mesh);
      group.add(mesh); // only the skinned meshes move over; the garment's own armature is dropped
    }
    return group;
  }

  _rebind(mesh) {
    const old = mesh.skeleton;
    const bones = old.bones.map((b) => this.bones.get(b.name));
    const skeleton = new THREE.Skeleton(bones, old.boneInverses.map((m) => m.clone()));
    const bindMatrix = mesh.bindMatrix.clone();
    old.dispose();
    // glTF ignores a skinned mesh's own node transform, so start from identity under the avatar root.
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    mesh.bind(skeleton, bindMatrix);
    mesh.frustumCulled = false;
  }

  // Colour tints the garment's own fabric texture (like the test page). A variant with a texture
  // replaces it, and switching back to a plain colour restores the original fabric.
  // product.skipMaterials: material-name fragments to leave untinted (e.g. the cargo's tiny 6-point pieces).
  _applyVariant(mesh, product, variant, texture) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const skip = product?.skipMaterials || [];
    for (const m of mats) {
      if (skip.some((s) => (m.name || '').includes(s))) continue;
      if (!('origMap' in m.userData)) m.userData.origMap = m.map || null;
      if (texture) {
        m.map = texture;
        m.color?.set(0xffffff);
      } else {
        m.map = m.userData.origMap;
        if (variant?.colorHex) m.color?.set(variant.colorHex);
      }
      m.needsUpdate = true;
    }
  }

  // ── Prints (graphics projected onto the garment) ─────────────────────────
  // A product's graphics can't be the garment's fabric texture (that has to match the model's UV layout),
  // so each one is projected onto the cloth as a decal. Config on the studio product, either
  //   print:  { ... }          one graphic, or
  //   prints: [ { ... }, ... ] several (front, back, sleeves...)
  // A variant can replace them with its own "print"/"prints" ("print": null = bare garment in that colour).
  // Each graphic:
  //   url    PNG with transparency, in /public
  //   side   'front' (default) | 'back'
  //   width  metres (height follows the image's proportions unless you set height)
  //   x      metres to the RIGHT of the garment's centre, as the viewer sees it
  //   y      0 = top of the garment ... 1 = bottom; the centre of the graphic
  //   rotY   degrees, turn the projector sideways (sleeves face outward, so tilt those)
  //   rotZ   degrees, spin the graphic in its own plane
  //   only   ["sleeve"]: restrict to panels whose name contains that text (default: every panel it touches)
  //   relief  bump strength, default 2 (0 = flat sticker); roughness  default 0.95
  //   maxAngle degrees (default 70): cloth turned away from the projector more than this isn't printed (stops smearing at the sides)
  //   depth  metres the projection reaches through the cloth (default 0.12; keep below the gap between front and back)
  // Works on every panel the graphic touches (front/back/sleeve meshes are separate in these models).
  // 'direct' mode only: the decals live in the scene (world space), not on the avatar's bones.
  _effectivePrints(product, variant) {
    const src = variant && ('print' in variant || 'prints' in variant) ? variant : product;
    const list = src?.prints ?? (src?.print ? [src.print] : []);
    return (Array.isArray(list) ? list : []).filter((p) => p && p.url);
  }

  async _applyPrint(slot, entry, variant) {
    const token = ++this._ptokens[slot];
    const cfgs = this._effectivePrints(entry.product, variant);
    if (!cfgs.length) { this._removeDecal(entry); return; }

    const loaded = await Promise.all(cfgs.map(async (cfg) => {
      try {
        return { cfg, tex: await loadImageTexture(cfg.url) };
      } catch (e) {
        console.warn(`FitManager: print image "${cfg.url}" could not be loaded (is it in /public?)`, e);
        return null;
      }
    }));
    const items = loaded.filter(Boolean);
    if (this._disposed || token !== this._ptokens[slot] || this.slots[slot] !== entry) {
      items.forEach((i) => i.tex.dispose());
      return;
    }

    const holder = new THREE.Group();
    holder.name = 'prints';
    for (const { cfg, tex } of items) {
      const meshes = this._buildDecal(entry.group, cfg, tex);
      if (!meshes.length) { tex.dispose(); console.warn(`FitManager: print "${cfg.url}" landed on nothing: check x / y / width.`); continue; }
      meshes.forEach((m) => holder.add(m));
    }
    this._removeDecal(entry);          // swap only once the new set exists (no flicker on colour change)
    if (!holder.children.length) return;
    this.scene.add(holder);
    entry.decal = holder;
  }

  // One decal mesh per garment panel the projection touches (all sharing one material).
  _buildDecal(group, cfg, tex) {
    group.updateMatrixWorld(true);
    const all = [];
    group.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position?.count) all.push(o); });
    // cfg.only: ["sleeve"] keeps the graphic on panels whose name contains that text (e.g. so a sleeve
    // skull can't spill onto the torso behind it).
    const only = Array.isArray(cfg.only) ? cfg.only.map((t) => String(t).toLowerCase()) : null;
    const nameOf = (o) => `${o.name || ''} ${o.parent?.name || ''}`.toLowerCase();
    const panels = only ? all.filter((o) => only.some((t) => nameOf(o).includes(t))) : all;
    if (!panels.length) return [];

    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return [];

    const back = cfg.side === 'back';
    const width = cfg.width ?? 0.26;
    const img = tex.image;
    const height = cfg.height ?? width * (img?.width ? img.height / img.width : 1);
    const sign = back ? -1 : 1;                                   // seen from behind, "right" is -x
    const cx = (box.min.x + box.max.x) / 2 + sign * (cfg.x || 0);
    const cy = box.max.y - (cfg.y ?? 0.3) * (box.max.y - box.min.y);

    const rad = THREE.MathUtils.degToRad;
    const euler = new THREE.Euler(0, (back ? Math.PI : 0) + rad(cfg.rotY || 0), rad(cfg.rotZ || 0), 'YXZ');
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(euler);   // the way the projector looks

    // Where does the cloth actually sit at that spot? Shoot a ray at it and centre the decal there.
    const mid = new THREE.Vector3(cx, cy, (box.min.z + box.max.z) / 2);
    const ray = new THREE.Raycaster(mid.clone().addScaledVector(dir, -1.5), dir);
    const hit = ray.intersectObjects(panels, false)[0];
    const pos = hit ? hit.point : new THREE.Vector3(cx, cy, back ? box.min.z : box.max.z);

    // relief: the graphic's own light/dark detail doubles as a bump map, so embroidered / patched artwork
    // catches the light like raised thread instead of looking like a flat sticker. 0 = flat.
    const relief = cfg.relief ?? 2;
    const mat = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, roughness: cfg.roughness ?? 0.95, metalness: 0, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      ...(relief > 0 ? { bumpMap: tex, bumpScale: relief } : {}),
    });
    const size = new THREE.Vector3(width, height, cfg.depth ?? 0.12);
    const out = [];
    for (const panel of panels) {
      let geo = new DecalGeometry(panel, pos, euler, size);
      if (geo.attributes.position && geo.attributes.position.count > 0) geo = cullGrazing(geo, dir, cfg.maxAngle ?? 70);
      if (!geo.attributes.position || geo.attributes.position.count === 0) { geo.dispose(); continue; }
      const m = new THREE.Mesh(geo, mat);
      m.name = 'print-decal';
      m.renderOrder = 2;
      out.push(m);
    }
    if (!out.length) mat.dispose();
    return out;
  }

  _removeDecal(entry) {
    const d = entry?.decal;
    if (!d) return;
    this.scene.remove(d);
    const mats = new Set();
    d.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    mats.forEach((m) => { m.map?.dispose(); m.dispose(); });
    entry.decal = null;
  }

  _disposeSlot(entry) {
    this._removeDecal(entry);
    (entry.group.parent || this.scene).remove(entry.group);
    disposeObject(entry.group);
    entry.texture?.dispose();
  }
}
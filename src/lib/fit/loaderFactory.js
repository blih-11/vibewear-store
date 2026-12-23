import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// One shared set of loaders for the whole studio.
//   Meshopt: needed for the web-optimised GLBs (avatar-base-web.glb etc.). Built into three, no files to copy.
//   WebP textures: handled by the browser, nothing to set up.
//   /public/draco/  <- contents of three/examples/jsm/libs/draco/gltf/   (only if a GLB uses Draco)
//   /public/basis/  <- contents of three/examples/jsm/libs/basis/        (only if a GLB uses KTX2)
let state = null;

// Call once with the WebGLRenderer. Later calls return the same GLTFLoader.
// If you create a NEW renderer (e.g. React StrictMode remount), call disposeLoaders() first.
export function initLoaders(renderer, { dracoPath = '/draco/', basisPath = '/basis/' } = {}) {
  if (state) return state.gltf;
  const draco = new DRACOLoader().setDecoderPath(dracoPath);
  const ktx2 = new KTX2Loader().setTranscoderPath(basisPath).detectSupport(renderer); // once
  const gltf = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  state = { gltf, draco, ktx2, textures: new THREE.TextureLoader() };
  return gltf;
}

export function getLoader() {
  if (!state) throw new Error('loaderFactory: call initLoaders(renderer) before loading models.');
  return state.gltf;
}

// Variant textures. .ktx2 goes through KTX2Loader, anything else through TextureLoader.
export async function loadTexture(url) {
  if (!state) throw new Error('loaderFactory: call initLoaders(renderer) before loading textures.');
  const isKtx2 = /\.ktx2(\?|$)/i.test(url);
  const tex = await (isKtx2 ? state.ktx2 : state.textures).loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!isKtx2) tex.flipY = false; // glTF UVs expect un-flipped textures
  return tex;
}

// Plain images (chest prints / decals). Unlike glTF texture maps these are NOT un-flipped: the decal's
// UVs are standard (v up), so the default flipY = true is what we want. PNG with transparency recommended.
export async function loadImageTexture(url) {
  if (!state) throw new Error('loaderFactory: call initLoaders(renderer) before loading textures.');
  const tex = await state.textures.loadAsync(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function disposeLoaders() {
  if (!state) return;
  state.draco.dispose();
  state.ktx2.dispose();
  state = null;
}
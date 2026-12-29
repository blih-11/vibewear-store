import { useShopCategories } from '../hooks/useShopCategories';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Seo from '../components/Seo';
import { useCart } from '../context/CartContext';
import { useCurrency } from '../context/CurrencyContext';
import { fetchProducts } from '../lib/api';
import { getSizes } from '../lib/sizes';
import { optimizeImage } from '../lib/optimizeImage';
import { initLoaders, disposeLoaders } from '../lib/fit/loaderFactory';
import { FitManager } from '../lib/fit/fitManager';
import studio from '../data/studioTemplates.json';

const SLOTS = ['top', 'bottom', 'outer'];
const SLOT_LABEL = { top: 'Tops', bottom: 'Bottoms', outer: 'Jackets' };
const SLOT_ONE = { top: 'Top', bottom: 'Bottom', outer: 'Jacket' };
const TEMPLATES = studio.templates; // every template takes part in matching; the ones without a finished GLB (enabled:false) just keep their products out of the studio
const SKIN_TONES = studio.skinTones;
const WIDEN = 0.04; // clothes 4% wider so skin doesn't show through

// ── Which store products can be tried on? ───────────────────────────────────
// A product matches a template when its categories / tags / name contain one of the template's
// "include" words and none of its "exclude" words (see data/studioTemplates.json).
const haystack = (p) => [...(p.category || []), ...(p.tags || []).filter(t => !String(t).startsWith('pos:')), p.name || ''].join(' ').toLowerCase();
const hasAny = (text, terms = []) => terms.some((t) => new RegExp(`\\b${t}s?\\b`, 'i').test(text));
const matchTemplate = (p) => TEMPLATES.find((t) => hasAny(haystack(p), t.include) && !hasAny(haystack(p), t.exclude));
// Admin > Build Your Fit can override the automatic match per product (p.studio):
//   enabled === false -> keep it out;  enabled === true -> force it in;  template -> which 3D garment shape to use.
// A product whose garment type has no finished 3D model yet (template enabled:false) is left out, it is NOT
// handed to some other template (a crewneck must never end up on the pants).
// The admin can pick several types (studio.template = 'hoodie,tee'). Some pairs describe ONE garment.
const COMBOS = [{ all: ['jacket', 'tank'], make: 'vest' }];
const combine = (ids) => COMBOS.reduce((list, c) => (c.all.every((id) => list.includes(id))
  ? [c.make, ...list.filter((id) => !c.all.includes(id))] : list), ids);
// Every type this product can be worn as. What the admin picked wins; automatic only when nothing is picked.
const templatesFor = (p) => {
  const st = p.studio || {};
  if (st.enabled === false) return [];
  const ids = combine(String(st.template || '').split(',').map((s) => s.trim()).filter(Boolean));
  const picked = ids.map((id) => TEMPLATES.find((t) => t.id === id)).filter(Boolean);
  const list = picked.length ? picked : [matchTemplate(p)].filter(Boolean);
  return list.filter((t) => t.enabled !== false);
};
// Fabric surface for a product: the template's rules first (e.g. "denim" / "jean" in the name or tags), else its
// default. Names are the ones in lib/fit/fabric.js.
const fabricFor = (p, tpl) => (tpl.fabric?.rules || []).find((r) => hasAny(haystack(p), r.include))?.fabric
  ?? tpl.fabric?.default ?? null;
const STYLE_LABEL = { shirt: 'Short sleeve shirt', shirtlong: 'Long sleeve shirt', tee: 'Short sleeve', longsleeve: 'Long sleeve', tank: 'Sleeveless', hoodie: 'Hoodie', jacket: 'Jacket', vest: 'Vest', shorts: 'Shorts', pants: 'Pants' };

// The studio wraps the product's own photos on the template: photo 1 = front, photo 2 = back.
const photoUrl = (u) => optimizeImage(u, { width: 1100 });
const photosOf = (p) => {
  const imgs = (p.images?.length ? p.images : [p.image]).filter(Boolean);
  return { frontUrl: photoUrl(imgs[0]), backUrl: imgs[1] ? photoUrl(imgs[1]) : null };
};

// Camera presets: where the camera sits and what it looks at.
const VIEWS = {
  full:   { label: 'Full Fit',      short: 'Full',   pos: [0, 1.03, 4.2], target: [0, 0.83, 0] },
  top:    { label: 'Top Detail',    short: 'Top',    pos: [0, 1.35, 2.1], target: [0, 1.3, 0] },
  bottom: { label: 'Bottom Detail', short: 'Bottom', pos: [0, 0.65, 2.5], target: [0, 0.6, 0] },
};

// The camera's vertical field of view is fixed (30°), so on a tall, narrow screen the
// model's width (arms out) is what gets cropped. This pulls the camera back just enough
// that the whole body + arms always fit, whatever the stage's shape. On desktop it comes
// out at ~1, so the presets above are used as written.
const CAM_FOV = 30;
// need = [width, height] in metres that must stay in frame for each view (full body incl. arms and room for the buttons).
const NEED = { full: [1.95, 2.6], top: [1.25, 1.05], bottom: [0.95, 1.3] };
function viewFor(key, aspect = 1.4) {
  const v = VIEWS[key];
  const tan = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2));
  const [nw, nh] = NEED[key];
  const dist = Math.max(nh / 2 / tan, nw / aspect / 2 / tan);   // distance at which both width and height fit
  const k = Math.max(1, dist / (v.pos[2] - v.target[2]));
  return {
    target: v.target,
    pos: v.pos.map((p, i) => v.target[i] + (p - v.target[i]) * k),
  };
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// The whole studio is one component so the same thing can run as the /studio page or embedded in the home page.
// embedded: no site-header offset, no SEO tags (the home page owns those), and the camera doesn't hijack the page
// scroll (wheel zoom off, vertical swipes scroll the page).
export default function FitStudio() {
  return <FitStudioView />;
}

export function FitStudioView({ embedded = false }) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { formatPrice } = useCurrency();

  const [storeProducts, setStoreProducts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [pickedId, setPickedId] = useState({ top: null, bottom: null, outer: null }); // store product _id per slot
  const [colors, setColors] = useState({ top: null, bottom: null });
  const [sizes, setSizes] = useState({ top: null, bottom: null });
  const [sizeErrors, setSizeErrors] = useState({});
  const [skin, setSkin] = useState(SKIN_TONES[0].id);
  const [view, setView] = useState('full');
  const [webgl, setWebgl] = useState(hasWebGL);
  const [avatarReady, setAvatarReady] = useState(false);
  const [loadingCount, setLoadingCount] = useState(0);
  const [stageError, setStageError] = useState('');
  const [toast, setToast] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false); // phones: the controls live in a side drawer
  const [tab, setTab] = useState('top');                // phones: which pane of the drawer is showing
  const [navH, setNavH] = useState(72);                 // the site header is position:fixed, so the studio must start below it

  const mountRef = useRef(null);
  const managerRef = useRef(null);
  const camGoalRef = useRef(null);
  const viewRef = useRef('full');      // which preset is active (read inside the scene's resize handler)
  const aspectRef = useRef(1.4);       // canvas width / height
  const movedRef = useRef(false);      // true once the shopper drags/zooms: then we stop re-framing on resize
  const seeded = useRef(false);

  // ── Load the store's products; everything that fits a template becomes pickable ──
  useEffect(() => {
    let alive = true;
    fetchProducts()
      .then((d) => { if (alive && d.success) setStoreProducts(d.products); })
      .catch(() => {})
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []);

  // The store's header is fixed (72px, or 64px on phones, taller if its links wrap). Measure it, so the studio
  // always starts exactly below it and fills the rest of the screen, whatever the header does.
  useEffect(() => {
    const nav = embedded ? null : document.querySelector('.zttw-nav');
    if (!nav) return undefined;
    const set = () => setNavH(nav.offsetHeight || 72);
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(nav);
    window.addEventListener('resize', set);
    return () => { ro?.disconnect(); window.removeEventListener('resize', set); };
  }, []);

  const eligible = { top: [], bottom: [], outer: [] };
  storeProducts.forEach((p) => { const t = templatesFor(p)[0]; if (t) eligible[t.slot].push(p); });

  // The sidebar follows the Shop menu: same categories, same names, same products (those with a 3D type).
  const shopCategories = useShopCategories();
  const slotOf = (p) => templatesFor(p)[0]?.slot;
  const tryable = storeProducts.filter((p) => slotOf(p));
  const inCategory = (p, id) => (id === 'new-arrivals' ? !!p.isNew : !!p.category?.includes(id));
  const listed = shopCategories.map((c) => ({ key: c.id, label: c.label, items: tryable.filter((p) => inCategory(p, c.id)) }));
  // anything the Shop menu doesn't list stays reachable
  const rest = shopCategories.length ? tryable.filter((p) => !shopCategories.some((c) => c.id !== 'new-arrivals' && inCategory(p, c.id))) : [];
  const sections = [...listed, { key: 'other', label: 'Other', items: rest }].filter((c) => c.items.length > 0);
  const [catKey, setCatKey] = useState(null);
  const section = sections.find((c) => c.key === catKey) || sections.find((c) => c.key === 'tees') || sections[0];
  const isWorn = (p) => String(pickedId[slotOf(p)]) === String(p._id);
  const wornSlots = [...new Set((section?.items || []).filter(isWorn).map(slotOf))];

  // A product with several types: the shopper's choice, otherwise the first one.
  const [styleId, setStyleId] = useState({});
  const templateOf = (p, slot) => {
    const list = templatesFor(p);
    return list.find((t) => t.id === styleId[slot]) || list[0];
  };

  const productIn = (slot) => storeProducts.find((p) => String(p._id) === String(pickedId[slot])) || null;

  // Start with the first in-stock top and bottom already on, once.
  useEffect(() => {
    if (seeded.current || !storeProducts.length) return;
    seeded.current = true;
    const first = (slot) => eligible[slot].find((p) => p.inStock !== false) || eligible[slot][0] || null;
    const t = first('top'), b = first('bottom');
    setPickedId({ top: t ? String(t._id) : null, bottom: b ? String(b._id) : null });
    setColors({ top: t?.colors?.[0] || null, bottom: b?.colors?.[0] || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeProducts]);

  // ── Three.js scene (created once; torn down on unmount) ──────────────────
  useEffect(() => {
    if (!webgl) return undefined;
    const mount = mountRef.current;
    let cancelled = false;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    camera.position.set(...VIEWS.full.pos);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI * 0.52;
    if (embedded) {
      controls.enableZoom = false;                       // the mouse wheel must keep scrolling the home page
      renderer.domElement.style.touchAction = 'pan-y';    // phones: swipe up/down scrolls the page, drag sideways turns the model
    }
    controls.target.set(...VIEWS.full.target);
    controls.addEventListener('start', () => { camGoalRef.current = null; movedRef.current = true; }); // the shopper took over

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8d93, 1.25));
    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(2, 4, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.9);
    rim.position.set(-3, 2, -3);
    scene.add(rim);

    // soft floor shadow so the avatar doesn't float
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 48),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.09 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    scene.add(floor);

    const resize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      aspectRef.current = camera.aspect;
      // Re-frame so the whole avatar stays in view (first paint, rotating the phone, resizing the window).
      if (!movedRef.current) {
        const v = viewFor(viewRef.current, camera.aspect);
        camera.position.set(...v.pos);
        controls.target.set(...v.target);
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    // StrictMode mounts twice in dev: a fresh renderer means fresh loaders.
    initLoaders(renderer);
    const manager = new FitManager({ scene, widen: WIDEN });
    managerRef.current = manager;
    manager
      .init()
      .then(() => { if (!cancelled) setAvatarReady(true); })
      .catch((err) => {
        console.error('Fit studio: avatar failed to load', err);
        if (!cancelled) setStageError('The 3D model could not be loaded.');
      });

    const goalPos = new THREE.Vector3();
    const goalTarget = new THREE.Vector3();
    renderer.setAnimationLoop(() => {
      const goal = camGoalRef.current;
      if (goal) {
        goalPos.set(...goal.pos);
        goalTarget.set(...goal.target);
        camera.position.lerp(goalPos, 0.08);
        controls.target.lerp(goalTarget, 0.08);
        if (camera.position.distanceTo(goalPos) < 0.01 && controls.target.distanceTo(goalTarget) < 0.01) camGoalRef.current = null;
      }
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      cancelled = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      manager.dispose();
      managerRef.current = null;
      disposeLoaders();
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [webgl]);

  // ── Put the picked garments on the avatar ────────────────────────────────
  // Each pick = the matching template + that product's photos wrapped onto it.
  useEffect(() => {
    const manager = managerRef.current;
    if (!avatarReady || !manager) return;
    SLOTS.forEach((slot) => {
      const p = productIn(slot);
      if (!p) { if (manager.getSelected(slot)) manager.clearSlot(slot); return; }
      const tpl = templateOf(p, slot);
      const worn = manager.getSelected(slot)?.product;
      if (worn?.id === String(p._id) && worn?.templateId === tpl?.id) return;
      if (!tpl) return;
      setLoadingCount((n) => n + 1);
      manager
        .equipSlot(slot, { id: String(p._id), templateId: tpl.id, modelUrl: tpl.modelUrl, skipMaterials: tpl.skipMaterials, warp: tpl.warp, fabric: fabricFor(p, tpl), photos: photosOf(p) }, null)
        .catch((err) => {
          console.error(`Fit studio: could not dress "${p.name}"`, err);
          setStageError(`Could not load the ${tpl.id} model. Check that ${tpl.modelUrl} exists in /public/models/.`);
        })
        .finally(() => setLoadingCount((n) => Math.max(0, n - 1)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarReady, storeProducts, pickedId.top, pickedId.bottom, pickedId.outer, styleId]);

  // Skin tone
  useEffect(() => {
    const manager = managerRef.current;
    if (!avatarReady || !manager) return;
    manager.setSkinTone(SKIN_TONES.find((t) => t.id === skin)?.hex || null);
  }, [avatarReady, skin]);

  // ── Actions ──────────────────────────────────────────────────────────────
  const goToView = (key) => {
    setView(key);
    viewRef.current = key;
    movedRef.current = false;
    camGoalRef.current = viewFor(key, aspectRef.current);
  };

  const pickGarment = (slot, p) => {
    setStyleId((x) => ({ ...x, [slot]: null }));
    setPickedId((x) => ({ ...x, [slot]: p ? String(p._id) : null }));
    setColors((x) => ({ ...x, [slot]: p?.colors?.[0] || null }));
    setSizes((s) => ({ ...s, [slot]: null }));
    setSizeErrors((e) => ({ ...e, [slot]: false }));
    // Phones & tablets: once a garment is picked, close the sidebar and show the whole avatar wearing it.
    // The next time the sidebar opens it is already on the next step (top -> bottom -> size & skin).
    if (window.matchMedia('(max-width: 900px)').matches) {
      setDrawerOpen(false);
      goToView('full');
      setTab(slot === 'top' ? 'bottom' : 'fit');
    }
  };

  const lines = SLOTS.map((slot) => {
    const product = productIn(slot);
    return product ? { slot, product, sizeList: getSizes(product) } : null;
  }).filter(Boolean);

  const total = lines.reduce((s, l) => s + (l.product.price || 0), 0);
  const unorderable = lines.some((l) => l.product.inStock === false);

  const addFullFit = () => {
    if (unorderable || lines.length === 0) return;
    const errs = {};
    lines.forEach((l) => { if (l.sizeList.length > 0 && !sizes[l.slot]) errs[l.slot] = true; });
    setSizeErrors(errs);
    if (Object.keys(errs).length > 0) {
      // sizes live in the drawer on phones: open it on the right pane so the shopper sees what's missing
      setTab('fit');
      if (window.matchMedia('(max-width: 900px)').matches) setDrawerOpen(true);
      return;
    }

    lines.forEach((l) => addToCart(l.product, sizes[l.slot] || null, colors[l.slot] || null, 1));
    setToast({
      lines: lines.map((l) => ({ name: l.product.name, size: sizes[l.slot], color: colors[l.slot], price: l.product.price })),
      total,
    });
  };

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);

  const showImages = !webgl || (!!stageError && !avatarReady);

  // Total + warnings + Add button for the desktop right panel. On phones the same job is done by the dock.
  const buyBlock = () => (
    <div className="fs__buy fs__buy--desk">
      <div className="fs__total"><span>Total</span><strong>{formatPrice(total)}</strong></div>
      {unorderable && <p className="fs__warn">One of these pieces is out of stock.</p>}
      <button type="button" className="fs__add" onClick={addFullFit} disabled={unorderable || lines.length === 0}>
        Add Full Fit to Bag
      </button>
    </div>
  );

  const missingSize = Object.values(sizeErrors).some(Boolean);

  return (
    <div className={`fs ${embedded ? 'fs--embedded' : ''}`} style={{ '--nav': embedded ? '0px' : `${navH}px` }}>
      {!embedded && (
        <Seo
          title="Build Your Fit"
          description="Mix and match tops and bottoms on a 3D model, pick your sizes, and add the full fit to your bag."
          path="/studio"
        />
      )}

      <div className={`fs__body ${drawerOpen ? 'is-drawer' : ''}`}>

        {/* ── Controls. Desktop: two fixed columns either side of the stage. Phones: one slide-in sidebar with tabs. ── */}
        <div className={`fs__drawer ${drawerOpen ? 'open' : ''}`}>
          <div className="fs__drawer-head">
            <div className="fs__drawer-title">
              <span>Build Your Fit</span>
              <button type="button" className="fs__close" onClick={() => setDrawerOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="fs__tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab !== 'fit'} className={tab !== 'fit' ? 'on' : ''} onClick={() => setTab('top')}>Clothes</button>
              <button type="button" role="tab" aria-selected={tab === 'fit'} className={tab === 'fit' ? 'on' : ''} onClick={() => setTab('fit')}>
                Size &amp; skin{missingSize && <i className="fs__dot" />}
              </button>
            </div>
          </div>

          <div className="fs__drawer-scroll">
            {/* Left: pick garments (any product that fits a template) */}
            <aside className="fs__panel fs__panel--left">
              {embedded ? <h3 className="fs__title">Build Your Fit</h3> : <h1 className="fs__title">Build Your Fit</h1>}
              <div className={`fs__browse fs__pane ${tab !== 'fit' ? '' : 'off'}`}>
                <nav className="fs__cats" aria-label="Clothing sections">
                  {sections.map((c) => {
                    const wearing = c.items.some(isWorn);
                    return (
                      <button key={c.key} type="button" className={section?.key === c.key ? 'on' : ''} aria-pressed={section?.key === c.key} onClick={() => setCatKey(c.key)}>
                        {c.label}<small>{c.items.length}</small>{wearing && <i aria-label="wearing" />}
                      </button>
                    );
                  })}
                </nav>
                {section && (
                  <>
                    <div className="fs__cathead">
                      <h2>{section.label}</h2>
                      {wornSlots.map((slot) => (
                        <button key={slot} type="button" className="fs__remove" onClick={() => pickGarment(slot, null)}>
                          Remove {SLOT_ONE[slot].toLowerCase()}
                        </button>
                      ))}
                    </div>
                    <div className="fs__grid">
                      {section.items.map((p) => (
                        <button key={p._id} type="button" className={`fs__card ${isWorn(p) ? 'on' : ''}`} onClick={() => pickGarment(slotOf(p), p)}>
                          <img src={optimizeImage(p.image, { width: 320 })} alt="" loading="lazy" />
                          <span className="fs__item-name">{p.name}</span>
                          <span className={`fs__item-price ${p.inStock === false ? 'fs__sold' : ''}`}>{p.inStock === false ? 'Sold out' : formatPrice(p.price)}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {loaded && sections.length === 0 && <p className="fs__empty">Nothing is available to try on yet.</p>}
              </div>
              <p className="fs__note">Drag to rotate · scroll or pinch to zoom. The preview wraps each product’s photos onto the model.</p>
            </aside>

            {/* Right: skin tone, colour, size, add */}
            <aside className={`fs__panel fs__panel--right fs__pane ${tab === 'fit' ? '' : 'off'}`}>
              <div className="fs__scroll">
                <div className="fs__group">
                  <h2>Skin tone</h2>
                  <div className="fs__swatches">
                    {SKIN_TONES.map((t) => (
                      <button
                        key={t.id} type="button" aria-label={t.label} title={t.label}
                        className={skin === t.id ? 'on' : ''}
                        style={t.hex ? { background: t.hex } : { background: 'conic-gradient(#e6b48c, #cf9a6e, #9a6a45, #47301f, #e6b48c)' }}
                        onClick={() => setSkin(t.id)}
                      />
                    ))}
                  </div>
                </div>

                {lines.length === 0 && <p className="fs__empty">Pick a top or bottom to choose its size.</p>}
                {lines.map((l) => (
                  <div key={l.slot} className="fs__group">
                    <h2>{SLOT_ONE[l.slot]}: {l.product.name}</h2>

                    {templatesFor(l.product).length > 1 && (
                <>
                  <div className="fs__label">Style</div>
                  <div className="fs__sizes">
                    {templatesFor(l.product).map((t) => (
                      <button key={t.id} type="button" className={templateOf(l.product, l.slot).id === t.id ? 'on' : ''}
                        onClick={() => setStyleId((x) => ({ ...x, [l.slot]: t.id }))}>{STYLE_LABEL[t.id] || t.id}</button>
                    ))}
                  </div>
                </>
              )}

              {l.product.colors?.length > 1 && (
                      <>
                        <div className="fs__label">Color{colors[l.slot] ? `: ${colors[l.slot]}` : ''}</div>
                        <div className="fs__sizes">
                          {l.product.colors.map((c) => (
                            <button key={c} type="button" className={colors[l.slot] === c ? 'on' : ''} onClick={() => setColors((x) => ({ ...x, [l.slot]: c }))}>{c}</button>
                          ))}
                        </div>
                      </>
                    )}

                    {l.sizeList.length > 0 && (
                      <>
                        <div className="fs__label">
                          Size{sizes[l.slot] ? `: ${sizes[l.slot]}` : ''}{' '}
                          <span style={{ color: sizeErrors[l.slot] ? '#e53e3e' : '#aaa' }}>(required)</span>
                        </div>
                        <div className="fs__sizes">
                          {l.sizeList.map((s) => (
                            <button
                              key={s} type="button" className={sizes[l.slot] === s ? 'on' : ''}
                              onClick={() => { setSizes((x) => ({ ...x, [l.slot]: s })); setSizeErrors((x) => ({ ...x, [l.slot]: false })); }}
                            >{s}</button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
              {buyBlock()}
            </aside>
          </div>

          <div className="fs__drawer-foot">
            <button type="button" className="fs__done" onClick={() => setDrawerOpen(false)}>Done · view fit</button>
          </div>
        </div>

        {/* ── Stage: the avatar, always whole ── */}
        <div className="fs__stage">
          {webgl && <div ref={mountRef} className="fs__canvas" aria-label="3D fit preview" />}

          {showImages && (
            <div className="fs__fallback">
              {!webgl && (
                <div className="fs__nogl">
                  <p>The 3D preview isn’t available right now. Your browser didn’t start its 3D engine, often because other 3D tabs are using the graphics card.</p>
                  <button type="button" onClick={() => setWebgl(hasWebGL())}>Try again</button>
                </div>
              )}
              {lines.map((l) => (
                <figure key={l.slot}>
                  {l.product.image && <img src={optimizeImage(l.product.image, { width: 700 })} alt={l.product.name} />}
                  <figcaption>{l.product.name}</figcaption>
                </figure>
              ))}
            </div>
          )}

          {webgl && !avatarReady && !stageError && <div className="fs__status">Loading your studio…</div>}
          {webgl && avatarReady && loadingCount > 0 && <div className="fs__status">Dressing the model…</div>}
          {stageError && <div className="fs__status fs__status--err">{stageError}</div>}

          {webgl && avatarReady && (
            <div className="fs__views" role="group" aria-label="Camera views">
              {Object.entries(VIEWS).map(([key, v]) => (
                <button key={key} type="button" className={view === key ? 'on' : ''} onClick={() => goToView(key)}>
                  <span className="fs__vl-full">{v.label}</span><span className="fs__vl-short">{v.short}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── Phones: dock that is always visible: open the sidebar, see the total, add to bag ── */}
        <div className="fs__dock">
          <button type="button" className="fs__toggle" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
            Build
          </button>
          <div className="fs__dock-total"><span>Total</span><strong>{formatPrice(total)}</strong></div>
          <button type="button" className="fs__add fs__add--dock" onClick={addFullFit} disabled={unorderable || lines.length === 0}>
            {unorderable ? 'Out of stock' : 'Add to bag'}
          </button>
        </div>

        {drawerOpen && <div className="fs__backdrop" onClick={() => setDrawerOpen(false)} />}
      </div>

      {toast && (
        <div className="fs__toast" role="status">
          <div className="fs__toast-head"><strong>Added to bag</strong><button type="button" onClick={() => setToast(null)} aria-label="Dismiss">×</button></div>
          {toast.lines.map((l, i) => (
            <div key={i} className="fs__toast-line">
              <span>{l.name}{l.size ? ` (${l.size}${l.color ? `, ${l.color}` : ''})` : l.color ? ` (${l.color})` : ''}</span>
              <span>{formatPrice(l.price)}</span>
            </div>
          ))}
          <div className="fs__toast-line fs__toast-total"><span>Total</span><span>{formatPrice(toast.total)}</span></div>
          <button type="button" className="fs__toast-cta" onClick={() => navigate('/cart')}>View Bag</button>
        </div>
      )}

      <style>{`
        /* The page is exactly one screen tall: below the fixed header, nothing scrolls except the lists. */
        .fs { box-sizing: border-box; background: #fff; padding-top: var(--nav, 72px); height: 100vh; height: 100dvh; min-height: 560px; }
        .fs__body { position: relative; height: 100%; display: grid; grid-template-columns: clamp(280px, 24vw, 360px) minmax(0, 1fr) clamp(280px, 24vw, 360px); overflow: hidden; }

        /* ── Stage ── */
        .fs__stage { grid-column: 2; grid-row: 1; position: relative; min-width: 0; min-height: 0; background: radial-gradient(ellipse at 50% 38%, #fafafa 0%, #ececec 100%); overflow: hidden; }
        .fs__canvas { position: absolute; inset: 0; }
        .fs__fallback { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 24px; padding: 24px; }
        .fs__nogl { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); width: min(92%, 440px); text-align: center; font-size: .72rem; line-height: 1.5; color: #555; background: rgba(255,255,255,.92); border: 1px solid #ddd; padding: 10px 14px; z-index: 2; }
        .fs__nogl p { margin: 0 0 8px; }
        .fs__nogl button { background: #000; color: #fff; border: none; padding: 8px 16px; font-size: .68rem; letter-spacing: .1em; text-transform: uppercase; cursor: pointer; }
        .fs__fallback figure { margin: 0; text-align: center; flex: 1; max-width: 280px; }
        .fs__fallback img { width: 100%; max-height: 60vh; object-fit: contain; mix-blend-mode: multiply; }
        .fs__fallback figcaption { font-size: .75rem; letter-spacing: .06em; text-transform: uppercase; color: #333; margin-top: 8px; }
        .fs__status { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: .78rem; letter-spacing: .12em; text-transform: uppercase; color: #777; pointer-events: none; text-align: center; }
        .fs__status--err { color: #b42318; pointer-events: auto; max-width: 320px; letter-spacing: .03em; text-transform: none; }

        .fs__views { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; background: rgba(255,255,255,.94); border: 1px solid #e0e0e0; }
        .fs__views button { padding: 10px 16px; font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; background: none; border: none; border-right: 1px solid #e0e0e0; cursor: pointer; color: #333; white-space: nowrap; }
        .fs__views button:last-child { border-right: none; }
        .fs__views button.on { background: #000; color: #fff; }
        .fs__vl-short { display: none; }

        /* ── Controls (desktop: columns) ── */
        .fs__drawer, .fs__drawer-scroll { display: contents; }
        .fs__drawer-head, .fs__drawer-foot, .fs__dock, .fs__backdrop { display: none; }
        .fs__panel { background: #fff; padding: 20px; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
        .fs__panel--left  { grid-column: 1; grid-row: 1; border-right: 1px solid #ececec; }
        .fs__panel--right { grid-column: 3; grid-row: 1; border-left: 1px solid #ececec; }
        .fs__title { font-size: 1rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; margin: 0 0 14px; color: #000; flex: none; }
        .fs__group { margin-bottom: 18px; }
        .fs__group h2 { font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; color: #888; font-weight: 600; margin: 0 0 10px; }
        /* both product lists are visible at once and scroll on their own */
        .fs__panel--left .fs__group { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; margin-bottom: 14px; }
        .fs__list { flex: 1; min-height: 0; overflow-y: auto; padding-right: 4px; }
        .fs__scroll { flex: 1; min-height: 0; overflow-y: auto; padding-right: 4px; }
        .fs__item { display: flex; justify-content: space-between; gap: 10px; width: 100%; text-align: left; padding: 11px 12px; margin-bottom: 8px; border: 1px solid #ddd; background: #fff; cursor: pointer; }
        .fs__item:hover { border-color: #000; }
        .fs__item.on { border-color: #000; box-shadow: inset 0 0 0 1px #000; }
        .fs__item--none, .fs__item--none:hover { color: #d70015; border-color: #d70015; font-weight: 600; }
        .fs__item--none.on { border-color: #d70015; box-shadow: inset 0 0 0 1px #d70015; background: #fff1f2; }
        .fs__item--prod { align-items: center; padding: 6px 10px 6px 6px; margin-bottom: 6px; }
        .fs__item--prod img { width: 40px; height: 48px; object-fit: contain; background: #f3f3f3; flex: none; }
        .fs__item-name { flex: 1; min-width: 0; font-size: .76rem; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .fs__item-price { font-size: .74rem; color: #555; white-space: nowrap; }
        .fs__item--none { color: #777; font-size: .76rem; padding: 9px 12px; margin-bottom: 6px; }
        .fs__empty { font-size: .74rem; color: #999; margin: 0 0 10px; }
        .fs__sold { color: #b42318; }
        .fs__note { font-size: .7rem; color: #999; line-height: 1.5; margin: 0; flex: none; }
        .fs__label { font-size: .78rem; color: #000; margin: 4px 0 8px; }
        .fs__swatches { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
        .fs__swatches button { width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ccc; cursor: pointer; padding: 0; }
        .fs__swatches button.on { outline: 2px solid #000; outline-offset: 2px; }
        .fs__sizes { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 6px; }
        .fs__sizes button { min-width: 42px; padding: 8px 6px; border: 1px solid #ccc; background: #fff; font-size: .78rem; cursor: pointer; }
        .fs__sizes button:hover { border-color: #000; }
        .fs__sizes button.on { background: #000; color: #fff; border-color: #000; }
        .fs__buy { flex: none; padding-top: 4px; }
        .fs__total { display: flex; justify-content: space-between; align-items: baseline; padding-top: 14px; border-top: 1px solid #e6e6e6; font-size: .85rem; }
        .fs__total strong { font-size: 1.05rem; }
        .fs__warn { font-size: .72rem; color: #b42318; margin: 8px 0 0; }
        .fs__add { margin-top: 12px; width: 100%; background: #000; color: #fff; border: none; padding: 15px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; font-size: .78rem; cursor: pointer; }
        .fs__add:disabled { opacity: .4; cursor: not-allowed; }

        .fs__toast { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 95; width: min(92vw, 380px); background: #000; color: #fff; padding: 14px 16px; font-size: .78rem; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
        .fs__toast-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .fs__toast-head button { background: none; border: none; color: #aaa; font-size: 1.2rem; cursor: pointer; }
        .fs__toast-line { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; color: #ddd; }
        .fs__toast-total { border-top: 1px solid #333; margin-top: 6px; padding-top: 6px; color: #fff; font-weight: 700; }
        .fs__toast-cta { width: 100%; margin-top: 10px; background: #fff; color: #000; border: none; padding: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; }

        /* Embedded on the home page: a fixed-height box instead of a full screen */
        .fs--embedded { padding-top: 0; height: 780px; min-height: 0; border: 1px solid #e6e6e6; }
        @media (max-width: 900px) { .fs--embedded { height: 720px; } }

        /* Small laptops: a little tighter */
        @media (max-width: 1100px) and (min-width: 901px) {
          .fs__panel { padding: 16px; }
          .fs__item-price { font-size: .7rem; }
        }

        /* ── Clothing sections ── */
        .fs__browse { flex: 1; min-height: 0; display: flex; flex-direction: column; }
        .fs__cats { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; flex: none; }
        .fs__cats button { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: 1px solid #ddd; border-radius: 999px; background: #fff; color: #222; font-size: .72rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
        .fs__cats button small { font-size: .62rem; color: #999; }
        .fs__cats button.on { background: #000; border-color: #000; color: #fff; }
        .fs__cats button.on small { color: #bbb; }
        .fs__cats button i { width: 7px; height: 7px; border-radius: 50%; background: #16a34a; }
        .fs__cathead { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 30px; margin-bottom: 8px; flex: none; }
        .fs__cathead h2 { margin: 0; font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; color: #888; font-weight: 600; }
        .fs__remove { background: #d70015; color: #fff; border: none; border-radius: 999px; padding: 7px 14px; font-size: .68rem; font-weight: 700; cursor: pointer; }
        .fs__grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: max-content; gap: 8px; padding-right: 4px; margin-bottom: 8px; }
        .fs__card { display: flex; flex-direction: column; gap: 4px; padding: 6px 6px 8px; border: 1px solid #e4e4e4; border-radius: 8px; background: #fff; text-align: left; cursor: pointer; }
        .fs__card:hover { border-color: #000; }
        .fs__card.on { border-color: #000; box-shadow: inset 0 0 0 1px #000; }
        .fs__card img { width: 100%; aspect-ratio: 1; object-fit: contain; background: #f3f3f3; border-radius: 4px; }
        .fs__card .fs__item-name { flex: none; min-height: 2.5em; }

        /* ── Phones & tablets: full-height stage + dock; the controls are a sidebar ── */
        @media (max-width: 900px) {
          .fs { min-height: 0; }
          .fs__body { display: flex; flex-direction: column; }
          .fs__stage { flex: 1 1 0; grid-column: auto; transition: margin-right .3s ease; }

          .fs__views { bottom: auto; top: 10px; }
          .fs__views button { padding: 8px 12px; font-size: .64rem; }
          .fs__vl-full { display: none; }
          .fs__vl-short { display: inline; }

          .fs__dock { display: flex; align-items: center; gap: 10px; flex: none; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); background: #fff; border-top: 1px solid #e6e6e6; position: relative; z-index: 6; }
          .fs__toggle { display: flex; align-items: center; gap: 8px; flex: none; background: #fff; color: #000; border: 1px solid #000; padding: 0 14px; height: 46px; font-size: .7rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; }
          .fs__dock-total { display: flex; flex-direction: column; line-height: 1.15; min-width: 0; }
          .fs__dock-total span { font-size: .6rem; letter-spacing: .12em; text-transform: uppercase; color: #888; }
          .fs__dock-total strong { font-size: .92rem; white-space: nowrap; }
          .fs__add--dock { margin: 0; flex: 1; height: 46px; padding: 0 10px; }

          .fs__backdrop { display: block; position: absolute; inset: 0; background: rgba(0,0,0,.3); z-index: 15; }
          .fs__drawer { display: flex; flex-direction: column; position: absolute; top: 0; bottom: 0; right: 0; width: min(88vw, 380px); background: #fff; z-index: 20; box-shadow: -8px 0 30px rgba(0,0,0,.18);
            transform: translateX(100%); visibility: hidden; transition: transform .3s ease, visibility 0s linear .3s; }
          .fs__drawer.open { transform: none; visibility: visible; transition: transform .3s ease; }
          .fs__drawer-head { display: block; flex: none; border-bottom: 1px solid #eee; }
          .fs__drawer-title { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px 6px 18px; font-size: .85rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
          .fs__close { background: none; border: none; font-size: 1.7rem; line-height: 1; color: #000; cursor: pointer; padding: 2px 6px; }
          .fs__tabs { display: flex; }
          .fs__tabs button { position: relative; flex: 1; padding: 12px 4px; background: none; border: none; border-bottom: 2px solid transparent; font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; color: #777; cursor: pointer; }
          .fs__tabs button.on { color: #000; border-bottom-color: #000; font-weight: 700; }
          .fs__dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #e53e3e; margin-left: 6px; vertical-align: middle; }
          .fs__drawer-scroll { display: block; flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
          .fs__drawer-foot { display: block; flex: none; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid #e6e6e6; }
          .fs__done { width: 100%; height: 46px; background: #000; color: #fff; border: none; font-size: .74rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; }

          .fs__panel { display: block; border: none !important; overflow: visible; padding: 14px 18px 4px; }
          .fs__panel--left .fs__title, .fs__panel--left .fs__note, .fs__buy--desk { display: none; }
          .fs__panel--left .fs__group { display: block; margin-bottom: 10px; }
          .fs__panel--left .fs__list, .fs__scroll { overflow: visible; }
          .fs__browse { display: block; }
          .fs__cats { flex-wrap: nowrap; overflow-x: auto; scroll-snap-type: x proximity; -webkit-overflow-scrolling: touch; scrollbar-width: none; margin: 0 -18px 12px; padding: 0 18px 2px; }
          .fs__cats::-webkit-scrollbar { display: none; }
          .fs__cats button { flex: none; scroll-snap-align: start; padding: 10px 15px; }
          .fs__grid { overflow: visible; }
          .fs__pane.off { display: none; }
          .fs__toast { bottom: calc(78px + env(safe-area-inset-bottom)); }
        }

        /* Tablets / landscape phones: keep the avatar visible beside the sidebar instead of dimming it */
        @media (min-width: 600px) and (max-width: 900px) {
          .fs__body.is-drawer .fs__stage { margin-right: min(88vw, 380px); }
          .fs__backdrop { display: none !important; }
        }
      `}</style>
    </div>
  );
}
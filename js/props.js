// Slots: stylised primitive placeholders (always work) + cached, non-blocking GLB loading with auto-fit.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// ---------- GLB loading (cached by URL, never throws, resolves null on failure) ----------
const cache = new Map();
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
export const loadStats = { total: 0, done: 0, listeners: new Set() };
const bump = () => loadStats.listeners.forEach(f => f(loadStats));

export function loadGLB(url) {
  if (!url) return Promise.resolve(null);
  if (cache.has(url)) return cache.get(url);
  loadStats.total++; bump();
  const p = new Promise(res => loader.load(url, g => res(g), undefined, () => res(null)))
    .catch(() => null)
    .then(g => { loadStats.done++; bump(); return g; });
  cache.set(url, p);
  return p;
}

/** Scale uniformly to fit inside slot.size, centre on x/z, sit on floor (floor) or centre (wall). */
export function fitToSlot(model, slot) {
  const wrap = new THREE.Group();
  wrap.add(model);
  model.rotation.y = slot.rotY || 0;
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
  const k = Math.min(...[0, 1, 2].map(i => size.getComponent(i) > 1e-6 ? slot.size[i] / size.getComponent(i) : Infinity));
  if (isFinite(k)) model.scale.multiplyScalar(k);
  box.setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.x -= c.x; model.position.z -= c.z;
  model.position.y -= slot.mount === 'floor' ? box.min.y : c.y;
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return wrap;
}

// ---------- Placeholder furniture (all inside the slot box) ----------
const geoCache = new Map();
const bx = (w, h, d) => { const k = `b${w}|${h}|${d}`; return geoCache.get(k) || (geoCache.set(k, new THREE.BoxGeometry(w, h, d)), geoCache.get(k)); };
const cy = (rt, rb, h, s = 20) => new THREE.CylinderGeometry(rt, rb, h, s);

function part(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m;
}

// each builder gets local dims (w along x, h up, d along z) and the 4 materials; y from 0..h
const BUILD = {
  bed: (w, h, d, M) => [
    part(bx(w, h * .4, d), M.dark, 0, h * .2, 0),
    part(bx(w * .95, h * .3, d * .94), M.main, 0, h * .55, .02),
    part(bx(w * .7, h * .16, .4), M.light, 0, h * .78, -d / 2 + .35),
    part(bx(w, h * 1.0, .08), M.dark, 0, h * .5, -d / 2 + .04)],
  desk: (w, h, d, M) => [
    part(bx(w, .06, d), M.main, 0, h - .03, 0),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => part(bx(.06, h - .06, .06), M.dark, sx * (w / 2 - .06), (h - .06) / 2, sz * (d / 2 - .06))),
    part(bx(w * .35, .18, d * .9), M.dark, w * .3, h - .15, 0)],
  lamp: (w, h, d, M) => [
    part(cy(w * .45, w * .5, .05), M.dark, 0, .025, 0),
    part(cy(.018, .018, h * .78, 8), M.dark, 0, h * .4, 0),
    part(cy(w * .22, w * .5, h * .22, 18), M.glow, 0, h * .89, 0)],
  wardrobe: (w, h, d, M) => [
    part(bx(w, h, d), M.main, 0, h / 2, 0),
    part(bx(w * .46, h * .9, .03), M.dark, -w / 4 - .01, h * .5, d / 2 + .005),
    part(bx(w * .46, h * .9, .03), M.dark, w / 4 + .01, h * .5, d / 2 + .005),
    part(bx(.04, .22, .04), M.light, -.06, h * .5, d / 2 + .03), part(bx(.04, .22, .04), M.light, .06, h * .5, d / 2 + .03)],
  rug: (w, h, d, M) => [
    part(bx(w, h, d), M.main, 0, h / 2, 0),
    part(bx(w * .82, h * 1.4, d * .78), M.light, 0, h * .7, 0),
    part(bx(w * .5, h * 1.8, d * .45), M.dark, 0, h * .9, 0)],
  plant: (w, h, d, M) => [
    part(cy(w * .38, w * .28, h * .28), M.dark, 0, h * .14, 0),
    part(new THREE.SphereGeometry(w * .46, 14, 10), M.main, 0, h * .5, 0),
    part(new THREE.SphereGeometry(w * .34, 14, 10), M.light, .05, h * .78, .03),
    part(new THREE.SphereGeometry(w * .22, 12, 8), M.main, -.04, h * .94, 0)],
  window: (w, h, d, M) => [
    part(bx(w, h, d * .6), M.glow, 0, h / 2, 0),                 // glowing "sky" pane
    part(bx(w, .09, d), M.dark, 0, .045, 0), part(bx(w, .09, d), M.dark, 0, h - .045, 0),
    part(bx(.09, h, d), M.dark, -w / 2 + .045, h / 2, 0), part(bx(.09, h, d), M.dark, w / 2 - .045, h / 2, 0),
    part(bx(.05, h, d), M.dark, 0, h / 2, 0), part(bx(w, .05, d), M.dark, 0, h / 2, 0)],
  poster: (w, h, d, M) => [
    part(bx(w, h, d), M.dark, 0, h / 2, 0),
    part(bx(w * .86, h * .88, d * 1.2), M.main, 0, h / 2, 0),
    part(cy(w * .22, w * .22, d * 1.4, 18), M.glow, 0, h * .6, 0).rotateX(Math.PI / 2)],
};

function makeMats() {
  const std = () => new THREE.MeshStandardMaterial({ roughness: .75, metalness: .04 });
  return { main: std(), dark: std(), light: std(), glow: new THREE.MeshStandardMaterial({ roughness: .4, emissiveIntensity: 1 }) };
}

export function createSlots(manifest, scene) {
  const slots = {};
  Object.entries(manifest.slots).forEach(([name, def], idx) => {
    const s = { name, idx, ...def, ph: Math.random() * 6.28, mats: makeMats(), pop: 1, model: null, react: null, token: 0, glowBoost: 0 };
    s.node = new THREE.Group();
    s.node.position.set(def.pos[0], def.pos[1], def.pos[2]);
    s.node.userData.slot = name;
    // placeholder: build in local axes; swap dims for quarter-turned slots, then rotate
    const quarter = Math.abs(Math.sin(def.rotY || 0)) > .5;
    const [w, h, d] = quarter ? [def.size[2], def.size[1], def.size[0]] : def.size;
    s.holder = new THREE.Group();
    s.holder.rotation.y = def.rotY || 0;
    const parts = BUILD[name](w, h, d, s.mats);
    s.holder.add(...parts);
    if (def.mount === 'wall') parts.forEach(p => p.position.y -= h / 2);
    s.node.add(s.holder);
    scene.add(s.node);
    slots[name] = s;
  });
  return slots;
}

/** Re-skin one slot for a world: colours now, GLB if listed (async, never blocks). */
export function skinSlot(slot, world, i, onLoaded) {
  const base = new THREE.Color(world.accents[i % world.accents.length]);
  const M = slot.mats;
  M.main.color.copy(base);
  M.dark.color.copy(base).multiplyScalar(.5);
  M.light.color.copy(base).lerp(new THREE.Color('#ffffff'), .5);
  const sky = new THREE.Color(world.fog).lerp(new THREE.Color('#ffffff'), .35);
  M.glow.color.copy(slot.name === 'window' ? sky : base.clone().lerp(new THREE.Color('#fff'), .3));
  M.glow.emissive.copy(M.glow.color);
  slot.baseGlow = slot.name === 'window' ? .9 : 0.6 + world.emissive;
  M.glow.emissiveIntensity = slot.baseGlow;
  [M.main, M.dark, M.light].forEach(m => { m.emissive.copy(base); m.emissiveIntensity = world.emissive * .35; });

  // remove previous GLB, show placeholder, then try the manifest GLB
  if (slot.model) { slot.node.remove(slot.model); slot.model = null; }
  slot.holder.visible = true;
  const token = ++slot.token;
  const url = world.assets?.[slot.name];
  if (url) loadGLB(url).then(g => {
    if (!g || token !== slot.token) return;           // failed (placeholder stays) or world already changed
    slot.model = fitToSlot(g.scene.clone(true), slot);
    slot.holder.visible = false;
    slot.node.add(slot.model);
    slot.lateT = 0;                                  // pop-in
    onLoaded?.(slot);
  });
}

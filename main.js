// One Room, Five What-Ifs — orchestrator. manifest.json is the single source of truth.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSlots, skinSlot, loadGLB, loadStats } from './js/props.js';
import { createCharacter } from './js/character.js';
import { createFX } from './js/fx.js';
import { createLife } from './js/life.js';
import { createAudio } from './js/audio.js';
import { shotPose, TITLE_HOLD, END_HOLD } from './js/record.js';
import { motionFor, reactionFor, REACT_DUR, easeOutBack, clamp01 } from './js/motion.js';

const Q = new URLSearchParams(location.search);
const RECORD = Q.has('record') || /\/video\/?$/.test(location.pathname);
if (RECORD) document.body.classList.add('record');
const M = await fetch('manifest.json').then(r => r.json());
const W = M.worlds, TR_DUR = 1.1, TR_SWAP = .45;
const $ = id => document.getElementById(id);

// ---------- renderer / scene / camera ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfd8e3'); scene.fog = new THREE.FogExp2('#cfd8e3', 0);
const camera = new THREE.PerspectiveCamera(40, 1, .1, 80);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: .07, enablePan: false, minDistance: 3.5, maxDistance: 16,
  maxPolarAngle: 1.5, minPolarAngle: .15, minAzimuthAngle: -.35, maxAzimuthAngle: 1.45, rotateSpeed: .7 });
controls.target.set(0, 1, 0);
let userMoved = false;
controls.addEventListener('start', () => { userMoved = true; });

function homeCamera(force) {
  const asp = innerWidth / innerHeight, k = asp < 1 ? 1 + (1 / asp - 1) * .62 : 1;
  camera.fov = asp < 1 ? 48 : 40;
  if (force || !userMoved) camera.position.set(5.6 * k, 4.4 * k, 6.6 * k);
  camera.aspect = asp; camera.updateProjectionMatrix();
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); homeCamera(); }
addEventListener('resize', resize); resize(); controls.update();

// ---------- room shell ----------
const half = M.room.size / 2, RH = M.room.height;
const wallMat = new THREE.MeshStandardMaterial({ roughness: .95 }), floorMat = new THREE.MeshStandardMaterial({ roughness: .85 });
const slabMat = new THREE.MeshStandardMaterial({ roughness: 1 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(M.room.size, M.room.size), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
const back = new THREE.Mesh(new THREE.PlaneGeometry(M.room.size, RH), wallMat); back.position.set(0, RH / 2, -half); back.receiveShadow = true;
const left = new THREE.Mesh(new THREE.PlaneGeometry(M.room.size, RH), wallMat); left.position.set(-half, RH / 2, 0); left.rotation.y = Math.PI / 2; left.receiveShadow = true;
const slab = new THREE.Mesh(new THREE.BoxGeometry(M.room.size + .3, .25, M.room.size + .3), slabMat); slab.position.y = -.126; slab.receiveShadow = true;
const trimMat = new THREE.MeshStandardMaterial({ roughness: .9 });
const trimB = new THREE.Mesh(new THREE.BoxGeometry(M.room.size, .12, .04), trimMat); trimB.position.set(0, .06, -half + .02);
const trimL = new THREE.Mesh(new THREE.BoxGeometry(.04, .12, M.room.size), trimMat); trimL.position.set(-half + .02, .06, 0);
scene.add(floor, back, left, slab, trimB, trimL);

// ---------- lights ----------
const hemi = new THREE.HemisphereLight('#ffffff', '#444455', .9);
const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(4, 7.5, 5); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 }); key.shadow.bias = -.0004; key.shadow.normalBias = .03;
const lampPos = M.slots.lamp.pos;
const lampLight = new THREE.PointLight('#ffd9a0', 6, 7, 2); lampLight.position.set(lampPos[0], M.slots.lamp.size[1] * .9, lampPos[2] + .1);
scene.add(hemi, key, lampLight);

// ---------- actors ----------
const slots = createSlots(M, scene);
const slotList = Object.values(slots);
const fx = createFX(scene, M.room.size, RH);
const character = createCharacter(M, scene, slots, loadGLB);

// ---------- world state ----------
const col = k => new THREE.Color(k);
const cur = { wall: col(W[0].wall), floor: col(W[0].floor), bg: col(W[0].bg), fog: col(W[0].fog), light: col(W[0].light.color), li: W[0].light.intensity, fd: W[0].fogDensity, em: W[0].emissive, lamp: col(W[0].accents[2]) };
let wi = -1, tr = null, queued = null, time = 0;
const ids = W.map(w => w.id);
const index = v => { const n = parseInt(v); return Number.isInteger(n) && n >= 1 && n <= W.length ? n - 1 : Math.max(0, ids.indexOf(v)); };

function applyWorld(i) {
  wi = i; const w = W[i];
  slotList.forEach(s => skinSlot(s, w, s.idx, sl => sl.lateT = 0));
  character.setWorld(w); fx.setWorld(w.particles, w.fx);
  const t = $('title'); $('wtitle').textContent = w.title; $('wcap').textContent = w.caption;
  document.documentElement.style.setProperty('--acc', w.accents[0]);
  [...$('dock').children].forEach((b, j) => b.setAttribute('aria-current', j === i));
  const u = new URL(location.href); u.searchParams.set('world', w.id); history.replaceState(null, '', u);
  onWorldApplied?.(w, i);
}
let onWorldApplied = null;

export function goto(i, { instant = false } = {}) {
  i = (i + W.length) % W.length;
  if (tr) { queued = i; return; }
  if (i === wi && !instant) return;
  if (instant) { applyWorld(i); tr = { t: TR_SWAP, swapped: true, to: i, from: i, intro: true }; return; }
  tr = { t: 0, swapped: false, to: i, from: wi }; audio.sfx('switch');
  $('title').classList.add('swap');
  const wash = $('wash'), c = W[i].accents[0];
  wash.style.background = `radial-gradient(circle at 50% 55%, ${c}, ${W[i].fog} 70%)`;
  wash.animate([{ opacity: 0 }, { opacity: .85, offset: .4 }, { opacity: 0 }], { duration: TR_DUR * 1000, easing: 'ease-in-out' });
}

// ---------- colour lerp ----------
function lerpColors(dt) {
  const w = W[tr?.to ?? wi], k = 1 - Math.exp(-dt * 3.2);
  cur.wall.lerp(col(w.wall), k); cur.floor.lerp(col(w.floor), k); cur.bg.lerp(col(w.bg), k); cur.fog.lerp(col(w.fog), k);
  cur.light.lerp(col(w.light.color), k); cur.li += (w.light.intensity - cur.li) * k; cur.fd += (w.fogDensity - cur.fd) * k; cur.em += (w.emissive - cur.em) * k;
  cur.lamp.lerp(col(w.accents[2]), k);
  wallMat.color.copy(cur.wall); floorMat.color.copy(cur.floor);
  wallMat.emissive.copy(cur.wall); wallMat.emissiveIntensity = cur.em * .3; floorMat.emissive.copy(cur.floor); floorMat.emissiveIntensity = cur.em * .25; slabMat.color.copy(cur.floor).multiplyScalar(.45); trimMat.color.copy(cur.wall).multiplyScalar(.8);
  scene.background.copy(cur.bg); scene.fog.color.copy(cur.fog); scene.fog.density = cur.fd;
  key.color.copy(cur.light); key.intensity = cur.li;
  hemi.color.copy(cur.bg).lerp(col('#ffffff'), .55); hemi.groundColor.copy(cur.floor); hemi.intensity = .55 + cur.em * .5;
  lampLight.color.copy(cur.lamp).lerp(col('#fff0cf'), .4);
}

// ---------- per-frame ----------
const _o = {}, _v = new THREE.Vector3();
let dollyApplied = 0, baseFov = camera.fov;
function update(dt) {
  time += dt;
  lerpColors(dt);
  // transition: shrink-out -> swap -> pop-in (ease-out-back), camera dolly + fov kick
  let dolly = 0, popOf = () => 1;
  if (tr) {
    tr.t += dt;
    if (!tr.swapped && tr.t >= TR_SWAP) { applyWorld(tr.to); tr.swapped = true; $('title').classList.remove('swap'); }
    const t = tr.t;
    popOf = i => t < TR_SWAP ? (tr.intro ? 0 : 1 - Math.pow(clamp01((t - i * .02) / .4), 3)) : easeOutBack((t - TR_SWAP - i * .035) / .55);
    dolly = .13 * Math.sin(Math.PI * clamp01(t / TR_DUR)) ** 1.2;
    if (t >= TR_DUR) { tr = null; popOf = () => 1; dolly = 0; if (queued !== null) { const q = queued; queued = null; goto(q); } }
  }
  // objects
  const lampFlick = W[wi].motion === 'flicker';
  for (const s of slotList) {
    const m = motionFor(W[wi].motion, s, time, Object.assign(_o, { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 }));
    let glow = 0;
    if (s.react) { s.react.t += dt; const u = s.react.t / REACT_DUR[s.react.type]; if (u >= 1) s.react = null; else glow = reactionFor(s.react.type, u, m); }
    let pm = tr ? popOf(s.idx) : 1;
    if (s.lateT !== undefined) { s.lateT += dt / .5; pm *= easeOutBack(s.lateT); if (s.lateT >= 1) s.lateT = undefined; }
    pm = Math.max(pm, .0001);
    s.node.position.set(s.pos[0] + m.x, s.pos[1] + m.y, s.pos[2] + m.z);
    s.node.rotation.set(m.rx, m.ry, m.rz);
    s.node.scale.set(m.sx * pm, m.sy * pm, m.sz * pm);
    const flick = lampFlick && s.name === 'lamp' ? (Math.sin(time * 37) * Math.sin(time * 11.3) > .15 ? .15 : 1) * (Math.random() < .03 ? 0 : 1) : 1;
    s.mats.glow.emissiveIntensity = (s.baseGlow || .6) * (1 + glow * 2.5) * flick;
    [s.mats.main, s.mats.dark, s.mats.light].forEach(mt => mt.emissiveIntensity = cur.em * .35 + glow * .9);
    if (s.name === 'lamp') lampLight.intensity = (6 + glow * 14) * flick * (.6 + cur.em * .6);
  }
  character.st.pop = tr ? popOf(8) : 1;
  character.update(dt, time);
  fx.update(dt, time);
  onUpdate?.(dt, time);
  if (intro > 0) { intro = Math.max(0, intro - dt / 2.4); dolly += .3 * intro * intro; }
  if (rec) { recCamera(dt, dolly); return; }
  // camera: undo last frame's dolly, let orbit controls run, re-apply
  if (dollyApplied) camera.position.sub(controls.target).divideScalar(1 - dollyApplied).add(controls.target);
  controls.update();
  camera.position.sub(controls.target).multiplyScalar(1 - dolly).add(controls.target); dollyApplied = dolly;
  const fov = baseFov + dolly * 40; if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
let onUpdate = null;


const audio = createAudio();
// ---------- life: stories, subtitles, reactions, auto-play ----------
const life = createLife({ M, W, slots, character, fx, camera, canvas, goto, getWi: () => wi, audio, autoplay: Q.get('autoplay') !== '0' });
onWorldApplied = (w, i) => { if (rec) rec.advancing = false; audio.setWorld(w.id); if (entered) life.start(w); };
let entered = RECORD;
onUpdate = (dt) => life.update(dt);
addEventListener('keydown', () => life.touch()); addEventListener('wheel', () => life.touch(), { passive: true });

// ---------- UI ----------
const dock = $('dock');
W.forEach((w, i) => { const b = document.createElement('button'); b.innerHTML = `<b>${i + 1}</b><span>${w.short}</span>`; b.title = w.title; b.onclick = () => goto(i); dock.appendChild(b); });

const tools = $('tools');
const autoBtn = Object.assign(document.createElement('button'), { className: 'tool', textContent: 'AUTO', title: 'Auto-play worlds when idle' });
autoBtn.setAttribute('aria-pressed', life.st.autoplay);
autoBtn.onclick = () => { life.st.autoplay = !life.st.autoplay; autoBtn.setAttribute('aria-pressed', life.st.autoplay); life.touch(); };
tools.appendChild(autoBtn);

// ---------- record mode director ----------
let rec = null; const _pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
const card = $('card');
function setCard(title, small, sub, on) { $('cardtitle').innerHTML = title; $('cardsmall').textContent = small; $('cardsub').textContent = sub; card.classList.toggle('gone', !on); }
if (RECORD) {
  controls.enabled = false; life.st.speed = 1.6; life.st.autoplay = false;
  rec = { phase: 'title', t: 0 };
  setCard('One Room,<br>Five What-Ifs', 'V2Fun 2026 · 3D AI Hackathon', 'One fixed room. Five lives inside it.', true);
  const unlock = () => { audio.start(); audio.setWorld(W[wi].id); removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);          // audio only if you click once before recording
  life.st.onEnd = () => {
    if (rec.phase === 'title' || rec.phase === 'end' || rec.advancing) return true;
    rec.advancing = true;
    if (wi < W.length - 1) goto(wi + 1);
    else { rec.phase = 'end'; rec.t = 0; setCard('One room.<br>Infinite worlds.', 'V2Fun 2026 · 3D AI Hackathon', 'One room. One resident. Every object re-skinned, every life different.', true); }
    return true;
  };
}
function recCamera(dt, dolly) {
  rec.t += dt;
  if (rec.phase === 'title' && rec.t > TITLE_HOLD) { rec.phase = 'world'; card.classList.add('gone'); life.start(W[wi]); }
  if (rec.phase === 'end' && rec.t > END_HOLD && Q.has('loop')) { rec.phase = 'world'; card.classList.add('gone'); goto(0); }
  const u = rec.phase === 'world' ? life.st.t / M.storyLength : rec.phase === 'end' ? 1 : 0;
  shotPose(wi, u, time, _pose);
  camera.position.copy(_pose.pos).sub(_pose.target).multiplyScalar(1 - dolly).add(_pose.target);
  camera.lookAt(_pose.target);
  const f = _pose.fov + dolly * 40; if (Math.abs(camera.fov - f) > .01) { camera.fov = f; camera.updateProjectionMatrix(); }
}

// keyboard 1-6 / arrows, swipe left/right on the bottom bar
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key >= '1' && e.key <= String(W.length)) goto(+e.key - 1);
  else if (e.key === 'ArrowRight') goto(wi + 1); else if (e.key === 'ArrowLeft') goto(wi - 1);
});
let sw = null, swiped = false;
dock.addEventListener('pointerdown', e => { sw = { x: e.clientX, y: e.clientY, t: performance.now() }; swiped = false; life.touch(); });
dock.addEventListener('pointerup', e => {
  if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y, dt = performance.now() - sw.t; sw = null;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 800) { swiped = true; goto(wi + (dx < 0 ? 1 : -1)); }
});
dock.addEventListener('click', e => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);
dock.addEventListener('pointercancel', () => { sw = null; });
const setDockH = () => document.documentElement.style.setProperty('--dock-h', dock.offsetHeight + 'px');
addEventListener('resize', setDockH); setDockH();

// mute button
const muteBtn = Object.assign(document.createElement('button'), { className: 'tool', title: 'Mute / unmute' });
const ICON = { on: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  off: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>' };
const paintMute = () => { muteBtn.innerHTML = audio.muted ? ICON.off : ICON.on; muteBtn.setAttribute('aria-pressed', audio.muted); };
muteBtn.onclick = () => { audio.setMuted(!audio.muted); paintMute(); life.touch(); }; paintMute(); tools.prepend(muteBtn);
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') muteBtn.click(); });

// ---------- loading + click-to-enter (rendering never waits for this) ----------
const startEl = $('start'), loadbar = $('loadbar'), enterBtn = $('enter'), loadtxt = $('loadtxt');
const urls = [...new Set([M.character.glb, ...W.flatMap(w => [w.character.glb, ...Object.values(w.assets || {})])].filter(Boolean))];
const first = [...new Set([M.character.glb, W[index(Q.get('world') ?? '1')].character.glb, ...Object.values(W[index(Q.get('world') ?? '1')].assets || {})].filter(Boolean))];
const paintLoad = () => { const t = loadStats.total || 1, p = loadStats.total ? loadStats.done / t : 1; loadbar.style.width = (p * 100) + '%';
  loadtxt.textContent = loadStats.total ? `Loading assets ${loadStats.done}/${loadStats.total}` : 'No 3D assets listed — using placeholders'; };
loadStats.listeners.add(paintLoad); paintLoad();
const ready = Promise.race([Promise.all(first.map(loadGLB)), new Promise(r => setTimeout(r, 6000))]).then(() => new Promise(r => setTimeout(r, 700)));
urls.filter(u => !first.includes(u)).forEach(u => ready.then(() => loadGLB(u)));      // everything else streams in the background
ready.then(() => { loadbar.style.width = '100%'; enterBtn.disabled = false; loadtxt.textContent = 'Ready'; });
function enter() {
  if (entered && startEl.classList.contains('gone')) return;
  entered = true; audio.start(); audio.setWorld(W[wi].id); life.start(W[wi]); life.touch();
  startEl.classList.add('gone'); intro = 1;
}
enterBtn.onclick = enter;
if (RECORD) startEl.classList.add('gone');
let intro = 0;

// ---------- boot ----------
goto(RECORD ? 0 : index(Q.get('world') ?? '1'), { instant: true });
const timer = new THREE.Timer();
// FPS tracking: ?debug overlay + a guard that lowers pixel ratio if the frame rate sags
const dbg = $('debug'); if (Q.has('debug')) dbg.hidden = false;
let fpsAcc = 0, fpsN = 0, fpsT = 0, fps = 60, slow = 0;
renderer.setAnimationLoop(ts => {
  timer.update(ts); const dt = timer.getDelta(); update(Math.min(dt, .05)); renderer.render(scene, camera);
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= .5) {
    fps = fpsN / fpsAcc; fpsAcc = fpsN = 0; fpsT += .5;
    slow = fps < 45 && !document.hidden && fpsT > 4 ? slow + 1 : 0;
    if (slow >= 4 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - .25); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight, false); slow = 0; }
    if (!dbg.hidden) { const i = renderer.info; dbg.textContent = `${fps.toFixed(0)} fps · pr ${pixelRatio}\ntris ${i.render.triangles.toLocaleString()}\ncalls ${i.render.calls}\ngeo ${i.memory.geometries} tex ${i.memory.textures}\nGLB ${loadStats.done}/${loadStats.total}`; }
  }
});
window.__app = { audio, goto, life, character, slots, get world() { return W[wi].id; }, renderer, scene, camera };

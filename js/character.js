// One shared humanoid (1.7 m). Procedural rig with per-behaviour poses; optional GLB + clips with procedural fallback.
import * as THREE from 'three';

const S = Math.sin, ABS = Math.abs, MAX = Math.max;
const KEYS = ['bodyX', 'bodyZ', 'bodyY', 'jump', 'pelvisZ', 'spineX', 'spineZ', 'headX', 'headY',
  'lSX', 'lSZ', 'lE', 'rSX', 'rSZ', 'rE', 'lH', 'lK', 'rH', 'rK', 'dx', 'dz'];
const ZERO = Object.fromEntries(KEYS.map(k => [k, 0]));

// Sign conventions: character faces +z. rotation.x + on a hanging limb swings it BACK; negative swings it FORWARD/UP.
const walk = (t, sp) => { const p = t * sp;
  return { lH: -S(p) * .7, rH: S(p) * .7, lK: MAX(0, Math.cos(p)) * .9, rK: MAX(0, -Math.cos(p)) * .9,
    lSX: S(p) * .6, rSX: -S(p) * .6, bodyY: -.02 + ABS(Math.cos(p)) * .035, pelvisZ: S(p) * .05 }; };

const POSES = {
  idle: t => ({ spineX: S(t * 1.6) * .02, headY: S(t * .5) * .2, lSZ: .08 + S(t * 1.6) * .02, rSZ: -.08 - S(t * 1.6) * .02, lE: -.1, rE: -.1 }),
  swim: t => ({ bodyX: 1.25, bodyY: .35 + S(t * 1.1) * .1, bodyZ: S(t * .8) * .1, headX: -1.0,
    lSX: -2.7 + S(t * 3) * .5, rSX: -2.7 - S(t * 3) * .5, lSZ: .5 * MAX(0, S(t * 3)) + .15, rSZ: -.5 * MAX(0, S(t * 3)) - .15,
    lH: S(t * 5) * .4, rH: -S(t * 5) * .4, lK: .3 + S(t * 5) * .2, rK: .3 - S(t * 5) * .2 }),
  float: t => ({ bodyY: .5 + S(t * .6) * .15, bodyX: S(t * .35) * .45, bodyZ: S(t * .28) * .5, dx: S(t * .3) * .15, dz: S(t * .23) * .15,
    lSZ: .9 + S(t * .7) * .3, rSZ: -.9 - S(t * .7) * .3, lSX: -.4, rSX: -.4, lE: -.5, rE: -.5, lH: -.4 + S(t * .5) * .2, rH: -.1, lK: .6, rK: .8, headX: -.1 }),
  drift: t => ({ bodyY: .25 + S(t * 1.1) * .08, bodyX: .18, dx: S(t * .5) * .1, headX: .15, headY: S(t * .4) * .4,
    lSX: -.9, rSX: -.9, lE: -.4, rE: -.4, lSZ: .12, rSZ: -.12, lH: .25, rH: .25, lK: .1, rK: .1 }),
  dance: t => { const p = t * 6.5; return { bodyY: ABS(S(p)) * .07 - .03, pelvisZ: S(p * .5) * .18, spineZ: -S(p * .5) * .12,
    lSX: -2.4 + S(p * .5) * .6, rSX: -2.4 - S(p * .5) * .6, lSZ: .3, rSZ: -.3, lE: -.6, rE: -.6,
    lK: .4 + MAX(0, S(p)) * .6, rK: .4 + MAX(0, -S(p)) * .6, lH: -.3, rH: -.3, headY: S(p * .5) * .4, headX: S(p) * .1 }; },
  panic: t => ({ lSX: -2.6 + S(t * 16) * .4, rSX: -2.6 + S(t * 16 + 2) * .4, lSZ: .4, rSZ: -.4, lE: -.6, rE: -.6,
    lK: .5 + S(t * 14) * .2, rK: .5 + S(t * 14 + 1) * .2, lH: -.3, rH: -.3, bodyY: -.06 + ABS(S(t * 9)) * .04,
    headY: S(t * 12) * .5, spineZ: S(t * 13) * .1, dx: S(t * 21) * .03 }),
};
// overlays applied on top of the base pose for a beat
const OVERLAY = {
  wave: t => ({ rSX: -2.6, rSZ: -.6 + S(t * 9) * .35, rE: -.4 }),
  cheer: t => ({ lSX: -2.9, rSX: -2.9, lSZ: .3, rSZ: -.3, lE: -.2, rE: -.2, jump: ABS(S(t * 6)) * .12 }),
  hop: t => ({ lSX: -1.4, rSX: -1.4, lSZ: .4, rSZ: -.4, jump: ABS(S(t * 5)) * .35 }),
  reach: t => ({ rSX: -1.55 + S(t * 7) * .12, rE: -.1, spineX: .2, lSX: .1 }),
  look: t => ({ headX: -.12 + S(t * .8) * .05 }),
};
const ONE_SHOT = { wave: 4.5, cheer: 4.5, hop: 1.4 };
const SPEED = { idle: 1.3, panic: 2.2, dance: 1.3, swim: .9, float: .7, drift: .8 };
const CLIP_ALIAS = { move: ['walk', 'swim', 'float', 'run'], reach: ['reach', 'interact', 'point'], cheer: ['cheer', 'victory', 'jump', 'dance'],
  appear: ['appear', 'idle'], fade: ['fade', 'idle'], look: ['look', 'idle'], panic: ['panic', 'scared', 'run'], drift: ['drift', 'float', 'idle'] };

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => Math.atan2(S(b - a), Math.cos(b - a));

export function createCharacter(manifest, scene, slots, loadGLB) {
  const def = manifest.character;
  const root = new THREE.Group(); root.userData.slot = 'character';
  const body = new THREE.Group(); root.add(body);          // pivots around the pelvis
  const rig = new THREE.Group(); rig.position.y = -.9; body.add(rig);
  scene.add(root);

  const mk = (c, r = .7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const M = { skin: mk('#f1b98f'), shirt: mk('#ffcf3d'), pants: mk('#2f3a63'), shoe: mk('#f4f0e8'), hair: mk('#3a2418'), eye: mk('#101018', .3) };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const cap = (r, L) => new THREE.CapsuleGeometry(r, L, 4, 10);

  const pelvis = joint(rig, 0, .9, 0);
  add(pelvis, cap(.15, .06), M.pants, 0, .02, 0).rotation.z = Math.PI / 2;
  const spine = joint(pelvis, 0, .05, 0);
  add(spine, cap(.16, .2), M.shirt, 0, .21, 0);
  const head = joint(spine, 0, .5, 0);
  add(head, new THREE.SphereGeometry(.12, 20, 16), M.skin, 0, .13, 0);
  add(head, new THREE.SphereGeometry(.125, 20, 10, 0, Math.PI * 2, 0, Math.PI * .5), M.hair, 0, .145, -.01);
  add(head, new THREE.SphereGeometry(.018, 8, 6), M.eye, -.04, .14, .108);
  add(head, new THREE.SphereGeometry(.018, 8, 6), M.eye, .04, .14, .108);
  const limb = (parent, x, y, mat, len, elbowMat) => {
    const up = joint(parent, x, y, 0); add(up, cap(.05, len - .1), mat, 0, -len / 2, 0);
    const lo = joint(up, 0, -len, 0); add(lo, cap(.045, len - .09), elbowMat, 0, -len / 2, 0);
    return { up, lo, end: lo };
  };
  const lArm = limb(spine, .22, .46, M.shirt, .3, M.skin), rArm = limb(spine, -.22, .46, M.shirt, .3, M.skin);
  [lArm, rArm].forEach(a => add(a.lo, new THREE.SphereGeometry(.055, 10, 8), M.skin, 0, -.31, 0));
  const lLeg = limb(pelvis, .09, 0, M.pants, .44, M.pants), rLeg = limb(pelvis, -.09, 0, M.pants, .44, M.pants);
  [lLeg, rLeg].forEach(l => add(l.lo, new THREE.BoxGeometry(.11, .07, .24), M.shoe, 0, -.43, .05));
  const mats = Object.values(M), meshes = []; rig.traverse(o => o.isMesh && meshes.push(o));

  // ---------- state ----------
  const st = { base: 'idle', action: 'idle', overlayT: 0, oneShotEnd: 0, moveTo: null, face: null, moving: false, t: 0,
    alpha: 1, alphaTarget: 1, alphaBase: 1, pose: { ...ZERO }, yaw: .5, pop: 1, glow: 0, jumpExtra: 0 };
  const home = new THREE.Vector3(...def.pos);
  root.position.copy(home); root.rotation.y = st.yaw;
  let glb = null, mixer = null, clips = {}, clipList = [], curClip = null, usingClip = false, worldClip = null;

  // ---------- GLB (optional) ----------
  function useGLB(url) {
    if (!url || glb?.url === url) return;
    loadGLB(url).then(g => {
      if (!g || glb?.url === url) return;
      const model = g.scene; const box = new THREE.Box3().setFromObject(model);
      const k = def.height / Math.max(box.max.y - box.min.y, 1e-3); model.scale.multiplyScalar(k);
      box.setFromObject(model); const c = box.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -box.min.y - .9, -c.z);      // feet on floor (rig origin is the pelvis offset)
      const gm = []; model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); gm.push(o.material); } });
      body.add(model); rig.visible = false; glb = { url, model, mats: gm };
      clipList = g.animations || []; clips = Object.fromEntries(clipList.map(a => [a.name.toLowerCase(), a]));
      mixer = clipList.length ? new THREE.AnimationMixer(model) : null;
      playClip(worldClip, null);
    });
  }
  function findClip(name) { if (!name) return null; const n = name.toLowerCase(); return clips[n] || clipList.find(c => c.name.toLowerCase().includes(n)) || null; }
  function playClip(base, beat) {
    if (!mixer) { usingClip = false; return; }
    let c = findClip(beat) || (beat ? null : findClip(base)) || (!beat && clipList[0]);
    if (!c && beat) { usingClip = !!curClip; return; }       // beat clip missing: keep current clip, else procedural
    if (!c) { usingClip = false; return; }
    if (curClip === c) { usingClip = true; return; }
    const next = mixer.clipAction(c).reset().fadeIn(.3).play();
    if (curClip) mixer.clipAction(curClip).fadeOut(.3);
    curClip = c; usingClip = true; void next;
  }
  const clipForAction = (action) => { const key = action.split(':')[0]; for (const n of [key, ...(CLIP_ALIAS[key] || [])]) if (findClip(n)) return n; return null; };

  // ---------- public API ----------
  const pt = n => slots[n] && new THREE.Vector3(slots[n].pos[0], 0, slots[n].pos[2]);
  function setWorld(w) {
    st.base = w.character.behavior; st.alphaBase = st.base === 'drift' ? .4 : 1;
    st.alpha = st.alphaTarget = st.alphaBase; st.action = 'idle'; st.moveTo = null; st.face = null; st.moving = false; st.overlayT = 0; st.oneShotEnd = 0;
    root.position.copy(home); st.yaw = .5; worldClip = w.character.clip;
    useGLB(w.character.glb || def.glb); playClip(worldClip, null);
    st.t = Math.random() * 20;
  }
  function act(action, clip) {
    const [name, target] = action.split(':');
    st.action = name; st.overlayT = 0; st.moveTo = null; st.face = null; st.alphaTarget = st.alphaBase;
    if (name === 'move' || name === 'reach') { const s = slots[target]; if (s) { st.moveTo = new THREE.Vector3(s.stand[0], 0, s.stand[1]); st.face = pt(target); } }
    else if (name === 'look') st.face = pt(target);
    else if (name === 'appear') { st.alpha = 0; }
    else if (name === 'fade') st.alphaTarget = 0;
    st.oneShotEnd = ONE_SHOT[name] || 0;
    if (mixer) playClip(null, clip || clipForAction(action));
  }
  function goHome() { st.action = 'idle'; st.moveTo = home.clone(); st.face = null; st.alphaTarget = st.alphaBase; st.oneShotEnd = 0; }
  function react(type) { if (type === 'glow') st.glow = 1; else { st.bump = 0; if (type === 'hop' || type === 'spill') st.glow = .4; } }
  function target(t) {
    const b = st.base, p = { ...ZERO, ...POSES[b](t) };
    if (st.moving && (b === 'idle' || b === 'dance' || b === 'panic')) {
      const w = walk(t, b === 'panic' ? 11 : 7);
      if (b === 'idle') Object.assign(p, ZERO, w); else Object.assign(p, { lH: w.lH, rH: w.rH, lK: w.lK, rK: w.rK, bodyY: w.bodyY });
    }
    const o = OVERLAY[st.action];
    if (o && !(st.action === 'reach' && st.moving)) Object.assign(p, o(st.overlayT));
    return p;
  }

  function update(dt, time) {
    st.t += dt; st.overlayT += dt;
    if (st.oneShotEnd && st.overlayT > st.oneShotEnd) { st.action = 'idle'; st.oneShotEnd = 0; }
    // locomotion
    st.moving = false;
    if (st.moveTo) {
      const d = st.moveTo.clone().sub(root.position); d.y = 0; const dist = d.length();
      if (dist > .06) { st.moving = true; d.normalize().multiplyScalar(Math.min(dist, SPEED[st.base] * dt)); root.position.add(d);
        st.yawT = Math.atan2(d.x, d.z); } else { st.moveTo = null; }
    }
    if (!st.moving && st.face) { const f = st.face.clone().sub(root.position); st.yawT = Math.atan2(f.x, f.z); }
    if (st.yawT !== undefined) st.yaw += angDiff(st.yaw, st.yawT) * (1 - Math.exp(-dt * 6));
    root.rotation.y = st.yaw;
    // pose
    const tgt = target(st.t), P = st.pose, k = 9;
    for (const key of KEYS) P[key] = damp(P[key], tgt[key], key === 'bodyX' || key === 'bodyY' || key === 'bodyZ' ? 4 : k, dt);
    const proc = !usingClip;
    let bump = 0; if (st.bump !== undefined) { st.bump += dt; bump = Math.abs(S(st.bump * 5.2)) * .35 * Math.max(0, 1 - st.bump / 1.2); if (st.bump > 1.2) st.bump = undefined; }
    const by = (proc ? P.bodyY + P.jump : 0) + bump;
    body.position.set(proc ? P.dx : 0, .9 + by, proc ? P.dz : 0);
    body.rotation.set(proc ? P.bodyX : 0, 0, proc ? P.bodyZ : 0);
    pelvis.rotation.z = P.pelvisZ; spine.rotation.set(P.spineX, 0, P.spineZ); head.rotation.set(P.headX, P.headY, 0);
    lArm.up.rotation.set(P.lSX, 0, P.lSZ); lArm.lo.rotation.x = P.lE; rArm.up.rotation.set(P.rSX, 0, P.rSZ); rArm.lo.rotation.x = P.rE;
    lLeg.up.rotation.x = P.lH; lLeg.lo.rotation.x = P.lK; rLeg.up.rotation.x = P.rH; rLeg.lo.rotation.x = P.rK;
    if (mixer) mixer.update(dt);
    // alpha (ghost) + pop + glow
    st.alpha = damp(st.alpha, st.alphaTarget, st.action === 'fade' ? .9 : 2.5, dt);
    const a = st.base === 'drift' && st.alphaTarget > 0 ? st.alpha * (.85 + .15 * S(time * 7) * S(time * 3.1)) : st.alpha;
    const tr = a < .995;
    const all = glb ? glb.mats : mats;
    for (const m of all) { if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; } m.opacity = a;
      if (m.emissive) { m.emissive.set(st.glow > 0 ? '#ffffff' : '#000000'); m.emissiveIntensity = st.glow * .6; } }
    if (!glb) for (const m of meshes) m.castShadow = a > .7;
    root.visible = a > .01;
    root.scale.setScalar(Math.max(st.pop, .001));
    st.glow = damp(st.glow, 0, 2.5, dt);
  }
  return { root, st, setWorld, act, update, useGLB, goHome, react, homeY: .9, get usingClip() { return usingClip; } };
}

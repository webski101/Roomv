// "What could happen inside it": per-world 20 s story (manifest.story), subtitles, click reactions, auto-play.
import * as THREE from 'three';
import { REACT_DUR } from './motion.js';

export function createLife(o) {
  const { M, W, slots, character, fx, camera, canvas, goto, getWi, audio } = o;
  const $ = id => document.getElementById(id);
  const sub = $('subtitle'), bar = $('storybar').firstElementChild;
  const len = M.storyLength || 20;
  const st = { t: -.6, fired: -1, speed: 1, autoplay: o.autoplay, lastInput: performance.now(), loops: 0, onEnd: null };
  let capTimer = 0;

  function caption(text, hold = 4.6) {
    clearTimeout(capTimer);
    if (!text) { sub.classList.remove('on'); return; }
    sub.textContent = text; sub.classList.add('on');
    capTimer = setTimeout(() => sub.classList.remove('on'), hold * 1000);
  }

  function start(world, { homeFirst = false } = {}) {
    st.t = homeFirst ? -2.2 : -.6; st.fired = -1;
    if (homeFirst) character.goHome();
    if (!homeFirst) caption('');
  }

  function update(dt) {
    const w = W[getWi()], story = w.story || [];
    st.t += dt * st.speed;
    for (let i = st.fired + 1; i < story.length; i++) {
      if (story[i].t > st.t) break;
      st.fired = i; const b = story[i];
      character.act(b.action, b.clip); caption(b.caption, (story[i + 1] ? story[i + 1].t - b.t : len - b.t) / st.speed - .4);
      audio?.sfx('beat');
    }
    bar.style.width = Math.max(0, Math.min(1, st.t / len)) * 100 + '%';
    if (st.t >= len) {
      st.loops++;
      if (st.onEnd?.()) return;
      const idle = (performance.now() - st.lastInput) / 1000;
      if (st.autoplay && idle > 6) goto(getWi() + 1); else start(w, { homeFirst: true });
    }
  }

  // ----- click / tap reactions -----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const targets = [...Object.values(slots).map(s => s.node), character.root];
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; st.lastInput = performance.now(); });
  canvas.addEventListener('pointerup', e => {
    if (!down) return; const d = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
    if (d < 7 && dt < 500) pick(e.clientX, e.clientY);
  });
  function pick(x, y) {
    ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(targets, true).find(h => h.object.visible);
    if (!hit) return;
    let n = hit.object; while (n && !n.userData.slot) n = n.parent;
    if (n) react(n.userData.slot, hit.point);
  }
  function react(name, point) {
    const w = W[getWi()], r = w.reactions?.[name] || ['hop', '...']; const [type, text] = r;
    caption(text, 2.8);
    if (name === 'character') { character.react(type); }
    else {
      const s = slots[name]; s.react = { type, t: 0 };
      if (type === 'spill' || type === 'launch') fx.spill(point || s.node.position, w.accents[s.idx % w.accents.length], type === 'spill' ? 40 : 18);
    }
    audio?.sfx(type);
  }

  return { st, caption, start, update, react, touch() { st.lastInput = performance.now(); } };
}

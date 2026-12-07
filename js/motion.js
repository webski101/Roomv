// Pure functions: per-world object motion and click reactions -> transform offsets.
const S = Math.sin, C = Math.cos, TAU = Math.PI * 2;
export const easeOutBack = x => { x = Math.min(Math.max(x, 0), 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
export const clamp01 = x => Math.min(Math.max(x, 0), 1);

const out = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });

/** Continuous world motion. slot: {idx, ph, mount, name}. */
export function motionFor(type, slot, t, o = out()) {
  const f = slot.mount === 'floor', p = slot.ph, i = slot.idx;
  switch (type) {
    case 'bob':
      o.y = S(t * 1.3 + p) * .07 + (f ? .08 : 0); o.rz = S(t * .9 + p) * .035; o.rx = C(t * .8 + p) * .02; break;
    case 'alive': {
      const u = (t * .42 + p / TAU) % 1, hop = u < .22 ? S(u / .22 * Math.PI) : 0;
      if (f) { o.y = hop * (.18 + (i % 3) * .05); o.sy = 1 + hop * .08 - (u > .22 && u < .3 ? .06 : 0); o.sx = o.sz = 1 / Math.sqrt(o.sy); }
      o.rz = S(t * 3 + p) * .045; o.ry = S(t * 1.7 + p) * .08; break;
    }
    case 'float': {
      const d = i % 2 ? 1 : -1;
      o.y = (f ? .55 + (i % 4) * .12 : .05) + S(t * .5 + p) * .15;
      o.x = S(t * .23 + p) * .12; o.z = C(t * .19 + p) * .1;
      o.rx = S(t * .3 + p) * (f ? .5 : .05); o.rz = C(t * .27 + p) * (f ? .5 : .05); o.ry = f ? t * .12 * d + p : 0; break;
    }
    case 'spin':
      o.y = (f ? .12 : .03) + S(t * 1.1 + p) * .05;
      if (slot.name === 'lamp' || slot.name === 'plant') o.ry = t * .7 + p; else if (f) o.ry = S(t * .5 + p) * .3; break;
    case 'flicker': o.rz = 0; break;           // lamp light flicker is handled in main (needs the light)
    default: break;
  }
  return o;
}

/** Click reaction. u in 0..1. Adds onto the motion offsets; returns glow 0..1. */
export function reactionFor(type, u, o) {
  const e = 1 - u; let glow = 0;
  switch (type) {
    case 'hop': case 'spill': { const h = Math.abs(S(u * Math.PI * 2)) * e; o.y += h * .4; o.sy *= 1 - Math.max(0, .12 * (1 - h * 6)) * e; break; }
    case 'shake': o.rz += S(u * 60) * .09 * e; o.x += S(u * 70) * .02 * e; break;
    case 'glow': glow = Math.min(1, S(u * Math.PI) * 1.6); o.sx *= 1 + glow * .03; o.sy *= 1 + glow * .03; o.sz *= 1 + glow * .03; break;
    case 'spin': o.ry += easeOutBack(u * 1.2) * TAU * .999; o.y += S(u * Math.PI) * .15; break;
    case 'launch': o.y += S(Math.min(u * 1.2, 1) * Math.PI) * 1.1; o.rx += u * 5 * e; o.rz += u * 3 * e; break;
  }
  return glow;
}
export const REACT_DUR = { hop: .9, spill: .9, shake: .7, glow: 1.6, spin: 1.2, launch: 1.8 };

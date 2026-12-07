// ?record=1  (or /video): hides UI, auto-plays title card -> 6 worlds -> end card with a cinematic camera move per world.
const D = Math.PI / 180, sm = u => u * u * (3 - 2 * u), lerp = (a, b, u) => a + (b - a) * u;

// az/el in degrees, d = distance, t = look-at target; every value is [from, to]
const SHOTS = [
  { az: [32, 58], el: [24, 20], d: [10.5, 8.8], t: [[0, 1, 0], [0, 1.1, 0]], fov: [38, 38] },                      // room: calm orbit
  { az: [18, 36], el: [10, 22], d: [11, 5.2], t: [[0, 1.3, 0], [0.2, 1.1, 0.8]], fov: [42, 46] },                   // flooded: push in on the swimmer
  { az: [78, 12], el: [20, 26], d: [8.2, 8.2], t: [[-.4, 1.1, 0], [.4, 1.1, 0]], fov: [40, 40], shake: .05 },       // alive: sweeping, jittery
  { az: [10, 80], el: [18, 52], d: [9.5, 11], t: [[0, 1.4, 0], [0, 1.3, 0]], fov: [42, 42] },                      // zero-g: rising crane + spin
  { az: [60, 24], el: [8, 12], d: [8.5, 4.6], t: [[-2, 1.3, -.2], [-1.2, 1.4, -1.6]], fov: [44, 36] },              // ghost: low track toward window
  { az: [20, 110], el: [26, 16], d: [7, 10.5], t: [[0, 1.1, .2], [0, 1.2, 0]], fov: [38, 50] },                     // 2126: fast whip-orbit
];

export function shotPose(i, u, time, out) {
  const s = SHOTS[i % SHOTS.length], e = sm(Math.min(Math.max(u, 0), 1)), az = lerp(...s.az, e) * D, el = lerp(...s.el, e) * D, d = lerp(...s.d, e);
  const tx = lerp(s.t[0][0], s.t[1][0], e), ty = lerp(s.t[0][1], s.t[1][1], e), tz = lerp(s.t[0][2], s.t[1][2], e);
  const j = s.shake ? Math.sin(time * 9) * s.shake : 0, j2 = s.shake ? Math.cos(time * 7.3) * s.shake : 0;
  out.target.set(tx, ty, tz);
  out.pos.set(tx + d * Math.cos(el) * Math.sin(az) + j, ty + d * Math.sin(el) + j2, tz + d * Math.cos(el) * Math.cos(az));
  out.fov = lerp(...s.fov, e);
  return out;
}
export const TITLE_HOLD = 3.4, END_HOLD = 5;

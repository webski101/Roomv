// Ambient mood particles (per world) + one-shot "spill" bursts for click reactions.
import * as THREE from 'three';

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.5, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createFX(scene, roomSize = 6, roomH = 3) {
  const tex = dotTexture(), half = roomSize / 2;
  // ambient
  const N = 140, pos = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * roomSize; pos[i * 3 + 1] = Math.random() * roomH; pos[i * 3 + 2] = (Math.random() - .5) * roomSize; seed[i] = Math.random() * 6.28; }
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const am = new THREE.PointsMaterial({ map: tex, size: .05, transparent: true, depthWrite: false, opacity: .5, blending: THREE.AdditiveBlending });
  const ambient = new THREE.Points(ag, am); ambient.frustumCulled = false; scene.add(ambient);
  const cfg = { vy: .02, drift: .03 }, tgtColor = new THREE.Color();
  let tgt = { size: .05, opacity: .5 };

  // bursts
  const B = 160, bpos = new Float32Array(B * 3), bvel = new Float32Array(B * 3), blife = new Float32Array(B), bcol = new Float32Array(B * 3);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bpos, 3)); bg.setAttribute('color', new THREE.BufferAttribute(bcol, 3));
  const bm = new THREE.PointsMaterial({ map: tex, size: .12, transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending });
  const bursts = new THREE.Points(bg, bm); bursts.frustumCulled = false; scene.add(bursts);
  let cursor = 0, gravity = -6; bpos.fill(-999);

  return {
    setWorld(p, fx) { Object.assign(cfg, p); tgtColor.set(p.color); tgt = { size: p.size, opacity: p.opacity }; gravity = fx?.gravity ?? -6; },
    spill(origin, color, n = 36) {
      const c = new THREE.Color(color);
      for (let i = 0; i < n; i++) {
        const j = cursor++ % B;
        bpos.set([origin.x + (Math.random() - .5) * .2, origin.y, origin.z + (Math.random() - .5) * .2], j * 3);
        const a = Math.random() * 6.28, sp = .8 + Math.random() * 1.6;
        bvel.set([Math.cos(a) * sp * .6, 1.2 + Math.random() * 1.6, Math.sin(a) * sp * .6], j * 3);
        bcol.set([c.r, c.g, c.b], j * 3); blife[j] = 1.2 + Math.random() * .8;
      }
    },
    update(dt, t) {
      am.color.lerp(tgtColor, 1 - Math.exp(-dt * 3));
      am.size += (tgt.size - am.size) * (1 - Math.exp(-dt * 3));
      am.opacity += (tgt.opacity - am.opacity) * (1 - Math.exp(-dt * 3));
      for (let i = 0; i < N; i++) {
        const s = seed[i];
        pos[i * 3] += Math.sin(t * .4 + s) * cfg.drift * dt;
        pos[i * 3 + 1] += (cfg.vy + Math.sin(t * .7 + s) * cfg.drift * .5) * dt;
        pos[i * 3 + 2] += Math.cos(t * .35 + s) * cfg.drift * dt;
        if (pos[i * 3 + 1] > roomH) pos[i * 3 + 1] = 0; else if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = roomH;
        if (Math.abs(pos[i * 3]) > half) pos[i * 3] *= -.98; if (Math.abs(pos[i * 3 + 2]) > half) pos[i * 3 + 2] *= -.98;
      }
      ag.attributes.position.needsUpdate = true;
      for (let i = 0; i < B; i++) {
        if (blife[i] <= 0) continue;
        blife[i] -= dt;
        if (blife[i] <= 0) { bpos[i * 3 + 1] = -999; continue; }
        bvel[i * 3 + 1] += gravity * dt; bvel[i * 3] *= .985; bvel[i * 3 + 2] *= .985;
        bpos[i * 3] += bvel[i * 3] * dt; bpos[i * 3 + 1] += bvel[i * 3 + 1] * dt; bpos[i * 3 + 2] += bvel[i * 3 + 2] * dt;
        if (gravity < 0 && bpos[i * 3 + 1] < .02) { bpos[i * 3 + 1] = .02; bvel[i * 3 + 1] *= -.3; }
      }
      bg.attributes.position.needsUpdate = true;
    },
  };
}

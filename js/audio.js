// Per-world ambient soundscapes, 100% synthesised with WebAudio (no audio files). start() must run inside a user gesture.
const rnd = (a, b) => a + Math.random() * (b - a);
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio() {
  let ctx = null, master, rev, scene = null, id = null, an = null;
  let muted = localStorage.getItem('muted') === '1';
  const noiseBuf = {};

  function noise(kind) {            // looping white / brown noise buffer source
    if (!noiseBuf[kind]) {
      const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = b.getChannelData(0); let l = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
      noiseBuf[kind] = b;
    }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf[kind]; s.loop = true; return s;
  }
  function makeReverb() {
    const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const cv = ctx.createConvolver(); cv.buffer = ir; return cv;
  }

  // a "scene" owns nodes + timers so it can be faded and disposed
  function newScene() {
    const out = ctx.createGain(); out.gain.value = 0; out.connect(master);
    const send = ctx.createGain(); send.gain.value = .5; send.connect(rev); out.connect(send);
    const S = { out, nodes: [], timers: [],
      add(n) { S.nodes.push(n); return n; },
      osc(type, f, g, dest = out) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = f; a.gain.value = g; o.connect(a); a.connect(dest); o.start(); S.nodes.push(o); return { o, a }; },
      lfo(target, rate, depth) { const l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = rate; g.gain.value = depth; l.connect(g); g.connect(target); l.start(); S.nodes.push(l); },
      filt(type, f, q = .7, dest = out) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(dest); return n; },
      noise(kind, filter, g = .1) { const n = noise(kind), a = ctx.createGain(); a.gain.value = g; n.connect(a); a.connect(filter); n.start(); S.nodes.push(n); return n; },
      every(fn, a, b) { const run = () => { fn(); S.timers.push(setTimeout(run, rnd(a, b) * 1000)); }; S.timers.push(setTimeout(run, rnd(a, b) * 500)); },
      // enveloped one-shot tone
      tone(type, f, t0, dur, g, f2, dest = out) { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur); a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(g, t0 + Math.min(.02, dur / 4));
        a.gain.exponentialRampToValueAtTime(.0001, t0 + dur); o.connect(a); a.connect(dest); o.start(t0); o.stop(t0 + dur + .05); },
      burst(t0, dur, g, freq, q, dest = out) { const n = noise('white'), f = ctx.createBiquadFilter(), a = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
        a.gain.setValueAtTime(g, t0); a.gain.exponentialRampToValueAtTime(.0001, t0 + dur); n.connect(f); f.connect(a); a.connect(dest); n.start(t0); n.stop(t0 + dur + .05); },
      stop() { const t = ctx.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, .35);
        S.timers.forEach(clearTimeout);
        setTimeout(() => { S.nodes.forEach(n => { try { n.stop(); } catch { } try { n.disconnect(); } catch { } }); out.disconnect(); send.disconnect(); }, 1800); },
    };
    return S;
  }

  const WORLDS = {
    room(S) {
      S.noise('brown', S.filt('lowpass', 380), .1);
      S.osc('sine', 110, .02); S.osc('sine', 164.8, .012);
      let k = 0; S.every(() => { const t = ctx.currentTime; S.burst(t, .04, .05, k++ % 2 ? 2200 : 1700, 6); }, 1, 1);   // clock tick (jittered below)
      S.every(() => { const f = S.filt('lowpass', 500), n = noise('brown'), a = ctx.createGain(), t = ctx.currentTime; n.connect(f); f.connect(a); a.connect(S.out);
        a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.18, t + 2); a.gain.linearRampToValueAtTime(0, t + 4.5); n.start(t); n.stop(t + 5); }, 8, 14);   // distant traffic
    },
    underwater(S) {
      const f = S.filt('lowpass', 320, 1); S.noise('brown', f, .25); S.lfo(f.frequency, .11, 160); S.osc('sine', 55, .07); S.osc('sine', 82.4, .035);
      S.every(() => { const t = ctx.currentTime, b = rnd(320, 800); S.tone('sine', b, t, .14, .07, b * 2.1); if (Math.random() < .4) S.tone('sine', b * 1.2, t + .09, .12, .05, b * 2.4); }, .25, 1);
      S.every(() => { const t = ctx.currentTime; S.tone('sine', 150, t, 4.5, .05, 95); }, 13, 20);   // distant whale-ish glide
    },
    alive(S) {
      const lp = S.filt('lowpass', 900, .8); S.lfo(lp.frequency, .2, 350);
      [174.6, 220, 261.6, 329.6].forEach((f, i) => { S.osc('sawtooth', f * (1 + (i - 1.5) * .003), .03, lp); S.osc('sawtooth', f * .5, .018, lp); });
      const pent = [60, 62, 64, 67, 69, 72, 74, 76];
      S.every(() => { const t = ctx.currentTime, n = pent[(Math.random() * pent.length) | 0]; S.tone('triangle', mtof(n), t, .5, .15); if (Math.random() < .3) S.tone('triangle', mtof(n + 12), t + .12, .35, .05); }, .22, .6);
      S.every(() => { const t = ctx.currentTime; S.tone('square', 180, t, .22, .03, 420); }, 4, 8);        // little furniture squeak
    },
    zerog(S) {
      S.osc('sine', 65.4, .1); S.osc('sine', 65.9, .09); S.osc('sine', 98, .05);
      const hp = S.filt('highpass', 3500); S.noise('white', hp, .02); S.lfo(hp.frequency, .07, 1500);
      S.every(() => { const t = ctx.currentTime, f = rnd(660, 1760); S.tone('sine', f, t, 3.5, .04); S.tone('sine', f * 1.5, t + .15, 3, .02); }, 1.2, 3.4);
    },
    ghost(S) {
      const w = S.filt('bandpass', 520, 3); S.noise('white', w, .3); S.lfo(w.frequency, .13, 260);
      const g = S.osc('sine', 220, .035), g2 = S.osc('sine', 233.5, .03); S.lfo(g.a.gain, 4.5, .012); S.osc('sine', 55, .06);
      S.every(() => { const t = ctx.currentTime, f = S.filt('bandpass', 320, 6); const o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(58, t + .8);
        a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.06, t + .15); a.gain.linearRampToValueAtTime(0, t + .9); o.connect(f); f.connect(a); a.connect(S.out); o.start(t); o.stop(t + 1); }, 6, 11);
      S.every(() => { const t = ctx.currentTime; S.tone('sine', mtof([72, 75, 79, 70][(Math.random() * 4) | 0]), t, 2.5, .03); }, 5, 9);   // far-off music box note
    },
    future(S) {
      const bpm = 118, step = 60 / bpm / 4; let n = 0, next = ctx.currentTime + .1;
      const bass = [33, 33, 29, 31], arp = [57, 60, 64, 67, 64, 60, 69, 72, 69, 64, 60, 57, 59, 62, 66, 69];
      const lp = S.filt('lowpass', 1800, 4); S.lfo(lp.frequency, .12, 900);
      S.osc('sine', 55, .02);
      const tick = () => { while (next < ctx.currentTime + .15) {
        const bar = ((n / 16) | 0) % 4, s = n % 16;
        if (s % 4 === 0) { S.tone('sine', 130, next, .22, .4, 38); }
        if (s % 4 === 2) S.burst(next, .05, .03, 7000, 2);
        if (s % 2 === 0) S.tone('sawtooth', mtof(bass[bar] + 12), next, step * 1.6, .16, undefined, lp);
        if (s % 16 === 0 || Math.random() < .85) S.tone('square', mtof(arp[s] + (bar % 2 ? 5 : 0)), next, step * .9, .11, undefined, lp);
        next += step; n++; } };
      S.timers.push(setInterval(tick, 40));
    },
  };

  const SFX = {
    beat: (S, t) => S.tone('sine', 880, t, .5, .035),
    switch: (S, t) => { S.burst(t, .9, .12, 600, .8); S.tone('sine', 220, t, .9, .06, 660); },
    hop: (S, t) => S.tone('sine', 300, t, .22, .14, 700),
    spill: (S, t) => { S.burst(t, .5, .1, 1800, 1); for (let i = 0; i < 4; i++) S.tone('sine', rnd(500, 1100), t + i * .06, .1, .06, 1800); },
    glow: (S, t) => [0, 4, 7, 12].forEach((o, i) => S.tone('sine', mtof(72 + o), t + i * .05, 1.1, .05)),
    shake: (S, t) => { for (let i = 0; i < 6; i++) S.burst(t + i * .05, .04, .08, rnd(900, 2600), 5); },
    spin: (S, t) => S.tone('triangle', 260, t, .8, .08, 1300),
    launch: (S, t) => { S.tone('sawtooth', 120, t, 1, .05, 900); S.burst(t, 1, .05, 900, 1); },
  };
  let sfxScene = null;

  return {
    get ready() { return !!ctx; },
    get muted() { return muted; },
    level() { if (!an) return 0; const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); },  // RMS, for tests/debug
    start() {
      if (ctx) { ctx.resume(); return; }
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor(); master = ctx.createGain(); master.gain.value = muted ? 0 : .6; master.connect(comp); comp.connect(ctx.destination); an = ctx.createAnalyser(); an.fftSize = 1024; comp.connect(an);
      rev = makeReverb(); const rg = ctx.createGain(); rg.gain.value = .45; rev.connect(rg); rg.connect(master);
      sfxScene = newScene(); sfxScene.out.gain.value = 1;
      document.addEventListener('visibilitychange', () => document.hidden ? ctx.suspend() : ctx.resume());
      if (id) this.setWorld(id);
    },
    setWorld(wid) {
      id = wid; if (!ctx) return;
      scene?.stop(); scene = newScene(); WORLDS[wid]?.(scene);
      scene.out.gain.setTargetAtTime(1, ctx.currentTime, .6);
    },
    sfx(type) { if (ctx && SFX[type] && !muted) SFX[type](sfxScene, ctx.currentTime); },
    setMuted(m) { muted = m; localStorage.setItem('muted', m ? '1' : '0'); if (ctx) master.gain.setTargetAtTime(m ? 0 : .6, ctx.currentTime, .1); },
  };
}

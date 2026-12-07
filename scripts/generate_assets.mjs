#!/usr/bin/env node
// Generate GLBs for every world/slot (plus the shared character) with the V2Fun API.
//
//   export V2FUN_API_KEY=...            # from https://api-console.v2fun.ai/
//   node scripts/generate_assets.mjs                       # everything missing
//   node scripts/generate_assets.mjs --only ghost/wardrobe # one job (repeatable, or comma list)
//   node scripts/generate_assets.mjs --only character      # the T-pose character
//   node scripts/generate_assets.mjs --only ghost          # a whole world
//   node scripts/generate_assets.mjs --dry-run             # list jobs + prompts, call nothing
//   node scripts/generate_assets.mjs --mock                # offline: write placeholder GLBs to test the pipeline
//   flags: --force (overwrite)  --retries 4  --concurrency 2  --max-credits N  --write-manifest
//
// STATUS: the V2Fun API docs (https://api-console.v2fun.ai/) were NOT reachable when this was written, so the three
// HTTP calls in `V2FunClient` below are deliberate TODO stubs. Nothing here invents an endpoint. Fill them in from the
// docs; everything else (jobs, --only, retry/backoff, credit log, download, manifest update) is already wired.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = n => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const only = args.flatMap((a, i) => a === '--only' ? (args[i + 1] || '').split(',') : []).filter(Boolean);
const RETRIES = +opt('retries', 4), CONC = +opt('concurrency', 2), MAX_CREDITS = +opt('max-credits', Infinity);
const MOCK = flag('mock'), DRY = flag('dry-run'), FORCE = flag('force');

const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'manifest.json'), 'utf8'));
const prompts = JSON.parse(await fs.readFile(path.join(ROOT, 'prompts.json'), 'utf8'));

// ---------- job list ----------
const jobs = [{ key: 'character', prompt: prompts._character, out: 'assets/character.glb', world: null, slot: 'character' }];
for (const w of manifest.worlds) for (const slot of Object.keys(manifest.slots)) {
  const prompt = prompts.worlds?.[w.id]?.[slot];
  if (!prompt) { console.warn(`! no prompt for ${w.id}/${slot}`); continue; }
  jobs.push({ key: `${w.id}/${slot}`, prompt, out: `assets/${w.id}/${slot}.glb`, world: w.id, slot });
}
const selected = jobs.filter(j => !only.length || only.some(o => j.key === o || j.world === o || (o === 'character' && j.slot === 'character')));
if (only.length && !selected.length) { console.error(`--only matched nothing. Valid keys: ${jobs.map(j => j.key).join(', ')}`); process.exit(1); }

// ---------- V2Fun client (TODO stubs) ----------
class V2FunClient {
  constructor(key) { this.key = key; this.base = process.env.V2FUN_API_BASE; }
  headers() { return { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' }; } // TODO: confirm auth scheme in the docs
  assertConfigured() {
    if (!this.key) throw new Error('V2FUN_API_KEY is not set (get one at https://api-console.v2fun.ai/). Use --mock or --dry-run to test offline.');
    if (!this.base) throw new Error('V2FUN_API_BASE is not set. TODO: take the base URL from https://api-console.v2fun.ai/ docs.');
  }
  /** TODO(docs): submit a text-to-3D task. Return { taskId }. Use the documented endpoint, body fields (prompt, format "glb",
   *  quality/poly options, PBR texture resolution) and keep textures modest: optimize.mjs shrinks them later anyway. */
  async createTask(/* prompt, opts */) { this.assertConfigured(); throw new Error('TODO: implement createTask from the V2Fun API docs'); }
  /** TODO(docs): poll task status. Return { status: 'pending'|'running'|'done'|'failed', downloadUrl?, creditsUsed?, balance? }. */
  async getTask(/* taskId */) { this.assertConfigured(); throw new Error('TODO: implement getTask from the V2Fun API docs'); }
  /** Download the finished GLB (usually a plain GET on downloadUrl). */
  async download(url) { const r = await fetch(url); if (!r.ok) throw new Error(`download ${r.status}`); return Buffer.from(await r.arrayBuffer()); }
  /** TODO(docs, optional): auto-rigging for the character (rig + export with animation clips) is a V2Fun feature; wire it for job 'character'. */
}

// ---------- offline mock: a valid textured GLB so load/optimise/render can be tested without the API ----------
async function mockGLB(job) {
  const { Document, NodeIO } = await import('@gltf-transform/core'); const sharp = (await import('sharp')).default;
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
  const seg = 160, rings = 100, pos = [], uv = [], idx = [];
  for (let y = 0; y <= rings; y++) for (let x = 0; x <= seg; x++) { const u = x / seg, v = y / rings, a = u * Math.PI * 2, b = v * Math.PI;
    const r = .5 * (1 + .06 * Math.sin(a * 5) * Math.sin(b * 4)); pos.push(r * Math.sin(b) * Math.cos(a), r * Math.cos(b), r * Math.sin(b) * Math.sin(a)); uv.push(u, v); }
  for (let y = 0; y < rings; y++) for (let x = 0; x < seg; x++) { const i = y * (seg + 1) + x; idx.push(i, i + seg + 1, i + 1, i + 1, i + seg + 1, i + seg + 2); }
  const hue = [...job.key].reduce((s, c) => s + c.charCodeAt(0), 0) % 360;
  const png = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: { r: 0, g: 0, b: 0 }, noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).tint({ r: 120 + hue % 120, g: 160, b: 255 - hue % 120 }).png().toBuffer();
  const tex = doc.createTexture('mock').setImage(new Uint8Array(png)).setMimeType('image/png');
  const mat = doc.createMaterial(job.key).setBaseColorTexture(tex).setRoughnessFactor(.7);
  const prim = doc.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buf));
  scene.addChild(doc.createNode(job.key).setMesh(doc.createMesh(job.key).addPrimitive(prim)));
  return Buffer.from(await new NodeIO().writeBinary(doc));
}

// ---------- run ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function withRetry(fn, label) {
  for (let a = 1; ; a++) {
    try { return await fn(); } catch (e) {
      if (/TODO|not set/.test(e.message) || a >= RETRIES) throw e;          // config errors are not retryable
      const wait = Math.min(30000, 1000 * 2 ** a) + Math.random() * 500;
      console.warn(`  ↻ ${label}: ${e.message} (attempt ${a}/${RETRIES}, retry in ${(wait / 1000).toFixed(1)}s)`); await sleep(wait);
    }
  }
}
const client = new V2FunClient(process.env.V2FUN_API_KEY);
const logPath = path.join(ROOT, 'assets', 'credits.log.jsonl');
let spent = 0; const results = { ok: [], skipped: [], failed: [] };
async function logCredits(rec) { await fs.mkdir(path.dirname(logPath), { recursive: true }); await fs.appendFile(logPath, JSON.stringify({ ts: new Date().toISOString(), ...rec }) + '\n'); }

async function run(job) {
  const out = path.join(ROOT, job.out);
  if (!FORCE && await fs.stat(out).then(() => true, () => false)) { results.skipped.push(job.key); console.log(`= ${job.key} exists (use --force)`); return; }
  if (DRY) { console.log(`- ${job.key} -> ${job.out}\n    ${job.prompt}`); return; }
  if (spent >= MAX_CREDITS) { results.skipped.push(job.key); console.log(`= ${job.key} skipped: --max-credits reached`); return; }
  try {
    let glb, credits = 0, balance;
    if (MOCK) glb = await mockGLB(job);
    else {
      const { taskId } = await withRetry(() => client.createTask(job.prompt, { slot: job.slot }), `${job.key} create`);
      for (;;) { const t = await withRetry(() => client.getTask(taskId), `${job.key} poll`);
        if (t.status === 'failed') throw new Error(`task ${taskId} failed`);
        if (t.status === 'done') { glb = await withRetry(() => client.download(t.downloadUrl), `${job.key} download`); credits = t.creditsUsed ?? 0; balance = t.balance; break; }
        await sleep(5000); }
    }
    await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, glb);
    spent += credits; await logCredits({ job: job.key, credits, balance, bytes: glb.length, mock: MOCK });
    results.ok.push(job.key); console.log(`✓ ${job.key}  ${(glb.length / 1024).toFixed(0)} KB  credits ${credits}${balance != null ? `  balance ${balance}` : ''}`);
  } catch (e) { results.failed.push(job.key); console.error(`✗ ${job.key}: ${e.message}`); }
}

if (!DRY && !MOCK) try { client.assertConfigured(); } catch (e) { console.error(e.message); process.exit(2); }
const queue = [...selected];
await Promise.all(Array.from({ length: Math.max(1, CONC) }, async () => { while (queue.length) await run(queue.shift()); }));

if (flag('write-manifest') && !DRY) {            // point manifest.json at whatever exists on disk
  for (const j of jobs) if (await fs.stat(path.join(ROOT, j.out)).then(() => true, () => false)) {
    if (j.world) manifest.worlds.find(w => w.id === j.world).assets[j.slot] = j.out; else manifest.character.glb = j.out;
  }
  await fs.writeFile(path.join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n'); console.log('manifest.json updated');
}
console.log(`\n${results.ok.length} generated, ${results.skipped.length} skipped, ${results.failed.length} failed · credits used this run: ${spent} (log: assets/credits.log.jsonl)`);
if (results.failed.length) process.exit(1);

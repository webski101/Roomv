#!/usr/bin/env node
// Shrink GLBs for the web: dedup, weld, simplify (~15k tris), WebP textures, meshopt. Target: each file < 3 MB, page < 25 MB.
//   cd scripts && npm i            # once (dev-only deps: gltf-transform, meshoptimizer, sharp)
//   node scripts/optimize.mjs                      # optimise every GLB listed in manifest.json, in place
//   node scripts/optimize.mjs assets/ghost/bed.glb # specific files
//   flags: --tris 15000  --tex 1024  --max-mb 3  --check (report only, change nothing)
// Originals are kept once in assets_src/ (git-ignored) so you can re-run with other settings.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, weld, simplify, prune, resample, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? +argv[i + 1] : d; };
const TRIS = opt('tris', 15000), TEX = opt('tex', 1024), MAX = opt('max-mb', 3) * 1024 * 1024, CHECK = argv.includes('--check');
const skipVal = new Set(argv.flatMap((a, i) => ['--tris', '--tex', '--max-mb'].includes(a) ? [i + 1] : []));
const files = argv.filter((a, i) => !a.startsWith('--') && !skipVal.has(i));

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'manifest.json'), 'utf8'));
const listed = [...new Set([manifest.character.glb, ...manifest.worlds.flatMap(w => [w.character?.glb, ...Object.values(w.assets || {})])].filter(Boolean))];
const targets = (files.length ? files : listed).map(f => path.resolve(f.startsWith('/') ? f : path.join(files.length ? process.cwd() : ROOT, f)));

const triCount = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
const kb = n => (n / 1024).toFixed(0) + ' KB';
const exists = p => fs.stat(p).then(() => true, () => false);

let total = 0; const bad = [];
for (const file of targets) {
  const rel = path.relative(ROOT, file);
  if (!await exists(file)) { console.warn(`! ${rel} missing, skipped`); continue; }
  const before = (await fs.stat(file)).size;
  if (CHECK) { const d = await io.read(file); console.log(`${rel}  ${kb(before)}  ${Math.round(triCount(d))} tris  ${before > MAX ? 'OVER LIMIT' : 'ok'}`); total += before; if (before > MAX) bad.push(rel); continue; }
  const backup = path.join(ROOT, 'assets_src', path.relative(path.join(ROOT, 'assets'), file));
  if (!await exists(backup)) { await fs.mkdir(path.dirname(backup), { recursive: true }); await fs.copyFile(file, backup); }
  const srcBytes = await fs.readFile(backup);
  let out, tris0, tris1, tex = TEX, budget = TRIS;
  for (let pass = 0; pass < 4; pass++) {                      // tighten until under the size limit
    const doc = await io.readBinary(new Uint8Array(srcBytes)); tris0 ??= triCount(doc);
    await doc.transform(dedup(), prune(), weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, budget / Math.max(1, triCount(doc))), error: .02 }),
      resample(), prune(),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 80 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    tris1 = triCount(doc); out = Buffer.from(await io.writeBinary(doc));
    if (out.length <= MAX) break; tex = Math.max(256, tex / 2); budget = Math.round(budget * .6);
  }
  await fs.writeFile(file, out); total += out.length;
  if (out.length > MAX) bad.push(rel);
  console.log(`${out.length > MAX ? '✗' : '✓'} ${rel}  ${kb(before)} → ${kb(out.length)}   tris ${Math.round(tris0)} → ${Math.round(tris1)}`);
}

// page weight = code/vendor + every GLB the manifest references
const walk = async d => (await Promise.all((await fs.readdir(d, { withFileTypes: true })).map(e => e.isDirectory() ? (['node_modules', 'assets', 'assets_src', 'scripts', '.git'].includes(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]))).flat();
const code = (await Promise.all((await walk(ROOT)).map(async f => (await fs.stat(f)).size))).reduce((a, b) => a + b, 0);
let glb = 0; for (const g of listed) glb += await exists(path.join(ROOT, g)) ? (await fs.stat(path.join(ROOT, g))).size : 0;
const page = code + glb, mb = n => (n / 1048576).toFixed(2) + ' MB';
console.log(`\ncode+vendor ${mb(code)} · GLBs referenced by manifest ${mb(glb)} · page weight ${mb(page)} (budget 25 MB)`);
if (page > 25 * 1048576) { console.error('✗ over the 25 MB page budget'); process.exitCode = 1; }
if (bad.length) { console.error(`✗ over ${MAX / 1048576} MB: ${bad.join(', ')}`); process.exitCode = 1; }

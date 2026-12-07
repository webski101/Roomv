# RoomV — One Room, Five What-Ifs

One fixed 6×6 m room, one resident. Tap a **What if…** and the *same* room is reborn as a different world: same layout,
every object re-skinned, new light and mood, and the character living a different 20-second micro-story.
Built for the V2Fun 2026 3D AI Hackathon ("One Room, Infinite Worlds").

Worlds: **Just a room · What if it flooded? · What if the furniture woke up? · What if gravity left? · What if you were the ghost? · What if it is 2126?**

Static site. Vanilla ES modules + vendored three.js (r187). **No build step, no framework, no runtime dependencies.**

## Run

```bash
npx serve .            # then open http://localhost:3000   (or: python3 -m http.server)
```

URLs: `/?world=ghost` deep link · `/?debug` FPS / triangles / draw calls · `/video` or `/?record=1` clean recording mode ·
`/?autoplay=0` turn off idle auto-play.

Controls: drag = orbit, pinch/scroll = zoom, tap an object or the character = reaction · keys `1`–`6` / `←` `→` switch world ·
swipe left/right on the bottom bar (phones) · `M` mute.

## Deploy (Vercel, static)

```bash
npm i -g vercel && vercel --prod        # first run: Framework "Other", no build command, output dir "."
```
or import the repo in the Vercel dashboard with the same settings. `vercel.json` already sets this up (`/video` redirects to
`/?record=1`, long cache for `/vendor`). `scripts/`, `prompts.json` and `assets_src/` are excluded by `.vercelignore`.
After you have a domain, make the share image absolute in `index.html` (`og:image` / `twitter:image` → `https://YOUR.DOMAIN/og.png`);
crawlers ignore relative URLs. Regenerate `og.png` any time (1200×630 screenshot of the title card).

## Record the demo video (60–90 s)

Open `/video` (≈80 s: title card → 6 worlds with a camera move each → end card), start your screen recorder, done.
UI is hidden; subtitles stay. For sound, click once on the page *before* recording (audio needs a user gesture), then
reload is not needed. `?record=1&loop=1` repeats forever.

## How it works

`manifest.json` is the single source of truth: `slots` (mount, pos, size, rotY, stand point), `character`, and per world:
colours, fog, light, `emissive`, `accents[]`, `motion` (`none|bob|alive|float|flicker|spin`), `character {behavior, glb, clip}`,
`assets {slot: glb}`, `story [{t, action, caption, clip?}]`, `reactions {slot: [type, caption]}`, `particles`, `fx`.

* **Zero GLBs works.** Every slot without a GLB shows a stylised primitive placeholder built to the slot size.
* **Story actions** (`story[].action`): `idle swim float drift dance panic wave cheer hop appear fade`, `move:<slot>`, `reach:<slot>`, `look:<slot>`.
* **Reaction types**: `hop spill glow shake spin launch`.
* **Character GLB**: set `character.glb` (or per world `character.glb`). Clips: a beat's `clip` name → a clip matching the action
  (`move`→walk/swim, `cheer`→victory/jump…) → the world's `character.clip` → first clip. A missing clip falls back to the procedural
  animation (the model still hops/tilts/floats). Models are auto-scaled to 1.7 m and put on the floor.
* **Slot GLBs** are auto-scaled to fit the slot box, centred on x/z, floor-mounted or wall-centred. If a model's front isn't +z, tweak
  the slot's `rotY` in the manifest.
* GLBs load in the background and pop in when ready; they never block the UI. A failed/missing file silently keeps the placeholder.

## Swap in real V2Fun assets (one at a time)

1. Put `assets/<world>/<slot>.glb` (e.g. `assets/ghost/wardrobe.glb`) in place, or generate it (below).
2. Add the path under that world's `assets` in `manifest.json`: `"assets": { "wardrobe": "assets/ghost/wardrobe.glb" }`.
3. Reload. Shrink files with the optimiser. Done.

## Asset pipeline (dev-only, `scripts/`)

```bash
cd scripts && npm i && cd ..                      # gltf-transform, meshoptimizer, sharp (dev-only)
export V2FUN_API_KEY=...                           # key from https://api-console.v2fun.ai/

node scripts/generate_assets.mjs --dry-run                       # list all 49 jobs + prompts
node scripts/generate_assets.mjs --only character                # generate the T-pose character once
node scripts/generate_assets.mjs --only ghost/wardrobe           # one object (repeat/comma list; or a whole world: --only ghost)
node scripts/generate_assets.mjs --write-manifest                # everything missing; writes paths into manifest.json
node scripts/optimize.mjs                                        # dedup, weld, ~15k tris, WebP, meshopt; each file < 3 MB; page < 25 MB
node scripts/optimize.mjs --check                                # report only
```
`generate_assets.mjs` flags: `--force --retries 4 --concurrency 2 --max-credits N --mock`. Every job appends to
`assets/credits.log.jsonl` and the run prints credits used. `prompts.json` holds world → slot → prompt; each prompt starts with the shared
style lock so all worlds look like one entry.

### Status: what is stubbed

The V2Fun API docs (https://api-console.v2fun.ai/) could not be reached when this was written, so **the three HTTP calls in
`V2FunClient` (`createTask`, `getTask`, auth header) are TODO stubs and no endpoint was invented.** Set `V2FUN_API_BASE`, fill those three
methods from the docs (marked `TODO(docs)`), and the rest works. Until then `--mock` writes valid textured placeholder GLBs so you can test
loading, `optimize.mjs` and the viewer end to end. Auto-rigging the character via V2Fun is also a TODO for the `character` job.

## Layout

```
index.html  styles.css  main.js            orchestrator, camera, transitions, UI
js/props.js      slots, placeholders, GLB cache/fit      js/character.js  rig, poses, clips
js/life.js       stories, subtitles, reactions, auto-play js/motion.js     per-world motion + reaction curves
js/audio.js      WebAudio soundscapes (no audio files)    js/fx.js         particles
js/record.js     cinematic camera for ?record=1
manifest.json  prompts.json  scripts/  vendor/three  og.png  vercel.json  serve.json
```

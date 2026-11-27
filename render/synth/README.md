# Synthetic training / test images for the brick recogniser

Loose bricks seen from above on towels, tables, fabric, paper and plastic bins, rendered with
three.js in headless Chrome. Output goes to `data/synth/` (gitignored); evidence to `evidence/synth/`.

```sh
source env.sh
render/synth/make-all.sh                       # everything (distractor meshes, 5 sets, evidence)
npx tsx render/synth/generate.ts --set train-spread --count 300 --seed 1000     # one set
.venv/bin/python render/synth/sheets.py         # contact sheets, instance-map overlays, checks
```

`generate.ts` starts its own Vite server (127.0.0.1:8330, `--port` to change; no HMR) and closes
it and the browser at the end. Options: `--start N` (resume), `--pages P` (parallel pages,
default 2), `--verify K` (mask-vs-projection check → `evidence/synth/mask-alignment-<set>.json`),
`--no-ready`, `--no-ao`; refs: `--per-part`, `--per-other`.

## Files

| File | What |
|---|---|
| `scene.html`, `scene.ts` | render page: `synth.photo()`, `synth.refs()`, `synth.sheet()` |
| `assets.ts` | loads catalogue, colours, mesh packs, LDConfig; builds geometries (LDraw → three.js `(x,-y,-z)`, creased normals) |
| `layout.ts` | stable poses, "spread" and "crowded" layouts |
| `textures.ts` | procedural ground textures (seeded, tileable canvases) |
| `split.ts` | held-out split definition (below) |
| `rng.ts` | seeded RNG; each image is reproducible from its seed |
| `generate.ts` | Playwright driver, PNG writer (exact bytes), set.json, READY files |
| `distractors.txt`, `distractors/` | 37 non-catalogue parts and their mesh pack (same format as `web/public/meshes`) |
| `sheets.py` | evidence (uses the root `.venv`: Pillow + numpy) |
| `make-all.sh` | regenerates everything |

Distractor parts: `python3 tools/ldraw/copy_subset.py --add render/synth/distractors.txt` copies
their LDraw closure into `ldraw/` (appended to `ldraw/SUBSET.txt`), and
`python3 tools/ldraw/build_catalog.py --distractors render/synth/distractors.txt --out render/synth/distractors`
builds the mesh pack. Neither touches `catalog/*.json` or `web/public/meshes/` (checked: identical bytes).
A full `copy_subset.py` run rebuilds `ldraw/` from scratch, so re-run the `--add` step after it.
Groups: minifig head / torso with arms / hips+legs / 2 hairs / helmet; 3 rims + 3 tyres; Technic
beams 3/5/7, pin, axle pin, axles 3/4, Technic brick 1×2; windows 1×2×2 / 1×2×3, glass, panel;
plates 6×6, 6×10, 6×16, 8×8; antenna, flower, leaves, jumper 1×2, grille tile 1×2, bracket 99780,
headlight brick, bar 4L, brick 1×4 with side studs.

## Output format

Photo sets (`train-spread`, `train-crowded`, `test-spread`, `test-crowded`):

- `img/<n:06d>.jpg` — photo, long side 1024 px, aspect 4:3, 3:4 or 1:1.
- `inst/<n:06d>.png` — 24-bit RGB instance ids aligned with the photo, `id = R + 256·G + 65536·B`, 0 = background.
  Rendered unlit, no anti-aliasing, same camera.
- `meta/<n:06d>.json` — `width, height, seed, subset, background{family,params}, light{...},
  camera{tilt_deg, fov (vertical, deg), yaw, ...}, jpeg_q, blur, instances[]` with
  `{id, part ("3001" | "other:<ldraw id>"), colour (LDraw code), pose (up|down|side), visible_px,
  full_px, visible_frac, bbox [x,y,w,h]}`.
  - `bbox` = box of the visible pixels; `[0,0,0,0]` if the instance is fully hidden.
  - `full_px` = pixels of the instance rendered with no other part present (inside the frame;
    a part cut by the image border counts only its in-frame pixels). Exact: instances whose
    projected boxes do not overlap are rendered together in one id pass, so a crowded image needs
    5–40 passes instead of one per part.
  - Instances that are completely outside the frame are not listed; ids are therefore not
    always contiguous. Every non-zero id in the PNG is listed in `instances`.
  - Extra keys inside `light` / `camera` (e.g. `camera.px_per_1x2`, `camera.layout`, noise,
    vignette, white balance, AO) are informational.
- `set.json` — counts, seed rule, split definition, format.

`refs`:

- `crops/<part>/<n:06d>.png` (catalogue) and `crops/other/<ldraw id>-<n:05d>.png` (distractors),
  224×224 RGBA. RGB = the render including its background; A = part mask (255/0), so the
  background RGB is kept under alpha 0.
- `index.jsonl`: `{"file","part","colour","pose","yaw","tilt"}` per crop (`file` relative to `refs/`;
  `part` = `"3001"` or `"other:3626c"`; `yaw` = part rotation about the vertical in degrees relative to
  the camera; `tilt` = camera tilt from vertical, 0–30°).
- 192 crops per catalogue part (51 parts) and 48 per distractor (37 parts): poses up 3/8, down
  2/8, side 3/8 (on a long or short side: ±90° about X or Z), yaw in 24 bins of 15° (uniform inside
  a bin), 4 light presets, random catalogue colours (distractors: typical colours per part, or any
  colour incl. trans-clear), backgrounds from the train families. 35 % of crops are downscaled to
  28–110 px and back up to imitate small objects in photos. Rendered 64 per frame (scissored
  viewports), crop = square around the exact projected vertex box with 12–35 % margin.

`READY-refs`, `READY-<set>` are written when a set is complete. `throughput.jsonl` logs every run.

## Scenes

- Plastic: `MeshPhysicalMaterial`, roughness 0.25–0.5, clearcoat 0.05–0.35, ±2 % colour jitter per
  piece; trans colours transparent; metallic colours metallic; tyres matte rubber.
- Light: RoomEnvironment PMREM (random rotation/intensity) + one shadow-casting directional light
  (PCF soft shadows, random radius, elevation 35–85°, azimuth, colour temperature, intensity) +
  optional hemisphere fill; GTAO ambient occlusion (radius 10–22 LDU) for contact darkening;
  neutral tone mapping.
- Camera: looks down with tilt 0–25°, random yaw, vertical FOV 40–70°; distance set so a 1×2 brick
  spans 15–70 px at the image centre (chosen so the layout fills the intended part of the frame).
- Post: Gaussian blur σ 0–1.5 px (25 % none), white balance ±4 %, vignetting 5–30 %, luminance noise
  σ 1–6 + chroma noise, JPEG quality 55–95.
- `spread`: 15–150 pieces (5–20 % distractors), all resting on the ground in a stable pose, no two
  footprints overlap (oriented-rectangle rejection sampling).
- `crowded`: 80–400 pieces (15–35 % distractors), dropped one after another onto a height map:
  each piece takes the lowest of 4 candidate spots (cluster centres or uniform), is lifted onto the
  pieces under it and tilted toward the lower side (≤ 20°), heap height limited to 40–100 LDU.
  Half of the images are "fill" shots (scale chosen so the heap fills 55–120 % of the frame, pieces
  cut by the border, mostly close-ups), half "wide" shots (1×2 brick 18–50 px, heap covers part of
  the frame); `camera.layout.shot` says which.
- Ground families: plain, towel (terry loops A / curly pile B), wood planks, fabric weave, paper,
  plastic bin bottom, carpet.

## Held-out split (binding; also in every `set.json` and `split.ts`)

| | refs + train-* | test-* (held out) |
|---|---|---|
| background families | towelA, plain, wood, weave, paper, bin | towelB, carpet, plain |
| plain colours | #e8e8e4 #c7c8c6 #8e9092 #4b4c4f #1f1f22 #e6dcc4 #b4c6d4 #c2d2b0 #d9c2a3 | #3f7f7c (teal), #c49a9a (dusty rose) |
| key light colour temperature | 3600–6800 K | 2700–3500 K or 6900–8200 K |
| key light intensity | 1.6–3.3 | 1.0–1.55 or 3.4–4.2 |
| environment intensity | 0.35–0.9 | 0.2–0.34 |
| exposure | 0.85–1.15 | 1.2–1.55 |
| seeds | 0–899 999 (refs 1+frame, train-spread 1000+n, train-crowded 200 000+n) | 900 000–1 999 999 (test-spread 900 000+n, test-crowded 950 000+n) |

`generate.ts` refuses seeds outside the split's range. The test sets share the renderer, parts,
colours and layout rules with train (the held-out test checks generalisation to new surfaces and
lighting, not to new parts).

## Produced sets and throughput (measured, 2 pages, Apple-silicon GPU via ANGLE/Metal)

| set | count | instances | 1×2 brick px (p10/p50/p90 of bbox long side) | throughput |
|---|---|---|---|---|
| refs | 11 568 crops (51 × 192 + 37 × 48) | – | – | 7 713 crops/min |
| train-spread | 600 | 34 210 | 19 / 41 / 69 | 298 img/min |
| train-crowded | 600 | 98 581 | 9 / 38 / 71 | 262 img/min |
| test-spread | 60 | 3 440 | 31 / 44 / 68 | 345 img/min |
| test-crowded | 50 | 8 449 | 17 / 43 / 77 | 269 img/min |

Total on disk ≈ 0.8 GB (refs 577 MB). Checks (`evidence/synth/checks.json`): for every checked
instance the id-map pixel count equals `visible_px`; full-render mask boxes match the exact
projected vertex boxes within 0.8 px.

## Known realism gaps

- No printed parts (faces, torsos, tiles with prints), no stud logos, no bevelled/rounded edges
  (LDraw low-detail geometry), no scratches, dust or fading; distractor torsos have arms and hands
  in the torso colour.
- Only 37 distractor moulds; real piles have hundreds of others (large wedges, vehicles parts,
  baseplates, assembled sub-models like the cat head or doors in photo 3).
- No bin walls, bags or baseplates under the parts; no depth of field; no motion blur.
- The crowded height-map drop avoids interpenetration only up to ~4 LDU and parts can rest on a
  single point; real heaps also contain parts still connected to each other.
- Transparent parts are alpha-blended, not refractive; the instance map treats them as opaque.
- Colour mix is close to uniform over the 16 catalogue colours (grey/black/white only 1.6× weight),
  so pinks/limes are more frequent than in real piles, which are dominated by greys, black and white.

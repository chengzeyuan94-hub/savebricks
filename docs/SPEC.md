# 拼啥 — internal technical spec (v1, binding for all code in this repo)

Everything here is decided. Code must follow it exactly; if something is impossible, write the
deviation and the reason into `PROGRESS.md` under "Decisions".

## Repository layout

| Path | Owner / content |
|---|---|
| `package.json` (root) | the only Node package. All Node deps live here (three, react, vite, vitest, tsx, playwright). |
| `pyproject.toml` (root, uv) | the only Python env (`.venv`), used by the API and Python tools. |
| `ldraw/` | copied subset of the official LDraw library (only files the catalogue needs) + `LDConfig.ldr`. |
| `catalog/parts.json`, `catalog/colours.json` | catalogue data (schemas below). |
| `tools/ldraw/` | Python, stdlib only: LDraw parser, catalogue builder, mesh-pack builder. |
| `web/public/meshes/` | generated mesh pack (schema below). |
| `core/` | TypeScript shared logic, no DOM: model types, compiler (→ LDraw), checker, matcher, tiler. Used by the web app and by Node scripts via `tsx`. Tests in `core/*.test.ts` (vitest). |
| `models/` | model sources (`models/fixed/*.json`, `models/adaptive/*.json`). |
| `web/` | Vite + React + TS + three.js app (`web/vite.config.ts`, root `web/`), port 5273. |
| `render/` | headless-Chrome three.js render pages + Playwright drivers (part sheets, model review renders, synthetic photos). |
| `api/` | FastAPI recognition service, port 8273. |
| `eval/` | evaluation scripts. |
| `evidence/` | screenshots, overlays, renders kept as proof. |
| `data/synth/` | generated synthetic images (gitignored). `weights/` (gitignored) model weights. |

## Coordinates

- LDraw: -Y is up, 1 stud = 20 LDU, 1 plate = 8 LDU, brick = 24 LDU (3 plates).
- Grid: `x`, `z` in studs, `layer` in plates (layer 0 = table). Grid cell (x, z) spans LDraw
  X ∈ [20x, 20x+20], Z ∈ [20z, 20z+20]. Layer L spans LDraw Y ∈ [-8(L+1), -8L].
- Rotation `rot` ∈ {0, 90, 180, 270} about the vertical axis. For a part with local footprint
  W (along local X) × D (along local Z), a local cell (i, j) maps to the rotated footprint cell:
  - 0 → (i, j), footprint W×D
  - 90 → (D-1-j, i), footprint D×W
  - 180 → (W-1-i, D-1-j), footprint W×D
  - 270 → (j, W-1-i), footprint D×W
- Matching LDraw rotation matrices (row-major a b c d e f g h i as in a type-1 line):
  - 0: `1 0 0 0 1 0 0 0 1`
  - 90: `0 0 -1 0 1 0 1 0 0`
  - 180: `-1 0 0 0 1 0 0 0 -1`
  - 270: `0 0 1 0 1 0 -1 0 0`
- A placement `{x, z, layer, rot}` puts the rotated footprint's min cell at (x, z) and the part's
  body bottom at layer `layer`. LDraw position `p = B - M·C`, where
  `B = (20(x + W'/2), -8·layer, 20(z + D'/2))` (W', D' = rotated footprint) and
  `C = (minX + 10W, topY + 8h, minZ + 10D)` is the part-local body bottom-centre from parts.json.

## catalog/parts.json

```jsonc
{
  "version": 1,
  "parts": [
    {
      "id": "3001",              // mould id without variant letter; the key used everywhere
      "ldraw": "3001.dat",        // file actually used under ldraw/parts (moved-to stubs resolved)
      "name_zh": "2×4 砖",        // child-friendly Chinese name, no part numbers
      "name_en": "Brick 2 x 4",
      "kind": "brick",            // brick | plate | tile | slope | slope-inverted | round | curved | cone
      "rank": 30,                 // from allowed_parts.tsv
      "w": 2, "d": 4,             // footprint in studs along local X and local Z (rot 0)
      "h": 3,                     // body height in plates (studs excluded)
      "cells": [[0,0],[1,0],...], // occupied footprint cells (i, j), 0 ≤ i < w, 0 ≤ j < d
      "top": [[0,0],...],         // cells carrying a stud on top, at height h
      "bottom": [[0,0],...],      // cells that accept a stud from below, at height 0
      "bbox": {"minX": -40, "minZ": -20, "topY": 0},  // part-local body box (LDU, studs excluded)
      "source": {"top": "geometry|shadow", "bottom": "geometry|shadow|rule"}  // provenance
    }
  ]
}
```

Sizes in parts.json are measured, not guessed: from the flattened geometry (body bbox without
studs) and from stud / anti-stud primitives and LDCad Shadow SNAP_CYL metadata. Every entry is
checked by eye on a rendered sheet (`evidence/catalog/parts-sheet-*.png`) that marks top studs
and bottom cells.

## catalog/colours.json

```jsonc
{"version": 1, "colours": [{"code": 4, "name_zh": "红", "name_en": "Red", "rgb": "#C91A09", "edge": "#333333"}]}
```

## Mesh pack (`web/public/meshes/`)

- `index.json`: `{"version":1, "units":"LDU", "parts": {"3001": {"file":"3001.bin", "tris": N, "edges": M, "fixed": [{"colour": 0, "start": k, "count": c}], "bounds": {"min":[x,y,z],"max":[x,y,z]}}}}`
- `<id>.bin`: little-endian Float32: first `tris*9` floats = triangle vertex positions
  (part-local LDraw coordinates, non-indexed), then `edges*6` floats = type-2 edge line segments.
  Triangles in colour 16 come first; `fixed` lists ranges (in triangles) that have a fixed colour.
- Viewers convert LDraw to three.js by rotating the root group by π about X (y↓ → y↑).

## Model source format (`models/fixed/<id>.json`)

```jsonc
{
  "id": "duck-small",              // kebab-case, unique
  "name": "小黄鸭",                 // Chinese display name
  "theme": "动物",                  // 动物 | 建筑 | 交通 | 机器人 | 食物 | 植物 | 家具 | 节日 ...
  "difficulty": 1,                 // 1 easy … 3 harder
  "steps": [                       // ordered, bottom-up; each step 1–4 placements
    [ {"part": "3001", "colour": 14, "x": 0, "z": 0, "layer": 0, "rot": 0, "region": "body"} ]
  ]
}
```

- `colour`: an LDraw code from colours.json (the designer's colour) or `"any"`.
- `region` (optional string): placements in the same region should get one consistent colour
  when the matcher substitutes colours.
- The compiler writes an LDraw MPD: header (`0 name`, `0 Name:`, `0 Author: 拼啥 model library`),
  one type-1 line per placement (colour `"any"` → the colour actually assigned, default 71),
  `0 STEP` after each step.

## Checker rules (core/checker.ts) — a model is rejected unless all hold

1. every `part` is in the catalogue and every numeric colour is in colours.json;
2. no two parts overlap (occupied cells × body layers intersect);
3. the whole model is one connected component through stud connections (A's `top` cell at
   layer `A.layer + A.h` coincides with B's `bottom` cell at layer `B.layer`);
4. steps go bottom-up: a piece never has a piece from an earlier step sitting on top of it,
   and each step's lowest layer ≥ the previous step's lowest layer;
5. each step has 1–4 pieces;
6. every piece in step k > 1 sits on (connects downward to) at least one piece from steps < k;
7. no piece is held by a single stud in total (up + down connections) unless its footprint is 1×1.

Each failure returns a code (`unknown_part`, `unknown_colour`, `overlap`, `disconnected`,
`not_bottom_up`, `step_size`, `floating_step_piece`, `single_stud`) and the offending placements.

## Matcher (core/matcher.ts, runs in the browser)

Input: inventory `[{part, colour, count}]` (uncertain detections excluded unless confirmed) and
the library. For each model: assign every placement one inventory brick of the same mould;
prefer the designer's colour, otherwise one consistent substitute colour per region; output
`{modelId, buildable, missing: [{part, colour, count}], assignment: colour per placement,
exactColourShare, inventoryShare, score}`. Show "只差几件" only when 1 ≤ missing ≤ 3.
Rank buildable first, then by share of the user's bricks used. If fewer than 3 fixed models are
buildable, add adaptive models produced by the tiler from the same inventory.

## Adaptive shapes (`models/adaptive/<id>.json`) and tiler (core/tiler.ts)

A shape is `{id, name, theme, unit: "brick"|"plate", layers: [{cells: [[x,z],...], region}]}`.
The tiler fills each layer's cells with available bricks (or plates), staggering seams relative
to the layer below, splits steps into ≤ 4 pieces bottom-up, and the result must pass the checker.

## Recognition API (`POST http://localhost:8273/recognize`, multipart field `image`)

```jsonc
{
  "image": {"width": 965, "height": 1024},
  "detections": [
    {
      "id": "d17",
      "bbox": [x, y, w, h],                 // pixels in the uploaded image
      "polygon": [[x, y], ...],             // outline, ≤ 64 points
      "part": "3001",                       // chosen mould id, or "other" (其他零件)
      "colour": 4,                          // chosen LDraw colour code
      "colour_candidates": [{"colour": 4, "score": 0.9}, {"colour": 320, "score": 0.6}],
      "candidates": [{"part": "3001", "score": 0.81}, {"part": "3020", "score": 0.77}],  // 3–5
      "confidence": 0.81,
      "uncertain": false
    }
  ],
  "crowded": false,                          // true → UI shows the "摊开一点再拍" hint
  "timings": {"segment_s": 0.0, "classify_s": 0.0, "total_s": 0.0},
  "version": "recogniser name/version"
}
```
`GET /health` → `{"ok": true}`. CORS allows `http://localhost:5273`.

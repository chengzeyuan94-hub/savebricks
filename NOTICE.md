# Third-party data and attributions

拼啥 is an independent project. It is not affiliated with, endorsed by or sponsored by the
LEGO Group. LEGO® is a trademark of the LEGO Group; it is used here only to describe
compatibility of the data formats and parts.

## LDraw parts library — CC BY 4.0

- Source: LDraw.org Parts Library, <https://www.ldraw.org>, by the LDraw.org contributors
  (individual authors are named in the `0 Author:` and `!HISTORY` lines of each file).
- Licence: Creative Commons Attribution 4.0 International (CC BY 4.0); every copied file
  carries `0 !LICENSE Licensed under CC BY 4.0`. See `ldraw/CAreadme.txt` and
  `ldraw/CAlicense4.txt` (also `ldraw/CAlicense.txt`, CC BY 2.0, shipped with the library).
- What is included: only a **subset** of the library is copied, unmodified, into `ldraw/`:
  the files our catalogue's parts need (the parts in `catalog/parts.json`, the subparts and
  primitives they reference, under `ldraw/parts/`, `ldraw/parts/s/`, `ldraw/p/`, `ldraw/p/48/`)
  plus `LDConfig.ldr` (colour definitions) and the library readme/licence files. The full
  list is in `ldraw/SUBSET.txt`; it is produced by `tools/ldraw/copy_subset.py`.
  File names were lower-cased; the contents are unchanged.
- Derived data: the mesh pack in `web/public/meshes/` (triangles and edge lines flattened from
  these files) and the geometry fields of `catalog/parts.json` are derived from the LDraw parts;
  the RGB/edge values in `catalog/colours.json` come from `LDConfig.ldr`.

## LDCad Shadow library — CC BY-SA 4.0

- Source: LDCad Shadow library (connection/snap meta data for LDraw parts) by Roland Melkert
  and contributors, <https://www.melkert.net/LDCad>.
- Licence: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0), see
  `ldraw/shadow/LICENSE.md`.
- What is included: the shadow files that belong to the copied LDraw files are copied,
  unmodified, into `ldraw/shadow/` (listed in `ldraw/SUBSET.txt`).
- Derived data: the connection fields `top` and `bottom` of **`catalog/parts.json` are partly
  derived from the Shadow library's `SNAP_CYL` data** (marked `"source": "shadow"`). Therefore
  `catalog/parts.json` is shared under **CC BY-SA 4.0** (attribution: LDraw.org contributors
  and the LDCad Shadow library by Roland Melkert et al.).

## Rebrickable

- The English part names (`name_en` in `catalog/parts.json`) and the popularity ranks were taken
  from the project's part list, whose names follow the Rebrickable part catalogue
  (<https://rebrickable.com>, downloadable data). Rebrickable is credited as the source of these
  names.

## Software

- three.js (MIT) is used to render the meshes; other npm/Python dependencies keep their own
  licences (see `package.json`, `pyproject.toml`).

## Blender synthetic-photo assets — CC0 1.0

- Ground materials and indoor HDRIs used by `render/blender/` come from Poly Haven
  (<https://polyhaven.com>) and ambientCG (<https://ambientcg.com>), all CC0 1.0 (public domain).
  They are downloaded by `render/blender/fetch_assets.py` into `render/blender/assets/` (not committed);
  `render/blender/assets/MANIFEST.json` lists every asset with its source URL, author(s) and licence.

## Gdańsk University of Technology LEGO photo datasets — CC BY 4.0 (evaluation / training data, not committed)

Downloaded by `data/fetch/real-public.sh` into `data/real-public/` (gitignored); attribution also in
`data/real-public/NOTICE.md`.

- "Images of LEGO bricks", v1.0, Tomasz Maria Boiński, Gdańsk University of Technology, Bridge of
  Knowledge (mostwiedzy.pl), DOI 10.34808/3gzd-gm31, licence CC BY 4.0.
  <https://mostwiedzy.pl/pl/open-research-data/images-of-lego-bricks,621102628628263-0>
- "Tagged images with LEGO bricks", v1.1, Konrad Zawora, Sławomir Zaraziński, Bartosz Śledź,
  Bogusław Łobacz, Tomasz Maria Boiński, Gdańsk University of Technology, DOI 10.34808/anq4-rn44,
  licence CC BY 4.0.
- Changes: images unzipped unchanged; we derive class mappings, train/test splits and foreground
  masks (`eval/real_public.py`). No image is redistributed in this repository.

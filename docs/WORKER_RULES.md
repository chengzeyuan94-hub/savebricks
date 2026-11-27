# Rules for every worker in this repo (non-negotiable)

- Work only inside `/Users/chengzeyuan/Developer/pinsha`. Create/modify files nowhere else
  (no /tmp, no ~/.cache: run `source env.sh` first in every shell; it moves caches into the repo).
  Read-only sources you may read: the official LDraw library
  `/Users/chengzeyuan/Developer/REA/research/studio/refs/ldraw-nova/data/ldraw`, LDCad Shadow
  `/Users/chengzeyuan/Developer/REA/research/studio/refs/ldraw-nova/data/offLibShadow`,
  `/Users/chengzeyuan/Developer/REA/research/studio/rebrickable/*.csv.gz`,
  `/Users/chengzeyuan/Developer/REA/research/studio/prd/mvp/allowed_parts.tsv`, and the PRD
  `/Users/chengzeyuan/Developer/REA/research/studio/prd/PRD.md`.
- Clean room: never read anything under `research/studio/decompiled`, `export`, `engine`,
  `scripts`, `report`, `SPEC-export-engine.md`, any BrickLink Studio file, and never copy code
  from `refs/ldraw-nova` (AGPL). Write your own code.
- No paid services, no API keys, no uploading images anywhere. No sudo/password prompts: skip and report.
- Do not `git commit` (the lead commits). Do not push.
- Never use the word LEGO in product names/headlines. User-facing text is Simplified Chinese.
- Node deps: one root package.json (pnpm). Python: one root uv project (`uv add ...`).
- Ports: web 5273, API 8273 (5173 belongs to another project; never touch it).
- Stop every server/background process you start before you finish, unless told otherwise.
- Report measured numbers only; never invent results.
- Follow `docs/SPEC.md` exactly; record any unavoidable deviation with the reason in your report.

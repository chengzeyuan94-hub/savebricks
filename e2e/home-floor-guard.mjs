// Exercise the actual webpage photo decoder and ballot with the recogniser's offline replay.
// Usage: node e2e/home-floor-guard.mjs <directory with upload PNGs & .base.json> <selected replies>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const [home, selected, output = "evidence/ui/v10-u6/ground"] = process.argv.slice(2);
assert(home && selected, "Pass the directory with archived uploads and the directory with selected API replies");
const root = process.cwd();
const reference = "evidence/recog-background";
const temp = await mkdtemp(path.join(tmpdir(), "savebrick-home-floor-"));
const json = async name => JSON.parse(await readFile(name, "utf8"));
const phases = [["before", "original"], ["after", "selected"]];

async function replay(version) {
  const cwd = path.join(temp, version);
  await mkdir(path.join(cwd, reference), { recursive: true });
  await symlink(path.resolve(".tmp"), path.join(cwd, ".tmp"));
  if (version === "u5") {
    const { sourceSha256 } = await json(path.join(reference, "web-photo-current-before.json"));
    for (const name of Object.keys(sourceSha256)) {
      await mkdir(path.dirname(path.join(cwd, name)), { recursive: true });
      await writeFile(path.join(cwd, name), execFileSync("git", ["show", "8b40d4c:" + name]));
    }
  } else {
    for (const dir of ["web", "core"]) await symlink(path.resolve(dir), path.join(cwd, dir));
  }
  // Request ID membership for every archived polygon as the replay's reporting group.
  // The labels only format its report after scoring; they never enter the browser.
  const labels = await json(path.join(reference, "home-floor-labels.json"));
  for (const photo of labels.photos) {
    const archive = await json(path.join(home, photo.photo + ".base.json"));
    photo.floorIds = archive.detections.map(d => d.id);
  }
  await writeFile(path.join(cwd, reference, "home-floor-labels.json"), JSON.stringify(labels));
  const xhs = await json(".tmp/xhs/pile.json");
  await writeFile(path.join(cwd, reference, "floor-baseline-reconstruction.json"),
    JSON.stringify({ all_possible_sets: [{ floor_ids: xhs.detections.map(d => d.id) }] }));
  const replies = {};
  for (const [phase, api] of phases) {
    const out = path.join(cwd, api + ".json");
    execFileSync(process.execPath, [path.join(root, "eval/replay_batch_photo.mjs"), "--phase", phase,
      "--snapshot", path.join(cwd, "source"), "--home", path.resolve(home),
      "--selected", path.resolve(selected), "--output", out], { cwd, stdio: "inherit" });
    replies[api] = (await json(out)).scenes;
  }
  return replies;
}

try {
  const baseline = await replay("u5");
  const current = await replay("u6");
  await mkdir(output, { recursive: true });
  const failures = [];
  for (const [phase, api] of phases) {
    const archive = await json(path.join(reference, "web-photo-current-" + phase + ".json"));
    const report = current[api].map(scene => {
      const before = baseline[api].find(s => s.name === scene.name);
      const known = archive.scenes.find(s => s.name === scene.name);
      assert.deepEqual(before.all, known.all);
      for (const field of ["returned", "api", "prePhoto"]) assert.equal(scene.all[field], before.all[field]);
      const oldIds = before.groups[0].web, newIds = new Set(scene.groups[0].web);
      assert.equal(oldIds.length, before.all.web);
      assert.equal(newIds.size, scene.all.web);
      assert(newIds.size > 0 && [...newIds].every(id => oldIds.includes(id)));
      const movedToSingle = oldIds.filter(id => !newIds.has(id));
      const groups = known.groups.map(group => {
        assert.deepEqual(group.returned.filter(id => oldIds.includes(id)), group.web);
        const floor = group.returned.filter(id => newIds.has(id));
        if (scene.name !== "xhs" && floor.length) failures.push([api, scene.name, floor]);
        return { name: group.name, oldBatchFloorIds: group.web, newBatchFloorIds: floor };
      });
      const labelled = new Set(known.groups.flatMap(g => g.returned));
      return { name: scene.name, returned: scene.all.returned, eligibleBeforePhoto: scene.all.prePhoto,
        oldAllBatch: oldIds.length, newAllBatch: newIds.size, groups,
        movedToSingle, movedOutsideLabelledFloor: movedToSingle.filter(id => !labelled.has(id)) };
    });
    await writeFile(path.join(output, api + ".json"), JSON.stringify(report, null, 2) + "\n");
    for (const s of report) console.log(api, s.name, s.oldAllBatch, "→", s.newAllBatch,
      "floor", s.groups.map(g => g.oldBatchFloorIds.length + "→" + g.newBatchFloorIds.length).join(", "));
  }
  assert.deepEqual(failures, [], "Labelled household floor still eligible for batch confirmation");
} finally {
  await rm(temp, { recursive: true, force: true });
}

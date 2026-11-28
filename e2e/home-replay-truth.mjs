// Bridge the local, human-labelled household objects to detections in a saved
// recognition run. Candidate lists and predicted part/colour never supply truth.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const statuses = ["piece", "other", "false-positive", "merged", "ambiguous", "unreviewed"];
const norm = (s) => String(s ?? "").toLowerCase().replace(/[ _]+/g, "-");
const nonPiece = new Set(["not-a-brick", "not-a-piece", "false-positive", "不是一块零件"]);
const unknown = new Set(["unsure", "ambiguous", "难判", "看不清"]);

function undecided(raw, reason) {
  return {
    available: false,
    reason,
    source: null,
    byDetection: new Map(),
    coverage: {
      detections: raw.detections.length,
      annotations: 0,
      complete: false,
      humanByStatus: {},
      geometryReasons: {},
      byStatus: Object.fromEntries(statuses.map((s) => [s, s === "unreviewed" ? raw.detections.length : 0])),
    },
  };
}

function judgement(item, classes) {
  const label = norm(item.part), state = norm(item.status);
  const proposal = ["candidates", "colour_candidates", "raw_part", "confidence"].some((field) =>
    Object.hasOwn(item, field)
  );
  if (item.reviewed === false || state === "unreviewed" || (proposal && item.reviewed !== true)) {
    return { status: "unreviewed" };
  }
  if (item.unsure === true || unknown.has(label) || unknown.has(state)) return { status: "ambiguous" };
  if (nonPiece.has(label) || nonPiece.has(state)) return { status: "false-positive" };
  if (state === "merged" || label === "merged") return { status: "merged" };
  if (label === "other") return { status: "other" };
  if (!classes.has(label)) throw new Error("Unknown annotated mould/status: " + String(item.part));
  if (!Number.isInteger(item.colour) || item.colour < 0 || item.colourUnsure === true) {
    return { status: "ambiguous" };
  }
  return { status: "piece", part: label, colour: item.colour };
}

/** Adapt an image-bound instance document. All detections receive a verdict;
 * unmatched detections in a partial annotation remain unreviewed. */
export function mapHomeInstances(raw, doc, classes, { formalDelivery = false } = {}) {
  if (doc.image !== raw.image) {
    throw new Error("Photo identifier in the label document does not match the recording");
  }
  if (!Array.isArray(doc.instances) || !doc.instances.length || doc.detections) {
    throw new Error("Expected human instance annotations, not prediction records");
  }
  const size = doc.size;
  if (!Array.isArray(size) || size.length !== 2 || !size.every((n) => Number.isInteger(n) && n > 0)) {
    throw new Error("Label document must declare its pixel coordinate size");
  }
  const [sx, sy] = raw.size.map((v, i) => v / size[i]);
  if (Math.abs(raw.size[0] - size[0] * sy) > 1 && Math.abs(raw.size[1] - size[1] * sx) > 1) {
    throw new Error("Label and recording aspect ratios/orientations differ");
  }
  if (doc.weights || doc.segmenter || doc.source === "prediction") {
    throw new Error("Prediction provenance cannot establish a human annotation");
  }
  const labels = doc.instances.map((item, i) => ({
    id: String(item.id ?? i),
    judgement: judgement(item, classes),
  }));
  if (
    new Set(labels.map((l) => l.id)).size !== labels.length ||
    new Set(raw.detections.map((d) => d.id)).size !== raw.detections.length
  ) {
    throw new Error("Duplicate annotation or detection identifiers");
  }
  const proof =
    (formalDelivery || norm(doc.status) === "final" || doc.reviewed === true || doc.complete === true) &&
    doc.reviewed !== false &&
    norm(doc.status) !== "draft";
  if (!proof && !doc.instances.some((item) => item.reviewed === true)) {
    throw new Error("The label document has no final or individually reviewed judgements");
  }
  if (doc.reviewed === false || norm(doc.status) === "draft") {
    throw new Error("Draft label documents cannot supply formal truth");
  }
  for (const [i, label] of labels.entries()) {
    if (!proof && doc.instances[i].reviewed !== true) label.judgement = { status: "unreviewed" };
  }
  const input = {
    size: raw.size,
    labelSize: size,
    labels: doc.instances.map((item, i) => ({
      bbox: item.bbox,
      polygon: item.polygon,
      physical: ["piece", "other"].includes(labels[i].judgement.status),
    })),
    detections: raw.detections.map((d) => ({ bbox: d.bbox, polygon: d.polygon })),
  };
  const python = process.env.PYTHON || path.join(repo, ".venv/bin/python");
  const geometry = spawnSync(python, [fileURLToPath(new URL("./home-replay-links.py", import.meta.url))], {
    input: JSON.stringify(input),
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (geometry.error || geometry.status !== 0) {
    throw new Error("Official matching failed: " + (geometry.error?.message ?? geometry.stderr.trim()));
  }
  const matches = JSON.parse(geometry.stdout);
  const byDetection = new Map(), used = new Set();
  for (const [i, match] of matches.entries()) {
    const id = raw.detections[i].id, gi = match.matched;
    if (gi !== null) used.add(gi);
    const label = labels[gi];
    if (label && ["merged", "false-positive"].includes(label.judgement.status)) {
      byDetection.set(id, { ...label.judgement, reason: "human-label", labelIds: [label.id], iou: match.iou });
    } else if (match.competing.length) {
      byDetection.set(id, {
        status: "ambiguous",
        reason: "competing-geometry",
        labelIds: match.competing.map((i) => labels[i].id),
      });
    } else if (label) {
      byDetection.set(id, { ...label.judgement, reason: "human-label", labelIds: [label.id], iou: match.iou });
    } else {
      const status = match.overlap.length ? "ambiguous" : doc.complete === true ? "false-positive" : "unreviewed";
      const reason = match.overlap.length
        ? "unmatched-or-duplicate-overlap"
        : doc.complete === true
        ? "unmatched-complete-annotation"
        : "unmatched-partial-annotation";
      byDetection.set(id, { status, reason, labelIds: match.overlap.map((i) => labels[i].id) });
    }
  }
  const byStatus = Object.fromEntries(statuses.map((s) => [s, 0]));
  const humanByStatus = {}, geometryReasons = {};
  for (const item of byDetection.values()) {
    byStatus[item.status]++;
    if (item.reason === "human-label" && item.status !== "unreviewed") {
      humanByStatus[item.status] = (humanByStatus[item.status] ?? 0) + 1;
    } else if (item.reason !== "human-label") {
      geometryReasons[item.reason] = (geometryReasons[item.reason] ?? 0) + 1;
    }
  }
  return {
    available: true,
    reason: null,
    byDetection,
    coverage: {
      detections: raw.detections.length,
      annotations: labels.length,
      complete: doc.complete === true,
      byStatus,
      humanByStatus,
      geometryReasons,
      matchedOneToOne: used.size,
      unmatchedLabelIds: labels.filter((_, i) => !used.has(i)).map((l) => l.id),
    },
  };
}

/** Use only docs in the official labels directory that identify the same
 * photo internally. Never consult crops, predictions, or filenames for truth. */
export async function loadHomeTruth(
  raw,
  { root = repo, formalDelivery = process.env.HOME_REPLAY_FORMAL_DELIVERY === "1" } = {},
) {
  const dir = path.join(root, "data/real-home/labels");
  const entries = await readdir(dir, { withFileTypes: true }).catch((e) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  if (!entries) return undecided(raw, "official-label-directory-absent");
  const targetStem = path.parse(raw.image).name;
  const sources = [];
  for (const file of entries.filter((e) => e.isFile() && e.name.endsWith(".json"))) {
    const location = path.join(dir, file.name), bytes = await readFile(location);
    let data;
    try {
      data = JSON.parse(bytes);
    } catch (e) {
      if (file.name.includes(targetStem)) {
        throw new Error("Unreadable official label file: " + location, { cause: e });
      }
      continue;
    }
    if (data.image === raw.image) sources.push({ data, bytes, location });
    else if (file.name.includes(targetStem)) {
      throw new Error("Unverified label identity or unsupported schema: " + location);
    }
  }
  if (sources.length === 0) return undecided(raw, "no-official-labels-for-recorded-image");
  if (sources.length !== 1) {
    throw new Error("Multiple official files identify " + raw.image + "; inspect their provenance before scoring");
  }
  const { data, bytes, location } = sources[0];
  if (data.imageSHA256) {
    const img = await readFile(path.join(root, "data/real-home/img2048", raw.image));
    if (data.imageSHA256 !== hash(img)) {
      throw new Error("Declared annotation image SHA-256 differs from the replay photo");
    }
  }
  const { classes } = JSON.parse(await readFile(path.join(root, "catalog/classes-23.json"), "utf8"));
  return {
    ...mapHomeInstances(raw, data, new Set(classes), { formalDelivery }),
    source: {
      deliveryConfirmed: formalDelivery,
      file: path.relative(root, location),
      sha256: hash(bytes),
      mapping:
        "same ordering and cutoff as eval/run_eval.py::match_detections; one-to-one mask IoU >= 0.5; xywh boxes rasterized when there is no polygon; competing geometry stays ambiguous",
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const formalDelivery = args.includes("--formal-delivery") || process.env.HOME_REPLAY_FORMAL_DELIVERY === "1";
  const recording = args.find((arg) => arg !== "--formal-delivery") ||
    path.join(repo, "evidence/real-home/pred/IMG_7620-proto-2048.json");
  const bytes = await readFile(recording),
    raw = JSON.parse(bytes),
    result = await loadHomeTruth(raw, { formalDelivery });
  console.log(
    JSON.stringify(
      {
        ...result,
        image: raw.image,
        recordingSHA256: hash(bytes),
        byDetection: Object.fromEntries(result.byDetection),
      },
      null,
      2,
    ),
  );
}

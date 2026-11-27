// Held-out split definition (binding for refs / train-* / test-*; documented in README.md and
// copied into every set's set.json). refs and train sets only ever draw from `train`, the
// held-out test sets only from `test`; the two never share background families, plain colours,
// light colour-temperature / intensity ranges or seeds.
export type Split = "train" | "test";

export interface SplitDef {
  backgrounds: string[];          // background families
  backgroundWeights: number[];
  plainColours: string[];         // colours of the "plain" family
  cctK: [number, number][];       // key light colour temperature bands (Kelvin)
  keyIntensity: [number, number][];  // directional light intensity bands
  envIntensity: [number, number];    // RoomEnvironment (PMREM) intensity range
  exposure: [number, number];        // tone-mapping exposure (test: brighter to compensate the dimmer env light)
  seeds: [number, number];        // allowed per-image seed range (inclusive)
}

export const SPLITS: Record<Split, SplitDef> = {
  train: {
    backgrounds: ["towelA", "plain", "wood", "weave", "paper", "bin"],
    backgroundWeights: [0.32, 0.14, 0.12, 0.14, 0.1, 0.18],
    plainColours: ["#e8e8e4", "#c7c8c6", "#8e9092", "#4b4c4f", "#1f1f22", "#e6dcc4", "#b4c6d4", "#c2d2b0", "#d9c2a3"],
    cctK: [[3600, 6800]],
    keyIntensity: [[1.6, 3.3]],
    envIntensity: [0.35, 0.9],
    exposure: [0.85, 1.15],
    seeds: [0, 899999],
  },
  test: {
    backgrounds: ["towelB", "carpet", "plain"],
    backgroundWeights: [0.45, 0.3, 0.25],
    plainColours: ["#3f7f7c", "#c49a9a"],
    cctK: [[2700, 3500], [6900, 8200]],
    keyIntensity: [[1.0, 1.55], [3.4, 4.2]],
    envIntensity: [0.2, 0.34],
    exposure: [1.2, 1.55],
    seeds: [900000, 1999999],
  },
};

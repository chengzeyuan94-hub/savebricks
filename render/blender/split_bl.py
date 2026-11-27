"""Held-out split for the Blender generator (binding; copied into every set.json).

Same rules as render/synth/split.ts: train sets draw only from "train", test sets only from
"test"; the two never share a ground material, an HDRI, a lamp colour-temperature band, a
light-level band or a seed range. Seed bases are the three.js ones.
"""

SET_SEEDS = {"train-spread": 1000, "train-crowded": 200000, "test-spread": 900000, "test-crowded": 950000}

SPLITS = {
    "train": {
        # materials / HDRIs: the "split" field of render/blender/assets/MANIFEST.json
        "family_weights": {"wood": 0.2, "floor": 0.15, "carpet": 0.12, "cloth": 0.25, "paper": 0.12, "plastic": 0.16},
        "cct_k": [[3600, 6800]],
        "lamp_prob": 0.6,
        "lamp_ratio": [[0.3, 1.2]],          # ceiling-lamp irradiance / HDRI irradiance
        "env_level": [[1.6, 2.5]],           # HDRI cosine-weighted radiance after normalisation
        "exposure_ev": [[-0.35, 0.35]],
        "ae_target": [[0.42, 0.56]],         # phone auto-exposure: median display value after post
        "seeds": [0, 899999],
    },
    "test": {
        "family_weights": {"wood": 0.2, "floor": 0.2, "carpet": 0.12, "cloth": 0.25, "paper": 0.1, "plastic": 0.13},
        "cct_k": [[2700, 3500], [6900, 8200]],
        "lamp_prob": 0.6,
        "lamp_ratio": [[0.12, 0.3], [1.2, 1.8]],
        "env_level": [[1.1, 1.6], [2.5, 3.0]],
        "exposure_ev": [[-0.6, -0.35], [0.35, 0.6]],
        "ae_target": [[0.36, 0.42], [0.56, 0.62]],
        "seeds": [900000, 1999999],
    },
}

SHELL := /bin/bash
ENV := source ./env.sh &&

.PHONY: weights eval synth fetch-weights test

# Regenerate the gitignored synthetic training/evaluation data in a fresh clone.
# Then `make weights` rebuilds the shape recogniser under weights/shape/.
synth:
	$(ENV) bash render/synth/make-all.sh

# Rebuilds the shape-classifier weights from the generated synthetic references
# and training scenes. The synthetic-data generator is owned by the render worker;
# this target expects data/synth/READY-refs, READY-train-spread and READY-train-crowded.
weights:
	$(ENV) uv run python -m api.train

# Full held-out evaluation with the committed runtime artefacts: segmentation,
# shape, colour, uncertainty and timing. Pass --weights weights/shape manually
# to evaluate freshly retrained weights before exporting them.
eval:
	$(ENV) uv run python eval/run_eval.py

# Download/cache the external Hugging Face models inside weights/hf.
fetch-weights:
	$(ENV) uv run python -m api.fetch_weights

# Unit tests (compiler, checker, matcher, tiler)
test:
	$(ENV) npx vitest run

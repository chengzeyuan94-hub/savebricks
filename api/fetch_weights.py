"""Download/cache the external HF weights needed at runtime."""
from __future__ import annotations

from huggingface_hub import snapshot_download

MODELS = [
    "facebook/sam2.1-hiera-small",
    # The chosen DINO backbone is recorded in api/artifacts/config.json; downloading
    # both small and base keeps offline rebuilding/simple comparison possible.
    "facebook/dinov2-small",
    "facebook/dinov2-base",
]


def download(model: str) -> str:
    try:
        return snapshot_download(model)
    except Exception as first:
        # hf-mirror.com is a fallback for networks where huggingface.co is unreachable.
        try:
            return str(snapshot_download(model, endpoint="https://hf-mirror.com"))
        except Exception:
            raise first


def main() -> None:
    for model in MODELS:
        path = download(model)
        print(f"{model}: {path}")


if __name__ == "__main__":
    main()

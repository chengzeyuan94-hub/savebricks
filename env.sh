# Source this before running anything: keeps every cache inside the project directory.
export PINSHA_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
export UV_CACHE_DIR="$PINSHA_ROOT/.cache/uv"
export UV_PROJECT_ENVIRONMENT="$PINSHA_ROOT/.venv"
export HF_HOME="$PINSHA_ROOT/weights/hf"
export TORCH_HOME="$PINSHA_ROOT/weights/torch"
export XDG_CACHE_HOME="$PINSHA_ROOT/.cache"
export MPLCONFIGDIR="$PINSHA_ROOT/.cache/mpl"
export PYTORCH_ENABLE_MPS_FALLBACK=1
export LDRAW_SRC="/Users/chengzeyuan/Developer/REA/research/studio/refs/ldraw-nova/data/ldraw"
export SHADOW_SRC="/Users/chengzeyuan/Developer/REA/research/studio/refs/ldraw-nova/data/offLibShadow"
export PINSHA_PNPM_STORE="$PINSHA_ROOT/.cache/pnpm-store"

#!/usr/bin/env bash
# Deploy frontend/ to Cloudflare Pages (project: lavkare) using Node 20+.
# Never relies on apt's ancient Node — uses fnm, nvm, or a vendored binary.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SECRETS_DIR="${ROOT}/.deploy-secrets"
NODE_VENDOR="${SECRETS_DIR}/node"
PROJECT_NAME="${CLOUDFLARE_PAGES_PROJECT:-lavkare}"
NODE_MAJOR_REQUIRED=20

die() { echo "ERROR: $*" >&2; exit 1; }
info() { echo ""; echo "==> $*"; }

# --- Fix broken proxy env (host:port without scheme breaks npm/npx) ---
fix_proxy_scheme() {
  local var="$1"
  local val="${!var:-}"
  [[ -z "$val" ]] && return 0
  if [[ "$val" != *"://"* ]]; then
    export "$var=http://${val}"
    echo "Fixed ${var} → http://${val}"
  fi
}
fix_proxy_scheme http_proxy
fix_proxy_scheme https_proxy
fix_proxy_scheme HTTP_PROXY
fix_proxy_scheme HTTPS_PROXY
# npm also reads these; keep them consistent
[[ -n "${http_proxy:-}" && -z "${HTTP_PROXY:-}" ]] && export HTTP_PROXY="$http_proxy"
[[ -n "${https_proxy:-}" && -z "${HTTPS_PROXY:-}" ]] && export HTTPS_PROXY="$https_proxy"

node_major() {
  local bin="${1:-node}"
  "$bin" -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0
}

ensure_node20() {
  # 1) Already-good node on PATH
  if command -v node >/dev/null 2>&1; then
    local maj
    maj="$(node_major node)"
    if [[ "$maj" -ge "$NODE_MAJOR_REQUIRED" ]]; then
      info "Using existing Node $(node -v) ($(command -v node))"
      return 0
    fi
    echo "Ignoring system Node $(node -v) (< ${NODE_MAJOR_REQUIRED})"
  fi

  # 2) Known local install used by other LavKare scripts
  local local_node="$HOME/.local/node-v22.14.0-linux-x64/bin/node"
  if [[ -x "$local_node" ]]; then
    export PATH="$(dirname "$local_node"):$PATH"
    info "Using local Node $($local_node -v)"
    return 0
  fi

  # 3) fnm
  if command -v fnm >/dev/null 2>&1 || [[ -x "$HOME/.local/share/fnm/fnm" ]]; then
    # shellcheck disable=SC1091
    eval "$("$HOME/.local/share/fnm/fnm" env 2>/dev/null || fnm env)" 2>/dev/null || true
    if command -v fnm >/dev/null 2>&1; then
      info "Installing/using Node ${NODE_MAJOR_REQUIRED} via fnm"
      fnm install "$NODE_MAJOR_REQUIRED"
      fnm use "$NODE_MAJOR_REQUIRED"
      return 0
    fi
  fi

  # 4) nvm
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    # shellcheck disable=SC1091
    . "$HOME/.nvm/nvm.sh"
    info "Installing/using Node ${NODE_MAJOR_REQUIRED} via nvm"
    nvm install "$NODE_MAJOR_REQUIRED"
    nvm use "$NODE_MAJOR_REQUIRED"
    return 0
  fi

  # 5) Vendored standalone binary under .deploy-secrets/node (gitignored)
  local vendor_bin="${NODE_VENDOR}/bin/node"
  if [[ -x "$vendor_bin" ]] && [[ "$(node_major "$vendor_bin")" -ge "$NODE_MAJOR_REQUIRED" ]]; then
    export PATH="${NODE_VENDOR}/bin:$PATH"
    info "Using vendored Node $($vendor_bin -v) at .deploy-secrets/node"
    return 0
  fi

  info "Downloading Node ${NODE_MAJOR_REQUIRED} LTS into .deploy-secrets/node"
  mkdir -p "$SECRETS_DIR"
  chmod 700 "$SECRETS_DIR"
  local ver arch tarball url tmp
  ver="v20.18.1"
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) arch="x64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) die "Unsupported arch: $arch" ;;
  esac
  tarball="node-${ver}-linux-${arch}.tar.xz"
  url="https://nodejs.org/dist/${ver}/${tarball}"
  tmp="$(mktemp -d)"
  curl -fsSL "$url" -o "${tmp}/${tarball}" \
    || die "Failed to download Node from ${url}"
  rm -rf "$NODE_VENDOR"
  mkdir -p "$NODE_VENDOR"
  tar -xJf "${tmp}/${tarball}" -C "$NODE_VENDOR" --strip-components=1
  rm -rf "$tmp"
  [[ -x "$vendor_bin" ]] || die "Vendored node binary missing after extract"
  export PATH="${NODE_VENDOR}/bin:$PATH"
  info "Vendored Node $($vendor_bin -v) ready"
}

ensure_node20

maj="$(node_major node)"
[[ "$maj" -ge "$NODE_MAJOR_REQUIRED" ]] \
  || die "Node ${NODE_MAJOR_REQUIRED}+ required; got $(node -v 2>/dev/null || echo none)"

command -v npx >/dev/null 2>&1 || die "npx not found after Node setup"
[[ -d "$ROOT/frontend" ]] || die "frontend/ directory missing"

# Load public Google Client ID for the static build (never Places / JWT secrets).
ENV_FILE="${SECRETS_DIR}/lavkare.env"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi
export VITE_GOOGLE_CLIENT_ID="${VITE_GOOGLE_CLIENT_ID:-${GOOGLE_CLIENT_ID:-}}"
export GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-${VITE_GOOGLE_CLIENT_ID:-}}"

info "Building frontend (inject VITE_GOOGLE_CLIENT_ID)"
cd "$ROOT/frontend"
npm run build
[[ -n "${VITE_GOOGLE_CLIENT_ID}" ]] \
  && echo "VITE_GOOGLE_CLIENT_ID: set (${#VITE_GOOGLE_CLIENT_ID} chars)" \
  || echo "WARN: VITE_GOOGLE_CLIENT_ID empty — Google Sign-In will use API config only"

info "Deploying frontend/ → Cloudflare Pages project '${PROJECT_NAME}'"
cd "$ROOT"
npx --yes wrangler@latest pages deploy frontend --project-name="${PROJECT_NAME}"

info "Done. Frontend should be live on Cloudflare Pages."

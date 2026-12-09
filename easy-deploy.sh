#!/usr/bin/env bash
# LavKare one-shot GCP deploy for a solo founder.
# Project + region are pinned below — run:  ./easy-deploy.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-project-bfaf8ce5-6f14-4021-866}"
# Cloud Run region — asia-south1 (Mumbai) for ABDM India geo-fencing; Cloud SQL may stay elsewhere
REGION="${REGION:-asia-south1}"
SERVICE="${SERVICE:-lavkare-api}"
DOMAIN="${DOMAIN:-api.lavkare.in}"
CORS_ORIGINS="${CORS_ORIGINS:-https://lavkare.in,https://www.lavkare.in,http://127.0.0.1:8765,http://localhost:8765}"

ROOT="$(cd "$(dirname "$0")" && pwd)"
SECRETS_DIR="${ROOT}/.deploy-secrets"
SECRETS_FILE="${SECRETS_DIR}/lavkare.env"
NODE_BIN="${NODE_BIN:-}"

die() { echo "ERROR: $*" >&2; exit 1; }
info() { echo ""; echo "==> $*"; }

# Prefer a known local Node if PATH is bare (Cursor agents / CI)
if [[ -z "$NODE_BIN" ]]; then
  if command -v node >/dev/null 2>&1; then
    NODE_BIN="$(command -v node)"
  elif [[ -x "$HOME/.local/node-v22.14.0-linux-x64/bin/node" ]]; then
    NODE_BIN="$HOME/.local/node-v22.14.0-linux-x64/bin/node"
    export PATH="$(dirname "$NODE_BIN"):$PATH"
  else
    die "Node.js not found. Install Node 20+ so VAPID keys can be generated."
  fi
fi

command -v gcloud >/dev/null 2>&1 || die "gcloud CLI not found. Install Google Cloud SDK first."
command -v openssl >/dev/null 2>&1 || die "openssl not found."

mkdir -p "$SECRETS_DIR"
chmod 700 "$SECRETS_DIR"

# Load existing secrets if present
if [[ -f "$SECRETS_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a
  # shellcheck disable=SC1091
  source "$SECRETS_FILE"
  set +a
  info "Loaded existing secrets from .deploy-secrets/lavkare.env"
fi

gen_secret() {
  openssl rand -base64 48 | tr -d '\n' | tr '+/' '-_'
}

ensure_vapid() {
  if [[ -n "${VAPID_PUBLIC_KEY:-}" && -n "${VAPID_PRIVATE_KEY:-}" ]]; then
    return 0
  fi
  info "Generating Web Push VAPID key pair"
  # Prefer web-push from backend; fall back to openssl+node crypto if missing
  local out
  if [[ -d "$ROOT/backend/node_modules/web-push" ]]; then
    out="$("$NODE_BIN" -e "const w=require('$ROOT/backend/node_modules/web-push'); const k=w.generateVAPIDKeys(); process.stdout.write(k.publicKey+'\n'+k.privateKey);")"
  else
    out="$("$NODE_BIN" -e "
      try {
        const w=require('web-push');
        const k=w.generateVAPIDKeys();
        process.stdout.write(k.publicKey+'\n'+k.privateKey);
      } catch (e) {
        console.error('Install backend deps first: cd backend && npm install');
        process.exit(1);
      }
    ")"
  fi
  VAPID_PUBLIC_KEY="$(echo "$out" | sed -n '1p')"
  VAPID_PRIVATE_KEY="$(echo "$out" | sed -n '2p')"
  [[ -n "$VAPID_PUBLIC_KEY" && -n "$VAPID_PRIVATE_KEY" ]] || die "Failed to generate VAPID keys"
}

[[ -n "${JWT_SECRET:-}" ]] || JWT_SECRET="$(gen_secret)"
[[ -n "${SQL_PASS:-}" ]] || SQL_PASS="$(gen_secret)"
ensure_vapid
VAPID_SUBJECT="${VAPID_SUBJECT:-mailto:jatinpratapsingh123@gmail.com}"

# Persist secrets (never commit — gitignored). Preserve Cashfree / WhatsApp / AI keys if already set.
CASHFREE_APP_ID="${CASHFREE_APP_ID:-}"
CASHFREE_SECRET_KEY="${CASHFREE_SECRET_KEY:-}"
CASHFREE_ENV="${CASHFREE_ENV:-PRODUCTION}"
CASHFREE_API_VERSION="${CASHFREE_API_VERSION:-2023-08-01}"
PLATFORM_FEE_PERCENT="${PLATFORM_FEE_PERCENT:-15}"
SUPPORT_WHATSAPP="${SUPPORT_WHATSAPP:-919999999999}"
SUPPORT_EMAIL="${SUPPORT_EMAIL:-hello@lavkare.in}"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-https://lavkare.in}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
GOOGLE_MAPS_API_KEY="${GOOGLE_MAPS_API_KEY:-}"
GOOGLE_PLACES_API_KEY="${GOOGLE_PLACES_API_KEY:-}"
PLACES_MAX_SEARCH_PER_MONTH="${PLACES_MAX_SEARCH_PER_MONTH:-4500}"
PLACES_MAX_DETAILS_PER_MONTH="${PLACES_MAX_DETAILS_PER_MONTH:-900}"
PLACES_MAX_PHOTOS_PER_MONTH="${PLACES_MAX_PHOTOS_PER_MONTH:-900}"
OPENAI_API_KEY="${OPENAI_API_KEY:-}"
WHATSAPP_CLOUD_ENABLED="${WHATSAPP_CLOUD_ENABLED:-false}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-${VITE_GOOGLE_CLIENT_ID:-}}"
WHATSAPP_GRAPH_VERSION="${WHATSAPP_GRAPH_VERSION:-v26.0}"
WHATSAPP_PHONE_NUMBER_ID="${WHATSAPP_PHONE_NUMBER_ID:-}"
WHATSAPP_ACCESS_TOKEN="${WHATSAPP_ACCESS_TOKEN:-}"
WHATSAPP_OTP_TEMPLATE_NAME="${WHATSAPP_OTP_TEMPLATE_NAME:-lavkare_otp_verification}"
WHATSAPP_OTP_TEMPLATE_LANG="${WHATSAPP_OTP_TEMPLATE_LANG:-en}"
ABDM_ENV="${ABDM_ENV:-sandbox}"
ABDM_GATEWAY_URL="${ABDM_GATEWAY_URL:-https://dev.abdm.gov.in/api/hiecm}"
ABDM_ABHA_URL="${ABDM_ABHA_URL:-https://abhasbx.abdm.gov.in/abha/api/v3}"
ABDM_CM_ID="${ABDM_CM_ID:-sbx}"
ABDM_CLIENT_ID="${ABDM_CLIENT_ID:-}"
ABDM_CLIENT_SECRET="${ABDM_CLIENT_SECRET:-}"
ABDM_CALLBACK_URL="${ABDM_CALLBACK_URL:-https://lavkare.in/api/abdm}"
umask 077
cat > "$SECRETS_FILE" <<EOF
# LavKare deploy secrets — DO NOT COMMIT
# Generated/updated: $(date -u +%Y-%m-%dT%H:%M:%SZ)
PROJECT_ID=${PROJECT_ID}
REGION=${REGION}
JWT_SECRET=${JWT_SECRET}
SQL_PASS=${SQL_PASS}
VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY}
VAPID_PRIVATE_KEY=${VAPID_PRIVATE_KEY}
VAPID_SUBJECT=${VAPID_SUBJECT}
CORS_ORIGINS=${CORS_ORIGINS}
FRONTEND_ORIGIN=${FRONTEND_ORIGIN}
CASHFREE_ENV=${CASHFREE_ENV}
CASHFREE_API_VERSION=${CASHFREE_API_VERSION}
PLATFORM_FEE_PERCENT=${PLATFORM_FEE_PERCENT}
SUPPORT_WHATSAPP=${SUPPORT_WHATSAPP}
SUPPORT_EMAIL=${SUPPORT_EMAIL}
CASHFREE_APP_ID=${CASHFREE_APP_ID}
CASHFREE_SECRET_KEY=${CASHFREE_SECRET_KEY}
GEMINI_API_KEY=${GEMINI_API_KEY}
GOOGLE_MAPS_API_KEY=${GOOGLE_MAPS_API_KEY}
GOOGLE_PLACES_API_KEY=${GOOGLE_PLACES_API_KEY}
PLACES_MAX_SEARCH_PER_MONTH=${PLACES_MAX_SEARCH_PER_MONTH}
PLACES_MAX_DETAILS_PER_MONTH=${PLACES_MAX_DETAILS_PER_MONTH}
PLACES_MAX_PHOTOS_PER_MONTH=${PLACES_MAX_PHOTOS_PER_MONTH}
OPENAI_API_KEY=${OPENAI_API_KEY}
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
WHATSAPP_CLOUD_ENABLED=${WHATSAPP_CLOUD_ENABLED}
WHATSAPP_GRAPH_VERSION=${WHATSAPP_GRAPH_VERSION}
WHATSAPP_PHONE_NUMBER_ID=${WHATSAPP_PHONE_NUMBER_ID}
WHATSAPP_ACCESS_TOKEN=${WHATSAPP_ACCESS_TOKEN}
WHATSAPP_OTP_TEMPLATE_NAME=${WHATSAPP_OTP_TEMPLATE_NAME}
WHATSAPP_OTP_TEMPLATE_LANG=${WHATSAPP_OTP_TEMPLATE_LANG}
ABDM_ENV=${ABDM_ENV}
ABDM_GATEWAY_URL=${ABDM_GATEWAY_URL}
ABDM_ABHA_URL=${ABDM_ABHA_URL}
ABDM_CM_ID=${ABDM_CM_ID}
ABDM_CLIENT_ID=${ABDM_CLIENT_ID}
ABDM_CLIENT_SECRET=${ABDM_CLIENT_SECRET}
ABDM_CALLBACK_URL=${ABDM_CALLBACK_URL}
EOF
chmod 600 "$SECRETS_FILE"
info "Secrets saved to .deploy-secrets/lavkare.env (chmod 600)"
if [[ -z "$CASHFREE_APP_ID" || -z "$CASHFREE_SECRET_KEY" ]]; then
  echo "NOTE: Add CASHFREE_APP_ID and CASHFREE_SECRET_KEY to .deploy-secrets/lavkare.env before live checkout works."
fi
if [[ "${WHATSAPP_CLOUD_ENABLED}" == "true" && ( -z "$WHATSAPP_PHONE_NUMBER_ID" || -z "$WHATSAPP_ACCESS_TOKEN" ) ]]; then
  echo "NOTE: WHATSAPP_CLOUD_ENABLED=true but Phone Number ID / Access Token missing in lavkare.env."
fi
if [[ -z "$ABDM_CLIENT_ID" || -z "$ABDM_CLIENT_SECRET" ]]; then
  echo "NOTE: Add ABDM_CLIENT_ID and ABDM_CLIENT_SECRET to .deploy-secrets/lavkare.env for Sandbox gateway sessions."
fi

info "Setting gcloud project to ${PROJECT_ID}"
gcloud config set project "$PROJECT_ID" >/dev/null

info "Enabling required Google Cloud APIs (safe to re-run)"
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project "$PROJECT_ID"

# Export for deploy-cloudrun.sh
export PROJECT_ID REGION SERVICE
export JWT_SECRET SQL_PASS
export VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT
export CORS_ORIGINS
export FRONTEND_ORIGIN CASHFREE_APP_ID CASHFREE_SECRET_KEY CASHFREE_ENV CASHFREE_API_VERSION PLATFORM_FEE_PERCENT
export SUPPORT_WHATSAPP SUPPORT_EMAIL
export GEMINI_API_KEY GOOGLE_MAPS_API_KEY GOOGLE_PLACES_API_KEY OPENAI_API_KEY GOOGLE_CLIENT_ID
export PLACES_MAX_SEARCH_PER_MONTH PLACES_MAX_DETAILS_PER_MONTH PLACES_MAX_PHOTOS_PER_MONTH
export WHATSAPP_CLOUD_ENABLED WHATSAPP_GRAPH_VERSION WHATSAPP_PHONE_NUMBER_ID WHATSAPP_ACCESS_TOKEN
export WHATSAPP_OTP_TEMPLATE_NAME WHATSAPP_OTP_TEMPLATE_LANG
export ABDM_ENV ABDM_GATEWAY_URL ABDM_ABHA_URL ABDM_CM_ID ABDM_CLIENT_ID ABDM_CLIENT_SECRET ABDM_CALLBACK_URL

info "Deploying Cloud SQL + Cloud Run via deploy-cloudrun.sh"
chmod +x "$ROOT/deploy-cloudrun.sh"
"$ROOT/deploy-cloudrun.sh"

info "Custom domain ${DOMAIN} → ${SERVICE} (${REGION})"
MAP_OK=0
# Classic Cloud Run domain-mappings are unavailable in asia-south1; prefer global HTTPS LB.
# Drop stale regional domain-mappings from previous regions when present.
for OLD_REGION in asia-southeast1 asia-south2 asia-east1; do
  if [[ "$OLD_REGION" != "$REGION" ]] \
    && gcloud beta run domain-mappings describe --domain="$DOMAIN" --region="$OLD_REGION" --project="$PROJECT_ID" >/dev/null 2>&1; then
    echo "    Removing stale domain mapping for ${DOMAIN} in ${OLD_REGION}"
    gcloud beta run domain-mappings delete --domain="$DOMAIN" --region="$OLD_REGION" --project="$PROJECT_ID" --quiet \
      || echo "    WARNING: could not delete stale mapping in ${OLD_REGION}"
  fi
done
if gcloud beta run domain-mappings describe --domain="$DOMAIN" --region="$REGION" --project="$PROJECT_ID" >/dev/null 2>&1; then
  echo "Domain mapping already exists for ${DOMAIN} in ${REGION}."
  MAP_OK=1
elif gcloud compute addresses describe lavkare-api-ip --global --project="$PROJECT_ID" >/dev/null 2>&1; then
  LB_IP="$(gcloud compute addresses describe lavkare-api-ip --global --project="$PROJECT_ID" --format='value(address)')"
  echo "Using global HTTPS Load Balancer for ${DOMAIN} (domain-mappings unsupported in ${REGION})."
  echo "    LB IP: ${LB_IP}"
  MAP_OK=2
else
  if gcloud beta run domain-mappings create \
    --service="$SERVICE" \
    --domain="$DOMAIN" \
    --region="$REGION" \
    --project="$PROJECT_ID" 2>/dev/null; then
    MAP_OK=1
  else
    echo "NOTE: Cloud Run domain-mappings are not available in ${REGION}."
    echo "      Use the global HTTPS LB (lavkare-api-ip) or the Cloud Run URL above."
    echo "      Cloudflare DNS: A record api → LB IP, DNS-only (grey cloud) until cert is ACTIVE."
  fi
fi

echo ""
echo "============================================================"
echo "  LavKare deploy finished"
echo "============================================================"
RUN_URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT_ID" --format='value(status.url)' 2>/dev/null || true)"
echo "Cloud Run URL: ${RUN_URL:-unknown}"
echo "API custom domain: https://${DOMAIN}"
echo ""

if [[ "$MAP_OK" -eq 1 ]]; then
  echo "DNS — what to add at Cloudflare (or your DNS host):"
  echo ""
  RR="$(gcloud beta run domain-mappings describe --domain="$DOMAIN" --region="$REGION" --project="$PROJECT_ID" --format='yaml(status.resourceRecords)' 2>/dev/null || true)"
  if [[ -n "$RR" && "$RR" != "null" ]]; then
    echo "$RR"
  fi
  echo "In plain English:"
  echo "  1. Open Cloudflare DNS for lavkare.in"
  echo "  2. Point host \"api\" at the records above (usually CNAME → ghs.googlehosted.com)"
  echo "  3. Test: curl https://${DOMAIN}/api/health"
elif [[ "$MAP_OK" -eq 2 ]]; then
  LB_IP="$(gcloud compute addresses describe lavkare-api-ip --global --project="$PROJECT_ID" --format='value(address)' 2>/dev/null || true)"
  echo "DNS — Cloudflare for ${DOMAIN} (asia-south1 uses HTTPS Load Balancer):"
  echo "  1. Open Cloudflare → DNS → lavkare.in"
  echo "  2. Delete any old CNAME for \"api\" → ghs.googlehosted.com"
  echo "  3. Add an A record:"
  echo "       Name:  api"
  echo "       IPv4:  ${LB_IP:-<lavkare-api-ip>}"
  echo "       Proxy: DNS only (grey cloud) until Google-managed cert is ACTIVE"
  echo "  4. Test: curl https://${DOMAIN}/api/abdm/health  (Bearer required)"
else
  echo "DNS (fallback):"
  echo "  Prefer Cloud Run URL above, or create/use global LB IP lavkare-api-ip."
fi

echo ""
echo "Secrets file (keep private): ${SECRETS_FILE}"
echo "Coordinator login: coordinator@lavkare.in / demo123"
echo "Smoke:"
echo "  curl ${RUN_URL:-https://${DOMAIN}}/api/health"
echo "============================================================"

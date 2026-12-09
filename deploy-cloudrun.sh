#!/usr/bin/env bash
# Deploy LavKare API (backend/) to Google Cloud Run + Cloud SQL Postgres
# Prefer ./easy-deploy.sh which generates secrets and maps api.lavkare.in
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
# Cloud Run deploy region (Mumbai). Existing Cloud SQL may live in another region —
# we attach via connection name and do not recreate/move the DB.
REGION="${REGION:-asia-south1}"
SERVICE="${SERVICE:-lavkare-api}"
SQL_INSTANCE="${SQL_INSTANCE:-lavkare-pg}"
SQL_REGION="${SQL_REGION:-}"
SQL_DB="${SQL_DB:-lavkare}"
SQL_USER="${SQL_USER:-lavkare}"
SQL_PASS="${SQL_PASS:-}"
JWT_SECRET="${JWT_SECRET:-}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
VAPID_PUBLIC_KEY="${VAPID_PUBLIC_KEY:-}"
VAPID_PRIVATE_KEY="${VAPID_PRIVATE_KEY:-}"
VAPID_SUBJECT="${VAPID_SUBJECT:-mailto:jatinpratapsingh123@gmail.com}"
CORS_ORIGINS="${CORS_ORIGINS:-https://lavkare.in,https://www.lavkare.in}"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-https://lavkare.in}"
CASHFREE_APP_ID="${CASHFREE_APP_ID:-}"
CASHFREE_SECRET_KEY="${CASHFREE_SECRET_KEY:-}"
CASHFREE_ENV="${CASHFREE_ENV:-PRODUCTION}"
CASHFREE_API_VERSION="${CASHFREE_API_VERSION:-2023-08-01}"
PLATFORM_FEE_PERCENT="${PLATFORM_FEE_PERCENT:-15}"
SUPPORT_WHATSAPP="${SUPPORT_WHATSAPP:-919999999999}"
SUPPORT_EMAIL="${SUPPORT_EMAIL:-hello@lavkare.in}"
GOOGLE_MAPS_API_KEY="${GOOGLE_MAPS_API_KEY:-}"
GOOGLE_PLACES_API_KEY="${GOOGLE_PLACES_API_KEY:-}"
PLACES_MAX_SEARCH_PER_MONTH="${PLACES_MAX_SEARCH_PER_MONTH:-4500}"
PLACES_MAX_DETAILS_PER_MONTH="${PLACES_MAX_DETAILS_PER_MONTH:-900}"
PLACES_MAX_PHOTOS_PER_MONTH="${PLACES_MAX_PHOTOS_PER_MONTH:-900}"
OPENAI_API_KEY="${OPENAI_API_KEY:-}"
NMC_VERIFY_API_URL="${NMC_VERIFY_API_URL:-}"
NMC_VERIFY_API_KEY="${NMC_VERIFY_API_KEY:-}"
ABDM_ENV="${ABDM_ENV:-sandbox}"
ABDM_GATEWAY_URL="${ABDM_GATEWAY_URL:-https://dev.abdm.gov.in/api/hiecm}"
ABDM_ABHA_URL="${ABDM_ABHA_URL:-https://abhasbx.abdm.gov.in/abha/api/v3}"
ABDM_CM_ID="${ABDM_CM_ID:-sbx}"
ABDM_CLIENT_ID="${ABDM_CLIENT_ID:-}"
ABDM_CLIENT_SECRET="${ABDM_CLIENT_SECRET:-}"
ABDM_CALLBACK_URL="${ABDM_CALLBACK_URL:-https://lavkare.in/api/abdm}"
DIGILOCKER_CLIENT_ID="${DIGILOCKER_CLIENT_ID:-}"
WHATSAPP_CLOUD_ENABLED="${WHATSAPP_CLOUD_ENABLED:-false}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-${VITE_GOOGLE_CLIENT_ID:-}}"
WHATSAPP_GRAPH_VERSION="${WHATSAPP_GRAPH_VERSION:-v26.0}"
WHATSAPP_PHONE_NUMBER_ID="${WHATSAPP_PHONE_NUMBER_ID:-}"
WHATSAPP_ACCESS_TOKEN="${WHATSAPP_ACCESS_TOKEN:-}"
WHATSAPP_OTP_TEMPLATE_NAME="${WHATSAPP_OTP_TEMPLATE_NAME:-lavkare_otp_verification}"
WHATSAPP_OTP_TEMPLATE_LANG="${WHATSAPP_OTP_TEMPLATE_LANG:-en}"
IMAGE="gcr.io/${PROJECT_ID}/${SERVICE}:latest"

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"

if [[ -z "$PROJECT_ID" || "$PROJECT_ID" == "(unset)" ]]; then
  echo "Set PROJECT_ID or run: ./easy-deploy.sh"
  exit 1
fi
if [[ -z "$SQL_PASS" || -z "$JWT_SECRET" ]]; then
  echo "Export SQL_PASS and JWT_SECRET (or run ./easy-deploy.sh)."
  exit 1
fi

echo "==> Enable APIs"
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project "$PROJECT_ID"

echo "==> Ensure Cloud SQL instance ($SQL_INSTANCE) — Cloud Run region: $REGION"
if ! gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" >/dev/null 2>&1; then
  SQL_CREATE_REGION="${SQL_REGION:-$REGION}"
  echo "    Creating new Cloud SQL in ${SQL_CREATE_REGION}"
  gcloud sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_15 \
    --tier=db-f1-micro \
    --region="$SQL_CREATE_REGION" \
    --storage-size=10GB \
    --storage-auto-increase \
    --project "$PROJECT_ID"
else
  EXISTING_REGION="$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" --format='value(region)')"
  echo "    Reusing existing Cloud SQL in ${EXISTING_REGION} (not moved; attached cross-region if needed)"
fi

echo "==> Ensure database + user"
gcloud sql databases create "$SQL_DB" --instance="$SQL_INSTANCE" --project="$PROJECT_ID" 2>/dev/null || true
gcloud sql users create "$SQL_USER" --instance="$SQL_INSTANCE" --password="$SQL_PASS" --project "$PROJECT_ID" 2>/dev/null || \
  gcloud sql users set-password "$SQL_USER" --instance="$SQL_INSTANCE" --password="$SQL_PASS" --project "$PROJECT_ID"

CONNECTION_NAME="$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" --format='value(connectionName)')"
echo "    Cloud SQL connection: ${CONNECTION_NAME}"
echo "    Deploying Cloud Run service ${SERVICE} → ${REGION}"
# URL-encode password special chars for DATABASE_URL
SQL_PASS_ENC="$(SQL_PASS="$SQL_PASS" python3 -c 'import os,urllib.parse; print(urllib.parse.quote(os.environ["SQL_PASS"], safe=""))')"
DATABASE_URL="postgres://${SQL_USER}:${SQL_PASS_ENC}@/${SQL_DB}?host=/cloudsql/${CONNECTION_NAME}"

echo "==> Build & push image"
gcloud builds submit --tag "$IMAGE" --project "$PROJECT_ID"

echo "==> Deploy Cloud Run"
# Cloud Run --set-env-vars cannot contain commas inside values easily; use ^|^ delimiter
DEPLOY_ENV="^|^JWT_SECRET=${JWT_SECRET}|CORS_ORIGINS=${CORS_ORIGINS}|PGSSL=false|DATABASE_URL=${DATABASE_URL}|NODE_ENV=production|VAPID_SUBJECT=${VAPID_SUBJECT}|POLICY_VERSION=2026-04-01|FRONTEND_ORIGIN=${FRONTEND_ORIGIN}|CASHFREE_ENV=${CASHFREE_ENV}|CASHFREE_API_VERSION=${CASHFREE_API_VERSION}|PLATFORM_FEE_PERCENT=${PLATFORM_FEE_PERCENT}|SUPPORT_WHATSAPP=${SUPPORT_WHATSAPP}|SUPPORT_EMAIL=${SUPPORT_EMAIL}"
if [[ -n "$GEMINI_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|GEMINI_API_KEY=${GEMINI_API_KEY}"
fi
if [[ -n "$VAPID_PUBLIC_KEY" && -n "$VAPID_PRIVATE_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY}|VAPID_PRIVATE_KEY=${VAPID_PRIVATE_KEY}"
fi
if [[ -n "$CASHFREE_APP_ID" && -n "$CASHFREE_SECRET_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|CASHFREE_APP_ID=${CASHFREE_APP_ID}|CASHFREE_SECRET_KEY=${CASHFREE_SECRET_KEY}"
else
  echo "WARNING: CASHFREE_APP_ID / CASHFREE_SECRET_KEY not set — create-order will return 503 until configured."
fi
if [[ -n "$GOOGLE_MAPS_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|GOOGLE_MAPS_API_KEY=${GOOGLE_MAPS_API_KEY}"
fi
if [[ -n "$GOOGLE_PLACES_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|GOOGLE_PLACES_API_KEY=${GOOGLE_PLACES_API_KEY}|PLACES_MAX_SEARCH_PER_MONTH=${PLACES_MAX_SEARCH_PER_MONTH}|PLACES_MAX_DETAILS_PER_MONTH=${PLACES_MAX_DETAILS_PER_MONTH}|PLACES_MAX_PHOTOS_PER_MONTH=${PLACES_MAX_PHOTOS_PER_MONTH}"
else
  echo "NOTE: GOOGLE_PLACES_API_KEY not set — clinic Google auto-fill will stay hidden."
fi
if [[ -n "$OPENAI_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|OPENAI_API_KEY=${OPENAI_API_KEY}"
fi
if [[ -n "$NMC_VERIFY_API_URL" && -n "$NMC_VERIFY_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|NMC_VERIFY_API_URL=${NMC_VERIFY_API_URL}|NMC_VERIFY_API_KEY=${NMC_VERIFY_API_KEY}"
fi
DEPLOY_ENV="${DEPLOY_ENV}|ABDM_ENV=${ABDM_ENV}|ABDM_GATEWAY_URL=${ABDM_GATEWAY_URL}|ABDM_ABHA_URL=${ABDM_ABHA_URL}|ABDM_CM_ID=${ABDM_CM_ID}|ABDM_CALLBACK_URL=${ABDM_CALLBACK_URL}"
if [[ -n "$ABDM_CLIENT_ID" && -n "$ABDM_CLIENT_SECRET" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|ABDM_CLIENT_ID=${ABDM_CLIENT_ID}|ABDM_CLIENT_SECRET=${ABDM_CLIENT_SECRET}"
else
  echo "WARNING: ABDM_CLIENT_ID / ABDM_CLIENT_SECRET not set — ABDM Sandbox session endpoints will return 503."
fi
if [[ -n "$DIGILOCKER_CLIENT_ID" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|DIGILOCKER_CLIENT_ID=${DIGILOCKER_CLIENT_ID}"
fi
# WhatsApp Cloud OTP — default OFF; never call Meta when disabled
DEPLOY_ENV="${DEPLOY_ENV}|WHATSAPP_CLOUD_ENABLED=${WHATSAPP_CLOUD_ENABLED}|WHATSAPP_GRAPH_VERSION=${WHATSAPP_GRAPH_VERSION}|WHATSAPP_OTP_TEMPLATE_NAME=${WHATSAPP_OTP_TEMPLATE_NAME}|WHATSAPP_OTP_TEMPLATE_LANG=${WHATSAPP_OTP_TEMPLATE_LANG}"
if [[ "${WHATSAPP_CLOUD_ENABLED}" == "true" && -n "$WHATSAPP_PHONE_NUMBER_ID" && -n "$WHATSAPP_ACCESS_TOKEN" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|WHATSAPP_PHONE_NUMBER_ID=${WHATSAPP_PHONE_NUMBER_ID}|WHATSAPP_ACCESS_TOKEN=${WHATSAPP_ACCESS_TOKEN}"
elif [[ "${WHATSAPP_CLOUD_ENABLED}" == "true" ]]; then
  echo "WARNING: WHATSAPP_CLOUD_ENABLED=true but PHONE_NUMBER_ID / ACCESS_TOKEN missing — OTP will stay off until set."
else
  echo "NOTE: WhatsApp Cloud OTP disabled (WHATSAPP_CLOUD_ENABLED=${WHATSAPP_CLOUD_ENABLED})."
fi
if [[ -n "$GOOGLE_CLIENT_ID" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV}|GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}"
else
  echo "NOTE: GOOGLE_CLIENT_ID not set — Google Sign-In button will stay hidden until configured."
fi

gcloud run deploy "$SERVICE" \
  --image "$IMAGE" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 5 \
  --set-cloudsql-instances "$CONNECTION_NAME" \
  --set-env-vars "$DEPLOY_ENV" \
  --project "$PROJECT_ID"

URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --project "$PROJECT_ID" --format='value(status.url)')"
echo ""
echo "Cloud Run URL: $URL"
echo "Smoke: curl $URL/healthz"

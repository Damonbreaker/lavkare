#!/usr/bin/env bash
# Deploy LavKare API (backend/) to Google Cloud Run + Cloud SQL Postgres
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-south1}"
SERVICE="${SERVICE:-lavkare-api}"
SQL_INSTANCE="${SQL_INSTANCE:-lavkare-pg}"
SQL_DB="${SQL_DB:-lavkare}"
SQL_USER="${SQL_USER:-lavkare}"
SQL_PASS="${SQL_PASS:-}"
JWT_SECRET="${JWT_SECRET:-}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
CORS_ORIGINS="${CORS_ORIGINS:-https://lavkare.in,https://www.lavkare.in}"
IMAGE="gcr.io/${PROJECT_ID}/${SERVICE}:latest"

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"

if [[ -z "$PROJECT_ID" || "$PROJECT_ID" == "(unset)" ]]; then
  echo "Set PROJECT_ID or run: gcloud config set project YOUR_PROJECT"
  exit 1
fi
if [[ -z "$SQL_PASS" || -z "$JWT_SECRET" ]]; then
  echo "Export SQL_PASS and JWT_SECRET before deploying."
  exit 1
fi

echo "==> Enable APIs"
gcloud services enable run.googleapis.com sqladmin.googleapis.com cloudbuild.googleapis.com --project "$PROJECT_ID"

echo "==> Ensure Cloud SQL instance ($SQL_INSTANCE)"
if ! gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud sql instances create "$SQL_INSTANCE" \
    --database-version=POSTGRES_15 \
    --tier=db-f1-micro \
    --region="$REGION" \
    --storage-size=10GB \
    --storage-auto-increase \
    --project "$PROJECT_ID"
fi

echo "==> Ensure database + user"
gcloud sql databases create "$SQL_DB" --instance="$SQL_INSTANCE" --project "$PROJECT_ID" 2>/dev/null || true
gcloud sql users create "$SQL_USER" --instance="$SQL_INSTANCE" --password="$SQL_PASS" --project "$PROJECT_ID" 2>/dev/null || \
  gcloud sql users set-password "$SQL_USER" --instance="$SQL_INSTANCE" --password="$SQL_PASS" --project "$PROJECT_ID"

CONNECTION_NAME="$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" --format='value(connectionName)')"
DATABASE_URL="postgres://${SQL_USER}:${SQL_PASS}@/${SQL_DB}?host=/cloudsql/${CONNECTION_NAME}"

echo "==> Build & push image"
gcloud builds submit --tag "$IMAGE" --project "$PROJECT_ID"

echo "==> Deploy Cloud Run"
DEPLOY_ENV="JWT_SECRET=${JWT_SECRET},CORS_ORIGINS=${CORS_ORIGINS},PGSSL=false,DATABASE_URL=${DATABASE_URL},NODE_ENV=production"
if [[ -n "$GEMINI_API_KEY" ]]; then
  DEPLOY_ENV="${DEPLOY_ENV},GEMINI_API_KEY=${GEMINI_API_KEY}"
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
echo "Map custom domain:"
echo "  gcloud run domain-mappings create --service=$SERVICE --domain=api.lavkare.in --region=$REGION --project=$PROJECT_ID"
echo "Smoke: curl $URL/healthz && curl -X POST $URL/api/auth/login -H 'Content-Type: application/json' -d '{\"email\":\"doctor@lavkare.in\",\"password\":\"demo123\"}'"

# LavKare ship-today runbook (Cloudflare Pages + Cloud Run + Cloud SQL)

## Architecture

```
Browser → lavkare.in (Cloudflare Pages / frontend)
       → api.lavkare.in (Cloud Run / backend) → Cloud SQL Postgres
```

---

## A) Push to GitHub

```bash
cd /path/to/LavKare
git init
git add .
git commit -m "LavKare: Cloudflare Pages frontend + Cloud Run API"
gh repo create Damonbreaker/lavkare --public --source=. --remote=origin --push
```

---

## B) Cloudflare Pages

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
2. Select `Damonbreaker/lavkare`
3. Settings:
   - **Root directory:** `frontend`
   - **Build command:** *(empty)*
   - **Build output directory:** `/` (or leave blank / `.`)
   - **Deploy command:** none
4. Custom domains: add `lavkare.in` and `www.lavkare.in`
5. Point DNS (if registrar ≠ Cloudflare): CNAME `www` → `<project>.pages.dev`, apex via Cloudflare proxy

---

## C) Cloud SQL + Cloud Run

```bash
export PROJECT_ID=YOUR_GCP_PROJECT
export REGION=asia-south1
export SQL_PASS='STRONG_DB_PASSWORD'
export JWT_SECRET='LONG_RANDOM_JWT_SECRET'
export GEMINI_API_KEY='optional'
export CORS_ORIGINS='https://lavkare.in,https://www.lavkare.in'

gcloud config set project "$PROJECT_ID"
chmod +x deploy-cloudrun.sh
./deploy-cloudrun.sh
```

Map API domain:

```bash
gcloud run domain-mappings create \
  --service=lavkare-api \
  --domain=api.lavkare.in \
  --region=asia-south1
```

Add the printed DNS records for `api` at your DNS provider (Cloudflare DNS recommended).

Smoke:

```bash
curl https://api.lavkare.in/healthz
curl -X POST https://api.lavkare.in/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"doctor@lavkare.in","password":"demo123"}'
```

---

## D) One-liner Cloud Run (after image exists)

```bash
cd backend
gcloud run deploy lavkare-api \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-cloudsql-instances PROJECT:asia-south1:lavkare-pg \
  --set-env-vars "JWT_SECRET=...,CORS_ORIGINS=https://lavkare.in,https://www.lavkare.in,DATABASE_URL=postgres://lavkare:PASS@/lavkare?host=/cloudsql/PROJECT:asia-south1:lavkare-pg,NODE_ENV=production"
```

---

## E) Marketing checklist

1. `https://lavkare.in/login/` loads from Cloudflare
2. `https://api.lavkare.in/healthz` → `store: "postgres"`
3. Doctor + coordinator logins sync appointments across devices
4. No Netlify references in production traffic

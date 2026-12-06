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

## C) Cloud SQL + Cloud Run (foolproof)

Pinned defaults: project `project-bfaf8ce5-6f14-4021-866`, Cloud Run region `asia-south1` (Mumbai — required for ABDM India geo-fencing). Existing Cloud SQL may remain in another region and is attached via `--set-cloudsql-instances`.

`api.lavkare.in` uses a **global HTTPS Load Balancer** (serverless NEG → Cloud Run) because Cloud Run domain-mappings are not available in `asia-south1`. Cloudflare DNS should be an **A record** to the LB IP (`lavkare-api-ip`), DNS-only, until the Google-managed cert is ACTIVE.

```bash
chmod +x easy-deploy.sh deploy-cloudrun.sh
./easy-deploy.sh
```

What it does for you:
1. Enables Run, SQL Admin, Cloud Build, Artifact Registry, Secret Manager APIs
2. Generates `JWT_SECRET`, `SQL_PASS`, VAPID keys into `.deploy-secrets/lavkare.env` (gitignored)
3. Creates Cloud SQL Postgres + deploys `lavkare-api` to Cloud Run
4. Creates domain mapping for `api.lavkare.in` and prints DNS steps in plain English

Optional: `export GEMINI_API_KEY=...` before running for clinical AI.

Smoke:

```bash
curl https://api.lavkare.in/healthz
curl -X POST https://api.lavkare.in/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"doctor@lavkare.in","password":"demo123"}'
```

---

## D) Manual / advanced

Prefer `./easy-deploy.sh`. To re-deploy only the API after secrets exist:

```bash
set -a; source .deploy-secrets/lavkare.env; set +a
./deploy-cloudrun.sh
```

---

## E) Marketing checklist

1. `https://lavkare.in/login/` loads from Cloudflare
2. `https://api.lavkare.in/healthz` → `store: "postgres"`
3. Doctor + coordinator logins sync appointments across devices
4. No Netlify references in production traffic

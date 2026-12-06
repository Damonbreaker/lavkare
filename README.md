# LavKare

Unified patient / doctor / coordinator OPD platform on Cloudflare Pages + Cloud Run + Cloud SQL.

| Layer | Host | Path |
|---|---|---|
| Frontend PWA | **Cloudflare Pages** | `frontend/` → `https://lavkare.in` |
| API | **Google Cloud Run** | `backend/` → `https://api.lavkare.in` |
| DB | **Cloud SQL Postgres** | via `DATABASE_URL` |

**Live API workflows:** doctor NMC fields + verification gate, UPI intent (`upi://pay?...`) + UTR verification (3 doctor decisions), consent timestamps, check-in (T−15), Meet release gate, self/linked coordinator, clinical AI (`triage` / `soap` / `rx_safety`).

## Demo logins

| Email | Password | Role | Username |
|---|---|---|---|
| `doctor@lavkare.in` | `demo123` | doctor | `dr.ananya` |
| `coordinator@lavkare.in` | `demo123` | coordinator | `riya.co` |
| `patient@lavkare.in` | `demo123` | patient | `priya.patient` |

## Deploy to Google Cloud (recommended)

```bash
# One command for project project-bfaf8ce5-6f14-4021-866 / asia-south1 (Mumbai)
./easy-deploy.sh
```

This enables APIs, generates JWT/SQL/VAPID secrets into `.deploy-secrets/` (gitignored), deploys Cloud SQL + Cloud Run in **asia-south1** (for ABDM India access), and maps `api.lavkare.in` with plain-English DNS instructions.

## Local development

```bash
# API (memory store if DATABASE_URL unset)
cd backend && npm install && JWT_SECRET=dev-local-secret node src/index.js

# Frontend
cd frontend && python3 -m http.server 8765
# open http://127.0.0.1:8765/login/
```

Production requires a non-default `JWT_SECRET` and `DATABASE_URL`. For Web Push also set `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (see `DEPLOY.md`). Legal pages: `/privacy.html`, `/terms.html`, `/disclaimer.html`, `/refund.html`, `/contact.html` (Udyam UDYAM-UP-29-0271619).

Optional: `window.API_BASE_URL = 'http://127.0.0.1:8080'`

## Cloudflare Pages settings

- **Root directory:** `frontend`
- **Build command:** *(leave empty)* — static site
- **Build output directory:** `/` (or leave default for static)
- **Framework preset:** None

## DNS

- `lavkare.in` / `www` → Cloudflare Pages
- `api.lavkare.in` → global HTTPS Load Balancer → Cloud Run **asia-south1** (Cloudflare **A** record to LB IP; DNS-only until cert is ACTIVE)

## Deploy API

See `DEPLOY.md` and `./deploy-cloudrun.sh`.

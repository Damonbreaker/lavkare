# LavKare

Hybrid clinical OPD platform:

| Layer | Host | Path |
|---|---|---|
| Frontend PWA | **Cloudflare Pages** | `frontend/` → `https://lavkare.in` |
| API | **Google Cloud Run** | `backend/` → `https://api.lavkare.in` |
| DB | **Cloud SQL Postgres** | via `DATABASE_URL` |

Netlify has been removed.

## Demo logins

| Email | Password | Role |
|---|---|---|
| `doctor@lavkare.in` | `demo123` | doctor |
| `coordinator@lavkare.in` | `demo123` | coordinator |
| `patient@lavkare.in` | `demo123` | patient |

## Local development

```bash
# API (memory store if DATABASE_URL unset)
cd backend && npm install && JWT_SECRET=dev node src/index.js

# Frontend
cd frontend && python3 -m http.server 8765
# open http://127.0.0.1:8765/login/
```

Optional: `window.API_BASE_URL = 'http://127.0.0.1:8080'`

## Cloudflare Pages settings

- **Root directory:** `frontend`
- **Build command:** *(leave empty)* — static site
- **Build output directory:** `/` (or leave default for static)
- **Framework preset:** None

## DNS

- `lavkare.in` / `www` → Cloudflare Pages
- `api.lavkare.in` → Cloud Run domain mapping (CNAME/A records from `gcloud run domain-mappings`)

## Deploy API

See `DEPLOY.md` and `./deploy-cloudrun.sh`.

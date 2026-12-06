# lavkare-api-proxy

Free Cloudflare Worker that reverse-proxies `https://api.lavkare.in/*` →
`https://lavkare-api-lmni3crp5a-el.a.run.app/*` (Mumbai Cloud Run).

## Deploy

```bash
cd api-proxy
npx wrangler deploy
```

## DNS (required for custom hostname)

Worker route `api.lavkare.in/*` is attached to zone `lavkare.in`.

1. Cloudflare Dashboard → **DNS** → `lavkare.in`
2. Find the `api` record (CNAME → `ghs.googlehosted.com` or A → LB IP)
3. Either:
   - Set **Proxy status = Proxied (orange cloud)**, **or**
   - Delete the record, then redeploy with Custom Domain:
     ```toml
     [[routes]]
     pattern = "api.lavkare.in"
     custom_domain = true
     ```
4. Wait ~1 minute, then:
   ```bash
   curl -sS https://api.lavkare.in/api/health
   ```

Do **not** point `api` at the paid GCP Load Balancer once the Worker is live.

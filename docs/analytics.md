# Analytics (`stats.daiylabs.com`)

Self-hosted, cookie-free [Umami](https://umami.is) analytics for
`daiylabs.com`. This document is the operational reference for the
`stats.daiylabs.com` service; it is not published by Calepin.

## Quick facts

| Item | Value |
|---|---|
| Public URL | <https://stats.daiylabs.com> |
| Host | `site-hel1-1`, `5.222.11.226` (Ubuntu 26.04.1 LTS) |
| Web server | nginx 1.28.3 (reverse proxy to `127.0.0.1:3000`) |
| TLS | Let's Encrypt, auto-renew via `certbot.timer` |
| App | Umami `3.5.0` (`ghcr.io/umami-software/umami:3.5.0`) |
| Database | PostgreSQL 15 (`postgres:15-alpine`), named volume |
| Website ID | `134e3372-ca96-4646-9c57-5ad901c684b1` |
| Compose project | `/opt/umami` (`compose.yml`, `.env` mode `600`) |
| Backup | `/opt/umami/backup.sh`, cron `17 3 * * *`, 14-day retention |

## Architecture

```text
Internet
   │  https://stats.daiylabs.com
   ▼
DNS (GoDaddy): stats.daiylabs.com A 5.222.11.226
   │
   ▼
site-hel1-1 (5.222.11.226)
   │  nginx :443 (Let's Encrypt; :80 redirects)  → proxy 127.0.0.1:3000
   ▼
Docker Compose (/opt/umami)
   ├── umami:3.5.0        (ports 127.0.0.1:3000 only)
   └── postgres:15-alpine (unpublished, Compose network only)
        └── volume umami_umami-db-data
```

The tracker script lives at `https://stats.daiylabs.com/script.js` and events
are accepted at `https://stats.daiylabs.com/api/send` (CORS `*`).

## DNS

The domain uses GoDaddy nameservers. Only the `stats` subdomain points at this
host; apex and `www` still point at GitHub Pages.

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `stats` | `5.222.11.226` | 600 |

Verify:

```bash
dig +short stats.daiylabs.com A
dig @ns03.domaincontrol.com stats.daiylabs.com A +noall +answer
```

## Site wiring

The tracker is injected by the site theme, controlled from `calepin.toml`:

```toml
[store]
umami_script_url = "https://stats.daiylabs.com/script.js"
umami_website_id = "134e3372-ca96-4646-9c57-5ad901c684b1"
```

`themes/aucejo/partials/analytics.html` renders the tag when the ID is set, and
`themes/aucejo/partials/site-head.html` includes it inside `<head>`:

```html
<script defer src="https://stats.daiylabs.com/script.js"
        data-website-id="134e3372-ca96-4646-9c57-5ad901c684b1"
        data-domains="daiylabs.com"></script>
```

To disable analytics, clear `umami_website_id` and rebuild.

## Credentials

The initial `admin` / `umami` account was replaced with a generated password
stored root-only at `/root/umami-admin-password.txt`. Change it after the first
login and delete that file. Two-factor authentication is available in
Umami; the encryption key was generated at install time
(`TWO_FACTOR_ENCRYPTION_KEY` in `/opt/umami/.env`).

## Operations

```bash
cd /opt/umami

# Status
docker compose ps
docker stats --no-stream

# Logs
docker compose logs --no-color --tail=100 umami
docker compose logs --no-color --tail=100 db

# Restart / stop
docker compose restart
docker compose down          # stop (data survives in the named volume)

# Update Umami (edit the image tag in compose.yml first)
docker compose pull && docker compose up -d

# Web server / TLS
systemctl status nginx
nginx -t && systemctl reload nginx
certbot renew --dry-run
systemctl list-timers certbot.timer

# Backups
/opt/umami/backup.sh
ls -lh /opt/umami/backups
```

### Restore a backup

```bash
cd /opt/umami
gunzip -c backups/umami-YYYY-MM-DD_HHMMSS.sql.gz \
  | docker compose exec -T db psql -U umami -d umami
docker compose restart umami
```

### Smoke test

```bash
curl -fsS https://stats.daiylabs.com/api/heartbeat           # {"ok":true}
curl -fsSI https://stats.daiylabs.com/script.js | head -1    # HTTP/... 200
```

Then load <https://daiylabs.com> and confirm the page view appears in the
dashboard's realtime view.

## Resources

Umami idles around 150–200 MB and Postgres around 30 MB on this host. Because
the server has 927 MB RAM, a 2 GB swapfile is configured as insurance
(`/etc/fstab`). Keep an eye on `docker stats` after traffic grows; the data
lives in PostgreSQL and grows with events.

## Security

- Only `stats.daiylabs.com:443` is public. The app port binds to loopback and
  Postgres is unpublished.
- Umami is cookie-free and does not collect personal data, so no consent banner
  is required.
- UFW is not enabled on this host; only ports 22, 80, and 443 are exposed.

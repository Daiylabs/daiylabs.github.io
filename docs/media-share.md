# Media share (`media.daiylabs.com`)

Public, read-only static file sharing backed by a Hetzner Storage Box.
This document is the operational reference for the `media.daiylabs.com`
service; it is not published by Calepin (only `assets/**` is copied into the
site build). A copy of this runbook is kept at `/root/media-share.md` on
`site-hel1-1`.

## Quick facts

| Item | Value |
|---|---|
| Public URL | <https://media.daiylabs.com> |
| Host | `site-hel1-1`, `5.222.11.226` (Ubuntu 26.04.1 LTS) |
| Web server | nginx 1.28.3 |
| Storage | Hetzner Storage Box `u734157.your-storagebox.de` (1 TB) |
| Storage protocol | SSHFS over port 23 |
| Mount point | `/data` |
| Web root | `/data/media` |
| Mount unit | `/etc/systemd/system/data.mount` (enabled) |
| nginx site | `/etc/nginx/sites-available/media.daiylabs.com` |
| TLS | Let's Encrypt, auto-renew via `certbot.timer` |
| Access model | Public read-only over HTTP; uploads are out-of-band |

## Architecture

```text
Internet
   │  https://media.daiylabs.com
   ▼
DNS (GoDaddy): media.daiylabs.com A 5.222.11.226
   │
   ▼
site-hel1-1 (5.222.11.226)
   │  nginx :443  (Let's Encrypt; :80 redirects to :443)
   │  root /data/media
   ▼
/data  ← SSHFS (port 23)
   │
   ▼
u734157.your-storagebox.de:/home
   └── media/          ← only this directory is published
   └── .ssh/           ← outside the web root
```

The Storage Box home is mounted at `/data`, but nginx serves only
`/data/media`. Account metadata such as `.ssh` is therefore outside the web
root, not merely blocked by a rule.

## DNS

The domain uses GoDaddy nameservers (`ns03`/`ns04.domaincontrol.com`). The
apex and `www` still point at GitHub Pages; only the `media` subdomain points
at this host.

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `media` | `5.222.11.226` | 600 |

Verify:

```bash
dig +short media.daiylabs.com A
dig @ns03.domaincontrol.com media.daiylabs.com A +noall +answer
```

## Storage Box

- Host: `u734157.your-storagebox.de`
- Account: `u734157`
- Quota: 1 TB
- SSH/SFTP/rsync port: `23`
- SFTP home: `/home`
- Published directory: `/home/media` (mounted as `/data/media`)
- Dedicated host key: `/root/.ssh/storagebox_ed25519`
  - Fingerprint: `SHA256:jn9P9aXrhLN0WkCl34n1SxL+x2rOOhVYywjJaBRa2jA`
  - The public key is registered in Hetzner Robot → Storage Box → SSH keys.
  - The private key never leaves the host and must never be committed.

The old box `u734107` is no longer used by this service.

## Mount

`data.mount` mounts the Storage Box home at `/data` at boot, after the
network is online. SSHFS reconnects and keeps the session alive.

`/etc/systemd/system/data.mount`:

```ini
[Unit]
Description=Hetzner Storage Box (u734157) at /data
After=network-online.target
Wants=network-online.target

[Mount]
What=u734157@u734157.your-storagebox.de:/home
Where=/data
Type=fuse.sshfs
Options=IdentityFile=/root/.ssh/storagebox_ed25519,Port=23,allow_other,uid=0,gid=0,umask=022,idmap=user,reconnect,ServerAliveInterval=15,ServerAliveCountMax=3,ConnectTimeout=15,StrictHostKeyChecking=accept-new,_netdev
TimeoutSec=30

[Install]
WantedBy=multi-user.target
```

Important details:

- `What=...:/home`, not `:/`. The Storage Box server root is not the user
  home and is not readable; the home is `/home`.
- `allow_other` lets nginx (`www-data`) traverse the FUSE mount.
  `/etc/fuse.conf` contains `user_allow_other`.
- `umask=022` makes files written through `/data` readable by the web server.
- `_netdev`, `reconnect`, and the keepalive options make the mount survive
  transient network failures.

Check the mount:

```bash
systemctl status data.mount
findmnt /data
df -h /data
```

## Web server

nginx serves `https://media.daiylabs.com/` from `/data/media` with directory
listing enabled. HTTP is redirected to HTTPS. Dotfile paths return `403`;
path traversal attempts return `400`. nginx only handles `GET`/`HEAD`; it
does not accept uploads.

`/etc/nginx/sites-available/media.daiylabs.com` (symlinked from
`sites-enabled`):

```nginx
server {
    server_name media.daiylabs.com;

    root /data/media;
    charset utf-8;

    # Never serve dotfiles (except ACME challenges)
    location ~ /\.(?!well-known) {
        deny all;
    }

    location / {
        autoindex on;
        autoindex_exact_size off;
        autoindex_localtime on;
        try_files $uri $uri/ =404;
    }

    # Static hosting: large media files are expected
    client_max_body_size 0;
    send_timeout 300s;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    listen [::]:443 ssl ipv6only=on; # managed by Certbot
    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/media.daiylabs.com/fullchain.pem; # managed by Certbot
    ssl_certificate_key /etc/letsencrypt/live/media.daiylabs.com/privkey.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot
}

server {
    if ($host = media.daiylabs.com) {
        return 301 https://$host$request_uri;
    } # managed by Certbot

    listen 80;
    listen [::]:80;
    server_name media.daiylabs.com;
    return 404; # managed by Certbot
}
```

The TLS lines are managed by Certbot; do not edit them by hand.

## TLS

- Certificate: `/etc/letsencrypt/live/media.daiylabs.com/fullchain.pem`
- Private key: `/etc/letsencrypt/live/media.daiylabs.com/privkey.pem`
- Issuer: Let's Encrypt
- Renewal: `certbot.timer` (systemd), runs twice daily
- Current certificate expires: **2027-02-28**

Verify renewal without consuming a rate limit:

```bash
certbot renew --dry-run
systemctl list-timers certbot.timer
```

## Uploading files

Uploads are out-of-band: write to the Storage Box, and nginx serves the file
immediately. There is no build or deploy step.

### Via the host (recommended)

Uses the existing root SSH access to `site-hel1-1` and writes through the
mount:

```bash
rsync -rtv --no-owner --no-group \
  --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
  ./local-dir/ root@5.222.11.226:/data/media/
```

Why these flags:

- `--no-owner --no-group` — the Storage Box rejects `chown` to root. Plain
  `rsync -a` exits with status 23 after logging `chown ... failed:
  Permission denied`, even though the files transfer.
- `--chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r` — directories `755`, files `644`, so
  nginx can read everything.

Files written through the mount may appear as `755` because of the sshfs
`umask=022`; that is harmless for static serving.

### Directly to the Storage Box

Add your personal public key under **Robot → Storage Box → SSH keys**, then
use port 23:

```bash
sftp -P 23 u734157@u734157.your-storagebox.de
```

```bash
rsync -av -e 'ssh -p 23' \
  ./local-dir/ u734157@u734157.your-storagebox.de:/home/media/
```

Uploads to `/home/media` correspond to `/data/media` on the host.

### URL mapping

A file at `/data/media/album/photo.jpg` is served at:

```text
https://media.daiylabs.com/album/photo.jpg
```

## Operations

```bash
# Mount
systemctl status data.mount
systemctl restart data.mount
findmnt /data
df -h /data

# Web server
systemctl status nginx
nginx -t && systemctl reload nginx

# TLS
certbot renew --dry-run
systemctl list-timers certbot.timer

# End-to-end checks
curl -I http://media.daiylabs.com/    # 301 → https
curl -I https://media.daiylabs.com/   # 200
curl -sS https://media.daiylabs.com/  # directory listing
```

Logs:

```bash
journalctl -u data.mount -n 100 --no-pager
journalctl -u nginx -n 100 --no-pager
tail -f /var/log/nginx/access.log
tail -f /var/log/nginx/error.log
```

At boot, systemd mounts `data.mount` after `network-online.target`, and nginx
starts independently. If the mount is unavailable, nginx serves nothing
(`404`) under `/data/media` until the mount recovers.

## Security

- The share is **public**; anyone with the URL can browse and download.
  There is no HTTP authentication.
- nginx is read-only for clients: it serves `GET`/`HEAD`, not `PUT`/`DELETE`.
- The web root is `/data/media`; `.ssh` and the rest of the Storage Box home
  are outside it. Dotfile requests are also denied with `403`.
- The Storage Box private key is readable only by root (`0600`).
- Root SSH on the host is `prohibit-password` (key-only for root). Global
  `PasswordAuthentication` is still `yes`, and UFW is currently inactive;
  only ports `22`, `80`, and `443` are listening.

If the share must become private, add HTTP Basic Auth in the nginx server
block and reload nginx. This is not configured.

## Troubleshooting

### `data.mount` is not active

```bash
systemctl status data.mount
journalctl -u data.mount -n 100 --no-pager
ssh -p 23 -i /root/.ssh/storagebox_ed25519 \
  u734157@u734157.your-storagebox.de 'ls'
```

Common causes:

- The public key was removed from Robot.
- The Storage Box is unreachable on port 23.
- The host key changed and `StrictHostKeyChecking=accept-new` needs a refresh
  (`ssh-keygen -R '[u734157.your-storagebox.de]:23'`).

Remount:

```bash
systemctl restart data.mount
```

### `403` or `404` for an uploaded file

- Confirm the file is under `/data/media`, not `/data`.
- Confirm it is readable by `www-data`:

  ```bash
  ls -la /data/media
  runuser -u www-data -- cat /data/media/<file>
  ```

- Check `/var/log/nginx/error.log`.

### `rsync` exits with status 23

Use `--no-owner --no-group`; see the upload section.

### Direct SFTP says `Permission denied (publickey)`

The host key is registered, but your personal key may not be. Add it under
Robot → Storage Box → SSH keys, and connect on port `23`, not `22`.

### Certificate renewal fails

- Confirm `media.daiylabs.com` still resolves to `5.222.11.226`.
- Confirm port 80 is reachable from the internet.
- Run `nginx -t` and `certbot renew --dry-run`.

## Rebuild from scratch

Install packages:

```bash
apt-get update
apt-get install -y nginx certbot python3-certbot-nginx sshfs fuse3
echo 'user_allow_other' >> /etc/fuse.conf
```

Generate the dedicated key and register its public half in Robot:

```bash
ssh-keygen -t ed25519 -N '' \
  -C 'media.daiylabs.com@site-hel1-1' \
  -f /root/.ssh/storagebox_ed25519
cat /root/.ssh/storagebox_ed25519.pub
```

Create the mount point and unit:

```bash
mkdir -p /data
# write /etc/systemd/system/data.mount (see Mount above)
systemctl daemon-reload
systemctl enable --now data.mount
mkdir -p /data/media
chmod 755 /data/media
```

Write the nginx site **without** the Certbot-managed `listen 443`/TLS lines,
enable it, then issue the certificate:

```bash
ln -s /etc/nginx/sites-available/media.daiylabs.com \
  /etc/nginx/sites-enabled/media.daiylabs.com
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
systemctl enable nginx

certbot --nginx -d media.daiylabs.com \
  --redirect --agree-tos --no-eff-email \
  --email admin@daiylabs.com
```

Finally, create the DNS record (`media` A `5.222.11.226`) and verify the
checks in **Operations**.

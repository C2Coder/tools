#!/usr/bin/env bash
# Setup of tools.c2coder.eu on the hetzner VPS (static site), safe to re-run:
#     sudo bash deploy/deploy.sh
# Content updates: run `python3 build.py` on the laptop, Syncthing brings dist/ over. Re-run this only after nginx.conf changes.
set -euo pipefail

APP_DIR=/home/c2coder/Codes/Projects/Tools
DOMAIN=tools.c2coder.eu

[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ -f $APP_DIR/dist/en/index.html ]] || { echo "$APP_DIR/dist not synced yet (run build.py on the laptop)." >&2; exit 1; }

if [[ ! -d /etc/letsencrypt/live/$DOMAIN ]]; then
  echo "==> temporary HTTP site for the certbot challenge"
  cat > /etc/nginx/sites-available/$DOMAIN <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    location /.well-known/acme-challenge/ { root /var/www/html; }
}
NGINX
  ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/$DOMAIN
  nginx -t && systemctl reload nginx
  echo "==> certificate"
  certbot certonly --webroot -w /var/www/html -d $DOMAIN \
      --non-interactive --agree-tos -m me@c2coder.eu
fi

echo "==> nginx site"
cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/$DOMAIN
ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/$DOMAIN
nginx -t && systemctl reload nginx

sleep 1
curl -fsS -o /dev/null "https://$DOMAIN/en/" && echo "Live at https://$DOMAIN"

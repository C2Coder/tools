#!/usr/bin/env bash
# One-time setup of qr.c2coder.eu on the hetzner VPS (static site, no service):
#     sudo bash deploy/deploy.sh
# After that, code updates arrive via Syncthing and need nothing else.
set -euo pipefail

APP_DIR=/home/c2coder/Codes/Projects/QR
DOMAIN=qr.c2coder.eu

[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ -f $APP_DIR/web/index.html ]] || { echo "$APP_DIR/web not synced yet." >&2; exit 1; }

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

curl -fsS -o /dev/null "https://$DOMAIN/" && echo "Live at https://$DOMAIN"

#!/usr/bin/env bash
# Setup of qr.c2coder.eu on the hetzner VPS (static site + API service), safe to re-run:
#     sudo bash deploy/deploy.sh
# Site updates arrive via Syncthing and need nothing else. Re-run this after API code
# or nginx.conf changes (it installs requirements and restarts the service).
set -euo pipefail

APP_DIR=/home/c2coder/Codes/Projects/QR
DOMAIN=qr.c2coder.eu

[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ -f $APP_DIR/api/main.py ]] || { echo "$APP_DIR/api not synced yet." >&2; exit 1; }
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

echo "==> API venv"
[[ -d $APP_DIR/.venv ]] || sudo -u c2coder python3 -m venv "$APP_DIR/.venv"
sudo -u c2coder "$APP_DIR/.venv/bin/pip" install -q -r "$APP_DIR/api/requirements.txt"

echo "==> API service"
cp "$APP_DIR/deploy/qr-api.service" /etc/systemd/system/qr-api.service
systemctl daemon-reload
systemctl enable qr-api
systemctl restart qr-api

echo "==> nginx site"
cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/$DOMAIN
ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/$DOMAIN
nginx -t && systemctl reload nginx

sleep 2
curl -fsS -o /dev/null "https://$DOMAIN/" && echo "Live at https://$DOMAIN"
curl -fsS -o /dev/null "https://$DOMAIN/api/health" && echo "API at https://$DOMAIN/api/docs"

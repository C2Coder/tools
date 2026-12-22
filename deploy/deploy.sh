#!/usr/bin/env bash
# Setup of tools.c2coder.eu and qr.c2coder.eu (site + API) on the hetzner VPS, safe to re-run:
#     sudo bash deploy/deploy.sh
# Content updates: run `python3 build.py` on the laptop, Syncthing brings dist/ over.
# Re-run this only after nginx or api/ changes.
set -euo pipefail

APP_DIR=/home/c2coder/Codes/Projects/Tools

[[ $EUID -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ -f $APP_DIR/dist/_qr/en/index.html ]] || { echo "$APP_DIR/dist not synced yet (run build.py on the laptop)." >&2; exit 1; }
[[ -f $APP_DIR/api/main.py ]] || { echo "$APP_DIR/api not synced yet." >&2; exit 1; }

site() { # domain, config file
  local domain=$1 conf=$2
  if [[ ! -d /etc/letsencrypt/live/$domain ]]; then
    echo "==> certificate for $domain"
    cat > /etc/nginx/sites-available/$domain <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location /.well-known/acme-challenge/ { root /var/www/html; }
}
NGINX
    ln -sf /etc/nginx/sites-available/$domain /etc/nginx/sites-enabled/$domain
    nginx -t && systemctl reload nginx
    # uses the certbot account that already exists on the server
    certbot certonly --webroot -w /var/www/html -d $domain --non-interactive
  fi
  echo "==> nginx site $domain"
  cp "$APP_DIR/deploy/$conf" /etc/nginx/sites-available/$domain
  ln -sf /etc/nginx/sites-available/$domain /etc/nginx/sites-enabled/$domain
}

echo "==> QR API"
[[ -d $APP_DIR/.venv ]] || sudo -u c2coder python3 -m venv "$APP_DIR/.venv"
sudo -u c2coder "$APP_DIR/.venv/bin/pip" install -q -r "$APP_DIR/api/requirements.txt"
cp "$APP_DIR/deploy/qr-api.service" /etc/systemd/system/qr-api.service
systemctl daemon-reload
systemctl enable qr-api
systemctl restart qr-api

site tools.c2coder.eu nginx.conf
site qr.c2coder.eu nginx-qr.conf
nginx -t && systemctl reload nginx

sleep 2
curl -fsS -o /dev/null https://tools.c2coder.eu/en/ && echo "Live at https://tools.c2coder.eu"
curl -fsS -o /dev/null https://qr.c2coder.eu/en/ && echo "Live at https://qr.c2coder.eu"
curl -fsS -o /dev/null https://qr.c2coder.eu/api/health && echo "API at https://qr.c2coder.eu/api/docs"

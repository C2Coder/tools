# QR tool and API

Page in `src/tools/qr/`, API in `api/`. Live at https://tools.c2coder.eu/en/qr/ and https://qr.c2coder.eu.
Vendored: `qrcode.js` = qrcode-generator 1.4.4 (MIT), `jsqr.js` = jsQR 1.4.0 (Apache-2.0, loaded only when decoding an image).

## Content types
Text/URL, Wi-Fi (`WIFI:`), contact (vCard 3.0), e-mail (`mailto:`), SMS (`SMSTO:`), phone (`tel:`), location (`geo:`), payment:
- QR Platba (`SPD*1.0*...`) - Czech account `prefix-number/bank` is converted to IBAN and checked (mod 11 + IBAN mod 97). Message and name are stripped of diacritics and `*`.
- SEPA (EPC `BCD` v002) - EUR only, recipient name required.

Pure numeric / alphanumeric payloads use the denser QR modes automatically.

## Load from existing QR
Payment tab: scan with the camera, load an image or paste one (Ctrl+V). Decoded on the device with `BarcodeDetector` when available, else jsQR. Reads `SPD*1.0*...` (CZ IBAN converted back to `prefix-number/bank`) and EPC `BCD` v001/v002, fills the matching form. Other content shows an error with the text. Camera needs https and no CSP change (`MediaStream` as `srcObject` is not governed by `media-src`); a `Permissions-Policy` must not block `camera`.

## Caption
Optional text above or below the code, the color of the modules. Outfit SemiBold (OFL, `api/fonts/caption.ttf`), 3 modules high, shrinks to fit the width of the code. Change it with `python3 scripts/build_caption_font.py font.ttf`: it copies the font to `api/fonts/caption.ttf` and writes `src/tools/qr/caption-font.json` (Latin + Latin Extended-A outlines). The site and API SVG draw from that table, API PNG uses the TTF through Pillow. Both reach the live API by Syncthing, no deploy needed. Not in the KiCad export: letters have holes.

## Geometry
All shapes are built as one path per color, directly in output units, with every contour clockwise and no holes (finder rings are two hole-free halves). The same path data is used for the preview, PNG/JPG (canvas `Path2D`, pixel-snapped to whole pixels per module) and SVG.

KiCad export: `width/height` in mm, coordinates in mm (physical size slider = whole image incl. quiet zone), single black path, no background, no transforms, no holes, no strokes. Import with File -> Import -> Graphics onto silkscreen / copper. Warns when module pitch < 0.4 mm.

## API
Free public API at https://qr.c2coder.eu/api, docs at `/api/docs` (Swagger), `/api/redoc`, schema `/api/openapi.json`. GET with query params (works as `<img src>`) or POST with the same fields as JSON.

- `/api/qr?data=...` - raw text
- `/api/qr/wifi`, `contact`, `email`, `sms`, `tel`, `geo`, `qr-platba`, `sepa` - same payloads as the web form (`api/payloads.py` is a port of `src/tools/qr/app.js`, keep them in sync)
- `/api/health`
- Options on all: `format` svg|png, `scale` (1-40, default 10), `border` (0-20, default 4), `ecc` L|M|Q|H, `fg`, `bg` (hex or `transparent`), `style` square|rounded, `caption` (max 100 characters), `caption_pos` top|bottom, `download`
- Invalid input gives 422 with a message in `detail`

Limits: 2000 characters of data, image max 3000 px, images cached 1 day. nginx rate limit is 5 req/s per IP with burst 30 and 20 connections per IP (429 beyond that), request body max 16k. CORS is open.

Runs as `qr-api.service` (uvicorn, 2 workers) on 127.0.0.1:8326, nginx proxies `/api/` unchanged.

Local run and tests:
```
python3 -m venv .venv && .venv/bin/pip install -r api/requirements-dev.txt
.venv/bin/uvicorn main:app --app-dir api --port 8326
.venv/bin/pytest api
```

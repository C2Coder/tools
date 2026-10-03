# QR

Static QR code generator at https://qr.c2coder.eu. Everything runs in the browser, nothing is sent anywhere.

- `web/` - the site (`index.html`, `style.css`, `app.js`, vendored `qrcode.js` = qrcode-generator 1.4.4, MIT)
- `deploy/` - nginx config and the one-time `sudo bash deploy/deploy.sh` for hetzner (cert + nginx site)

Updates reach hetzner via Syncthing; nginx serves `web/` directly, no restart needed.

Local test: `cd web && python3 -m http.server 8765`

## Content types
Text/URL, Wi-Fi (`WIFI:`), contact (vCard 3.0), e-mail (`mailto:`), SMS (`SMSTO:`), phone (`tel:`), location (`geo:`), payment:
- QR Platba (`SPD*1.0*...`) - Czech account `prefix-number/bank` is converted to IBAN and checked (mod 11 + IBAN mod 97). Message and name are stripped of diacritics and `*`.
- SEPA (EPC `BCD` v002) - EUR only, recipient name required.

Pure numeric / alphanumeric payloads use the denser QR modes automatically.

## Geometry
All shapes are built as one path per colour, directly in output units, with every contour clockwise and no holes (finder rings are two hole-free halves). The same path data is used for the preview, PNG/JPG (canvas `Path2D`, pixel-snapped to whole pixels per module) and SVG.

KiCad export: `width/height` in mm, coordinates in mm (physical size slider = whole image incl. quiet zone), single black path, no background, no transforms, no holes, no strokes. Import with File -> Import -> Graphics onto silkscreen / copper. Warns when module pitch < 0.4 mm.

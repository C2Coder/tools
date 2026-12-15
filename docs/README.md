# Tools - notes

Live at https://tools.c2coder.eu, public repo github.com/c2coder/tools. Design: `design.md`. How a tool is built: `CONTRIBUTING.md`.

- `build.py` renders `src/` into `dist/` (`/cs/<slug>/`, `/en/<slug>/`, sitemap with hreflang, robots). `dist/` is gitignored but synced by Syncthing.
- Deploy: hetzner nginx serves `dist/` directly (`deploy/nginx.conf`). After content changes just run `python3 build.py` on the laptop. `sudo bash deploy/deploy.sh` only after nginx changes (first run also gets the cert).
- `/` redirects to `/cs/` or `/en/`: `lang` cookie set by the CZ/EN switch, else Accept-Language (cs/sk -> cs).
- GA4: property tools.c2coder.eu, `G-CMBSTVRPMK`, loads only after consent (`src/static/analytics.js`, localStorage `tools-consent`).
- CI (`.github/workflows/check.yml`) runs `build.py --check` on PRs.
- QR generator stays its own site (`Projects/QR`), linked from `tools.json`.

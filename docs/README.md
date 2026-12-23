# Tools - notes

Live at https://tools.c2coder.eu, public repo github.com/c2coder/tools. Design: `design.md`. How a tool is built: `CONTRIBUTING.md`.

- `build.py` renders `src/` into `dist/` (`/cs/<slug>/`, `/en/<slug>/`, sitemap with hreflang, robots). `dist/` is gitignored but synced by Syncthing.
- Deploy: hetzner nginx serves `dist/` directly (`deploy/nginx.conf`). After content changes just run `python3 build.py` on the laptop.
- `/` redirects to `/cs/` or `/en/`: `lang` cookie set by the CZ/EN switch, else Accept-Language (cs/sk -> cs).
- GA4: property tools.c2coder.eu, `G-CMBSTVRPMK`, loads only after consent (`src/static/analytics.js`, localStorage `tools-consent`).
- CI (`.github/workflows/check.yml`) runs `build.py --check` on PRs.
- Style: engineering notebook, shared by all my sites - graph paper, ink borders, hard corners, cream/ink/orange, Roboto + Roboto Mono (self-hosted), results on a dark readout. No rounded corners, shadows, animations or transitions. `src/static/c2/` is a copy from my `c2style` repo and gets overwritten, tool-only rules go to `src/static/style.css`.
- `deploy.sh` sets up both domains and the API. Run it again after nginx or `api/` changes.
- QR tool: `src/tools/qr/`, details in `qr.md`. `"host"` in `tools.json` makes `build.py` render it twice: `/<lang>/qr/` on tools and `dist/_qr/` as the root of qr.c2coder.eu (`/cs/`, `/en/`, own sitemap, robots, favicon). Canonical is qr.c2coder.eu.
- qr.c2coder.eu has its own GA4 property `G-W311NH7NRF` and consent key `qr-consent`, picked by hostname in `analytics.js`.

# Adding a tool

A tool is one folder in `src/tools/<slug>/` plus one entry in `src/tools.json`. No npm, no frameworks, no build tools beyond `build.py`.

```
src/tools/my-tool/
  index.html     page body, text as {{key}} placeholders
  strings.json   {"cs": {...}, "en": {...}} - same keys in both
  app.js         the logic (any other files here are copied too)
  style.css      optional, styles for this tool only
  drawing.svg    drawing for the landing page, viewBox 0 0 320 140, inlined
```

`src/tools.json`:

```json
{ "slug": "my-tool", "icon": "M4 4h16v16H4z", "tags": ["electronics"] }
```

- `icon` - SVG path data for a 24x24 stroke icon (shown on the landing page when there is no `drawing.svg`)
- `tags` - `electronics` and `programming` are the filters on the landing page, all of them work in its search. Keys from `src/strings.json` (`tag.<name>`), add new ones there in both languages
- `scripts` - optional, list of JS files to load in order, default `["app.js"]`
- `drawing.svg` is stroked with ink by default, class `a` = orange stroke, `af` = orange fill, `<text>` is styled too
- `host` - optional, the tool's own domain (`https://qr.c2coder.eu`), see `docs/README.md`
- An external tool has `url` (may contain `{lang}`), `name` and `description` in cs and en instead of a folder.

## strings.json

Required keys: `name` (title on the landing page and breadcrumb), `card` (one sentence for the card), `meta.title` (under ~60 characters, ends with "- C2Coder Tools"), `meta.description` (under ~155 characters), `h1` (hidden heading for search engines). Everything else is up to you.

Keys starting with `js.` are also available in JavaScript: `t('js.some_key', { n: 3 })` replaces `{n}`.

The build fails when a key is missing in one language or a placeholder is unknown. If you don't speak Czech, write your best attempt and mention it in the PR.

## Page structure

Look at `src/tools/led-resistor/` and copy it. The shared stylesheet `src/static/c2/c2.css` (a copy, do not edit it here) has everything you should need:

- `.layout` - two columns (inputs / result), one on mobile; `.panel` boxes, `.sticky` for the result panel
- `fieldset` with `.f` labels, `.num` inputs with a unit suffix, `.seg` segmented buttons, `.tabs`
- `.big` result, `.rows` key/value list, `.err` / `.warn` boxes, `.sheet` for SVG drawings and plots
- No page titles or intro text - the tool itself is the page.

`src/static/common.js` is loaded before your script:

- `parseSI('4k7')` -> 4700, also `100n`, `2,2u`, `0R22`; `formatSI(4700, 'Ω')` -> `4.7 kΩ`
- `fmt(v, digits)`, `fixed(v, decimals)` - decimal comma in Czech
- `nearestE(v, 'E24', 'nearest' | 'up' | 'down')`, `E_SERIES`
- `readNum(input, {min, max})` - parse an input and mark it red when invalid
- `seg(el, onChange)` - wire a segmented control
- `saveHash(ids)` / `restoreHash(ids)` - keep the inputs in the URL so results can be shared
- `parseHex(text)`, `hexBytes(bytes, sep)`, `escHtml(s)`, `download(name, data)`
- `dropZone(el, onFile)` - file by click, drop or paste on a `<label class="drop">`
- `<button data-copy="id">` copies the text or value of `#id`
- `$`, `$$`, `LANG`

## Rules

- Everything runs in the browser. No network requests, no trackers, no CDN scripts (the site CSP blocks them anyway).
- No inline `<script>` or `onclick=` attributes (CSP).
- Works on a phone (375 px wide), in light and dark mode.
- Third-party code is fine if it is small, vendored into the tool folder and has a permissive license noted in the file header.
- No em-dashes, use " - ".

Check with `python3 build.py --check`, then build and look at both `/cs/` and `/en/` pages. To build only your tool: `python3 build.py --only my-tool --out /tmp/tools`. Tests: `node --test tests/*.test.js`.

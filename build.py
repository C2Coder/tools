#!/usr/bin/env python3
"""Build tools.c2coder.eu: src/ -> dist/ with a Czech and an English copy of every page.

    python3 build.py           build dist/
    python3 build.py --check   only validate (used by CI)
    python3 build.py --only a,b --out /tmp/x   build just these tools (plus external ones) elsewhere, for testing

Standard library only. See docs/CONTRIBUTING.md for how a tool is laid out.
"""
import hashlib
import html
import json
import re
import shutil
import sys
from datetime import date, datetime, timezone
from pathlib import Path

BASE = "https://tools.c2coder.eu"
LANGS = ("cs", "en")
ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DIST = ROOT / "dist"
PAGE_FILES = {"index.html", "strings.json", "favicon.svg", "drawing.svg"}  # everything else in a tool folder is copied as an asset
VAR = re.compile(r"\{\{([\w.\-]+)\}\}")

errors = []


def err(msg):
    errors.append(msg)


def load_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        err(f"{path.relative_to(ROOT)}: {e}")
        return {}


def load_strings(path):
    """{"cs": {...}, "en": {...}} with the same keys in both languages."""
    data = load_json(path)
    rel = path.relative_to(ROOT)
    for lang in LANGS:
        if not isinstance(data.get(lang), dict):
            err(f"{rel}: missing \"{lang}\" section")
            data[lang] = {}
    cs, en = set(data["cs"]), set(data["en"])
    for k in sorted(cs - en):
        err(f"{rel}: \"{k}\" is in cs but not in en")
    for k in sorted(en - cs):
        err(f"{rel}: \"{k}\" is in en but not in cs")
    for lang in LANGS:
        for k, v in data[lang].items():
            if not isinstance(v, str) or not v.strip():
                err(f"{rel}: {lang}.{k} is empty or not a string")
    return data


def fill(template, values, where):
    def sub(m):
        key = m.group(1)
        if key not in values:
            err(f"{where}: unknown placeholder {{{{{key}}}}}")
            return ""
        return values[key]
    return VAR.sub(sub, template)


def own_dir(tool):
    """Folder in dist/ served as the root of a tool's own domain: https://qr.c2coder.eu -> _qr."""
    return "_" + tool["slug"]


def page_url(lang, slug):
    return f"/{lang}/" + (f"{slug}/" if slug else "")


def tool_href(tool, lang):
    if tool.get("url"):
        return tool["url"].replace("{lang}", lang)
    return page_url(lang, tool["slug"])


def asset_version():
    h = hashlib.sha1()
    for p in sorted(SRC.rglob("*")):
        if p.is_file():
            h.update(p.read_bytes())
    return h.hexdigest()[:8]


def esc(s):
    return html.escape(s, quote=True)


def render(layout, common, lang, slug, strings, body_tpl, crumb, jsonld, scripts, v, where, css="", host=None, on_host=False):
    """host: the tool's own domain (canonical), on_host: this copy is the one served there."""
    values = {f"c.{k}" if not k.startswith("c.") else k: s for k, s in common[lang].items()}
    values.update(strings)
    for k in ("meta.title", "meta.description", "h1"):
        if k not in values:
            err(f"{where}: missing string \"{k}\"")
            values[k] = ""
    body = fill(body_tpl, values, where)
    path = {l: page_url(l, "" if on_host else slug) for l in LANGS}
    url = {l: host + page_url(l, "") if host else BASE + page_url(l, slug) for l in LANGS}
    i18n = {k: s for k, s in values.items() if k.startswith("js.")}
    page = {
        "lang": lang,
        "url": url[lang],
        "url_cs": url["cs"],
        "url_en": url["en"],
        "home": (BASE if on_host else "") + page_url(lang, ""),
        "css": css,
        "path_cs": path["cs"],
        "path_en": path["en"],
        "on_cs": " on" if lang == "cs" else "",
        "on_en": " on" if lang == "en" else "",
        "og_locale": "cs_CZ" if lang == "cs" else "en_US",
        "crumb": crumb,
        "body": body,
        "jsonld": json.dumps(jsonld, ensure_ascii=False).replace("</", "<\\/"),
        "i18n": json.dumps(i18n, ensure_ascii=False).replace("</", "<\\/"),
        "scripts": "\n".join(scripts),
        "v": v,
        "meta.title": esc(values["meta.title"]),
        "meta.description": esc(values["meta.description"]),
        "h1": esc(values["h1"]),
    }
    # common strings (c.*) are available in the layout too
    page.update({k: s for k, s in values.items() if k.startswith("c.")})
    return fill(layout, page, where)


ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{}"/></svg>'


def drawing(tool):
    """drawing.svg of the tool, inlined so it follows the theme. Without one, the icon."""
    p = SRC / "tools" / tool["slug"] / "drawing.svg"
    if p.is_file():
        return p.read_text(encoding="utf-8").strip()
    return ICON.format(esc(tool.get("icon", ""))).replace("<svg", '<svg class="icon"', 1)


def cards(tools, common, lang, tool_strings):
    out = []
    for tool in tools:
        name, desc = tool_card(tool, lang, tool_strings)
        href = tool_href(tool, lang)
        ext = bool(tool.get("url"))
        terms = " ".join([name, desc] + [common[lang].get("tag." + t, t) for t in tool.get("tags", [])]).lower()
        out.append(
            f'<a class="card" href="{esc(href)}" data-q="{esc(terms)}" data-tags="{esc(" ".join(tool.get("tags", [])))}">'
            f'<div class="draw">{drawing(tool)}</div>'
            f'<div><h3>{esc(name)}{" ↗" if ext else ""}</h3><p>{esc(desc)}</p></div></a>'
        )
    return "\n".join(out)


def tool_card(tool, lang, tool_strings):
    """Card name + description: from tools.json for external tools, from the tool's strings.json otherwise."""
    if tool.get("url"):
        return tool["name"][lang], tool["description"][lang]
    s = tool_strings.get(tool["slug"], {}).get(lang, {})
    return s.get("name", tool["slug"]), s.get("card", "")


def write_root(root, base, title, slugs, pages):
    """Files in the root of a domain: "/" fallback, sitemap.xml and robots.txt."""
    # fallback for "/" when not behind nginx (nginx redirects by Accept-Language)
    (root / "index.html").write_text(
        f'<!doctype html><meta charset="utf-8"><title>{esc(title)}</title>'
        f'<meta http-equiv="refresh" content="0; url=/en/"><link rel="canonical" href="{base}/en/">'
        '<a href="/cs/">Česky</a> · <a href="/en/">English</a>\n', encoding="utf-8")

    # sitemap with hreflang alternates
    urls = []
    for slug in slugs:
        lastmod = date.today().isoformat()
        if slug in pages:
            mtime = max(f.stat().st_mtime for f in pages[slug].rglob("*") if f.is_file())
            lastmod = datetime.fromtimestamp(mtime, timezone.utc).date().isoformat()
        alts = "".join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{base}{page_url(l, slug)}"/>' for l in LANGS)
        for lang in LANGS:
            urls.append(f"<url><loc>{base}{page_url(lang, slug)}</loc><lastmod>{lastmod}</lastmod>{alts}</url>")
    (root / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(urls) + "\n</urlset>\n", encoding="utf-8")
    (root / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n", encoding="utf-8")


def arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None


def main():
    global DIST
    check_only = "--check" in sys.argv
    if arg("--out"):
        DIST = Path(arg("--out")).resolve()
    layout = (SRC / "layout.html").read_text(encoding="utf-8")
    common = load_strings(SRC / "strings.json")
    tools = load_json(SRC / "tools.json")
    only = arg("--only")
    if only:
        tools = [t for t in tools if t.get("url") or t.get("slug") in only.split(",")]
    home_tpl = (SRC / "index.html").read_text(encoding="utf-8")
    v = asset_version()

    tool_strings, pages = {}, {}
    seen = set()
    for tool in tools:
        slug = tool.get("slug", "")
        if not re.fullmatch(r"[a-z0-9-]+", slug):
            err(f"tools.json: bad slug {slug!r}")
            continue
        if slug in seen:
            err(f"tools.json: duplicate slug {slug}")
        seen.add(slug)
        for t in tool.get("tags", []):
            for lang in LANGS:
                if "tag." + t not in common[lang]:
                    err(f"tools.json: tag {t!r} has no \"tag.{t}\" in src/strings.json ({lang})")
        if tool.get("url"):
            for k in ("name", "description"):
                if not all(tool.get(k, {}).get(l) for l in LANGS):
                    err(f"tools.json: external tool {slug} needs {k} in cs and en")
            continue
        d = SRC / "tools" / slug
        if not (d / "index.html").is_file():
            err(f"src/tools/{slug}/index.html missing")
            continue
        tool_strings[slug] = load_strings(d / "strings.json")
        for lang in LANGS:
            for k in ("name", "card"):
                if k not in tool_strings[slug][lang]:
                    err(f"src/tools/{slug}/strings.json: missing \"{k}\" ({lang})")
        pages[slug] = d
    for d in sorted((SRC / "tools").iterdir()):
        if d.is_dir() and d.name not in pages and d.name not in seen and not only:
            err(f"src/tools/{d.name} is not listed in src/tools.json")

    out = {}
    for lang in LANGS:
        # landing page
        home = dict(common[lang])
        home = {k: s for k, s in home.items() if k.startswith("home.")}
        home["meta.title"] = common[lang]["home.title"]
        home["meta.description"] = common[lang]["home.description"]
        home["h1"] = common[lang]["home.h1"]
        home["cards"] = cards(tools, common, lang, tool_strings)
        jsonld = {
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": "C2Coder Tools",
            "url": BASE + page_url(lang, ""),
            "inLanguage": lang,
            "description": common[lang]["home.description"],
            "creator": {"@type": "Person", "name": "C2Coder", "url": "https://c2coder.eu/",
                        "sameAs": ["https://github.com/c2coder"]},
            "hasPart": [{"@type": "WebApplication", "name": tool_card(t, lang, tool_strings)[0],
                         "url": BASE + tool_href(t, lang) if not t.get("url") else tool_href(t, lang)} for t in tools],
        }
        out[f"{lang}/index.html"] = render(layout, common, lang, "", home, home_tpl, "", jsonld,
                                           [f'<script src="/static/home.js?v={v}"></script>'], v, f"src/index.html ({lang})")
        # tools
        for slug, d in pages.items():
            s = dict(tool_strings[slug][lang])
            tool = next(t for t in tools if t["slug"] == slug)
            host = tool.get("host")
            crumb = f' / <b>{esc(s["name"])}</b>'
            jsonld = {
                "@context": "https://schema.org",
                "@type": "WebApplication",
                "name": s["name"],
                "url": host + page_url(lang, "") if host else BASE + page_url(lang, slug),
                "description": s.get("meta.description", ""),
                "applicationCategory": "UtilitiesApplication",
                "operatingSystem": "Any",
                "browserRequirements": "Requires JavaScript",
                "inLanguage": lang,
                "isAccessibleForFree": True,
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
                "creator": {"@type": "Person", "name": "C2Coder", "url": "https://c2coder.eu/"},
                "isPartOf": {"@type": "WebSite", "name": "C2Coder Tools", "url": BASE + page_url(lang, "")},
            }
            if "ld.features" in s:
                jsonld["featureList"] = s["ld.features"].split("|")
            if "ld.api_name" in s:
                jsonld = [jsonld, {"@context": "https://schema.org", "@type": "WebAPI", "name": s["ld.api_name"],
                                   "url": f"{host}/api/docs", "documentation": f"{host}/api/docs", "description": s["ld.api_description"]}]
            css = f'\n<link rel="stylesheet" href="/assets/{slug}/style.css?v={v}">' if (d / "style.css").is_file() else ""
            scripts = [f'<script src="/assets/{slug}/{js}?v={v}"></script>' for js in tool.get("scripts", ["app.js"])]
            for js in tool.get("scripts", ["app.js"]):
                if not (d / js).is_file():
                    err(f"src/tools/{slug}/{js} missing (listed in tools.json scripts)")
            tpl = (d / "index.html").read_text(encoding="utf-8")
            args = (layout, common, lang, slug, s, tpl, crumb, jsonld, scripts, v, f"src/tools/{slug}/index.html ({lang})", css, host)
            out[f"{lang}/{slug}/index.html"] = render(*args)
            if host:
                out[f"{own_dir(tool)}/{lang}/index.html"] = render(*args, on_host=True)

    if errors:
        print("Build failed:", file=sys.stderr)
        for e in errors:
            print("  " + e, file=sys.stderr)
        sys.exit(1)
    if check_only:
        print(f"OK, {len(out)} pages")
        return

    if DIST.exists():
        if any(DIST.iterdir()) and not (DIST / "static").is_dir():
            sys.exit(f"{DIST} is not empty and does not look like a build output, not deleting it")
        shutil.rmtree(DIST)
    DIST.mkdir()
    for rel, text in out.items():
        p = DIST / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    shutil.copytree(SRC / "static", DIST / "static")
    shutil.copy(SRC / "static" / "favicon.svg", DIST / "favicon.svg")
    for slug, d in pages.items():
        for f in d.rglob("*"):
            if f.is_file() and f.relative_to(d).as_posix() not in PAGE_FILES:
                dst = DIST / "assets" / slug / f.relative_to(d)
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy(f, dst)

    write_root(DIST, BASE, "C2Coder Tools", [""] + [t["slug"] for t in tools if t["slug"] in pages and not t.get("host")], pages)
    for tool in tools:
        if tool.get("host") and tool["slug"] in pages:
            root, d = DIST / own_dir(tool), pages[tool["slug"]]
            write_root(root, tool["host"], tool_strings[tool["slug"]]["en"]["name"], [""], {"": d})
            icon = d / "favicon.svg"
            shutil.copy(icon if icon.is_file() else SRC / "static" / "favicon.svg", root / "favicon.svg")
    print(f"Built {len(out)} pages into {DIST}")


if __name__ == "__main__":
    main()

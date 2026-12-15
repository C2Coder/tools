#!/usr/bin/env python3
"""Build qr.c2coder.eu: web/ -> dist/ with a Czech and an English page (/cs/, /en/).

    python3 build.py           build dist/
    python3 build.py --check   only validate

web/index.html is a template with {{key}} placeholders, web/strings.json has {"cs": {...}, "en": {...}}.
Keys starting with "js." are given to app.js as <script type="application/json" id="i18n">.
Standard library only.
"""
import hashlib
import html
import json
import re
import shutil
import sys
from datetime import date
from pathlib import Path

BASE = "https://qr.c2coder.eu"
LANGS = ("cs", "en")
ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
DIST = ROOT / "dist"
SKIP = {"index.html", "strings.json"}
VAR = re.compile(r"\{\{([\w.\-]+)\}\}")
errors = []


def err(msg):
    errors.append(msg)


def esc(s):
    return html.escape(s, quote=True)


def fill(template, values, where):
    def sub(m):
        if m.group(1) not in values:
            err(f"{where}: unknown placeholder {{{{{m.group(1)}}}}}")
            return ""
        return values[m.group(1)]
    return VAR.sub(sub, template)


def load_strings():
    try:
        data = json.loads((WEB / "strings.json").read_text(encoding="utf-8"))
    except Exception as e:
        sys.exit(f"web/strings.json: {e}")
    for lang in LANGS:
        if not isinstance(data.get(lang), dict):
            sys.exit(f'web/strings.json: missing "{lang}" section')
    cs, en = set(data["cs"]), set(data["en"])
    for k in sorted(cs - en):
        err(f'strings.json: "{k}" is in cs but not in en')
    for k in sorted(en - cs):
        err(f'strings.json: "{k}" is in en but not in cs')
    for lang in LANGS:
        for k, v in data[lang].items():
            if not isinstance(v, str) or not v.strip():
                err(f"strings.json: {lang}.{k} is empty or not a string")
    return data


def version():
    h = hashlib.sha1()
    for p in sorted(WEB.iterdir()):
        if p.is_file():
            h.update(p.read_bytes())
    return h.hexdigest()[:8]


def jsonld(lang, s, url):
    return {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebApplication", "@id": BASE + "/#app",
                "name": s["ld.name"], "alternateName": "QR Code Generator", "url": url,
                "description": s["ld.description"],
                "applicationCategory": "UtilitiesApplication", "operatingSystem": "Any",
                "browserRequirements": "Requires JavaScript", "inLanguage": lang, "isAccessibleForFree": True,
                "creator": {"@type": "Person", "name": "C2Coder", "url": "https://c2coder.eu/"},
                "isPartOf": {"@type": "WebSite", "name": "C2Coder", "url": "https://c2coder.eu/"},
                "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"},
                "featureList": s["ld.features"].split("|"),
            },
            {
                "@type": "WebAPI", "name": s["ld.api_name"], "url": BASE + "/api/docs",
                "documentation": BASE + "/api/docs", "description": s["ld.api_description"],
                "provider": {"@id": BASE + "/#app"},
            },
        ],
    }


def main():
    strings = load_strings()
    tpl = (WEB / "index.html").read_text(encoding="utf-8")
    v = version()
    pages = {}
    for lang in LANGS:
        s = strings[lang]
        url = f"{BASE}/{lang}/"
        values = dict(s)
        for k in ("meta.title", "meta.description", "h1", "h.theme", "kicad_title", "copy_title", "cam.title"):
            values[k] = esc(s[k])
        values.update({
            "lang": lang, "url": url, "url_cs": f"{BASE}/cs/", "url_en": f"{BASE}/en/",
            "path_cs": "/cs/", "path_en": "/en/",
            "on_cs": " on" if lang == "cs" else "", "on_en": " on" if lang == "en" else "",
            "og_locale": "cs_CZ" if lang == "cs" else "en_US", "v": v,
            "jsonld": json.dumps(jsonld(lang, s, url), ensure_ascii=False).replace("</", "<\\/"),
            "i18n": json.dumps({k: x for k, x in s.items() if k.startswith("js.")}, ensure_ascii=False).replace("</", "<\\/"),
        })
        pages[lang] = fill(tpl, values, f"web/index.html ({lang})")

    if errors:
        print("Build failed:", file=sys.stderr)
        for e in errors:
            print("  " + e, file=sys.stderr)
        sys.exit(1)
    if "--check" in sys.argv:
        print("OK")
        return

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    for lang, text in pages.items():
        (DIST / lang).mkdir()
        (DIST / lang / "index.html").write_text(text, encoding="utf-8")
    for f in WEB.iterdir():
        if f.is_file() and f.name not in SKIP:
            shutil.copy(f, DIST / f.name)
    (DIST / "index.html").write_text(
        '<!doctype html><meta charset="utf-8"><title>C2Coder QR</title>'
        f'<meta http-equiv="refresh" content="0; url=/en/"><link rel="canonical" href="{BASE}/en/">'
        '<a href="/cs/">Česky</a> · <a href="/en/">English</a>\n', encoding="utf-8")
    today = date.today().isoformat()
    alts = "".join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{BASE}/{l}/"/>' for l in LANGS)
    alts += f'<xhtml:link rel="alternate" hreflang="x-default" href="{BASE}/en/"/>'
    urls = [f"<url><loc>{BASE}/{l}/</loc><lastmod>{today}</lastmod>{alts}</url>" for l in LANGS]
    urls.append(f"<url><loc>{BASE}/api/docs</loc><lastmod>{today}</lastmod></url>")
    (DIST / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(urls) + "\n</urlset>\n", encoding="utf-8")
    print(f"Built {len(pages)} pages into {DIST}")


if __name__ == "__main__":
    main()

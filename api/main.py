"""Free QR code API - https://qr.c2coder.eu/api/docs"""
import io
import json
import re
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

import segno
from PIL import Image, ImageColor, ImageDraw, ImageFont
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

import payloads

MAX_PX = 3000      # largest allowed image side in pixels
MAX_DATA = 2000    # characters of raw data

ROOT = Path(__file__).resolve().parent
CAPTION_TTF = ROOT / 'fonts/caption.ttf'
CAPTION_JSON = ROOT.parent / 'src/tools/qr/caption-font.json'   # same glyph table as the site
CAPTION_SIZE = 3   # caption text height in modules, shrinks to fit long text

DESCRIPTION = """
Free, open QR code generator API. No key, no sign-up, no JSON needed - every endpoint is a plain
`GET` that returns an image, so it works directly as `<img src="...">`. Each endpoint also accepts
the same fields as a JSON `POST` body.

```html
<img src="https://qr.c2coder.eu/api/qr?data=https://example.com">
```

**Limits:** about 5 requests per second per IP (bursts up to 30, then HTTP 429), at most 2000
characters of data, images up to 3000 x 3000 px. Images are cached for a day, so identical requests
are cheap. Please be nice, and cache on your side if you can.

**Errors:** invalid input returns HTTP 422 with a message in `detail`.

The interactive generator with styling and KiCad export is at [qr.c2coder.eu](https://qr.c2coder.eu).
"""

app = FastAPI(
    title='C2Coder QR Code API',
    description=DESCRIPTION,
    version='1.0',
    docs_url=None,
    redoc_url='/api/redoc',
    openapi_url='/api/openapi.json',
)
DOCS_META = (
    '<meta name="description" content="Free QR code API by C2Coder. Get SVG or PNG QR codes, Wi-Fi QR and QR Platba '
    'payments from a plain GET request. No key, no sign-up.">'
    '<link rel="canonical" href="https://qr.c2coder.eu/api/docs">'
)


@app.get('/api/docs', include_in_schema=False)
def docs():
    page = get_swagger_ui_html(openapi_url=app.openapi_url, title='C2Coder QR Code API - free SVG and PNG QR codes')
    return Response(page.body.replace(b'</head>', DOCS_META.encode() + b'</head>', 1), media_type='text/html')


app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['GET', 'POST'], allow_headers=['*'])

HEX = r'^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$'


class Render(BaseModel):
    """Common render options."""
    model_config = ConfigDict(extra='forbid')

    format: Literal['svg', 'png'] = Field('svg', description='Image format.')
    scale: int = Field(10, ge=1, le=40, description='Pixels per QR module (PNG), or the SVG width/height unit per module.')
    border: int = Field(4, ge=0, le=20, description='Quiet zone around the code, in modules. The spec asks for 4.')
    ecc: Literal['L', 'M', 'Q', 'H'] = Field(
        'M', description='Error correction: L ~7%, M ~15%, Q ~25%, H ~30% recoverable. Higher means a bigger code.')
    fg: str = Field('#000000', pattern=HEX, examples=['000000', '#0b2545'],
                    description='Module color as hex, `rrggbb` or `rgb`. The leading `#` is optional (it must be URL-encoded as `%23` in a query).')
    bg: str = Field('#ffffff', pattern=r'^(#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})|transparent)$',
                    examples=['ffffff', 'transparent'], description='Background color as hex, or `transparent`.')
    style: Literal['square', 'rounded'] = Field('square', description='Module and eye shape.')
    caption: str = Field('', max_length=100, examples=['Claude - Jan - 90Kč'],
                         description='Text printed next to the code, Latin characters only. Shrinks to fit the width of the code.')
    caption_pos: Literal['top', 'bottom'] = Field('bottom', description='Where the caption goes.')
    download: bool = Field(False, description='Send `Content-Disposition: attachment` so browsers save the file instead of showing it.')


def hexcolor(c):
    c = c.lstrip('#')
    if len(c) == 3:
        c = ''.join(ch * 2 for ch in c)
    return '#' + c.lower()


_font = {}


def caption_font():
    """Glyph table, reloaded when the file changes so a font swap needs no restart."""
    mtime = CAPTION_JSON.stat().st_mtime
    if _font.get('mtime') != mtime:
        _font.update(json.loads(CAPTION_JSON.read_text()), mtime=mtime)
    return _font


def caption_layout(text, n, border, pos):
    """Layout in modules, same as captionLayout in src/tools/qr/app.js."""
    font = caption_font()
    bad = sorted({c for c in text if c not in font['glyphs']})
    if bad:
        raise HTTPException(422, f'Caption has unsupported characters: {"".join(bad)}')
    em = sum(font['glyphs'][c][0] for c in text) / font['em']
    size = min(CAPTION_SIZE, n / em)
    t = n + 2 * border
    box, gap = size * 1.4, max(border, 1)
    band = box + gap
    mid = gap + box / 2 if pos == 'top' else t + box / 2
    return dict(size=size, band=band, x=(t - em * size) / 2, y=mid + size * font['cap'] / font['em'] / 2,
                shift=band if pos == 'top' else 0)


def caption_path(text, x, y, size):
    """SVG path of the text with its baseline starting at x, y, in modules."""
    font = caption_font()
    k = size / font['em']
    out = []
    for c in text:
        adv, d = font['glyphs'][c]
        out.append(re.sub(r'(-?\d+) (-?\d+)', lambda m: f'{x + int(m[1]) * k:.3f} {y + int(m[2]) * k:.3f}', d))
        x += adv * k
    return ''.join(out)


# Rounded style, same shapes as `rounded` modules and eyes on the site.
EYE_R, EYE_INNER_R, EYE_CENTER_R = 2, 1, .9


def rounded_cells(qr):
    """Dark modules outside the eyes as (x, y, (tl, tr, br, bl)), a corner is round when both neighbours are light."""
    m = qr.matrix
    n = len(m)
    eye = lambda x, y: (x < 8 and y < 8) or (x >= n - 8 and y < 8) or (x < 8 and y >= n - 8)
    on = lambda x, y: 0 <= x < n and 0 <= y < n and m[y][x] and not eye(x, y)
    for y in range(n):
        for x in range(n):
            if on(x, y):
                l, r, t, b = not on(x - 1, y), not on(x + 1, y), not on(x, y - 1), not on(x, y + 1)
                yield x, y, (l and t, r and t, r and b, l and b)


def eyes(qr):
    n = len(qr.matrix)
    return (0, 0), (n - 7, 0), (0, n - 7)


def rrect_path(x, y, w, h, corners, rad):
    tl, tr, br, bl = (rad if c else 0 for c in corners)
    arc = lambda r, ex, ey: f'A{r} {r} 0 0 1 {ex} {ey}' if r else ''
    return (f'M{x + tl} {y}H{x + w - tr}{arc(tr, x + w, y + tr)}V{y + h - br}{arc(br, x + w - br, y + h)}'
            f'H{x + bl}{arc(bl, x, y + h - bl)}V{y + tl}{arc(tl, x + tl, y)}Z')


def rounded_svg(qr, r):
    b = r.border
    d = [rrect_path(x + b, y + b, 1, 1, corners, .5) for x, y, corners in rounded_cells(qr)]
    for x, y in eyes(qr):
        all4 = (True,) * 4
        d += [rrect_path(x + b, y + b, 7, 7, all4, EYE_R), rrect_path(x + b + 1, y + b + 1, 5, 5, all4, EYE_INNER_R),
              rrect_path(x + b + 2, y + b + 2, 3, 3, all4, EYE_CENTER_R)]
    return f'<path fill="{hexcolor(r.fg)}" fill-rule="evenodd" d="{"".join(d)}"/>'


def tile(d, n, corners):
    """One module of n px: clear the round corners, then the circle puts their curve back."""
    d.rectangle((0, 0, n, n), fill=255)
    for on, (x, y) in zip(corners, ((0, 0), (n // 2, 0), (n // 2, n // 2), (0, n // 2))):
        if on:
            d.rectangle((x, y, x + n // 2, y + n // 2), fill=0)
    d.ellipse((0, 0, n - 1, n - 1), fill=255)


def smooth(size, draw):
    """Antialiased L image: draw(canvas, ss) paints at 4x, then it is scaled down."""
    ss = 4
    im = Image.new('L', (size * ss, size * ss), 0)
    draw(ImageDraw.Draw(im), ss)
    return im.reduce(ss)


def rounded_png(qr, r, light):
    s = r.scale
    px = qr.symbol_size(border=r.border)[0] * s
    off = r.border * s
    mask = Image.new('L', (px, px), 0)

    def eye(d, ss):
        u = s * ss
        rr = lambda a, rad, fill: d.rounded_rectangle((a * u, a * u, (7 - a) * u - 1, (7 - a) * u - 1), radius=rad * u, fill=fill)
        rr(0, EYE_R, 255)
        rr(1, EYE_INNER_R, 0)
        rr(2, EYE_CENTER_R, 255)

    tiles = {}
    for x, y, corners in rounded_cells(qr):
        if corners not in tiles:
            tiles[corners] = smooth(s, lambda d, ss: tile(d, s * ss, corners))
        mask.paste(tiles[corners], (off + x * s, off + y * s))
    eye_mask = smooth(7 * s, eye)
    for x, y in eyes(qr):
        mask.paste(eye_mask, (off + x * s, off + y * s))
    img = Image.new('RGBA', (px, px), ImageColor.getrgb(light) if light else (0, 0, 0, 0))
    img.paste(ImageColor.getrgb(hexcolor(r.fg)), mask=mask)
    return img


def svg_image(qr, r, text, c):
    t = qr.symbol_size(border=r.border)[0]
    band = c['band'] if c else 0
    h, fg = t + band, hexcolor(r.fg)
    code = rounded_svg(qr, r) if r.style == 'rounded' else re.search(
        r'<path[^>]*/>', qr.svg_inline(border=r.border, dark=fg, light=None, scale=1, omitsize=True))[0]
    rect = '' if r.bg == 'transparent' else f'<rect width="{t}" height="{h:.3f}" fill="{hexcolor(r.bg)}"/>'
    out = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {t} {h:.3f}" width="{t * r.scale}" height="{round(h * r.scale)}">{rect}'
           f'<g transform="translate(0 {c["shift"] if c else 0:.3f})">{code}</g>')
    if c:
        out += f'<path fill="{fg}" d="{caption_path(text, c["x"], c["y"], c["size"])}"/>'
    return out + '</svg>'


def png_image(qr, r, text, c):
    light = None if r.bg == 'transparent' else hexcolor(r.bg)
    if r.style == 'rounded':
        code = rounded_png(qr, r, light)
    else:
        src = io.BytesIO()
        qr.save(src, kind='png', scale=r.scale, border=r.border, dark=hexcolor(r.fg), light=light)
        code = Image.open(src).convert('RGBA')
    if not c:
        return code
    img = Image.new('RGBA', (code.width, code.width + round(c['band'] * r.scale)), ImageColor.getrgb(light) if light else (0, 0, 0, 0))
    img.paste(code, (0, round(c['shift'] * r.scale)))
    font = ImageFont.truetype(CAPTION_TTF, c['size'] * r.scale)
    ImageDraw.Draw(img).text((c['x'] * r.scale, c['y'] * r.scale), text, font=font, fill=hexcolor(r.fg), anchor='ls')
    return img


def render(text, r, name):
    if not text:
        raise HTTPException(422, 'Nothing to encode')
    try:
        qr = segno.make(text, error=r.ecc, micro=False, boost_error=False, encoding='utf-8')
    except segno.DataOverflowError:
        raise HTTPException(422, 'Too much data for a QR code - shorten it or lower ecc')
    px = (qr.symbol_size(border=r.border)[0]) * r.scale
    caption = r.caption.strip()
    c = caption_layout(caption, qr.symbol_size(border=0)[0], r.border, r.caption_pos) if caption else None
    if px + (c['band'] * r.scale if c else 0) > MAX_PX:
        raise HTTPException(422, f'Image would be {px}px wide, the limit is {MAX_PX}px - lower scale or border')
    light = None if r.bg == 'transparent' else hexcolor(r.bg)
    buf = io.BytesIO()
    kw = dict(scale=r.scale, border=r.border, dark=hexcolor(r.fg), light=light)
    custom = c or r.style != 'square'
    if custom and r.format == 'svg':
        buf.write(svg_image(qr, r, caption, c).encode())
    elif custom:
        png_image(qr, r, caption, c).save(buf, 'png')
    elif r.format == 'svg':
        qr.save(buf, kind='svg', xmldecl=False, svgns=True, **kw)
    else:
        qr.save(buf, kind='png', **kw)
    media = 'image/svg+xml' if r.format == 'svg' else 'image/png'
    headers = {'Cache-Control': 'public, max-age=86400'}
    if r.download:
        headers['Content-Disposition'] = f'attachment; filename="qr-{name}.{r.format}"'
    return Response(buf.getvalue(), media_type=media, headers=headers)


def build(text_fn):
    """Run a payload builder, turning ValueError into HTTP 422."""
    try:
        return text_fn()
    except ValueError as e:
        raise HTTPException(422, str(e))


IMAGE = {200: {'description': 'The QR code image.', 'content': {'image/svg+xml': {}, 'image/png': {}}}}


def endpoint(path, name, summary, description, model, make):
    """Register GET (query params) and POST (JSON body) for one payload type."""
    def get(q: Annotated[model, Query()]):
        return render(build(lambda: make(q)), q, name)

    def post(q: model):
        return render(build(lambda: make(q)), q, name)

    app.get(path, summary=summary, description=description, responses=IMAGE, tags=['QR'])(get)
    app.post(path, summary=summary + ' (JSON body)', description=description + '\n\nSame fields as the GET query parameters, sent as JSON.',
             responses=IMAGE, tags=['QR'])(post)


class Raw(Render):
    data: str = Field(..., min_length=1, max_length=MAX_DATA, examples=['https://example.com'],
                      description='Text or URL to encode, up to 2000 characters (UTF-8).')


endpoint('/api/qr', 'text', 'QR code from raw data',
         'Encodes `data` as is. Numeric and alphanumeric text automatically uses the denser QR modes.',
         Raw, lambda q: q.data)


class Wifi(Render):
    ssid: str = Field(..., min_length=1, max_length=32, examples=['Home WiFi'], description='Network name.')
    password: str = Field('', max_length=63, examples=['secret123'], description='Password. Ignored when `security` is `nopass`.')
    security: Literal['WPA', 'WEP', 'nopass'] = Field('WPA', description='`WPA` (also WPA2/WPA3), `WEP` or `nopass` for an open network.')
    hidden: bool = Field(False, description='Set for a hidden network (SSID not broadcast).')


endpoint('/api/qr/wifi', 'wifi', 'Wi-Fi network QR code',
         'Phones that scan it offer to join the network (`WIFI:` format).',
         Wifi, lambda q: payloads.wifi(q.ssid, q.password, q.security, q.hidden))


class Contact(Render):
    first: str = Field('', max_length=100, examples=['Jan'], description='First name.')
    last: str = Field('', max_length=100, examples=['Novak'], description='Last name.')
    org: str = Field('', max_length=100, examples=['Example s.r.o.'], description='Organization.')
    title: str = Field('', max_length=100, examples=['Engineer'], description='Job title.')
    tel: str = Field('', max_length=40, examples=['+420123456789'], description='Mobile phone number.')
    email: str = Field('', max_length=200, examples=['jan@example.com'], description='E-mail address.')
    url: str = Field('', max_length=300, examples=['https://example.com'], description='Website.')
    adr: str = Field('', max_length=300, examples=['Main St 1, Praha'], description='Address as one line.')


endpoint('/api/qr/contact', 'contact', 'Contact (vCard) QR code',
         'A vCard 3.0 contact card. At least one field is required.',
         Contact, lambda q: payloads.contact(q.first, q.last, q.org, q.title, q.tel, q.email, q.url, q.adr))


class Email(Render):
    to: str = Field(..., min_length=1, max_length=200, examples=['hello@example.com'], description='Recipient address.')
    subject: str = Field('', max_length=300, examples=['Hello'], description='Subject line.')
    body: str = Field('', max_length=1000, examples=['Hi there'], description='Message body.')


endpoint('/api/qr/email', 'email', 'E-mail QR code',
         'Opens a new message in the mail app (`mailto:`).',
         Email, lambda q: payloads.email(q.to, q.subject, q.body))


class Sms(Render):
    to: str = Field(..., min_length=1, max_length=40, examples=['+420123456789'], description='Phone number.')
    body: str = Field('', max_length=500, examples=['Hello'], description='Message text.')


endpoint('/api/qr/sms', 'sms', 'SMS QR code',
         'Opens a new text message (`SMSTO:`).',
         Sms, lambda q: payloads.sms(q.to, q.body))


class Tel(Render):
    number: str = Field(..., min_length=1, max_length=40, examples=['+420 123 456 789'],
                        description='Phone number. Spaces, brackets and dashes are removed.')


endpoint('/api/qr/tel', 'tel', 'Phone number QR code',
         'Starts a call (`tel:`).',
         Tel, lambda q: payloads.tel(q.number))


class Geo(Render):
    lat: float = Field(..., ge=-90, le=90, examples=[50.0755], description='Latitude in decimal degrees.')
    lon: float = Field(..., ge=-180, le=180, examples=[14.4378], description='Longitude in decimal degrees.')


endpoint('/api/qr/geo', 'geo', 'Location QR code',
         'Opens the location in a maps app (`geo:`).',
         Geo, lambda q: payloads.geo(q.lat, q.lon))


class Pay(Render):
    account: str = Field(..., min_length=1, max_length=60, examples=['19-2000145399/0800', 'CZ6508000000192000145399'],
                         description='Czech account `[prefix-]number/bank` (converted to IBAN, mod 11 checked) or any IBAN (mod 97 checked).')
    amount: str = Field('', max_length=20, examples=['150.50'],
                        description='Amount, 0.01 to 9999999.99. Comma or dot as decimal separator. Empty means the payer enters it.')


class QrPlatba(Pay):
    currency: Literal['CZK', 'EUR', 'USD', 'GBP', 'PLN'] = Field('CZK', description='Currency code.')
    due: date | None = Field(None, examples=['2026-12-31'], description='Due date, `YYYY-MM-DD`.')
    vs: str = Field('', max_length=20, examples=['1234567890'], description='Variable symbol, digits only (max 10).')
    ss: str = Field('', max_length=20, description='Specific symbol, digits only (max 10).')
    ks: str = Field('', max_length=20, description='Constant symbol, digits only (max 10).')
    message: str = Field('', max_length=200, examples=['Invoice 2026001'],
                         description='Payment message. Diacritics and `*` are removed, cut to 60 characters.')
    name: str = Field('', max_length=100, examples=['Jan Novak'],
                      description='Recipient name. Diacritics and `*` are removed, cut to 35 characters.')


endpoint('/api/qr/qr-platba', 'qr-platba', 'Czech QR Platba payment QR code',
         'Czech payment standard (`SPD*1.0*...`) read by all Czech banking apps. A Czech account number is converted to IBAN and validated.',
         QrPlatba, lambda q: payloads.qr_platba(q.account, q.amount, q.currency, q.due, q.vs, q.ss, q.ks, q.message, q.name))


class Sepa(Pay):
    name: str = Field(..., min_length=1, max_length=100, examples=['Jan Novak'], description='Recipient name (required, max 70 characters).')
    bic: str = Field('', max_length=11, examples=['GIBACZPX'], description='BIC of the recipient bank, optional.')
    message: str = Field('', max_length=200, examples=['Invoice 2026001'], description='Remittance text, cut to 140 characters.')


endpoint('/api/qr/sepa', 'sepa', 'SEPA (EPC) payment QR code',
         'European Payments Council QR code (`BCD` v002), EUR only.',
         Sepa, lambda q: payloads.sepa(q.account, q.amount, q.name, q.bic, q.message))


@app.get('/api/health', tags=['Meta'], summary='Health check')
def health():
    return {'status': 'ok'}

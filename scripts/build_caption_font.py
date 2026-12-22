#!/usr/bin/env python3
"""Change the caption font: python3 scripts/build_caption_font.py path/to/font.ttf

Copies the font to api/fonts/caption.ttf and writes its outlines to src/tools/qr/caption-font.json, used by
the site and the API SVG output. The API picks both up on its own, no deploy needed.
Needs fonttools: pip install fonttools
"""
import json
import shutil
import sys
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
CHARS = [*range(0x20, 0x7f), *range(0xa0, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20ac]


class Pen(BasePen):
    """Absolute M/L/Q/Z commands only, y pointing down."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.d = []

    def _pt(self, p):
        return f'{round(p[0])} {round(-p[1])}'

    def _moveTo(self, p):
        self.d.append('M' + self._pt(p))

    def _lineTo(self, p):
        self.d.append('L' + self._pt(p))

    def _qCurveToOne(self, c, p):
        self.d.append(f'Q{self._pt(c)} {self._pt(p)}')

    def _closePath(self):
        self.d.append('Z')

    def _endPath(self):
        self.d.append('Z')


shutil.copyfile(sys.argv[1], ROOT / 'api/fonts/caption.ttf')
font = TTFont(sys.argv[1])
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
table = {}
for code in CHARS:
    if code not in cmap:
        continue
    pen = Pen(glyphs)
    glyphs[cmap[code]].draw(pen)
    table[chr(code)] = [glyphs[cmap[code]].width, ''.join(pen.d)]

out = {'em': font['head'].unitsPerEm, 'cap': font['OS/2'].sCapHeight, 'glyphs': table}
(ROOT / 'src/tools/qr/caption-font.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
print(len(table), 'glyphs, missing:', [hex(c) for c in CHARS if c not in cmap])

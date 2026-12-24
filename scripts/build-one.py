"""Draws src/fonts/one.ttf and one-wide.ttf: a digit 1 with a flag, and nothing else.

Routed Gothic's own 1 is a bare stroke, so "11x9" reads as "llx9". CSS uses these
fonts for that single character. Needs fonttools:

    python3 scripts/build-one.py
"""

import math
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

FONTS = Path(__file__).parent.parent / "src/fonts"


def bounds(font, char):
    glyphs = font.getGlyphSet()
    name = font.getBestCmap()[ord(char)]
    pen = BoundsPen(glyphs)
    glyphs[name].draw(pen)
    return pen.bounds, font["hmtx"][name][0]


def stroke(pen, points, width):
    """A line of even weight with round ends and corners, like a routed groove."""
    r = width / 2
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        a = math.atan2(y1 - y0, x1 - x0)
        outline = []
        for cx, cy, start in ((x1, y1, a - math.pi / 2), (x0, y0, a + math.pi / 2)):
            for i in range(13):
                t = start + math.pi * i / 12
                outline.append((round(cx + r * math.cos(t)), round(cy + r * math.sin(t))))
        outline.reverse()  # TrueType outlines run clockwise
        pen.moveTo(outline[0])
        for p in outline[1:]:
            pen.lineTo(p)
        pen.closePath()


def build(source, target, family, reach):
    font = TTFont(FONTS / source)
    (left, bottom, right, top), advance = bounds(font, "1")
    weight = right - left  # the bare 1 is exactly one stroke wide
    r = weight / 2
    height = top - bottom
    flag = height * reach
    stem = left + r + flag * 0.9

    pen = TTGlyphPen(None)
    stroke(pen, [(stem - flag, top - r - flag * 0.72), (stem, top - r), (stem, bottom + r)], weight)
    glyph = pen.glyph()
    empty = TTGlyphPen(None).glyph()

    units = font["head"].unitsPerEm
    builder = FontBuilder(units, isTTF=True)
    builder.setupGlyphOrder([".notdef", "one"])
    builder.setupCharacterMap({ord("1"): "one"})
    builder.setupGlyf({".notdef": empty, "one": glyph})
    lsb = round(stem - flag - r)
    builder.setupHorizontalMetrics({".notdef": (advance, 0), "one": (round(advance + flag * 0.9), lsb)})
    builder.setupHorizontalHeader(ascent=font["hhea"].ascent, descent=font["hhea"].descent)
    builder.setupNameTable({"familyName": family, "styleName": "Regular"})
    builder.setupOS2(sTypoAscender=font["OS/2"].sTypoAscender, sTypoDescender=font["OS/2"].sTypoDescender,
                     usWinAscent=font["OS/2"].usWinAscent, usWinDescent=font["OS/2"].usWinDescent)
    builder.setupPost()
    builder.save(FONTS / target)
    print(target, "stroke", weight, "height", height, "advance", round(advance + flag * 0.9))


build("routed-gothic.ttf", "one.ttf", "Blockulator One", 0.22)
build("routed-gothic-wide.ttf", "one-wide.ttf", "Blockulator One Wide", 0.27)

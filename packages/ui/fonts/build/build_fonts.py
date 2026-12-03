"""
Builds the app's fonts from the original Google Fonts files in ../source.

  python3 -m pip install fonttools   # once (dev machine only; nothing here ships in the app)
  python3 -I packages/ui/fonts/build/build_fonts.py

1. Nexa Bogle (../nexa-bogle/NexaBogle-Regular.ttf), a modified BBH Bogle (SIL OFL 1.1, no
   Reserved Font Name; renamed anyway so it is never mistaken for the original):
   - adds the naira sign (U+20A6): Bogle's N with two crossbars;
   - adds accented capitals for Nigerian names (Yoruba, Igbo, Hausa) and common French ones:
     grave, acute, circumflex, macron, dot above, diaeresis, dot below. BBH Bogle is a
     capitals-only font (lowercase letters are drawn as capitals), so lowercase code points
     map to the same glyphs, exactly as the original does for a-z;
   - adds zero-width combining marks (U+0300, 0301, 0302, 0304, 0307, 0308, 0323) for
     stacked Yoruba tone marks such as "ọ̀". Text shapers compose letter + mark into the
     precomposed glyph when one exists; otherwise the mark is centred over an average capital;
   - makes the ten digits the same width (tabular), and removes kerning that involves a digit,
     so money lines up in lists and tables.
2. Black Ops One (../black-ops-one/BlackOpsOne-Regular.ttf): subset to Latin, Latin Extended,
   Yoruba/Igbo letters and the punctuation we use (OFL 1.1, no Reserved Font Name).

The accent shapes are simple drawings derived from Bogle's own grave accent and full stop, not
the type designers' work. Check the proof sheet (docs/design/fonts/) after any change.
"""

import os
import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.dirname(HERE)
SRC_BOGLE = os.path.join(FONTS, "source", "BBHBogle-Regular.ttf")
SRC_BLACKOPS = os.path.join(FONTS, "source", "BlackOpsOne-Regular.ttf")
OUT_BOGLE = os.path.join(FONTS, "nexa-bogle", "NexaBogle-Regular.ttf")
OUT_BLACKOPS = os.path.join(FONTS, "black-ops-one", "BlackOpsOne-Regular.ttf")

CAP = 700  # cap height (units per em 1000)
MARK_Y = 760  # bottom of marks above capitals
BELOW_TOP = -70  # top of marks below the baseline
AVG_CAP_ADVANCE = 450  # where a lone combining mark centres (Bogle's capitals are 420-480)

DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]


def rect(pen, x0, y0, x1, y1):
    """A clockwise rectangle (TrueType outer contour direction)."""
    pen.moveTo((x0, y0))
    pen.lineTo((x0, y1))
    pen.lineTo((x1, y1))
    pen.lineTo((x1, y0))
    pen.closePath()


def bounds(font, name):
    glyf = font["glyf"]
    g = glyf[name]
    g.recalcBounds(glyf)
    return g.xMin, g.yMin, g.xMax, g.yMax


def draw_glyph(font, name, pen, transform=(1, 0, 0, 1, 0, 0)):
    rec = DecomposingRecordingPen(font.getGlyphSet())
    font.getGlyphSet()[name].draw(rec)
    rec.replay(TransformPen(pen, transform))


def add_glyph(font, name, glyph, advance, lsb=None):
    order = font.getGlyphOrder()
    if name not in order:
        order.append(name)
        font.setGlyphOrder(order)
    font["glyf"][name] = glyph
    glyph.recalcBounds(font["glyf"])
    if lsb is None:
        lsb = getattr(glyph, "xMin", 0) if glyph.numberOfContours else 0
    font["hmtx"][name] = (advance, lsb)


def map_unicode(font, codepoint, name):
    for table in font["cmap"].tables:
        if table.isUnicode():
            if codepoint > 0xFFFF and table.format == 4:
                continue
            table.cmap[codepoint] = name


def build_marks(font):
    """Mark glyphs drawn centred on x = 0, zero advance. Names end in '.cap'."""
    # Acute: Bogle's grave mirrored. Grave source: (164,569) (50,731) (243,731) (312,569).
    gx0, gx1 = 50, 312
    gcx = (gx0 + gx1) / 2
    scale = 0.85
    dy = MARK_Y - 569 * scale

    def grave_pen(mirror):
        pen = TTGlyphPen(None)
        sx = -scale if mirror else scale
        draw_glyph(font, "grave", pen, (sx, 0, 0, scale, gcx * scale if mirror else -gcx * scale, dy))
        return pen

    marks = {}
    marks["gravecomb.cap"] = grave_pen(False).glyph()
    marks["acutecomb.cap"] = grave_pen(True).glyph()

    # Dots from Bogle's full stop (21..178 square, 157 units).
    def dot(pen, cx, y0, s):
        px0, _, px1, _ = bounds(font, "period")
        pcx = (px0 + px1) / 2
        draw_glyph(font, "period", pen, (s, 0, 0, s, cx - pcx * s, y0))

    pen = TTGlyphPen(None)
    dot(pen, 0, MARK_Y, 0.85)
    marks["dotaccentcomb.cap"] = pen.glyph()

    pen = TTGlyphPen(None)
    dot(pen, 0, BELOW_TOP - 157 * 0.85, 0.85)
    marks["dotbelowcomb.cap"] = pen.glyph()

    pen = TTGlyphPen(None)
    dot(pen, -95, MARK_Y, 0.75)
    dot(pen, 95, MARK_Y, 0.75)
    marks["dieresiscomb.cap"] = pen.glyph()

    pen = TTGlyphPen(None)
    rect(pen, -150, MARK_Y + 10, 150, MARK_Y + 100)
    marks["macroncomb.cap"] = pen.glyph()

    # Circumflex: Bogle's ^ (30..492 x 302..700) scaled to accent size.
    cx0, cy0, cx1, _ = bounds(font, "asciicircum")
    s = 0.5
    pen = TTGlyphPen(None)
    draw_glyph(font, "asciicircum", pen, (s, 0, 0, s, -(cx0 + cx1) / 2 * s, MARK_Y - cy0 * s))
    marks["circumflexcomb.cap"] = pen.glyph()

    for name, glyph in marks.items():
        add_glyph(font, name, glyph, 0)
    return marks


def build_naira(font):
    n_adv, _ = font["hmtx"]["N"]
    pen = TTGlyphPen(None)
    draw_glyph(font, "N", pen)
    bar = 88  # a little lighter than the E's arms (139) so the N stays readable
    for y in (205, 410):
        rect(pen, 6, y, n_adv - 6, y + bar)
    add_glyph(font, "uni20A6", pen.glyph(), n_adv)
    map_unicode(font, 0x20A6, "uni20A6")


def composite(font, name, parts, advance):
    """A glyph made of (glyphName, dx, dy) parts, flattened into plain outlines. Real
    TrueType composites were tried first: Chrome (and so likely Android's Skia) dropped a
    stacked mark at some sizes, so every added glyph is a simple glyph."""
    pen = TTGlyphPen(None)
    for part, dx, dy in parts:
        draw_glyph(font, part, pen, (1, 0, 0, 1, int(round(dx)), int(round(dy))))
    add_glyph(font, name, pen.glyph(), advance)


ACCENTED = {
    # mark: [(capital, upper code point, lower code point), ...]
    "gravecomb.cap": [("A", 0xC0, 0xE0), ("E", 0xC8, 0xE8), ("I", 0xCC, 0xEC), ("O", 0xD2, 0xF2),
                      ("U", 0xD9, 0xF9), ("N", 0x1F8, 0x1F9)],
    "acutecomb.cap": [("A", 0xC1, 0xE1), ("E", 0xC9, 0xE9), ("I", 0xCD, 0xED), ("O", 0xD3, 0xF3),
                      ("U", 0xDA, 0xFA), ("N", 0x143, 0x144), ("Y", 0xDD, 0xFD)],
    "circumflexcomb.cap": [("A", 0xC2, 0xE2), ("E", 0xCA, 0xEA), ("I", 0xCE, 0xEE),
                           ("O", 0xD4, 0xF4), ("U", 0xDB, 0xFB)],
    "macroncomb.cap": [("A", 0x100, 0x101), ("E", 0x112, 0x113), ("I", 0x12A, 0x12B),
                       ("O", 0x14C, 0x14D), ("U", 0x16A, 0x16B)],
    "dieresiscomb.cap": [("A", 0xC4, 0xE4), ("E", 0xCB, 0xEB), ("I", 0xCF, 0xEF),
                         ("O", 0xD6, 0xF6), ("U", 0xDC, 0xFC)],
    "dotaccentcomb.cap": [("N", 0x1E44, 0x1E45)],
    "dotbelowcomb.cap": [("E", 0x1EB8, 0x1EB9), ("O", 0x1ECC, 0x1ECD), ("S", 0x1E62, 0x1E63),
                         ("I", 0x1ECA, 0x1ECB), ("U", 0x1EE4, 0x1EE5), ("A", 0x1EA0, 0x1EA1)],
}

COMBINING = {
    0x0300: "gravecomb.cap",
    0x0301: "acutecomb.cap",
    0x0302: "circumflexcomb.cap",
    0x0304: "macroncomb.cap",
    0x0307: "dotaccentcomb.cap",
    0x0308: "dieresiscomb.cap",
    0x0323: "dotbelowcomb.cap",
}

SPACING = {  # spacing accents typed on their own: ´ ¨ ¯
    0x00B4: ("acute", "acutecomb.cap"),
    0x00A8: ("dieresis", "dieresiscomb.cap"),
    0x00AF: ("macron", "macroncomb.cap"),
}


def build_accents(font):
    for mark, letters in ACCENTED.items():
        for base, upper, lower in letters:
            x0, _, x1, _ = bounds(font, base)
            adv, _ = font["hmtx"][base]
            name = f"uni{upper:04X}"
            composite(font, name, [(base, 0, 0), (mark, (x0 + x1) / 2, 0)], adv)
            map_unicode(font, upper, name)
            map_unicode(font, lower, name)

    # Ẹ́ Ọ̀ etc. are composed by the shaper from a precomposed letter + combining mark.
    for cp, mark in COMBINING.items():
        name = f"uni{cp:04X}"
        composite(font, name, [(mark, -AVG_CAP_ADVANCE / 2, 0)], 0)
        map_unicode(font, cp, name)

    for cp, (name, mark) in SPACING.items():
        composite(font, name, [(mark, 160, 0)], 320)
        map_unicode(font, cp, name)


# Yoruba and Igbo stack a tone mark on a dot-below vowel (Ọ̀ Ẹ́ Ị̄) and put tones on
# syllabic M and N. Unicode has no single character for these, so they arrive as letter +
# combining mark. A ligature in 'ccmp' swaps the pair for one ready-made glyph: renderers
# tested here (FreeType in Chrome and Pillow) sometimes dropped a separate zero-width mark.
STACK_BASES = {"uni1EB8": "Ẹ", "uni1ECC": "Ọ", "uni1ECA": "Ị", "uni1EE4": "Ụ", "M": "M", "N": "N"}
STACK_TONES = {0x0300: "gravecomb.cap", 0x0301: "acutecomb.cap", 0x0304: "macroncomb.cap"}


def build_tone_stacks(font):
    from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

    cmap = font.getBestCmap()
    subs = []
    for base in STACK_BASES:
        root = base if base in ("M", "N") else {"uni1EB8": "E", "uni1ECC": "O", "uni1ECA": "I", "uni1EE4": "U"}[base]
        x0, _, x1, _ = bounds(font, root)
        adv, _ = font["hmtx"][base]
        for cp, mark in STACK_TONES.items():
            if base == "N" and cp in (0x0300, 0x0301):
                continue  # Ǹ and Ń are precomposed characters already
            name = f"{base}_uni{cp:04X}"
            composite(font, name, [(base, 0, 0), (mark, (x0 + x1) / 2, 0)], adv)
            subs.append(f"    sub {base} {cmap[cp]} by {name};")
            if base in ("M", "N"):  # lowercase m and n are their own (identical) glyphs
                subs.append(f"    sub {base.lower()} {cmap[cp]} by {name};")
    marks = " ".join(sorted({cmap[cp] for cp in COMBINING}))
    fea = (
        "languagesystem DFLT dflt;\nlanguagesystem latn dflt;\n"
        "feature ccmp {\n" + "\n".join(subs) + "\n} ccmp;\n"
        f"table GDEF {{ GlyphClassDef , , [{marks}], ; }} GDEF;\n"
    )
    # Replaces GSUB: the original only had 'aalt' and the stylistic set 'ss01', which the
    # app never turns on. GPOS (kerning) is untouched.
    addOpenTypeFeaturesFromString(font, fea, tables=["GSUB", "GDEF"])
    return len(subs)


def tabular_digits(font):
    hmtx = font["hmtx"]
    width = max(hmtx[d][0] for d in DIGITS)
    glyf = font["glyf"]
    for d in DIGITS:
        adv, lsb = hmtx[d]
        shift = (width - adv) // 2
        g = glyf[d]
        if g.isComposite():
            for c in g.components:
                c.x += shift
        else:
            coords = g.coordinates
            for i in range(len(coords)):
                x, y = coords[i]
                coords[i] = (x + shift, y)
        g.recalcBounds(glyf)
        hmtx[d] = (width, g.xMin)

    # Kerning that involves a digit would undo the equal widths.
    digits = set(DIGITS)
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for st in lookup.SubTable:
            if st.Format == 1:
                glyphs = st.Coverage.glyphs
                for first, pairset in zip(glyphs, st.PairSet):
                    records = [
                        r for r in pairset.PairValueRecord
                        if first not in digits and r.SecondGlyph not in digits
                    ]
                    pairset.PairValueRecord = records
                    pairset.PairValueCount = len(records)
            # Format 2 (class kerning) puts no digit in a kerned class (checked at build time).
            elif st.Format == 2:
                assert all(st.ClassDef2.classDefs.get(d, 0) == 0 for d in DIGITS)
                assert not any(d in st.Coverage.glyphs for d in DIGITS)
    return width


def rename(font, family, postscript, note):
    name = font["name"]
    version = "Version 1.000; Nexa Hub build 1"
    for rec in list(name.names):
        if rec.nameID in (1, 16):
            name.setName(family, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 3:
            name.setName(f"{postscript};nexa-hub", 3, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 4:
            name.setName(f"{family} Regular", 4, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 5:
            name.setName(version, 5, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 6:
            name.setName(postscript, 6, rec.platformID, rec.platEncID, rec.langID)
        elif rec.nameID == 0:
            text = rec.toUnicode()
            if note not in text:
                name.setName(f"{text} {note}", 0, rec.platformID, rec.platEncID, rec.langID)


def build_bogle():
    font = TTFont(SRC_BOGLE)
    build_naira(font)
    build_marks(font)
    build_accents(font)
    stacks = build_tone_stacks(font)
    width = tabular_digits(font)
    rename(
        font,
        "Nexa Bogle",
        "NexaBogle-Regular",
        "Modified 2026 for Nexa Hub: naira sign, accented capitals, combining marks, tabular digits.",
    )
    font["OS/2"].recalcUnicodeRanges(font)
    font["OS/2"].usFirstCharIndex = min(font.getBestCmap())
    font["OS/2"].usLastCharIndex = min(max(font.getBestCmap()), 0xFFFF)
    font.save(OUT_BOGLE)
    print(f"Nexa Bogle: {len(font.getGlyphOrder())} glyphs, {stacks} tone stacks, digits {width} units wide -> {OUT_BOGLE}")


BLACKOPS_UNICODES = (
    list(range(0x20, 0x7F))  # Basic Latin
    + list(range(0xA0, 0x180))  # Latin-1 + Latin Extended-A
    + [0x1F8, 0x1F9, 0x20A6, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026,
       0x2212, 0x20AC]
    + [0x300, 0x301, 0x302, 0x304, 0x307, 0x308, 0x323]
    # Yoruba and Igbo letters from Latin Extended Additional: Ạ ạ Ṅ ṅ Ṣ ṣ Ẹ ẹ Ị ị Ọ ọ Ụ ụ
    + [0x1EA0, 0x1EA1, 0x1E44, 0x1E45, 0x1E62, 0x1E63, 0x1EB8, 0x1EB9, 0x1ECA, 0x1ECB,
       0x1ECC, 0x1ECD, 0x1EE4, 0x1EE5]
)


def build_blackops():
    font = TTFont(SRC_BLACKOPS)
    options = Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    options.hinting = False  # only used at 24 px and up, where hinting adds size, not clarity
    sub = Subsetter(options)
    sub.populate(unicodes=BLACKOPS_UNICODES)
    sub.subset(font)
    font.save(OUT_BLACKOPS)
    print(f"Black Ops One: {len(font.getGlyphOrder())} glyphs -> {OUT_BLACKOPS}")


if __name__ == "__main__":
    build_bogle()
    build_blackops()
    for path in (OUT_BOGLE, OUT_BLACKOPS):
        print(f"  {os.path.basename(path)}: {os.path.getsize(path) / 1024:.1f} KB")
    sys.exit(0)

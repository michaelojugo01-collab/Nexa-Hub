"""
Proof sheet for the built fonts (needs fonttools + pillow with raqm, i.e. HarfBuzz shaping):

  python3 -I packages/ui/fonts/build/proof.py docs/design/fonts/fonts-proof.png

Desktop rendering: good for checking shapes, accents and alignment, NOT a substitute for
reading the text on a low-end Android phone.
"""

import os
import sys

from PIL import Image, ImageDraw, ImageFont

FONTS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOGLE = os.path.join(FONTS, "nexa-bogle", "NexaBogle-Regular.ttf")
BLACKOPS = os.path.join(FONTS, "black-ops-one", "BlackOpsOne-Regular.ttf")
ORIGINAL = os.path.join(FONTS, "source", "BBHBogle-Regular.ttf")

S = 2  # render at 2x
BG = {"dark": (8, 9, 10), "light": (247, 248, 249)}
FG = {"dark": (245, 246, 247), "light": (10, 10, 11)}
MUTED = {"dark": (169, 174, 181), "light": (78, 83, 90)}

GLYPHS = "₦ 0123456789 , . @ # % + − × \" ' “ ” ‘ ’ – — … •"
NAMES = [
    "Adébáyọ̀ Olúwaṣẹ́un",
    "Chínọ̀nsọ́ Ọ̀kọ̀",
    "Ọ̀ṣun · Ṣadé · Ìyábọ̀ · Ẹ̀kọ́",
    "Ṅnọ̀rọ̀ · Ńdùbúísí · Àìná · Ìfẹ́",
    "Zoë · Hélène · Jérôme · Ūmar",
]
AMOUNTS = ["₦4,500", "₦12,000", "₦1,111.11", "₦250,000", "₦9,999,999.50"]


def font(path, size):
    return ImageFont.truetype(path, size * S, layout_engine=ImageFont.Layout.RAQM)


def panel(theme, width, height):
    im = Image.new("RGB", (width * S, height * S), BG[theme])
    d = ImageDraw.Draw(im)
    fg, muted = FG[theme], MUTED[theme]
    label = font(BOGLE, 11)
    y = 16

    def text(x, size, s, path=BOGLE, color=fg, anchor="la"):
        nonlocal y
        d.text((x * S, y * S), s, font=font(path, size), fill=color, anchor=anchor)

    text(16, 11, f"NEXA BOGLE · {theme.upper()}", color=muted)
    y += 22
    for size in (12, 14, 16, 24):
        text(16, 11, f"{size} PX", color=muted)
        y += 16
        text(16, size, GLYPHS)
        y += int(size * 1.5)
        for n in NAMES[:3]:
            text(16, size, n)
            y += int(size * 1.4)
        y += 10
    for n in NAMES[3:]:
        text(16, 16, n)
        y += 24

    y += 8
    text(16, 11, "MONEY, RIGHT-ALIGNED (TABULAR DIGITS)", color=muted)
    y += 18
    for a in AMOUNTS:
        text(16, 16, "TOTAL")
        d.text(((width - 16) * S, y * S), a, font=font(BOGLE, 16), fill=fg, anchor="ra")
        y += 24
    y += 6
    text(16, 40, "₦4,500")
    y += 56

    text(16, 11, "BLACK OPS ONE (ACCENT, 24 PX AND UP)", color=muted)
    y += 18
    text(16, 40, "NEXA HUB", path=BLACKOPS)
    y += 52
    text(16, 28, "Payment received!", path=BLACKOPS)
    y += 40
    text(16, 24, "First sale · Ọ̀ṣun ₦4,500", path=BLACKOPS)
    return im


def main(out):
    w, h = 400, 1010
    a, b = panel("dark", w, h), panel("light", w, h)
    sheet = Image.new("RGB", (a.width * 2, a.height), (0, 0, 0))
    sheet.paste(a, (0, 0))
    sheet.paste(b, (a.width, 0))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out, optimize=True)
    print("proof ->", out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "fonts-proof.png")

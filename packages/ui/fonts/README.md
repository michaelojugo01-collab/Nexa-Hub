# Fonts

One set of font files for the app (embedded at build time by the `expo-font` config plugin),
the public web pages (F3) and the admin panel.

| File                                    | Family / PostScript name              | Use                                                                   | Size  |
| --------------------------------------- | ------------------------------------- | --------------------------------------------------------------------- | ----- |
| `nexa-bogle/NexaBogle-Regular.ttf`      | Nexa Bogle / `NexaBogle-Regular`      | Interface: titles, headers, labels, buttons, tabs, prices and numbers | 20 KB |
| `black-ops-one/BlackOpsOne-Regular.ttf` | Black Ops One / `BlackOpsOne-Regular` | The single accent, only through `AccentText` (24 px and up)           | 78 KB |

Long and user-written text (descriptions, chat, helper and error lines, legal text) uses the
phone's own font (Roboto / San Francisco): no download, every character covered.

## Licences

Both fonts are under the SIL Open Font License 1.1. Each folder holds its `OFL.txt`.
`source/` keeps the unmodified Google Fonts files and their licences, so the build can be
repeated.

- **Nexa Bogle** is a modified version of **BBH Bogle** (Copyright 2025 The BBH Project
  Authors). The licence declares no Reserved Font Name; it is renamed anyway so it is never
  mistaken for the original. Changes are listed in `nexa-bogle/FONTLOG.txt`.
- **Black Ops One** (Copyright 2022 The Black-Ops Project Authors) is subset (fewer
  characters, hinting removed); the name is unchanged (no Reserved Font Name).

## Rebuild

```sh
python3 -m pip install fonttools pillow   # dev machine only; nothing here ships in the app
python3 -I packages/ui/fonts/build/build_fonts.py
python3 -I packages/ui/fonts/build/proof.py docs/design/fonts/fonts-proof.png
```

Then check the proof sheet, and the Design tab on the Components screen on a real phone.

## Rules

- BBH Bogle (and so Nexa Bogle) is **capitals only**: lowercase letters are drawn as capitals.
- It has **one weight**. Never set `fontWeight` on it: on Android, asking for a weight a custom
  font doesn't have can silently switch to the system font. Lint blocks it.
- Its digits are the **same width** (tabular), so amounts line up when right-aligned.
- Black Ops One is a stencil face: never below 24 px, never for body text, buttons, labels or
  prices in lists.

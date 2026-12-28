#!/usr/bin/env python3
"""
The lyrics' letterings for the headset: src/companion/lyricfonts.js, made from src/renderer/fonts. The Quest app can only
be handed code over Wi-Fi, so the fonts go along inside one: only the letters words are written with (Latin), under
Stagehand's own names, as their licence asks of a changed copy.   python3 tools/lyric-fonts.py   (needs fontTools)
"""
import base64, io, os
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FONTS = [('poster', 'Stagehand Poster', 'AlfaSlabOne-Regular.ttf'), ('spray', 'Stagehand Spray', 'Knewave-Regular.ttf'), ('napkin', 'Stagehand Napkin', 'GochiHand-Regular.ttf'), ('setlist', 'Stagehand Typewriter', 'LiberationMono-Bold.ttf')]
LETTERS = [*range(0x20, 0x7F), *range(0xA0, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x266A]

out = []
for key, family, name in FONTS:
    font = TTFont(os.path.join(ROOT, 'src', 'renderer', 'fonts', name))
    o = subset.Options()
    o.hinting = False
    o.layout_features = ['kern', 'mark', 'mkmk', 'ccmp']
    o.name_IDs = [0, 1, 2, 4, 6, 13, 14]
    o.notdef_outline = True
    s = subset.Subsetter(o)
    s.populate(unicodes=LETTERS)
    s.subset(font)
    for n in font['name'].names:
        if n.nameID in (1, 4):
            n.string = family
        elif n.nameID == 6:
            n.string = family.replace(' ', '')
    b = io.BytesIO()
    font.save(b)
    text = base64.b64encode(b.getvalue()).decode()
    print(name, len(b.getvalue()), 'bytes')
    out.append(f"  {key}: ['{family}', '{text}'],")
with open(os.path.join(ROOT, 'src', 'companion', 'lyricfonts.js'), 'w', newline='\n') as f:
    f.write("""/**
 * The lyrics' letterings, for the headset (made by tools/lyric-fonts.py, not by hand): [the name it goes by, the font].
 * Alfa Slab One, Knewave, Gochi Hand and Liberation Mono, cut down to the letters words need and renamed, under the SIL
 * Open Font License 1.1 (the licences: src/renderer/fonts).
 */
export const FONTS = {
""" + '\n'.join(out) + "\n};\n")

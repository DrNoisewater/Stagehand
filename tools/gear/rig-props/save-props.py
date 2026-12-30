"""Trims the speaker and the mic and saves them for the app, with the shape each one has.
  python save-props.py <folder with monitor.png and mic.png>"""
import os, sys
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/renderer/art/rig')
os.makedirs(OUT, exist_ok=True)
for name, tall in (('monitor', 460), ('mic', 460)):
    im = Image.open(os.path.join(sys.argv[1], name + '.png')).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 10 else 0).getbbox()
    c = im.crop(box)
    s = min(1, tall / c.height)
    c = c.resize((round(c.width * s), round(c.height * s)), Image.LANCZOS)
    c.save(os.path.join(OUT, name + '.avif'), 'AVIF', quality=62, speed=4)
    print(name, c.size, 'aspect', round(c.width / c.height, 4), 'cut', [round(v, 3) for v in (box[0] / im.width, box[1] / im.height, box[2] / im.width, box[3] / im.height)])

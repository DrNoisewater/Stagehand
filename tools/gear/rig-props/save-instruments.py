"""Trims the guitars and basses that guitars.py shot and saves them for the app, with each one's shape and where its
cable goes in (paste what it prints into src/renderer/js/myguitar.js). Two basses are also saved in other colours.
  python -I save-instruments.py <folder with <model>.png>"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/renderer/art/rig')
# id: picture, the socket in it, colour change
SET = {
    'sunburst': ('8cb0c876', (455, 1085), None), 'black': ('80989fc2', (300, 754), None), 'red': ('fbfb1afe', (302, 768), None), 'walnut': ('5d5e8d32', (280, 771), None),
    'hollow': ('602a07ce', (340, 780), None), 'cream': ('d74748f4', (275, 767), None), 'darkred': ('85fc0625', (338, 765), None), 'green': ('b11676c2', (320, 806), None),
    'pointy': ('1d52c72e', (355, 755), None), 'acoustic': ('4044fb48', (325, 800), None),
    'bass-white': ('d1f04fc9', (409, 1088), None), 'bass-seafoam': ('d1f04fc9', (409, 1088), ('paint', (.50, .80, .70))), 'bass-black': ('d1f04fc9', (409, 1088), ('paint', (.085, .08, .085))),
    'bass-red': ('494141ea', (325, 790), None), 'bass-blue': ('494141ea', (325, 790), ('hue', (.06, .20, .62))),
}
def paint(a, how, col):
    rgb = a[..., :3].astype(float) / 255
    hi, lo = rgb.max(-1), rgb.min(-1)
    yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]
    if how == 'paint':  # the white body, not its metal, its fretboard or the peace sign
        m = np.clip((lo - .50) / .16, 0, 1) * np.clip((.16 - (hi - lo)) / .06, 0, 1) * (yy > 600) * ~((xx > 272) & (xx < 362) & (yy > 1055) & (yy < 1112)) * ~((xx > 286) & (xx < 352) & (yy < 830))
        for x, y in ((429, 995), (434, 1045)): m = m * (np.hypot(xx - x, yy - y) > 14)
        out = rgb * np.array(col) * 1.12 + np.clip(lo[..., None] - .90, 0, 1) * .5
    else:  # the red body and headstock: its shine stays white
        m = np.clip((hi - lo - .30) / .15, 0, 1) * (rgb[..., 0] > rgb[..., 1] * 1.6) * (rgb[..., 0] > rgb[..., 2] * 1.6)
        out = np.array(col) * (hi - lo)[..., None] * 1.05 + lo[..., None]
    a = a.copy()
    a[..., :3] = np.clip((rgb * (1 - m[..., None]) + out * m[..., None]) * 255, 0, 255)
    return a
for name, (src, jack, colour) in SET.items():
    im = Image.open(os.path.join(sys.argv[1], src + '.png')).convert('RGBA')
    if name == 'sunburst':  # its loose string ends
        a = im.getchannel('A')
        for box in ((0, 0, 620, 84), (0, 84, 266, 106), (348, 84, 620, 106), (0, 106, 240, 200), (377, 106, 620, 200)):
            ImageDraw.Draw(a).rectangle(box, fill=0)
        im.putalpha(a)
    if colour:
        im = Image.fromarray(paint(np.array(im), *colour))
    b = im.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
    c = im.crop(b)
    c = c.resize((round(c.width * 800 / c.height), 800), Image.LANCZOS)
    c.save(os.path.join(OUT, name + '.avif'), 'AVIF', quality=64, speed=4)
    print(f"{name} {(b[2] - b[0]) / (b[3] - b[1]):.4f} {(jack[0] - b[0]) / (b[2] - b[0]):.3f} {(jack[1] - b[1]) / (b[3] - b[1]):.3f}")

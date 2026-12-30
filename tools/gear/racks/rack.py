"""The studio rack units, built and photographed: a metal faceplate with everything that is really on it (Blender's bpy).
  python -I rack.py <Rack_Key> <out.png> <width px> <samples>
Each unit is one entry in UNITS: its paint, its print, its knobs (named like its real controls) and the thing you know it
by (a needle meter, tubes, tape reels, a display). It also writes <out>.json: where every knob, light and button is, in
shares of the picture, for save-racks.py. FONTS is a folder with the fonts named below: Stagehand's own (src/renderer/fonts)
and Oswald, Marcellus and Cinzel from Google Fonts (all OFL). The app's pictures were shot at 2128 32. 1 unit = 100 mm; x to the right, y up, z towards you."""
import bpy, math, sys, os, json, random
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
KEY, OUT, PX, SAMPLES = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
FONTS = os.environ.get('FONTS', os.path.dirname(os.path.abspath(__file__)))
AR, OS_, MA, CI = 'Archivo-Variable.ttf', 'Oswald.ttf', 'Marcellus-Regular.ttf', 'Cinzel.ttf'
SL, KW, MO = 'AlfaSlabOne-Regular.ttf', 'Knewave-Regular.ttf', 'LiberationMono-Bold.ttf'
W, H, MM, P = 482.6, 88.0, 0.01, 8
TMP = OUT + '.d'; os.makedirs(TMP, exist_ok=True)
WHITE, CREAM, INK, AMBER = (226, 222, 210), (238, 224, 190), (22, 20, 19), (255, 150, 40)

# name: k = its knobs (name on the print, name in the app, printed ends, stops), xs = first and last knob
U = {
 'Rack_RotaVibe': dict(paint=(92, 22, 22), tex='hammer', ink=CREAM, title=('RotaVibe', KW, 12.5), sub='ROTATING SPEAKER', knob='cream', feat='horn', xs=(-52, 158), r=13,
    k=[('RATE', 'rate', 'SLOW', 'FAST'), ('MIX', 'mix', '0', '10'), ('DEPTH', 'depth', '0', '10'), ('BALANCE', 'balance', 'HORN', 'DRUM')]),
 'Rack_StereoPhaser': dict(paint=(26, 27, 38), tex='brush', ink=WHITE, title=('STEREO PHASER', AR, 8.2, (850, 112)), sub='', knob='blk', feat='sweep', stripe=[(232, 116, 38), (206, 52, 74), (112, 52, 128)], xs=(8, 158), r=14,
    k=[('RATE', 'rate', '.1', '10 Hz'), ('MIX', 'mix', 'DRY', 'WET'), ('DEPTH', 'depth', '0', '10')]),
 'Rack_StereoTubeTrem': dict(paint=(214, 198, 160), tex='enamel', ink=(58, 34, 22), title=('Tube Trem', SL, 9.6), sub='STEREO', knob='brown', feat='tubes', xs=(18, 158), r=14,
    k=[('SPEED', 'speed', '0', '10'), ('MIX', 'mix', '0', '10'), ('WAVEFORM', 'waveform', 'wave', [-60, 0, 60])]),
 'Rack_StudioChamber': dict(paint=(38, 58, 46), tex='hammer', ink=CREAM, title=('Chamber', MA, 11), sub='STUDIO REVERB', knob='blk', feat='led', led=('3.2', 'r', 'SECONDS'), xs=(-40, 158), r=13,
    k=[('DECAY', 'decay', '.2', '6 s'), ('DIFFUSION', 'diffusion', '0', '10'), ('MIX', 'mix', 'DRY', 'WET'), ('TONE', 'tone', 'DARK', 'BRIGHT')]),
 'Rack_StudioCompressor': dict(paint=(24, 24, 25), tex='brush', ink=WHITE, title=('COMPRESSOR', OS_, 7.6, (500,)), sub='STUDIO', knob='alu', feat='vu', vu='GAIN REDUCTION', xs=(-34, 158), r=13, handles=1,
    k=[('THRESHOLD', 'threshold', '−50', '0 dB'), ('RATIO', 'ratio', ['1.5', '2', '4', '8', '20'], [-90, -45, 0, 45, 90]), ('ATTACK', 'attack', '0', '250 ms'), ('RELEASE', 'release', '10', '1000 ms')]),
 'Rack_StudioDelay': dict(paint=(24, 48, 84), tex='brush', ink=WHITE, title=('Studio Delay', AR, 8.6, (800, 88)), sub='', knob='blk', feat='two', xs=(-58, 164), r=12,
    k=[('TIME L', 'time left', '20', '1000 ms'), ('TIME R', 'time right', '20', '1000 ms'), ('FEEDBACK', 'feedback', '0', '10'), ('MIX', 'mix', 'DRY', 'WET'), ('FILTER', 'filter', 'DARK', 'BRIGHT')]),
 'Rack_StudioEQ': dict(paint=(50, 53, 57), tex='enamel', ink=WHITE, title=('PARAMETRIC EQ', OS_, 5.6, (560,)), sub='', knob='eq', feat='none', xs=(-190, 160), r=10, handles=1,
    k=[('dB', 'bass', '−12', '+12'), ('Hz', 'bass freq.', '20', '500'), ('dB', 'low-mid', '−12', '+12'), ('Hz', 'low-mid freq.', '100', '2k'), ('Q', 'low-mid "q"', 'WIDE', 'TIGHT'), ('dB', 'high-mid', '−12', '+12'), ('kHz', 'high-mid freq.', '.8', '8'), ('Q', 'high-mid "q"', 'WIDE', 'TIGHT'), ('dB', 'treble', '−12', '+12'), ('kHz', 'treble freq.', '2', '20')]),
 'Rack_StudioFlanger': dict(paint=(168, 169, 168), tex='alu', ink=INK, title=('FLANGER', AR, 10.4, (880, 122)), sub='STUDIO', knob='blk', feat='comb', xs=(-58, 162), r=12,
    k=[('RATE', 'rate', '.1', '10 Hz'), ('MIX', 'mix', 'DRY', 'WET'), ('REGEN', 'regen', '0', '10'), ('DEPTH', 'depth', '0', '10'), ('TONE', 'tone', 'DARK', 'BRIGHT')]),
 'Rack_StudioPitch': dict(paint=(22, 22, 24), tex='enamel', ink=WHITE, title=('PITCH', OS_, 10, (600,)), sub='STUDIO', knob='blk', feat='pitch', xs=(-36, 158), r=13,
    k=[('PITCH', 'pitch', '−24', '+24'), ('MIX', 'mix', 'DRY', 'WET'), ('TONE', 'tone', 'DARK', 'BRIGHT'), ('PAN', 'pan', 'L', 'R')]),
 'Rack_StudioPlate': dict(paint=(118, 130, 138), tex='hammer', ink=INK, title=('Plate Reverb', MA, 9.4), sub='', knob='blk', feat='dial', xs=(-40, 158), r=13,
    k=[('DECAY', 'decay', '1', '6 s'), ('DIFFUSION', 'diffusion', '0', '10'), ('MIX', 'mix', 'DRY', 'WET'), ('TONE', 'tone', 'DARK', 'BRIGHT')]),
 'Rack_StudioVerb': dict(paint=(28, 27, 27), tex='brush', ink=WHITE, title=('Hall Reverb', CI, 8.6, (600,)), sub='', knob='alu', feat='led', led=('2.8', 'g', 'SECONDS'), ladder=1, xs=(-40, 158), r=13,
    k=[('DECAY', 'decay', '.2', '9 s'), ('DIFFUSION', 'diffusion', '0', '10'), ('MIX', 'mix', 'DRY', 'WET'), ('TONE', 'tone', 'DARK', 'BRIGHT')]),
 'Rack_SynthFilter': dict(paint=(30, 33, 36), tex='enamel', ink=(244, 158, 60), title=('SYNTH FILTER', AR, 7.6, (820, 118)), sub='', knob='orange', feat='jacks', xs=(-62, 162), r=12,
    k=[('SENSITIVITY', 'sensitivity', '0', '10'), ('ATTACK', 'attack speed', '10', '1000 ms'), ('RELEASE', 'release speed', '10', '1000 ms'), ('FILTER', 'filter type', ['LOW', 'BAND', 'HIGH'], [-60, 0, 60]), ('MIX', 'mix', 'DRY', 'WET')]),
 'Rack_TapeEcho': dict(paint=(66, 74, 60), tex='enamel', ink=CREAM, title=('Tape Echo', SL, 7.2), sub='', knob='cream', feat='reels', xs=(-56, 162), r=12,
    k=[('TIME', 'time', '20', '2000 ms'), ('FEEDBACK', 'feedback', '0', '10'), ('MIX', 'mix', 'DRY', 'WET'), ('HI CUT', 'hi filter', '0', '10'), ('LO CUT', 'lo filter', ['0', '1', '2'], [-60, 0, 60])]),
}[KEY]
seed = sum(map(ord, KEY)); w, h = int(W * P), int(H * P)
N = len(U['k']); KX = np.linspace(*U['xs'], N); KR = U['r']; EQ = KEY == 'Rack_StudioEQ'; KY = -9 if EQ else -6
KN = [(float(x), KY) for x in KX]; BTN = (203, -13); LED = (203, 12)

# ---------------------------------------------------------------- the paint: worn, scratched, printed
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); X = xx / P - W / 2; Y = H / 2 - yy / P
def noise(sx, s, octs=4, sy=None):
    r = np.random.default_rng(seed * 100 + s); out = np.zeros((h, w), np.float32); a = 1; tot = 0; sy = sy or sx
    for o in range(octs):
        ax, ay = max(sx / 2**o, .14), max(sy / 2**o, .14)
        out += a * cv2.resize(r.standard_normal((int(H / ay) + 4, int(W / ax) + 4)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC); tot += a * a; a *= .55
    return out / np.sqrt(tot)
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
rgb = lambda c: np.array(c, np.float32) / 255
qx, qy = np.abs(X) - (W / 2 - 2), np.abs(Y) - (H / 2 - 2)
d = 2 - (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0))      # mm in from the edge
corner = np.exp(-(np.hypot(np.abs(X) - W / 2 + 2, np.abs(Y) - H / 2 + 2) / 12)**2)
slots = [(sx * 233, sy * 31.8) for sx in (-1, 1) for sy in (-1, 1)]
worn = smooth(-.05, .1, -.22 + .40 * noise(16, 1) + .30 * noise(3, 2) + .7 * corner - d * 1.0)
for sx, sy in slots:                                                                            # screws have been in and out
    q = np.hypot(np.maximum(np.abs(X - sx) - 2.4, 0), Y - sy); worn = np.maximum(worn, smooth(.1, .5, .32 + .5 * noise(2.2, 3) - np.abs(q - 5.2) * .5))
chips = np.zeros((h, w), np.float32); r0 = np.random.default_rng(seed)
for i in range(16):
    x, y = r0.uniform(-W / 2, W / 2), r0.choice([-1, 1]) * (H / 2 - abs(r0.normal(0, 3.5))); r = .15 + abs(r0.normal(0, .36)); a = np.sort(r0.uniform(0, 6.28, 11)); rr = r * r0.uniform(.5, 1.2, 11)
    cv2.fillPoly(chips, [np.stack([(x + rr * np.cos(a) * 1.5 + W / 2) * P, (H / 2 - y - rr * np.sin(a)) * P], 1).astype(np.int32)], 1., cv2.LINE_AA)
def strokes(k, ln, wd, s):
    r = np.random.default_rng(seed + s); im = np.zeros((h, w), np.float32)
    for _ in range(k):
        x, y, a, L = r.uniform(-W / 2, W / 2), r.uniform(-H / 2, H / 2), r.normal(0, .45) + (r.random() < .2) * 1.2, r.gamma(2.2, ln / 2.2); v = float(r.uniform(.3, 1))
        p0, p1 = ((x + W / 2) * P, (H / 2 - y) * P), ((x + L * math.cos(a) + W / 2) * P, (H / 2 - y - L * math.sin(a)) * P); lay = np.zeros_like(im)
        cv2.line(lay, tuple(int(q * 16) for q in p0), tuple(int(q * 16) for q in p1), v, max(1, round(wd * P)), cv2.LINE_AA, 4); im = np.maximum(im, lay)
    return im
fine = strokes(46, 26, .12, 5) * .8; deep = .85 * strokes(3, 15, .14, 6) * smooth(-1.2, -.2, noise(6, 7, 2))
raw = U['tex'] == 'alu'
bare = np.ones((h, w), np.float32) if raw else np.clip(np.maximum(np.maximum(worn, chips), smooth(.35, .8, deep)), 0, 1)

ink = Image.new('L', (w, h), 0); dr = ImageDraw.Draw(ink); px = lambda x, y: ((x + W / 2) * P, (H / 2 - y) * P)
def fnt(name, size, wt=None):
    f = ImageFont.truetype(os.path.join(FONTS, name), 300); wt and f.set_variation_by_axes(list(wt)); b = f.getbbox('H'); f = ImageFont.truetype(os.path.join(FONTS, name), int(300 * size * P / (b[3] - b[1]))); wt and f.set_variation_by_axes(list(wt)); return f
def text(s, name, size, x, y, wt=None, track=0, anchor='c', im=None):
    f = fnt(name, size, wt); ws = [f.getlength(c) for c in s]; tot = sum(ws) + track * P * (len(s) - 1); cx, cy = px(x, y); cx -= {'c': tot / 2, 'l': 0, 'r': tot}[anchor]; b = f.getbbox('H'); D = ImageDraw.Draw(im) if im else dr
    if not track: D.text((cx, cy - (b[1] + b[3]) / 2), s, 255, f); return tot / P
    for c, l in zip(s, ws): D.text((cx, cy - (b[1] + b[3]) / 2), c, 255, f); cx += l + track * P
    return tot / P
line = lambda a, b, wd=.45: dr.line([px(*a), px(*b)], fill=255, width=max(1, round(wd * P)))
LAB = dict(name=OS_, wt=(500,))
def polar(x, y, r, a): a = math.radians(a); return (x + r * math.sin(a), y + r * math.cos(a))
for (x, y), (lab, name, lo, hi) in zip(KN, U['k']):
    text(lab, OS_, 3.1 if EQ else 3.7, x, y + KR + (9.2 if EQ else 17 if isinstance(hi, list) else 11.5), (500,), .3)
    if isinstance(hi, list):
        for i, a in enumerate(hi):
            line(polar(x, y, KR + 2.4, a), polar(x, y, KR + 5, a), .5); q = polar(x, y, KR + 8.4, a)
            if lo == 'wave':
                t = np.linspace(-1, 1, 40); f = [np.sin(t * math.pi), 1 - np.abs(((t * 2 + 1) % 2) - 1) * 2, np.sign(np.sin(t * math.pi + 1e-6))][i]; dr.line([px(q[0] + 3.6 * a_, q[1] + 1.8 * b_) for a_, b_ in zip(t, f)], fill=255, width=round(.5 * P), joint='curve')
            else: text(lo[i], OS_, 2.6, q[0] + (0 if abs(a) < 50 else math.copysign(1.6, a)), q[1], (500,))
    else:
        for i in range(11): a = -135 + 27 * i; line(polar(x, y, KR + 2.2, a), polar(x, y, KR + (4.6 if i % 5 else 5.6), a), .42)
        for a, s, an in ((-135, lo, 'r'), (135, hi, 'l')):
            q = polar(x, y, KR + 6.6, a); text(s, OS_, 2.3 if EQ else 2.6, q[0] + (3 if a < 0 else -3), q[1] - 1.6, (450,), 0, 'c')
text('IN', OS_, 2.6, BTN[0], BTN[1] - 9.4, (500,))
stripes = []
if EQ:
    text(U['title'][0], U['title'][1], U['title'][2], -208, 35.5, U['title'][3], .6, 'l'); line((-150, 35.5), (186, 35.5), .4)
    for a, b, s in ((0, 1, 'LOW'), (2, 4, 'LOW MID'), (5, 7, 'HIGH MID'), (8, 9, 'HIGH')):
        m = (KX[a] + KX[b]) / 2; text(s, AR, 3.1, m, 25.8, (780, 105), .4); hw = 13 if s in ('LOW', 'HIGH') else 17
        for sx in (-1, 1): line((m + sx * hw, 25.8), (m + sx * ((KX[b] - KX[a]) / 2 + 13), 25.8), .4)
        if b < 9: line(((KX[b] + KX[b + 1]) / 2, 24), ((KX[b] + KX[b + 1]) / 2, -30), .35)
else:
    x0 = U.get('tx', -210); fw = U['title']; ty = 30 if U['feat'] not in ('sweep', 'comb', 'pitch') else 28
    size = fw[2]; tw = text(fw[0], fw[1], size, x0, ty, fw[3] if len(fw) > 3 else None, .15, 'l')
    if U['sub']: text(U['sub'], OS_, 2.7, x0 + tw + 4, ty - size / 2 + 1.35, (480,), .5, 'l')
    line((KX[0] - KR - 13, 34), (KX[0] - KR - 13, -34), .35)
if U['feat'] == 'comb':
    t = np.linspace(0, 1, 900); y = np.abs(np.cos(t * math.pi * 5.5))**.5; dr.line([px(-208 + 116 * a, -26 + 38 * b * (1 - .25 * a)) for a, b in zip(t, y)], fill=255, width=round(.9 * P), joint='curve')
    line((-210, -28), (-90, -28), .5)
if U['feat'] == 'pitch':                                                                       # an octave of keys, printed
    for i in range(14): x = -208 + i * 8.2; dr.rectangle([*px(x, -17), *px(x + 7.5, -34)], outline=255, width=round(.4 * P))
    for i in range(14):
        if i % 7 not in (2, 6): x = -208 + i * 8.2 + 5.6; dr.rectangle([*px(x, -17), *px(x + 4.4, -27)], fill=255)
if U.get('stripe'):
    for i, c in enumerate(U['stripe']):
        im = Image.new('L', (w, h), 0); D = ImageDraw.Draw(im); t = np.linspace(0, 1, 200); xs = -219 + 200 * t; ys = -31 + i * 5.2 + 0 * t + 9 * smooth(.35, .8, t); D.line([px(a, b) for a, b in zip(xs, ys)], fill=255, width=round(3.9 * P), joint='curve'); stripes.append((np.asarray(im, np.float32) / 255 * (X > -217) * smooth(-19, -45, X), rgb(c)))
ink = np.asarray(ink, np.float32) / 255
if raw: ink = smooth(0, .42, ink)
rub = (.72 if not raw else .97) + (.28 if not raw else .03) * smooth(-1.6, -.6, noise(2, 11, 3) + .5 * noise(9, 12)); ink = ink * rub * (1 - .7 * np.clip(fine * 1.2, 0, 1))
grime = np.zeros((h, w), np.float32)
for x, y, r in [(*k, KR + 1) for k in KN] + [(*BTN, 6), (*LED, 3)]: grime = np.maximum(grime, np.exp(-np.maximum(np.hypot(X - x, Y - y) - r, 0) / .9) * .6)
grime = np.maximum(grime, .35 * np.exp(-np.maximum(d, 0) / 3)); haze = smooth(.3, 3, noise(60, 13, 3) + .2 * noise(6, 14)) * .28
brush = noise(60 if not raw else 140, 15, 3 if not raw else 2, .16) if U['tex'] in ('brush', 'alu') else noise(2, 15, 2) * .3
paint = np.ones((h, w, 3), np.float32) * rgb(U['paint']); paint *= (1 + (.05 if raw else .075) * brush + .03 * noise(40, 16))[..., None]
for m, c in stripes: paint = paint * (1 - m[..., None] * .95) + c * m[..., None] * .95
paint *= 1 - haze[..., None] * .35; paint = paint * (1 - grime[..., None] * (1 - rgb((66, 60, 52)))); paint = paint + np.clip(fine, 0, 1)[..., None] * (.0 if raw else .10) - np.clip(fine, 0, 1)[..., None] * (.12 if raw else 0)
paint = paint * (1 - ink[..., None] * .95) + ink[..., None] * .95 * rgb(U['ink']) * (1 - .3 * grime[..., None])
g = cv2.GaussianBlur(bare, (0, 0), P * .2); ring = np.zeros_like(bare) if raw else np.clip(smooth(.03, .4, g) - bare, 0, 1); paint = paint * (1 - .5 * ring[..., None])
cells = np.zeros((h, w), np.float32)
if U['tex'] == 'hammer': c = noise(2.6, 17, 1); cells = np.tanh(np.abs(c) * 2.2)
ht = .5 + (1 - bare) * (0 if raw else .16) - .10 * np.clip(fine, 0, 1) - .16 * np.clip(deep, 0, 1) + .03 * ink + .16 * cells + (.02 if raw else .012) * brush
if U['tex'] == 'enamel': ht += .008 * noise(1.2, 18, 2)
ht = cv2.GaussianBlur(ht, (0, 0), .9)
base = {'hammer': .30, 'brush': .40, 'enamel': .34, 'alu': .36}[U['tex']]
rough = np.clip(base + .07 * brush * (U['tex'] in ('brush', 'alu')) + .12 * haze + .25 * grime + .12 * np.clip(fine, 0, 1) + .12 * ink, .2, .95)
metal = np.clip(bare * (1 - ink * .95), 0, 1) if raw else bare
def sv(n, a): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{TMP}/{n}.png')
sv('paint', np.clip(paint, 0, 1)); sv('bare', metal); sv('height', ht); sv('rough', rough); sv('tar', np.clip((.86 if raw else .55) + (.02 if raw else .14) * noise(3, 19) + (.05 * brush if raw else 0), 0, 1))

# ---------------------------------------------------------------- lit things, drawn
def seg7(s, col, ww, hh, S=16):
    """a display: dark glass with lit figures and the glow round them"""
    im = Image.new('L', (int(ww * S), int(hh * S)), 0); off = Image.new('L', im.size, 0); T = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd', '-': 'g', ' ': ''}
    n = len(s.replace('.', '')); dw, dh = min(hh * .42, ww / n * .62), hh * .66; pitch = dw * 1.55; x = ww / 2 - (n - 1) * pitch / 2; i = 0
    for c in s:
        if c == '.': xx_ = x + (i - .5) * pitch - dh * .045; q = dw * .13; ImageDraw.Draw(im).ellipse([(xx_ - q) * S, (hh / 2 + dh / 2 - q) * S, (xx_ + q) * S, (hh / 2 + dh / 2 + q) * S], fill=255); continue
        cx, cy = x + i * pitch, hh / 2; a, b, t = dw / 2, dh / 2, dw * .17; g_ = {'a': (-a, -b, a, -b), 'g': (-a, 0, a, 0), 'd': (-a, b, a, b), 'f': (-a, -b, -a, 0), 'b': (a, -b, a, 0), 'e': (-a, 0, -a, b), 'c': (a, 0, a, b)}
        for k, (x0, y0, x1, y1) in g_.items():
            sk = lambda yv: -.09 * yv
            hz = y0 == y1; q = .10 * dw
            p = [(cx + x0 + (q if hz else 0) + sk(y0), cy + y0 + (0 if hz else q)), (cx + x1 - (q if hz else 0) + sk(y1), cy + y1 - (0 if hz else q))]
            for D, on in ((ImageDraw.Draw(im), k in T[c]), (ImageDraw.Draw(off), True)):
                if on: D.line([(u * S, v * S) for u, v in p], fill=255, width=int(t * S))
        i += 1
    a = np.asarray(im, np.float32) / 255; o = np.asarray(off, np.float32) / 255; gl = np.asarray(im.filter(ImageFilter.GaussianBlur(S * 1.1)), np.float32) / 255 + .5 * np.asarray(im.filter(ImageFilter.GaussianBlur(S * 3)), np.float32) / 255
    c = rgb({'r': (255, 40, 22), 'g': (70, 255, 90), 'a': AMBER}[col]); out = c * (a * 1.0 + gl * .34 + o * .035)[..., None] + np.array([1, 1, 1]) * (a * .10)[..., None] + .006
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(f'{TMP}/lit-{s}.png'); return f'{TMP}/lit-{s}.png'
def meter(word, ww, hh, S=14, dial=False):
    im = Image.new('RGB', (int(ww * S), int(hh * S)), (243, 226, 182)); D = ImageDraw.Draw(im); cx, cy = ww / 2, hh * 1.12; R = hh * .80
    q = lambda r, a: ((cx + r * math.sin(math.radians(a))) * S, (cy - r * math.cos(math.radians(a))) * S)
    marks = [('20', -44), ('10', -30), ('7', -20), ('5', -11), ('3', 1), ('1', 15), ('0', 23), ('3', 42)] if not dial else [('0', -44), ('1', -26), ('2', -9), ('3', 9), ('4', 26), ('5', 44)]
    D.line([q(R, a) for a in np.linspace(-46, 23 if not dial else 46, 60)], fill=(26, 22, 20), width=int(.35 * S)); 
    if not dial: D.line([q(R + .3, a) for a in np.linspace(23, 46, 30)], fill=(196, 30, 22), width=int(1.1 * S))
    f = ImageFont.truetype(os.path.join(FONTS, OS_), int(3.4 * S)); f.set_variation_by_axes([500])
    for s, a in marks: c = (196, 30, 22) if a > 23 and not dial else (26, 22, 20); D.line([q(R, a), q(R + 2.3, a)], fill=c, width=int(.45 * S)); x, y = q(R + 5, a); D.text((x, y), s, c, f, anchor='mm')
    D.text((cx * S, hh * .60 * S), word, (26, 22, 20), ImageFont.truetype(os.path.join(FONTS, OS_), int(2.7 * S)), anchor='mm')
    a = 12 if not dial else 14; nd = Image.new('L', im.size, 0); ImageDraw.Draw(nd).line([q(hh * .22, a), q(R + 2.6, a)], fill=255, width=int(.5 * S)); sh = nd.filter(ImageFilter.GaussianBlur(.5 * S)); im.paste((120, 96, 60), (int(.8 * S), int(.9 * S)), sh.point(lambda v: v * 0.55)); im.paste((18, 14, 12), (0, 0), nd)
    a = np.asarray(im, np.float32) / 255; Y0, X0 = np.mgrid[0:a.shape[0], 0:a.shape[1]]; lamp = .62 + .55 * np.exp(-((X0 / a.shape[1] - .5)**2 / .16 + (Y0 / a.shape[0] - .02)**2 / .5)); Image.fromarray((np.clip(a * lamp[..., None], 0, 1) * 255).astype(np.uint8)).save(f'{TMP}/meter.png'); return f'{TMP}/meter.png'

# ---------------------------------------------------------------- the unit itself
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rnd = random.Random(seed)
def link(o): sc.collection.objects.link(o); return o
def mat(name, col=(.8, .8, .8), metal=0, rough=.4, coat=0, emit=0, trans=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Transmission Weight'].default_value = trans
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    return m
def bump(m, scale, strength, detail=6, stretch=None):
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; c = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch or (1, 1, 1); nt.links.new(c.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], n.inputs['Vector']); u = nt.nodes.new('ShaderNodeBump'); u.inputs['Strength'].default_value = strength; u.inputs['Distance'].default_value = .01; nt.links.new(n.outputs['Fac'], u.inputs['Height']); nt.links.new(u.outputs['Normal'], b.inputs['Normal']); return m
def loft(name, rings, m, smooth_=True, cap=True, loc=(0, 0, 0)):
    v, f, n = [], [], len(rings[0][0])
    for ring, z in rings: v += [(x * MM, y * MM, z * MM) for x, y in ring]
    for k in range(len(rings) - 1):
        for i in range(n): j = (i + 1) % n; f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    if cap: f.append(tuple((len(rings) - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
    if smooth_:
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    o = link(bpy.data.objects.new(name, me)); me.materials.append(m); o.location = tuple(c * MM for c in loc); return o
def rrect(ww, hh, r, n=8):
    p = []
    for cx, cy, a0 in ((ww / 2 - r, hh / 2 - r, 0), (-ww / 2 + r, hh / 2 - r, 90), (-ww / 2 + r, -hh / 2 + r, 180), (ww / 2 - r, -hh / 2 + r, 270)):
        for i in range(n + 1): a = math.radians(a0 + 90 * i / n); p.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return p
def circ(r, n=96, fl=0, k=0): return [((r + (fl * (.5 + .5 * math.cos(k * 2 * math.pi * i / n)) if k else 0)) * math.cos(2 * math.pi * i / n), (r + (fl * (.5 + .5 * math.cos(k * 2 * math.pi * i / n)) if k else 0)) * math.sin(2 * math.pi * i / n)) for i in range(n)]
def turned(name, prof, m, x, y, z=0, n=128): return loft(name, [(circ(p[0], n, *(p[2:] if len(p) > 2 else ())), p[1]) for p in prof], m, loc=(x, y, z))
def box(ww, hh, z0, z1, m, x, y, r=1, e=.5): return loft('box', [(rrect(ww, hh, r), z0), (rrect(ww, hh, r), z1 - e), (rrect(ww - e * .6, hh - e * .6, r), z1 - e * .3), (rrect(ww - 2 * e, hh - 2 * e, max(.1, r - e * .5)), z1)], m, loc=(x, y, 0))
def picture(path, ww, hh, x, y, z, glow, rough_=.25):
    me = bpy.data.meshes.new('pic'); a, b = ww / 2 * MM, hh / 2 * MM; me.from_pydata([(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new()
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[i].uv = c
    m = mat('pic', (0, 0, 0), 0, rough_); nt = m.node_tree; b_ = nt.nodes['Principled BSDF']; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); nt.links.new(t.outputs['Color'], b_.inputs['Emission Color']); b_.inputs['Emission Strength'].default_value = glow; me.materials.append(m)
    o = link(bpy.data.objects.new('pic', me)); o.location = (x * MM, y * MM, z * MM); return o
def bezel(ww, hh, x, y, m, t=2.4, z=3.2, r=1.6):
    """a frame round a window: rises, then drops in"""
    loft('bezel', [(rrect(ww + 2 * t, hh + 2 * t, r + t * .6), 0), (rrect(ww + 2 * t, hh + 2 * t, r + t * .6), z - .7), (rrect(ww + 2 * t - 1.0, hh + 2 * t - 1.0, r + t * .5), z), (rrect(ww + .6, hh + .6, r), z), (rrect(ww, hh, r), z - .5), (rrect(ww, hh, r), .1)], m, cap=False, loc=(x, y, 0))
plate = mat('plate'); nt = plate.node_tree; pb = nt.nodes['Principled BSDF']; co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); nt.links.new(co.outputs['Object'], mp.inputs['Vector']); mp.inputs['Scale'].default_value = (1 / (W * MM), 1 / (H * MM), 1); mp.inputs['Location'].default_value = (.5, .5, 0)
def tex(f, data=True):
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{TMP}/{f}.png'); t.extension = 'EXTEND'; t.interpolation = 'Cubic'
    if data: t.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(mp.outputs['Vector'], t.inputs['Vector']); return t
tp, tb, th, tr, tt = tex('paint', False), tex('bare'), tex('height'), tex('rough'), tex('tar'); ra = nt.nodes.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].color = (.13, .127, .122, 1); ra.color_ramp.elements[1].color = (.56, .555, .54, 1) if not raw else (.72, .715, .70, 1); nt.links.new(tt.outputs['Color'], ra.inputs['Fac'])
mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; so = lambda n_, ty: [s for s in mx.inputs if s.name == n_ and s.type == ty][0]; nt.links.new(tb.outputs['Color'], so('Factor', 'VALUE')); nt.links.new(tp.outputs['Color'], so('A', 'RGBA')); nt.links.new(ra.outputs['Color'], so('B', 'RGBA')); nt.links.new([s for s in mx.outputs if s.type == 'RGBA'][0], pb.inputs['Base Color'])
nt.links.new(tb.outputs['Color'], pb.inputs['Metallic']); nt.links.new(tr.outputs['Color'], pb.inputs['Roughness']); bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .75; bu.inputs['Distance'].default_value = .010; nt.links.new(th.outputs['Color'], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], pb.inputs['Normal'])
loft('plate', [(rrect(W, H, 2), -3), (rrect(W, H, 2), -.7), (rrect(W - .5, H - .5, 2), -.2), (rrect(W - 1.5, H - 1.5, 1.6), 0)], plate)
black = bump(mat('black', (.018, .017, .017), 0, .40), 60, .10); gloss = mat('gloss', (.012, .012, .012), 0, .22, .4); dark = mat('dark', (.006, .006, .006), 0, .9)
steel = bump(mat('steel', (.46, .45, .43), 1, .32), 40, .2); chrome = mat('chrome', (.76, .75, .73), 1, .15); alu = bump(mat('alu', (.66, .655, .64), 1, .30), 30, .10); white = mat('white', (.82, .79, .70), 0, .5); inkm = mat('inkm', (.012, .011, .011), 0, .5)
cream = bump(mat('cream', (.70, .58, .37), 0, .33, .25), 20, .05); brown = bump(mat('brown', (.085, .028, .014), 0, .28, .4), 20, .06); orange = mat('orange', (.86, .23, .03), 0, .35); brass = mat('brass', (.62, .42, .17), 1, .3)
capcol = lambda c: mat('cap', c, 0, .36)
# the ears: slots, and the screws that hold it in the rack
for sx, sy in slots:
    loft('slot', [(rrect(12, 7, 3.4), .03), (rrect(11.8, 6.8, 3.3), .04)], dark, loc=(sx, sy, 0)); turned('washer', [(5.6, .05), (5.6, .7), (5.2, .95), (3, .95)], black, sx, sy)
    turned('head', [(4.3, .9), (4.2, 1.8), (3.4, 2.7), (2.2, 3.1), (.1, 3.2)], steel, sx, sy); a = rnd.uniform(0, 1.5)
    for k in (0, 1): o = loft('cross', [([(-2, -.42), (2, -.42), (2, .42), (-2, .42)], 3.12), ([(-2, -.42), (2, -.42), (2, .42), (-2, .42)], 3.26)], dark, False, loc=(sx, sy, 0)); o.rotation_euler[2] = a + k * math.pi / 2
if U.get('handles'):
    for sx in (-1, 1):
        x = sx * 219.5
        for y in (-27, 27): turned('foot', [(5.2, 0), (5.2, 1), (4.6, 1.5), (3.6, 1.6)], steel, x, y)
        n = 28; pts = [(27 * MM * math.cos(math.pi * (1 - i / n)) if False else 0, 0, 0) for i in range(1)]
        cu = bpy.data.curves.new('h', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 3.3 * MM; cu.bevel_resolution = 10; s = cu.splines.new('BEZIER'); s.bezier_points.add(3)
        for p_, (y, z, hy, hz) in zip(s.bezier_points, ((-27, 0, 0, 10), (-19, 26, 6, 0), (19, 26, 6, 0), (27, 0, 0, -10))): p_.co = (0, y * MM, z * MM); p_.handle_left = (0, (y - hy) * MM, (z - hz) * MM); p_.handle_right = (0, (y + hy) * MM, (z + hz) * MM)
        cu.materials.append(chrome); o = link(bpy.data.objects.new('h', cu)); o.location = (x * MM, 0, 0)
# knobs: turned caps with a line on top (every line points straight up; the app turns it)
FACE = {}
eqc = [(.05, .16, .42)] * 2 + [(.05, .30, .16)] * 3 + [(.56, .36, .05)] * 3 + [(.50, .05, .04)] * 2
for i, (x, y) in enumerate(KN):
    r = KR; kind = U['knob']; turned('w', [(r + .9, 0), (r + .9, .4), (r + .5, .6)], black if kind != 'cream' else brass, x, y); fl = (r * .028, max(24, int(r * 3.4)))
    body = {'blk': black, 'alu': alu, 'cream': cream, 'brown': brown, 'orange': black, 'eq': mat('grey', (.10, .10, .105), 0, .42)}[kind]; top = {'orange': orange, 'eq': capcol(eqc[i % 10])}.get(kind, body); ln = inkm if kind in ('alu', 'cream') else white
    f = r * .80; ht_ = r * 1.25
    if kind == 'alu': prof = [(r, .5), (r, 1.2), (r * .97, ht_ * .9), (r * .94, ht_ * .97), (r * .88, ht_), (f, ht_), (f * .97, ht_ - .22), (.3, ht_ - .3)]
    else: prof = [(r * .96, .6, 0, 0), (r * .985, 1, *fl), (r * .96, ht_ * .5, *fl), (r * .93, ht_ * .9, *fl), (r * .90, ht_ * .98, fl[0] * .7, fl[1]), (r * .84, ht_ + .2, 0, 0), (f, ht_ + .3, 0, 0), (f * .97, ht_ + .12, 0, 0), (.3, ht_, 0, 0)]
    turned('knob', prof, body, x, y, n=240)
    if top is not body: turned('cap', [(f * .985, ht_ - .3), (f * .985, ht_ + .30), (f * .95, ht_ + .52), (.3, ht_ + .6)], top, x, y)
    t = max(.62, r * .058); z = ht_ + (.63 if top is not body else .14 if kind != 'alu' else -.18); q = [(-t, f * .22), (t, f * .22), (t, f * .93), (-t, f * .93)]; loft('ptr', [(q, z - .6), (q, z + .06)], ln, False, loc=(x, y, 0)); FACE[U['k'][i][1]] = (x, y, f, t)
# in and out: a push button, and its light (the app lights it)
turned('ring', [(6.4, 0), (6.4, 1.6), (5.9, 2.1), (5.0, 2.1), (4.9, 1.2)], chrome, *BTN); turned('btn', [(4.6, .5), (4.6, 4.2), (4.3, 4.8), (3.6, 5.0), (.2, 4.8)], black, *BTN)
turned('bz', [(3.3, 0), (3.3, 1), (3.0, 1.6), (2.5, 1.8), (2.3, 1.2)], chrome, *LED); turned('lens', [(2.35, .9), (2.2, 1.9), (1.8, 2.7), (1.1, 3.2), (.1, 3.35)], mat('lens', (.20, .012, .006), 0, .12, .6, 0, .25), *LED)
def lamp(x, y, col, on, ww=2.6, hh=5): box(ww, hh, 0, 1.0, mat('l', col if on else tuple(c * .10 for c in col), 0, .3, .3, 1.3 if on else 0), x, y, .5, .3)
f = U['feat']
if f == 'led':
    s, c, unit = U['led']; x = -150 if not U.get('ladder') else -168; bezel(56, 27, x, 0 - 5, gloss); picture(seg7(s, c, 56, 27), 56, 27, x, -5, .5, 1.5)
    if U.get('ladder'):
        for r_, y in enumerate((3, -13)):
            for i in range(12): lamp(-126 + i * 4.6, y, (.05, .8, .12) if i < 8 else (.95, .55, .03) if i < 10 else (.95, .04, .02), i < (8, 6)[r_], 2.8, 6)
if f == 'two':
    for x, s in ((-180, '360'), (-121, '220')): bezel(46, 24, x, -5, gloss); picture(seg7(s, 'r', 46, 24), 46, 24, x, -5, .5, 1.5)
if f == 'pitch': bezel(58, 26, -178, 3, gloss); picture(seg7('-5', 'r', 58, 26), 58, 26, -178, 3, .5, 1.5)
if f == 'sweep':
    for i in range(16): lamp(-204 + i * 6.6, 9, (.95, .42, .03), 5 <= i <= 9, 4.2, 7)
if f in ('vu', 'dial'):
    ww, hh, x = 78, 48, -152; y = -7
    bezel(ww, hh, x, y, gloss, 3.6, 4.6, 2); picture(meter(U.get('vu', 'SECONDS'), ww, hh, dial=f == 'dial'), ww, hh, x, y, .6, .78, .5); box(ww - 1, 10, .6, 2.6, gloss, x, y - hh / 2 + 4.4, 1, .5); turned('piv', [(3, 2.6), (3, 3.2), (2.4, 3.4), (.1, 3.4)], steel, x, y - hh / 2 + 5)
if f == 'horn':
    ww, hh, x, y = 108, 44, -146, -8; S = 10; yy2, xx2 = np.mgrid[0:hh * S, 0:ww * S] / S; a = np.exp(-(((xx2 - 40) / 24)**2 + ((yy2 - 20) / 15)**2)) + .35 * np.exp(-(((xx2 - 84) / 18)**2 + ((yy2 - 26) / 12)**2)); im = np.clip(a[..., None] * np.array([1.0, .46, .10]) + .012, 0, 1)
    Image.fromarray((im * 255).astype(np.uint8)).save(TMP + '/horn.png'); bezel(ww, hh, x, y, brass, 2.6, 3.6, 3); picture(TMP + '/horn.png', ww, hh, x, y, .15, 2.4)
    slat = mat('slat', (.030, .014, .009), 0, .62)
    for i in range(6): o = box(ww - 1, 4.6, 0, 1.2, slat, 0, 0, .6, .4); o.location = (x * MM, (y + hh / 2 - 4.2 - i * 7.2) * MM, 1.6 * MM); o.rotation_euler[0] = -.5
if f == 'tubes':
    ww, hh, x, y = 112, 46, -138, -8; bezel(ww, hh, x, y, gloss, 3, 6, 4); loft('back', [(rrect(ww, hh, 4), .1), (rrect(ww - .2, hh - .2, 4), .15)], mat('wall', (.035, .022, .014), 0, .6), loc=(x, y, 0))
    glass = mat('glass', (1, 1, 1), 0, .02); g_ = glass.node_tree; pr = g_.nodes['Principled BSDF']; tr_ = g_.nodes.new('ShaderNodeBsdfTransparent'); ms = g_.nodes.new('ShaderNodeMixShader'); lw = g_.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .35; pr.inputs['Base Color'].default_value = (.8, .85, .9, 1); g_.links.new(lw.outputs['Facing'], ms.inputs[0]); g_.links.new(tr_.outputs[0], ms.inputs[1]); g_.links.new(pr.outputs[0], ms.inputs[2]); g_.links.new(ms.outputs[0], g_.nodes['Material Output'].inputs['Surface'])
    hot = mat('hot', (1, .30, .04), 0, .5, 0, 15); warm = mat('warm', (1, .36, .08), 0, .5, 0, 3.2); plate_ = bump(mat('grid', (.13, .125, .12), .7, .45), 30, .2); getter = mat('getter', (.6, .6, .62), 1, .12)
    for tx in (-34, 0, 34):
        def stand(prof, m, dy=0): o = turned('t', prof, m, 0, 0); o.location = ((x + tx) * MM, (y - 19 + dy) * MM, 9 * MM); o.rotation_euler[0] = -math.pi / 2; return o
        stand([(9.6, 0), (9.6, 5), (9.0, 6)], gloss); stand([(8.4, 6), (8.8, 9), (8.8, 30), (8.0, 34), (5.6, 37), (2.4, 38.6), (.9, 40.5), (.1, 41)], glass); stand([(7.9, 32.6), (5.4, 36.4), (2.3, 38.1), (.1, 38.4)], getter)
        for sx in (-1, 1): box(5, 17, 8, 12, plate_, x + tx + sx * 3.4, y - 1, 1, .4)
        box(1.1, 19, 9, 12.6, hot, x + tx, y - 1, .4, .2); box(12.4, 1.2, 9, 12.2, plate_, x + tx, y + 9, .3, .2); box(12.4, 1.2, 9, 12.2, plate_, x + tx, y - 11, .3, .2); box(9, .8, 9, 12.4, warm, x + tx, y - 12.6, .3, .2)
        l = bpy.data.lights.new('p', 'POINT'); l.energy = .55; l.color = (1, .42, .12); l.shadow_soft_size = .05; o = link(bpy.data.objects.new('p', l)); o.location = ((x + tx) * MM, (y - 3) * MM, .17)
if f == 'reels':
    ww, hh, x, y = 116, 52, -144, -9; bezel(ww, hh, x, y, alu, 2.6, 5, 4); loft('deck', [(rrect(ww, hh, 4), .1), (rrect(ww - .2, hh - .2, 4), .15)], mat('deck', (.06, .058, .055), .3, .5), loc=(x, y, 0)); tape = bump(mat('tape', (.050, .022, .012), 0, .25), 5, .1)
    for sx, full, rot in ((-1, 15.5, .3), (1, 11.5, 1.1)):
        cx, cy = x + sx * 32, y + 2.5; turned('flange', [(21, .4), (21, 1.0), (20.6, 1.2), (.1, 1.2)], alu, cx, cy); turned('pack', [(full, 1.2), (full, 3.4), (full - .4, 3.6), (7, 3.6)], tape, cx, cy); turned('hub', [(7, 1.2), (7, 4.2), (6.5, 4.6), (.1, 4.6)], cream, cx, cy); turned('nut', [(2.6, 4.6), (2.6, 6.6), (2.2, 7), (.1, 7)], chrome, cx, cy)
        for k in range(3): a = rot + k * 2.094; o = loft('hole', [(rrect(9, 6, 2.4), 1.22), (rrect(8.8, 5.8, 2.3), 1.26)], mat('h', (.03, .029, .028), 0, .7), loc=(cx + 17 * math.cos(a) * .93, cy + 17 * math.sin(a) * .93, 0)); o.rotation_euler[2] = a + math.pi / 2; q_ = turned('dot', [(1.5, 4.62), (1.4, 4.7), (.1, 4.7)], dark, cx + 4.4 * math.cos(a), cy + 4.4 * math.sin(a))
    box(26, 9, .2, 5, chrome, x, y - 19, 1.5, .8); [box(5, 6.4, 5, 5.4, black, x + q, y - 19, .6, .2) for q in (-8, 0, 8)]
    for sx, full in ((-1, 15.5), (1, 11.5)):
        x0, y0, x1, y1 = x + sx * (32 + full * .80), y + 2.5 - full * .60, x + sx * 13, y - 19; L_ = math.hypot(x1 - x0, y1 - y0); o = loft('run', [(rrect(L_, .7, .2), 1.4), (rrect(L_, .7, .2), 3.6)], tape, loc=((x0 + x1) / 2, (y0 + y1) / 2, 0)); o.rotation_euler[2] = math.atan2(y1 - y0, x1 - x0)
if f == 'jacks':
    for i, x in enumerate((-196, -170, -144, -118)):
        for y in (4, -20):
            loft('nut', [([(6.2 * math.cos(a_), 6.2 * math.sin(a_)) for a_ in np.linspace(0, 2 * math.pi, 7)[:-1] + .3 * i], .0), ([(6.2 * math.cos(a_), 6.2 * math.sin(a_)) for a_ in np.linspace(0, 2 * math.pi, 7)[:-1] + .3 * i], 2)], chrome, False, loc=(x, y, 0)); turned('br', [(4.7, 2), (4.7, 4.2), (4.3, 4.6), (3.1, 4.6), (3.0, 3)], chrome, x, y); turned('hole', [(3.1, 4.3), (.1, 4.32)], dark, x, y)
    cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1.5 * MM; cu.bevel_resolution = 8; s = cu.splines.new('BEZIER'); s.bezier_points.add(1)     # one patch lead, left in
    for p_, (x, y, hx, hy) in zip(s.bezier_points, ((-196, 4, 10, -16), (-144, 4, 10, 16))): p_.co = (x * MM, y * MM, .16); p_.handle_left = ((x - hx) * MM, (y - hy) * MM, .24); p_.handle_right = ((x + hx) * MM, (y + hy) * MM, .24)
    cu.materials.append(mat('lead', (.62, .05, .03), 0, .4)); link(bpy.data.objects.new('c', cu))
    for x in (-196, -144): turned('plug', [(3.6, 4.6), (3.8, 5.5), (3.6, 15), (2.6, 16.5), (.1, 16.6)], black, x, 4)

# ---------------------------------------------------------------- the light and the camera
def area(x, y, z, sx, sy, e, col=(1, 1, 1), at=(0, 0, 0)):
    from mathutils import Vector
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = e; l.color = col; o = link(bpy.data.objects.new('a', l)); o.location = (x, y, z); o.rotation_euler = (Vector(at) - o.location).to_track_quat('-Z', 'Y').to_euler()
area(-1.6, 2.9, 2.6, 3.4, 1.0, 175, (1, .955, .88), (-.3, 0, 0)); area(3.6, .5, 1.6, .5, 2.4, 18, (.84, .91, 1)); area(0, -3, 1.4, 4.6, .4, 13, (1, .88, .74))
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wt = wd.node_tree; bg = wt.nodes['Background']; gc = wt.nodes.new('ShaderNodeTexCoord'); nn = wt.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value = 2.6; nn.inputs['Detail'].default_value = 1.5; wt.links.new(gc.outputs['Generated'], nn.inputs['Vector']); rr_ = wt.nodes.new('ShaderNodeValToRGB'); e = rr_.color_ramp.elements; e[0].position = .40; e[0].color = (.05, .05, .055, 1); e[1].position = .62; e[1].color = (.95, .93, .90, 1); wt.links.new(nn.outputs['Fac'], rr_.inputs['Fac']); wt.links.new(rr_.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = .5
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = W * MM; co_ = link(bpy.data.objects.new('c', cam)); co_.location = (0, 0, 6); sc.camera = co_; PY = round(PX * H / W)
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'; sc.cycles.seed = 3; sc.cycles.use_adaptive_sampling = True; sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('THREADS', '4'))
sc.render.film_transparent = True; sc.render.resolution_x = PX; sc.render.resolution_y = PY; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - High Contrast'; sc.view_settings.exposure = .42; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
json.dump({'w': PX, 'h': PY, 'knobs': {n_: dict(x=(x + W / 2) / W * PX, y=(H / 2 - y) / H * PY, r=f_ / W * PX, T=2 * t_ / f_, sign=-1 if U['knob'] in ('alu', 'cream') else 1) for n_, (x, y, f_, t_) in FACE.items()}, 'stops': {k[1]: k[3] for k in U['k'] if isinstance(k[3], list)},
  'on': [(BTN[0] + W / 2) / W * 100, (H / 2 - BTN[1]) / H * 100, 6.4 / W * 100], 'led': [(LED[0] + W / 2) / W * 100, (H / 2 - LED[1]) / H * 100]}, open(OUT + '.json', 'w'))

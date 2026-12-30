"""Puts the pictures rack.py made into the app: the photo, its small copy, and where every knob, light and button is.
  python -I save-racks.py <folder with Rack_*.png and .png.json>
Then: python3 tools/gear/knob_sprites.py build <keys> and python3 tools/gear/build_photos.py."""
import glob, json, os, sys
from PIL import Image
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ART = os.path.join(T, '../../src/renderer/art/gear')
load = lambda n: json.load(open(f'{T}/{n}.json'))
trims, pointers, audit, keys = load('trims'), load('pointers'), load('audit'), []
for f in sorted(glob.glob(sys.argv[1] + '/Rack_*.png')):
    key = os.path.basename(f)[:-4]; j = json.load(open(f + '.json')); im = Image.open(f).convert('RGBA'); w, h = im.size; keys.append(key)
    im.save(f'{ART}/full/{key}.avif', 'AVIF', quality=70, speed=4)
    t = im.copy(); t.thumbnail((560, 560), Image.LANCZOS); t.save(f'{ART}/thumb/{key}.webp', 'WEBP', quality=86, method=6)
    trims[key] = [0.0, 0.0, 1.0, 1.0, w, h]
    pointers[key] = {n: {'x': round(k['x'], 3), 'y': round(k['y'], 3), 'r': round(k['r'], 3), 'a': 0.0, 'lo': .15, 'hi': .985, 'T': round(k['T'] * 1.12, 3), 'sign': k.get('sign', 1)} for n, k in j['knobs'].items()}
    audit[key] = {'knobs': {}, 'stomps': {'on': [round(v, 3) for v in j['on']]}, 'leds': {'on': [round(v, 3) for v in j['led']]}, 'redLed': 1, **({'stops': j['stops']} if j['stops'] else {})}
for n, d, ind in (('trims', trims, 0), ('pointers', pointers, 1), ('audit', audit, 0)):
    end = '\n' if open(f'{T}/{n}.json').read().endswith('\n') else ''; open(f'{T}/{n}.json', 'w').write(json.dumps(d, indent=ind) + end)
print(' '.join(keys))

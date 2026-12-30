#!/usr/bin/env python3
"""4.72.1: the sliders on the pedal pictures, made movable for real.

The pedal pictures have their sliders painted on. For the live pedal this makes, per pedal with sliders:
  art/gear/sliders/<key>.avif       the same pedal with its slots empty: only the changed parts, see-through elsewhere
  art/gear/sliders/<key>-caps.webp  the pedal's own caps, cut out
and writes their places into tools/gear/audit.json (sliders, hsliders, slots, bends).
Run tools/gear/build_photos.py afterwards. The full picture itself is never changed.

tools/gear/sliders.json, per pedal:
  caps  { control: [x0, y0, x1, y1, corner] }  the painted cap, in the picture's own pixels
  how   how it's painted out: for every cap, or under a control's name for that one only
     l t r b   how far the repainted part reaches past the cap (in cap sizes), h: further, only hidden from the model
     slot,rail the slot's two edges (from the cap's own) carried on through the gap, from that many rows
               above and below; hz: a slot lying down; end: how far past the cap
     S         lift the shadow round the cap, that far out (in cap sizes); tint: how much its colour may change
     ops       done in order, boxes in pixels (rel: from the cap's own edges):
                 d     copy from that far away
                 find  copy from the place whose surroundings match best (dx/row/col/tol: where it may look)
                 heal  plain paintwork: colour from around the box, grain from a clean spot (ring: which sides count)
                 rail  as above
  What's left is repainted by LaMa (big-lama, Apache-2.0), as an ONNX file: 512 px, inputs image and mask.

Usage: LAMA=/path/lama.onnx python3 tools/gear/slider_sprites.py [Pedal_Key ...]
Needs numpy, pillow (with AVIF), opencv-python-headless, onnxruntime.
"""
import json
import os
import sys
import warnings

import cv2
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(HERE, '../../src/renderer/art/gear')
OUT = os.path.join(GEAR, 'sliders')
SHEET_GAP = 4
FENRIR = np.array([(645, 483), (781, 464), (805, 467), (831, 501), (807, 533), (786, 539), (645, 521)])  # its cap is a lock, not a box

_model = None


def lama(im, mask, box):
    """repaints the mask inside the square box (x, y, size)"""
    global _model
    if _model is None:
        import onnxruntime as ort
        _model = ort.InferenceSession(os.environ['LAMA'], providers=['CPUExecutionProvider'])
    x, y, n = box
    H, W = mask.shape
    n = min(n, H, W)
    x, y = int(np.clip(x, 0, W - n)), int(np.clip(y, 0, H - n))
    pic = cv2.resize(np.clip(im[y:y + n, x:x + n], 0, 255).astype(np.uint8), (512, 512), interpolation=cv2.INTER_CUBIC if n < 512 else cv2.INTER_AREA)
    m = (cv2.resize(mask[y:y + n, x:x + n].astype(np.float32), (512, 512), interpolation=cv2.INTER_LINEAR) > .02).astype(np.float32)
    a, b = _model.get_inputs()[:2]
    r = _model.run(None, {a.name: (pic.astype(np.float32) / 255).transpose(2, 0, 1)[None], b.name: m[None, None]})[0][0].transpose(1, 2, 0)
    r = np.clip(r * 255 if r.max() <= 1.5 else r, 0, 255).astype(np.float32)
    return x, y, n, cv2.resize(r, (n, n), interpolation=cv2.INTER_AREA if n < 512 else cv2.INTER_CUBIC)


def soft(m, s=1.3):
    """a mask that is whole inside and fades out just past its edge"""
    return np.maximum(cv2.GaussianBlur(cv2.dilate(m.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), s), m)[..., None]


def put(out, src, box):
    m = np.zeros(out.shape[:2], np.uint8)
    x0, y0, x1, y1 = [int(round(v)) for v in box]
    m[y0:y1, x0:x1] = 1
    s = soft(m)
    out[:] = out * (1 - s) + src * s
    return m


def moved(out, dx, dy):
    H, W = out.shape[:2]
    return cv2.warpAffine(out, np.float32([[1, 0, -dx], [0, 1, -dy]]), (W, H), borderMode=cv2.BORDER_REFLECT)


def window(a, size):
    return cv2.boxFilter(a, -1, size, anchor=(0, 0), borderType=cv2.BORDER_REFLECT)


def around(out, box, q, sides):
    """the box with a rim of q pixels on the sides that count"""
    H, W = out.shape[:2]
    x0, y0, x1, y1 = box
    return max(0, x0 - q * ('l' in sides)), max(0, y0 - q * ('t' in sides)), min(W, x1 + q * ('r' in sides)), min(H, y1 + q * ('b' in sides))


def find(out, t, bad, op):
    H, W = out.shape[:2]
    x0, y0, x1, y1 = t
    X0, Y0, X1, Y1 = around(out, t, 9, 'ltrb')
    T = out[Y0:Y1, X0:X1]
    h, w = T.shape[:2]
    ring = np.ones((h, w), np.float32)
    ring[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = 0
    b = bad.astype(np.float32)
    b[y0:y1, x0:x1] = 1
    r = np.nan_to_num(cv2.matchTemplate(out.astype(np.float32), T.astype(np.float32), cv2.TM_SQDIFF, mask=np.dstack([ring] * 3)), nan=1e18)
    r[cv2.filter2D(b, -1, np.ones((h, w), np.float32), anchor=(0, 0), borderType=cv2.BORDER_CONSTANT)[:H - h + 1, :W - w + 1] > .5] = 1e18
    if 'row' in op:
        r[np.abs(np.arange(r.shape[0]) - Y0) > op['row']] = 1e18
    if 'dx' in op:
        ok = np.zeros(r.shape[1], bool)
        tol = op.get('tol', 2)
        for v in op['dx']:
            ok[max(0, X0 + int(v) - tol):max(0, X0 + int(v) + tol + 1)] = True
        r[:, ~ok] = 1e18
    if r.min() >= 1e18:
        raise SystemExit(f'nothing clean to copy for {t}')
    j = np.unravel_index(r.argmin(), r.shape)
    P = out[j[0]:j[0] + h, j[1]:j[1] + w].copy()
    # the light: how much brighter it is here than there, carried inwards
    g = np.clip((cv2.GaussianBlur(T.mean(2), (0, 0), 3) + 6) / (cv2.GaussianBlur(P.mean(2), (0, 0), 3) + 6), .75, 1.33)[..., None]
    ys, xs = np.where(ring > 0)
    k = slice(None, None, max(1, len(ys) // 700))
    ys, xs = ys[k], xs[k]
    yy, xx = np.mgrid[0:h, 0:w]
    wt = 1 / ((yy[..., None] - ys) ** 2 + (xx[..., None] - xs) ** 2 + 4.) ** 1.25
    src = out.copy()
    src[Y0:Y1, X0:X1] = P * ((wt @ g[ys, xs]) / wt.sum(-1)[..., None])
    return src


def heal(out, t, bad, op):
    H, W = out.shape[:2]
    x0, y0, x1, y1 = t
    w, h = x1 - x0, y1 - y0
    X0, Y0, X1, Y1 = around(out, t, 6, op.get('ring', 'ltrb'))
    T = out[Y0:Y1, X0:X1]
    ring = np.ones(T.shape[:2], bool)
    ring[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = False
    ys, xs = np.where(ring)
    v = T[ys, xs]
    lum = v.mean(1)
    mid = np.median(lum)
    off = np.abs(lum - mid)
    keep = off <= max(5, 2.2 * np.median(off))  # (a printed mark beside the box doesn't count)
    ys, xs, v = ys[keep], xs[keep], v[keep]
    yy, xx = np.mgrid[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0]
    wt = 1 / ((yy[..., None] - ys) ** 2 + (xx[..., None] - xs) ** 2 + 30.) ** 1.3
    low = (wt @ v) / wt.sum(-1)[..., None]
    b = bad.astype(np.float32)
    b[y0:y1, x0:x1] = 1
    grey = out.mean(2).astype(np.float32)
    p, tw, th = 5, min(w, 26), min(h, 26)
    size = (tw + 2 * p, th + 2 * p)
    m = window(grey, size)
    sd = np.sqrt(np.maximum(0, window(grey * grey, size) - m * m))
    taken = window(b, size) > 1e-4
    no = taken | (np.abs(m - mid) > 9)
    no[H - size[1]:] = True
    no[:, W - size[0]:] = True
    if no.all():
        no = taken
    Y, X = np.mgrid[0:H, 0:W]
    j = np.unravel_index((np.abs(sd - np.percentile(sd[~no], 8)) * 3 + np.hypot(X - x0, Y - y0) * .01 + no * 1e9).argmin(), no.shape)
    P = out[j[0]:j[0] + size[1], j[1]:j[1] + size[0]].astype(np.float32)
    grain = (P - cv2.GaussianBlur(P, (0, 0), 5))[p:p + th, p:p + tw]
    if h > th or w > tw:
        grain = np.pad(grain, ((0, h - th), (0, w - tw), (0, 0)), mode='symmetric')
    src = out.copy()
    src[y0:y1, x0:x1] = low + np.clip(grain, -24, 24)
    return src


def rail(out, t, op):
    w0 = out.transpose(1, 0, 2) if op.get('hz') else out
    src = w0.copy()
    a, b = (t[0], t[2]) if op.get('hz') else (t[1], t[3])
    na, nb = op['rail']
    for y in range(a, b):
        p, q = (y - a) % (2 * na) if na else 0, (b - 1 - y) % (2 * nb) if nb else 0
        ya = a - 1 - (p if p < na else 2 * na - 1 - p) if na else 0
        yb = b + (q if q < nb else 2 * nb - 1 - q) if nb else 0
        w = 1 if not na else 0 if not nb else np.clip(((y - a + .5) / (b - a) - .5) * 2.5 + .5, 0, 1)
        src[y] = w0[ya] * (1 - w) + w0[yb] * w
    return src.transpose(1, 0, 2) if op.get('hz') else src


def unshade(out, cap, reach, slot, tint=.07):
    H, W = out.shape[:2]
    x0, y0, x1, y1 = cap
    a, b, c, d = [int(round(v)) for v in (max(0, x0 - reach[0]), max(0, y0 - reach[1]), min(W, x1 + reach[2]), min(H, y1 + reach[3]))]
    R = out[b:d, a:c]
    h, w = R.shape[:2]
    ok = np.ones((h, w), bool)
    ok[max(0, y0 - 2 - b):y1 + 2 - b, max(0, x0 - 2 - a):x1 + 2 - a] = False
    if slot:
        ok[max(0, slot[1] - b):max(0, slot[3] - b), max(0, slot[0] - a):max(0, slot[2] - a)] = False
    k = 9
    P = np.pad(np.where(ok[..., None], R, np.nan), ((k, k), (k, k), (0, 0)), constant_values=np.nan)
    V = np.lib.stride_tricks.sliding_window_view(P, (2 * k + 1, 2 * k + 1), axis=(0, 1))[..., ::2, ::2].reshape(h, w, 3, -1)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        M = np.nanmedian(V, axis=-1)
    good = ok & np.isfinite(M).all(axis=2)
    lum = np.where(good, M.mean(axis=2), -1)
    yy, xx = np.mgrid[0:h, 0:w]
    edge = good & ((yy < 4) | (yy >= h - 4) | (xx < 4) | (xx >= w - 4))
    e = edge & (lum >= np.percentile(lum[edge], 45))
    A = np.c_[xx[e] / w - .5, yy[e] / h - .5, np.ones(e.sum())]
    T = np.linalg.solve(A.T @ A + np.diag([e.sum() * .02] * 2 + [0]), A.T @ M[e])
    base = np.dstack([(xx / w - .5) * T[0, i] + (yy / h - .5) * T[1, i] + T[2, i] for i in range(3)])
    gl = np.clip((base.mean(2) + 4) / (M.mean(2) + 4), 1, 3)[..., None]
    g = np.where(good[..., None], gl * np.clip((base + 6) / (np.maximum(M, 0) + 6) / gl, 1 - tint, 1 + tint), 1).astype(np.float32)
    wt = good.astype(np.float32)
    g = cv2.GaussianBlur(g * wt[..., None], (0, 0), 2.5) / np.maximum(cv2.GaussianBlur(wt, (0, 0), 2.5), 1e-3)[..., None]
    f = np.minimum.reduce([np.clip((xx + 1) / 6, 0, 1), np.clip((w - xx) / 6, 0, 1), np.clip((yy + 1) / 6, 0, 1), np.clip((h - yy) / 6, 0, 1)])
    f = np.where(good, f, 0)[..., None]
    out[b:d, a:c] = np.clip(R * (1 + (g - 1) * f), 0, 255)
    m = np.zeros((H, W), np.uint8)
    m[b:d, a:c] = np.abs(g - 1).max(axis=2) * f[..., 0] > .012
    return m


def fenrir(out):
    """the chain and its plate are mirrored from the other end; the model paints the wood past the plate"""
    H, W = out.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x = np.where(xx > 500.5, 1001 - xx, xx)
    x = np.where(x > 318, 318 + (x - 318) * (196.5 / 182.5), x)
    src = cv2.remap(out, x.astype(np.float32), yy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    m = np.zeros((H, W), np.uint8)
    m[468:541, 318:655] = 1
    lock = np.zeros((H, W), np.uint8)
    cv2.fillPoly(lock, [FENRIR], 1)
    lock = cv2.dilate(lock, np.ones((23, 23), np.uint8))
    m |= lock * (xx < 764).astype(np.uint8)
    wood = (np.abs(xx - 697) * (137 / 2 / 64) + np.abs(yy - 509.5)) > 74
    m = m * (1 - ((xx > 697) & wood).astype(np.uint8))
    s = soft(m, 1.6)
    out[:] = out * (1 - s) + src * s
    return m, lock & (1 - m)


def empty(key, im, caps, how):
    """the picture with its caps and their shadows gone, and a mask of what changed"""
    H, W = im.shape[:2]
    out = im.copy()
    full, hid, done, bad = (np.zeros((H, W), np.uint8) for _ in range(4))
    each = {}

    def box(m, b):
        x0, y0, x1, y1 = [int(round(v)) for v in b]
        m[max(0, y0):y1, max(0, x0):x1] = 1

    for name, (x0, y0, x1, y1, _) in caps.items():
        q = {'l': .45, 't': .25, 'r': .7, 'b': .9, 'h': .45, **{a: b for a, b in how.items() if not isinstance(b, dict)}, **how.get(name, {})}
        u = min(x1 - x0, y1 - y0)
        g = q['h'] * u
        reach = (x0 - q['l'] * u, y0 - q['t'] * u, x1 + q['r'] * u, y1 + q['b'] * u)
        m = np.zeros((H, W), np.uint8)
        box(m, reach)
        each[name] = (m, q, reach)
        full |= m
        box(hid, q['H'] if 'H' in q else (reach[0] - g * .6, reach[1] - g * .4, reach[2] + g, reach[3] + g))
        for x in q.get('hide', []):
            box(hid, x)
        box(bad, (x0 - .2 * u, y0 - .12 * u, x1 + .45 * u, y1 + .6 * u))
    todo = full.copy()
    if key == 'Pedal_Fenrir':
        hid[:] = 0
        a, rest = fenrir(out)
        full = a | rest
        todo = full.copy()
        done |= a
        hid |= rest
        each['bind'] = (rest, each['bind'][1], (764, 440, 840, 560))
    for name, (m, q, _) in each.items():
        x0, y0, x1, y1, _ = caps[name]
        sl = q.get('slot')
        end = q.get('end', 8)
        own = [] if not sl else [{'rel': 1, 'hz': 1, 'to': [-6, sl[0], end, sl[1]], 'rail': q['rail']}] if q.get('hz') else [{'rel': 1, 'to': [sl[0], -6, sl[1], end], 'rail': q['rail']}]
        for op in q.get('ops', []) + own:
            t = op['to']
            t = [int(round(v)) for v in ([t[0] + x0, t[1] + y0, t[2] + x1, t[3] + y1] if op.get('rel') else t)]
            t = [max(0, t[0]), max(0, t[1]), min(W, t[2]), min(H, t[3])]
            if op.get('find'):
                src = find(out, t, bad & (1 - done), op)
            elif op.get('heal'):
                src = heal(out, t, bad & (1 - done), op)
            elif 'd' in op:
                src = moved(out, *op['d'])
            else:
                src = rail(out, t, op)
            mm = put(out, src, t)
            full |= mm
            done |= mm
            m[mm > 0] = 0
            todo &= 1 - mm
    for name, (m, q, _) in each.items():
        if not q.get('S'):
            continue
        x0, y0, x1, y1, _ = caps[name]
        u = min(x1 - x0, y1 - y0)
        sl = q.get('slot')
        sl = None if not sl else (0, y0 + sl[0], W, y1 + sl[1]) if q.get('hz') else (x0 + sl[0], 0, x1 + sl[1], H)
        full |= unshade(out, (x0, y0, x1, y1), [v * u for v in q['S']], sl, q.get('tint', .07))
    todo = ((todo | hid) & (1 - done)).astype(np.uint8)
    for m, q, (a, b, c, d) in each.values():
        if m.any():
            size = int(max(230, q.get('z', 4.2) * max(c - a, d - b) * .85))
            X, Y, N, new = lama(out, todo, (int((a + c) / 2 - size / 2), int((b + d) / 2 - size / 2), size))
            s = soft(m)[Y:Y + N, X:X + N] * (1 - done[Y:Y + N, X:X + N, None])
            out[Y:Y + N, X:X + N] = out[Y:Y + N, X:X + N] * (1 - s) + new * s
            todo = (todo * (1 - m)).astype(np.uint8)
        for op in q.get('after', []):
            full |= put(out, moved(out, *op['d']), op['to'])
    return np.clip(out.round(), 0, 255).astype(np.uint8), full > 0


def cap_shape(key, x0, y0, x1, y1, corner):
    """how solid each pixel of the cap is: its rounded box, a hair inside the painted edge"""
    w, h, ss = x1 - x0, y1 - y0, 8
    M = np.zeros((h * ss, w * ss), np.uint8)
    if key == 'Pedal_Fenrir':
        cv2.fillPoly(M, [((FENRIR - (x0, y0)) * ss).astype(np.int32)], 255)
        M = cv2.erode(M, np.ones((ss, ss), np.uint8))
    else:
        a, r = int(.6 * ss), int(corner * ss)
        R, B = w * ss - a - 1, h * ss - a - 1
        r = min(r, (R - a) // 2, (B - a) // 2)
        cv2.rectangle(M, (a + r, a), (R - r, B), 255, -1)
        cv2.rectangle(M, (a, a + r), (R, B - r), 255, -1)
        for c in ((a + r, a + r), (R - r, a + r), (a + r, B - r), (R - r, B - r)):
            cv2.circle(M, c, r, 255, -1)
    return cv2.resize(M, (w, h), interpolation=cv2.INTER_AREA)


def wave(pic, travel, cap):
    """Who Are You's slot is a wave: how far its middle is off the straight line, in cap widths, top to bottom"""
    line, w = (cap[0] + cap[2]) / 2, cap[2] - cap[0]
    g = cv2.GaussianBlur(pic.max(axis=2).astype(np.float32), (0, 0), 2)
    mid = []
    for t in np.linspace(0, 1, 17):
        y = int((travel[1] + (travel[2] - travel[1]) * t) / 100 * pic.shape[0])
        row = g[y - 2:y + 3, 30:135].mean(axis=0)
        mid.append(float((np.where(row < row.min() + 28)[0] + 30).mean()))
    mid = np.convolve(np.pad(mid, 1, mode='edge'), [.2, .6, .2], 'valid')
    return [round(float((m - line) / w), 3) for m in mid]


def main(only):
    os.makedirs(OUT, exist_ok=True)
    table = json.load(open(os.path.join(HERE, 'sliders.json')))
    path = os.path.join(HERE, 'audit.json')
    audit = json.load(open(path))
    pc = lambda v, n: round(float(v) / n * 100, 3)
    for key, it in table.items():
        if only and key not in only:
            continue
        im = np.asarray(Image.open(os.path.join(GEAR, 'full', key + '.avif')).convert('RGB'))
        H, W = im.shape[:2]
        pic, mask = empty(key, im.astype(np.float32), it['caps'], it['how'])
        mask = mask.astype(np.uint8)
        al = cv2.GaussianBlur(cv2.dilate(mask, np.ones((7, 7), np.uint8)).astype(np.float32), (0, 0), 1.2)
        al = np.clip(np.maximum(al, cv2.dilate(mask, np.ones((5, 5), np.uint8))), 0, 1)
        ys, xs = np.where(al > .004)
        x0, x1, y0, y1 = max(0, xs.min() - 1), min(W, xs.max() + 2), max(0, ys.min() - 1), min(H, ys.max() + 2)
        part = np.dstack([pic, (al * 255).round().astype(np.uint8)])[y0:y1, x0:x1]
        hole = part[..., 3] == 0
        part[..., :3][hole] = np.median(part[..., :3][~hole], axis=0)  # see-through parts are one flat colour: they cost nothing
        Image.fromarray(part).save(os.path.join(OUT, key + '.avif'), quality=78, speed=3)
        a, g = audit[key], SHEET_GAP
        sheet = np.zeros((max(c[3] - c[1] for c in it['caps'].values()) + 2 * g, sum(c[2] - c[0] + g for c in it['caps'].values()) + g, 4), np.uint8)
        at, X = {}, g
        for name, (cx0, cy0, cx1, cy1, r) in it['caps'].items():
            w, h = cx1 - cx0, cy1 - cy0
            sheet[g:g + h, X:X + w] = np.dstack([im[cy0:cy1, cx0:cx1], cap_shape(key, cx0, cy0, cx1, cy1, r)])
            at[name] = [X, g, w, h]
            X += w + g
            x, y = pc((cx0 + cx1) / 2, W), pc((cy0 + cy1) / 2, H)
            for kind, own, along in (('sliders', x, y), ('hsliders', y, x)):
                v = a.get(kind, {}).get(name)
                if v:
                    a[kind][name] = [own, v[1], v[2], along, pc(w, W), pc(h, H)]
        Image.fromarray(sheet).save(os.path.join(OUT, key + '-caps.webp'), quality=92, method=6, exact=False)
        a['slots'] = {'box': [pc(x0, W), pc(y0, H), pc(x1 - x0, W), pc(y1 - y0, H)], 'sheet': [sheet.shape[1], sheet.shape[0]], 'caps': at}
        if key == 'Pedal_WhoAreYou':
            a['bends'] = {'wonder': wave(pic, a['sliders']['wonder'], it['caps']['wonder'])}
        print(key)
    with open(path, 'w') as f:
        f.write(json.dumps(audit, indent=0) + '\n')


main(sys.argv[1:])

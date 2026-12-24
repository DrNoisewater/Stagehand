"""Finds the hits in a split-up drum kit. Plain numpy, so it needs nothing the stem engine doesn't have.

  tracks(pieces, mix)   how much new sound there is in every piece, 200 times a second
  table(...)            every possible hit of a piece, with what tells a real one from a leak
  read(pieces, mix)     the drum part: [{t, p, v, c, o?}] (seconds, piece, how hard 0-1, how sure 0-1, open hi-hat)

The rules (hits.json) are made by tools/drums/train.py, from this same code.
"""
import json
import os

import numpy as np

from . import ear

RATE, HOP, N = 44100, 220, 1024
FPS = RATE / HOP
PIECES = ("kick", "snare", "toms", "hh", "ride", "crash")
BAND = {"kick": (30, 4000), "snare": (120, 12000), "toms": (50, 4000), "hh": (3000, 18000), "ride": (2500, 18000), "crash": (1500, 18000)}
WHOLE = {"mlow": (30, 200), "mmid": (200, 3000), "mhigh": (5000, 18000)}  # the stem as it was, in three bands
KINDS = ("kick", "snare", "toms", "hh", "cym")
METAL = ["hh", "ride", "crash"]  # judged together: one often leaks into another
OWN = {"kick": ["kick"], "snare": ["snare"], "toms": ["toms"], "hh": METAL, "cym": METAL}
GAP = {"kick": 0.045, "snare": 0.045, "toms": 0.06, "hh": 0.06, "cym": 0.1}  # nobody hits one piece twice this fast
_WIN = np.hanning(N + 1)[:-1].astype(np.float32)
_FREQ = np.fft.rfftfreq(N, 1 / RATE)


def flux(x, bands):
    """For each band: (new sound, loudness), one value every 5 ms. x: mono float32."""
    x = np.pad(np.asarray(x, np.float32), (N // 2, N), mode="constant")
    frames = max(1, (len(x) - N) // HOP)
    fl = [np.zeros(frames, np.float32) for _ in bands]
    en = [np.zeros(frames, np.float32) for _ in bands]
    masks = [(_FREQ >= a) & (_FREQ <= b) for a, b in bands]
    lag = 3
    block = 4096
    view = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP]
    for s in range(0, frames, block):
        a = max(0, s - lag - 1)
        e = min(frames, s + block)
        S = np.abs(np.fft.rfft(view[a:e] * _WIN, axis=1)).astype(np.float32) / _WIN.sum()
        for k, m in enumerate(masks):
            P = S[:, m]
            en[k][s:e] = np.sqrt((P ** 2).sum(1))[s - a:]
            G = np.log1p(P * 300)
            old = np.maximum(G[:-lag], np.concatenate([G[:1], G[:-lag - 1]]))
            d = np.concatenate([np.zeros(min(lag, len(G)), np.float32), np.maximum(0, G[lag:] - old).mean(1)])
            fl[k][s:e] = d[s - a:]
    return fl, en


def tracks(pieces, mix):
    fl, en = {}, {}
    for s in PIECES:
        f, e = flux(pieces[s], [BAND[s]])
        fl[s], en[s] = f[0], e[0]
    f, e = flux(mix, list(WHOLE.values()))
    for k, name in enumerate(WHOLE):
        fl[name], en[name] = f[k], e[k]
    n = min(len(v) for v in fl.values())
    return {k: v[:n] for k, v in fl.items()}, {k: v[:n] for k, v in en.items()}


def peaks(fl, gap=5, floor=0.02):
    n = len(fl)
    pad = np.pad(fl, gap, constant_values=-1)
    top = np.lib.stride_tricks.sliding_window_view(pad, 2 * gap + 1).max(1)
    out = []
    for i in np.nonzero((fl >= floor) & (fl == top))[0]:
        if 1 <= i < n - 1 and (not out or i - out[-1] >= gap):
            out.append(int(i))
    return np.array(out, int)


def rounds(fl):
    """How long the groove takes to come round, in frames, for each stretch of the song: (stretch length, [frames])."""
    n = len(fl["kick"])
    g = sum(k * fl[s] / (fl[s].max() + 1e-6) for s, k in (("kick", 1), ("snare", 1), ("mhigh", 0.5)))
    g = np.convolve(g, np.hanning(9), "same")
    win, step = int(20 * FPS), int(10 * FPS)
    out = []
    for a in range(0, max(1, n - win + step), step):
        s = g[a : a + win]
        s = s - s.mean()
        m = len(s)
        f = np.fft.rfft(s, 2 * m)
        r = np.fft.irfft(np.abs(f) ** 2)[:m] / (m - np.arange(m) + m * 0.1)
        lo, hi = int(1.2 * FPS), min(m - 1, int(4.2 * FPS))
        out.append(lo + int(np.argmax(r[lo:hi])) if hi > lo else int(2 * FPS))
    return step, win, out


def table(fl, en, kind):
    """(times in seconds, facts about each) for every possible hit of a kind."""
    n = len(fl["kick"])
    own = OWN[kind]
    spots = sorted({int(i) for s in own for i in peaks(fl[s])})
    score = lambda i: sum(fl[s][max(0, i - 2) : i + 3].max() for s in own)
    ev = []
    for i in spots:  # the same hit heard in two pieces is one
        if ev and i - ev[-1] <= 6:
            if len(own) > 1:
                ev[-1] = max(ev[-1], i, key=score)
        else:
            ev.append(i)
    if not ev:
        return np.zeros(0), np.zeros((0, 1), np.float32)
    keys = list(fl)
    ev = np.array(ev)
    ref, top = {}, {}
    for s in keys:
        p = peaks(fl[s], floor=0.03)
        ref[s] = np.percentile(fl[s][p], 85) if len(p) else 1.0
        top[s] = np.percentile(en[s], 99) + 1e-6
    wide = {}
    for s in keys:  # the strongest new sound within 20 ms of a spot
        wide[s] = np.lib.stride_tricks.sliding_window_view(np.pad(fl[s], 4, constant_values=0), 9).max(1) / ref[s]

    def near(s, i):
        out = np.full(len(i), np.nan)
        ok = (i >= 0) & (i < n)
        out[ok] = wide[s][i[ok]]
        return out

    step, win, per = rounds(fl)
    P = np.array([per[min(len(per) - 1, max(0, int(round((i - win / 2) / step))))] for i in ev])
    cols = []
    after = {}
    for s in keys:
        e = en[s]
        a = np.array([e[i : i + 6].max() for i in ev])
        b = np.array([e[max(0, i - 6) : max(1, i - 2)].mean() for i in ev])
        after[s] = a
        cols += [
            near(s, ev), np.log(a / top[s] + 1e-3), np.log(a + 1e-5), np.log((a + 1e-5) / (b + 1e-5)),
            np.log((e[np.minimum(n - 1, ev + 24)] + 1e-5) / (a + 1e-5)),
            np.log((e[np.minimum(n - 1, ev + 60)] + 1e-5) / (a + 1e-5)),
        ]
    for s in dict.fromkeys(own + ["kick", "snare"]):  # the same spot a time round before and after
        v = np.stack([near(s, ev + k * P) for k in (-2, -1, 1, 2)])
        none = np.isnan(v).all(0)
        v[:, none] = 0
        cols += [np.nanmean(v, 0), np.nanmin(v, 0)]
    t = ev / FPS
    if len(own) > 1:  # which metal the drummer is on around here
        here = np.stack([near(s, ev) for s in own] + [np.log(after[s] + 1e-5) for s in own], 1)
        a, b = np.searchsorted(t, t - 2), np.searchsorted(t, t + 2)
        c = np.vstack([np.zeros((1, here.shape[1])), np.cumsum(here, 0)])
        ctx = (c[b] - c[a]) / (b - a)[:, None]
        cols += list(ctx.T) + [ctx[:, 1] - ctx[:, 0], ctx[:, 4] - ctx[:, 3], ctx[:, 5] - ctx[:, 3]]
    return t, np.stack(cols, 1).astype(np.float32)


class Rules:
    """Learned yes-or-no rules (small decision trees): p(X) says how likely each one is."""

    def __init__(self, d):
        self.base = d["base"]
        self.trees = [tuple(np.array(c) for c in zip(*t)) for t in d["trees"]]  # (feature or -1, limit, left, right, value)

    def p(self, X):
        z = np.full(len(X), self.base, float)
        row = np.arange(len(X))
        for f, lim, le, ri, val in self.trees:
            at = np.zeros(len(X), int)
            while True:
                q = f[at]
                go = q >= 0
                if not go.any():
                    break
                at = np.where(go, np.where(X[row, np.maximum(q, 0)] <= lim[at], le[at], ri[at]), at)
            z += val[at]
        return 1 / (1 + np.exp(-z))


def keep(t, p, th, gap):
    """The likeliest first; nothing closer together than a drummer can play."""
    got = []
    for i in np.argsort(-p, kind="stable"):
        if p[i] < th:
            break
        if all(abs(t[i] - t[j]) > gap for j in got):
            got.append(int(i))
    return sorted(got, key=lambda i: t[i])


def rescue(t, p, got, lo=0.12):
    """A quiet hit right in the hole of a fast, even run is kept. A hole with nothing in it stays empty."""
    k = t[got]
    add = []
    for i in range(len(k) - 1):
        near = np.diff(k[max(0, i - 4) : i + 6])
        near = near[near < 0.16]
        if len(near) < 3:
            continue
        s = np.median(near)
        if 1.6 < (k[i + 1] - k[i]) / s < 2.5:
            j = [q for q in range(len(t)) if abs(t[q] - (k[i] + k[i + 1]) / 2) < 0.35 * s and p[q] >= lo]
            if j:
                add.append(max(j, key=lambda q: p[q]))
    return sorted(set(got + add), key=lambda i: t[i])


def pitch(x, t):
    """The strongest low note just after a tom is hit (Hz)."""
    a = int((t + 0.01) * RATE)
    s = x[a : a + 8192]
    s = np.pad(s, (0, 8192 - len(s)))
    f = np.abs(np.fft.rfft(s * np.hanning(8192), 1 << 15))
    fr = np.fft.rfftfreq(1 << 15, 1 / RATE)
    m = (fr > 50) & (fr < 330)
    return float(fr[m][f[m].argmax()])


def which_tom(hz):
    """The toms this kit really has, told apart by their notes: a name for each hit."""
    if not len(hz):
        return []
    s = np.sort(hz)
    cuts = []
    for a, b in zip(s[:-1], s[1:]):  # a clear step up with a few hits either side is another drum
        c = np.sqrt(a * b)
        if b / a > 1.12 and (s < c).sum() >= 3 and (s > c).sum() >= 3:
            cuts.append((b / a, c))
    cuts = sorted(c for _, c in sorted(cuts, reverse=True)[:2])
    names = {0: ["floor" if np.median(s) < 110 else "tom1"], 1: ["floor", "tom1"], 2: ["floor", "tom2", "tom1"]}[len(cuts)]
    return [names[sum(h > c for c in cuts)] for h in hz]


_RULES = {}


def rules(path=None):
    path = path or os.path.join(os.path.dirname(os.path.abspath(__file__)), "hits.json")
    if path not in _RULES:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        _RULES[path] = ({k: Rules(v) for k, v in d["rules"].items()}, d["limits"], d.get("rev", 1))
    return _RULES[path]


def tops(p, th, gap=4):
    """The peaks of a likeliness track: (seconds, how likely), nothing closer than gap frames to a likelier one."""
    q = np.pad(p, 1)
    i = np.nonzero((p >= th) & (p >= q[:-2]) & (p > q[2:]))[0]
    got = []
    for k in i[np.argsort(-p[i], kind="stable")]:
        if all(abs(k - o) >= gap for o in got):
            got.append(int(k))
    got = np.array(sorted(got), int)
    if not len(got):
        return np.zeros(0), np.zeros(0)
    a, b, c = q[got], q[got + 1], q[got + 2]
    return (got + np.clip((c - a) / (2 * np.maximum(2 * b - a - c, 1e-6)), -0.5, 0.5)) / ear.FPS, p[got]


def ruler(beats):
    """The song's beats as (their times, the beat number each bar starts on), or None when there are too few."""
    b = sorted((float(x[0]), int(x[1])) for x in beats or [])
    t = np.array([x[0] for x in b])
    if len(t) < 8:
        return None
    ok = np.concatenate([[True], np.diff(t) > 0.05])
    first = [i for i, x in enumerate(np.array([x[1] for x in b])[ok]) if x]
    t = t[ok]
    return t, np.array(first if len(first) > 1 else range(0, len(t), 4))


def places(P, k, t, p, song):
    """What speaks for a possible hit besides its sound: how near the beat's halves, quarters and thirds it is, and
    whether the same drum is hit at the same spot of the bars around it."""
    T = P[k].shape[0]
    B, first = song
    n = np.arange(len(B))
    wide = np.lib.stride_tricks.sliding_window_view(np.pad(P[k], 3), 7).max(1)
    at = np.interp(t, B, n)
    # (before the first beat and after the last the tempo goes on as it was)
    at = np.where(t < B[0], (t - B[0]) / (B[1] - B[0]), np.where(t > B[-1], n[-1] + (t - B[-1]) / (B[-1] - B[-2]), at))
    length = np.gradient(B)[np.clip(at.round().astype(int), 0, len(B) - 1)]
    near = lambda q: np.exp(-(((at * q - np.round(at * q)) / q * length / 0.02) ** 2))
    bar = np.clip(np.searchsorted(first, at + 0.02, side="right") - 1, 0, len(first) - 1)
    back = at - first[bar]
    size = lambda b: (first[b + 1] if b + 1 < len(first) else len(B)) - first[b]
    X = np.zeros((len(t), 8))
    for i in range(len(t)):
        seen = []
        for d in (-4, -2, -1, 1, 2, 4):
            b = bar[i] + d
            if 0 <= b < len(first) and size(b) == size(bar[i]):
                f = int(round(np.interp(first[b] + back[i], n, B) * ear.FPS))
                if 0 <= f < T:
                    seen.append(wide[f])
        s = np.sort(seen) if seen else np.array([p[i]])
        X[i, 4:] = s.mean(), s[0], s[-1], np.median(s)
    X[:, 0] = np.log((p + 1e-3) / (1 - p + 1e-3))
    X[:, 1], X[:, 2], X[:, 3] = near(2), near(4), near(3)
    return X


def strength(x, t, kind):
    """How hard each hit was, 0.2 to 1, against this song's own full hits."""
    lev = np.array([np.sqrt((x[max(0, int((q - 0.004) * RATE)) : int((q + 0.056) * RATE)] ** 2).mean() + 1e-12) for q in t])
    lev = np.log(lev + 1e-6)
    return np.clip(0.78 + (lev - np.percentile(lev, 75)) * SOFT[kind], 0.2, 1.0)


SOFT = {"kick": 0.25, "snare": 0.27, "tom": 0.25, "hat": 0.22, "ride": 0.22, "crash": 0.2}
FROM = {"kick": "kick", "snare": "snare", "tom": "toms", "hat": "hh", "ride": "ride", "crash": "crash"}
SURE = {"kick": 0.5, "snare": 0.5, "tom": 0.5, "hat": 0.5, "ride": 0.5, "crash": 0.5, "open": 0.4}


def from_ear(P, pieces, sure=None):
    """The part out of what the ear heard."""
    sure = {**SURE, **(sure or {})}
    out = []
    for kind in FROM:
        t, p = tops(P[kind], sure[kind])
        if not len(t):
            continue
        v = strength(pieces[FROM[kind]], t, kind)
        for a, q, w in zip(t, p, v):
            f = int(round(a * ear.FPS))
            near = lambda k, r=2: float(P[k][max(0, f - r) : f + r + 1].max())
            h = {"t": round(float(a), 4), "p": kind, "v": round(float(w), 2), "c": round(float(q), 2)}
            if kind == "tom":
                h["p"] = max(("tom1", "tom2", "floor"), key=near)
            elif kind == "hat" and near("open") >= sure["open"] * near("hat"):
                h["o"] = 1
            out.append(h)
    out.sort(key=lambda h: h["t"])
    # two hands: a third hit at the very same spot (the kick apart) is the least likely one, and one stick isn't on two metals
    hands = [h for h in out if h["p"] != "kick"]
    drop = set()
    for i, h in enumerate(hands):
        same = [q for q in hands[i : i + 5] if q["t"] - h["t"] < 0.03 and id(q) not in drop]
        metal = [q for q in same if q["p"] in ("hat", "ride")]
        if len(metal) > 1:
            w = min(metal, key=lambda q: q["c"])
            drop.add(id(w))
            same.remove(w)
        while len(same) > 2:
            w = min(same, key=lambda q: q["c"])
            drop.add(id(w))
            same.remove(w)
    return [h for h in out if id(h) not in drop]


def read(pieces, mix, path=None, beats=None):
    """pieces: {name: mono float32 at 44.1 kHz}, mix: the drums stem the same way."""
    heard = ear.listen(pieces, mix) if path is None else None
    if heard:
        return from_ear(heard, pieces)
    R, lim, _ = rules(path)
    fl, en = tracks(pieces, mix)
    out = []
    for kind in KINDS:
        t, X = table(fl, en, kind)
        if not len(t):
            continue
        p = R[kind].p(X)
        got = keep(t, p, lim[kind], GAP[kind])
        if kind in ("kick", "snare", "toms"):
            got = rescue(t, p, got)
        if not got:
            continue
        got = np.array(got)
        own = METAL if kind in ("hh", "cym") else [kind]
        lev = np.log(sum(np.array([en[s][int(round(q * FPS)) : int(round(q * FPS)) + 6].max() for q in t[got]]) for s in own) + 1e-5)
        top = np.percentile(lev, 80)
        vel = np.clip(0.74 + (lev - top) / 3.0, 0.2, 1.0)
        if kind == "toms":
            name = which_tom(np.array([pitch(pieces["toms"], q) for q in t[got]]))
        elif kind == "cym":
            name = ["crash" if q >= 0.5 else "ride" for q in R["crash"].p(X[got])]
        else:
            name = [{"kick": "kick", "snare": "snare", "hh": "hat"}[kind]] * len(got)
        wide = R["open"].p(X[got]) if kind == "hh" else None
        for a, i in enumerate(got):
            h = {"t": round(float(t[i]), 4), "p": name[a], "v": round(float(vel[a]), 2), "c": round(float(p[i]), 2)}
            if wide is not None and wide[a] >= lim.get("open", 0.5):
                h["o"] = 1
            out.append(h)
    # one hand can't be on the hi-hat and a cymbal at the very same spot as well as the snare: the likelier metal stays
    out.sort(key=lambda h: h["t"])
    hands = [h for h in out if h["p"] != "kick"]
    drop = set()
    for i, h in enumerate(hands):
        same = [q for q in hands[i : i + 4] if q["t"] - h["t"] < 0.03 and id(q) not in drop]
        while len(same) > 2:
            worst = min(same, key=lambda q: q["c"])
            drop.add(id(worst))
            same.remove(worst)
    return [h for h in out if id(h) not in drop]

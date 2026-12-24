"""Turns what the ear hears in a split-up drum kit (ear.py) into the drum part. Plain numpy, so it needs nothing the stem
engine doesn't have.

  read(pieces, mix)     the drum part: [{t, p, v, c, o?}] (seconds, drum, how hard 0-1, how sure 0-1, open hi-hat)
"""
import numpy as np

from . import ear

REV = 1  # raise it, and REV in drumplay.js, when the reading gets noticeably better: saved parts are then written again
RATE = ear.RATE
TOMS = ("tom1", "tom2", "floor")
FROM = {"kick": "kick", "snare": "snare", "tom": "toms", "hat": "hh", "ride": "ride", "crash": "crash"}
# how likely a hit must be to count, and how fast "how hard" falls with loudness: both set on songs the ear hadn't learned from
SURE = {"kick": 0.5, "snare": 0.5, "tom": 0.7, "hat": 0.5, "ride": 0.6, "crash": 0.6, "open": 0.5}
RUN = {"hat": (0.3, 2), "ride": (0.3, 3)}  # in an even run a likeliness of this is enough, with this many of the four hits around it in place
SOFT = {"kick": 0.25, "snare": 0.27, "tom": 0.25, "hat": 0.22, "ride": 0.22, "crash": 0.2}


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


def steady(t, p, sure, low, need):
    """Which hits count: the sure ones, and a doubtful one (often hidden under a kick or snare) right where an even run
    of sure ones has its next."""
    keep = p >= sure
    for _ in range(2):
        k = t[keep]
        more = np.zeros(len(t), bool)
        for i in np.nonzero(~keep & (p >= low))[0] if len(k) >= 4 else []:
            j = np.searchsorted(k, t[i])
            gaps = np.diff(k[max(0, j - 5) : j + 5])
            gaps = gaps[(gaps > 0.09) & (gaps < 0.75)]
            if len(gaps) >= 3:
                more[i] = any(sum(np.abs(k - t[i] - m * s).min() < 0.08 * s for m in (-2, -1, 1, 2)) >= need for s in np.percentile(gaps, [25, 50]))
        if not more.any():
            break
        keep |= more
    return keep


def pitch(x, t):
    """The note a tom rings with (Hz): the strongest low one that wasn't already there before the hit."""
    n, size = 8192, 1 << 14
    f = np.fft.rfftfreq(size, 1 / RATE)
    m = (f > 55) & (f < 330)

    def look(a):
        if a < 0:
            return 0.0
        s = x[max(0, int(a * RATE)) :][:n]
        return np.abs(np.fft.rfft(np.pad(s, (0, n - len(s))) * np.hanning(n), size))[m]

    return float(f[m][np.maximum(0, look(t + 0.01) - look(t - n / RATE - 0.003)).argmax()])


def which_tom(heard, hz):
    """Names a song's tom hits by what the ear makes of each (heard: a row per hit, a column per tom) and its note. The
    same drum rings alike every time, so each tom's own note is found along the way."""
    usual = np.log2(115) + np.array([0.35, 0.0, -0.35])
    z = np.log2(hz)[:, None]
    n = heard + 0.02
    n = np.sqrt(n / n.sum(1, keepdims=True))
    q = n / n.sum(1, keepdims=True)
    for _ in range(12):
        w = q.sum(0) / 0.045
        note = ((q * z).sum(0) / 0.045 + usual / 0.01) / (w + 1 / 0.01)
        q = n * (np.exp(-0.5 * ((z - note) / 0.15) ** 2) + 0.02)
        q /= q.sum(1, keepdims=True)
    return [TOMS[k] for k in q.argmax(1)]


def strength(x, t, kind):
    """How hard each hit was, 0.2 to 1, against this song's own full hits."""
    lev = np.log([np.sqrt((x[max(0, int((q - 0.004) * RATE)) :][: int(0.06 * RATE)] ** 2).sum() / (0.06 * RATE)) + 1e-6 for q in t])
    return np.clip(0.78 + (lev - np.percentile(lev, 75)) * SOFT[kind], 0.45 if kind == "tom" else 0.2, 1.0)  # (nobody taps a tom by accident)


def from_ear(P, pieces, sure=None):
    """The part out of what the ear heard."""
    sure = {**SURE, **(sure or {})}
    out = []
    for kind in FROM:
        low, need = RUN.get(kind, (sure[kind], 0))
        t, p = tops(P[kind], low)
        if need:
            k = steady(t, p, sure[kind], low, need)
            t, p = t[k], p[k]
        if not len(t):
            continue
        x = pieces[FROM[kind]]
        v = strength(x, t, kind)
        near = lambda k, a: float(P[k][max(0, int(round(a * ear.FPS)) - 2) :][:5].max())
        if kind == "tom":
            names = which_tom(np.array([[near(k, a) for k in TOMS] for a in t]), np.array([pitch(x, a) for a in t]))
        for a, q, w in zip(t, p, v):
            h = {"t": round(float(a), 4), "p": kind, "v": round(float(w), 2), "c": round(float(q), 2)}
            if kind == "tom":
                h["p"] = names.pop(0)
            elif kind == "hat" and near("open", a) >= sure["open"] * near("hat", a):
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


def read(pieces, mix):
    """pieces: {name: mono float32 at 44.1 kHz}, mix: the drums stem the same way."""
    return from_ear(ear.listen(pieces, mix), pieces)

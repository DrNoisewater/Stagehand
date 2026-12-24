"""Learns the rules in engine/drumsep/hits.json (which possible hits are real). Not part of the app: needs scikit-learn.

  python tools/drums/train.py SONGS.json [--test]

SONGS.json: [{"name", "pieces": file.npz (kick, snare, toms, hh, ride, crash as int16), "mix": file.wav, "marks": subclass file, "seconds", "set"}]
--test scores every song with rules learned from the other songs only, and writes nothing.
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "engine"))
from drumsep import reader as r  # noqa: E402

KIND = {"KD": "kick", "SD": "snare", "SDB": "snare", "SDD": "snare", "SDF": "snare", "SDG": "snare", "SDNS": "snare", "SST": "snare",
        "HIT": "toms", "MHT": "toms", "HFT": "toms", "LFT": "toms", "TT": "toms", "CHH": "hh", "OHH": "hh", "PHH": "hh",
        "RDC": "cym", "RDB": "cym", "CRC": "cym", "CHC": "cym", "SPC": "cym"}
CRASH = {"CRC", "CHC", "SPC"}
TOL = 0.05


def model():
    from sklearn.ensemble import HistGradientBoostingClassifier

    return HistGradientBoostingClassifier(max_depth=4, max_iter=110, learning_rate=0.06, l2_regularization=5.0, min_samples_leaf=20, max_features=0.4, random_state=0)


def match(est, ref):
    est, ref = np.sort(est), np.sort(ref)
    pairs = sorted((abs(e - q), i, j) for i, e in enumerate(est) for j, q in enumerate(ref) if abs(e - q) <= TOL)
    a, b = {}, set()
    for _, i, j in pairs:
        if i not in a and j not in b:
            a[i] = j
            b.add(j)
    return a


def facts(s):
    import soundfile as sf

    z = np.load(s["pieces"])
    x, _ = sf.read(s["mix"], dtype="float32", always_2d=True)
    n = min(len(z["kick"]), len(x), int(s["seconds"] * r.RATE))
    fl, en = r.tracks({k: z[k][:n].astype(np.float32) / 32768 for k in r.PIECES}, x[:n].mean(1))
    marks = []
    for line in open(s["marks"]):
        a = line.split()
        if len(a) >= 2 and float(a[0]) < n / r.RATE and a[1] in KIND:
            marks.append((float(a[0]), a[1]))
    return {k: r.table(fl, en, k) for k in r.KINDS}, marks


def label(t, ref):
    ref = np.array(ref)
    return np.array([len(ref) > 0 and np.abs(ref - x).min() <= TOL for x in t], int)


def learn(X, y):
    if y.sum() < 5 or y.sum() == len(y):
        return None
    return model().fit(X, y)


def export(m, y):
    if m is None:
        return {"base": 5.0 if y.mean() > 0.5 else -5.0, "trees": []}
    trees = []
    for (t,) in m._predictors:
        trees.append([[-1 if n["is_leaf"] else int(n["feature_idx"]), float(n["num_threshold"]) if not n["is_leaf"] else 0, int(n["left"]), int(n["right"]), round(float(n["value"]), 5)] for n in t.nodes])
    return {"base": float(np.ravel(m._baseline_prediction)[0]), "trees": trees}


def tally(sets, th, kind):
    c = np.zeros(3)
    for t, p, ref in sets:
        got = r.keep(t, p, th, r.GAP[kind])
        if kind in ("kick", "snare", "toms"):
            got = r.rescue(t, p, got)
        m = len(match(t[got], ref))
        c += [m, len(got) - m, len(ref) - m]
    return c


f1 = lambda c: 2 * c[0] / max(1, 2 * c[0] + c[1] + c[2])


def build(D, only=None):
    """The rules from songs D ({(set, name): (tables, marks)}); limits picked on songs a copy of the rules didn't see."""
    from joblib import Parallel, delayed

    names = sorted({k[1] for k in D})

    def one(kind):
        S = [(k, *D[k][0][kind], [t for t, c in D[k][1] if KIND[c] == kind]) for k in D if len(D[k][0][kind][0])]
        Y = [label(t, ref) for _, t, _, ref in S]
        held = []
        for q in range(4):
            out = set(names[q::4])
            tr = [i for i, s in enumerate(S) if s[0][1] not in out]
            m = learn(np.vstack([S[i][2] for i in tr]), np.concatenate([Y[i] for i in tr]))
            for s in S:
                if s[0][1] in out and (only is None or s[0][0] == only):
                    held.append((s[1], m.predict_proba(s[2])[:, 1] if m else np.zeros(len(s[1])), s[3]))
        ths = np.arange(0.2, 0.75, 0.05)
        sc = np.array([f1(tally(held, q, kind)) for q in ths])
        # the middle of the good stretch, and never strict: a missed hit in a fast run is worse than a stray one
        th = min(0.45, max(0.25, float(ths[sc >= sc.max() - 0.008].mean())))
        X, y = np.vstack([s[2] for s in S]), np.concatenate(Y)
        return kind, export(learn(X, y), y), float(th)

    done = Parallel(4)(delayed(one)(k) for k in r.KINDS)
    rules = {k: e for k, e, _ in done}
    limits = {k: round(t, 2) for k, _, t in done}
    for name, kind, yes in (("crash", "cym", CRASH), ("open", "hh", {"OHH"})):  # crash or ride; open or closed
        X, y = [], []
        for tb, marks in D.values():
            t, x = tb[kind]
            for a, c in marks:
                if KIND[c] == kind and len(t) and np.abs(t - a).min() <= TOL:
                    X.append(x[np.abs(t - a).argmin()])
                    y.append(c in yes)
        y = np.array(y, int)
        rules[name] = export(learn(np.array(X), y), y)
    return {"rules": rules, "limits": limits}


def main():
    from joblib import Parallel, delayed

    songs = json.load(open(sys.argv[1]))
    got = Parallel(4)(delayed(facts)(s) for s in songs)
    D = {(s["set"], s["name"]): g for s, g in zip(songs, got)}
    main_set = songs[0]["set"]
    if "--test" in sys.argv:
        total = {k: np.zeros(3) for k in r.KINDS}
        side = {"crash": [0, 0], "open": [0, 0]}
        names = sorted({k[1] for k in D})
        rules = {}
        for q in range(5):  # a fifth of the songs at a time is held back
            out = set(names[q::5])
            d = build({k: v for k, v in D.items() if k[1] not in out}, main_set)
            rules.update({n: d for n in out})
        for n in names:
            d = rules[n]
            tb, marks = D[(main_set, n)]
            for kind in r.KINDS:
                t, X = tb[kind]
                p = r.Rules(d["rules"][kind]).p(X) if len(t) else np.zeros(0)
                total[kind] += tally([(t, p, [a for a, c in marks if KIND[c] == kind])], d["limits"][kind], kind)
            for name, kind, yes in (("crash", "cym", CRASH), ("open", "hh", {"OHH"})):
                t, X = tb[kind]
                for a, c in marks:
                    if KIND[c] == kind and len(t) and np.abs(t - a).min() <= TOL:
                        q = r.Rules(d["rules"][name]).p(X[[np.abs(t - a).argmin()]])[0] >= 0.5
                        side[name][0] += q == (c in yes)
                        side[name][1] += 1
        print("ALL %.3f |" % f1(sum(total.values())), " | ".join("%s %.2f (found %d of %d, %d extra)" % (k, f1(v), v[0], v[0] + v[2], v[1]) for k, v in total.items()))
        print("told apart:", side)
        return
    d = build(D, main_set)
    d = {"rev": 1, "about": "Made by tools/drums/train.py from MDB Drums (CC BY-NC-SA 4.0)", **d}
    out = os.path.join(HERE, "..", "..", "engine", "drumsep", "hits.json")
    with open(out, "w") as f:
        json.dump(d, f, separators=(",", ":"))
    print(os.path.getsize(out), "bytes,", d["limits"])


if __name__ == "__main__":
    main()

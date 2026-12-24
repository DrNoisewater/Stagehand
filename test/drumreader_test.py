"""
The drum reader's last step (engine/drumsep/reader.py): from "how likely is a hit" to notes. No PyTorch needed; without
numpy only the listener's file is looked at. Run: python test/drumreader_test.py
"""
import os
import re
import sys
import zipfile

ENGINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "engine")
sys.path.insert(0, ENGINE)

for call in re.findall(r"\breader\.(\w+)", open(os.path.join(ENGINE, "stagehand_drums.py"), encoding="utf-8").read()):
    assert call == "py" or re.search(rf"^(def )?{call}\b", open(os.path.join(ENGINE, "drumsep", "reader.py"), encoding="utf-8").read(), re.M), call
print("  ok the engine and the reader fit together")

with zipfile.ZipFile(os.path.join(ENGINE, "drumsep", "ear.npz")) as z:
    names = z.namelist()
    assert z.testzip() is None and {"count.npy", "width.npy", "0/a.weight.npy", "0/g.weight_ih_l0.npy", "0/o.weight.npy"} <= set(names)
print("  ok the listener's file is whole")

try:
    import numpy as np
except ImportError:
    print("drumreader: the rest skipped (no numpy)")
    sys.exit(0)

from drumsep import ear, reader  # noqa: E402


def heard(secs, hits):
    P = {k: np.zeros(int(secs * ear.FPS), np.float32) for k in ear.OUT}
    for t, drum, p in hits:
        f = int(round(t * ear.FPS))
        P[drum][f - 1 : f + 2] = np.maximum(P[drum][f - 1 : f + 2], [p / 2, p, p / 2])
    return P


def sound(secs, hits):
    x = np.zeros(int(secs * ear.RATE), np.float32)
    s = np.arange(int(0.25 * ear.RATE)) / ear.RATE
    for t, hz, loud in hits:
        a = int(t * ear.RATE)
        x[a : a + len(s)] += (loud * np.sin(2 * np.pi * hz * s) * np.exp(-9 * s))[: len(x) - a]
    return x


pieces = {k: np.zeros(int(8 * ear.RATE), np.float32) for k in ear.PIECES}
backbeat, ghosts = [1, 2, 3, 4, 5, 6], [1.75, 3.75]
pieces["snare"] = sound(8, [(t, 190, 0.5) for t in backbeat] + [(t, 190, 0.02) for t in ghosts])
fill = [(6.4, 165), (6.65, 165), (6.9, 112), (7.15, 112), (7.4, 80), (7.65, 80)]
pieces["toms"] = sound(8, [(t, hz, 0.4) for t, hz in fill])
P = heard(8, [(t, "snare", 0.9) for t in backbeat + ghosts] + [(t, "hat", 0.8) for t in (1, 2, 3)] + [(3, "open", 0.7)]
          + [(2, "ride", 0.65), (4, "ride", 0.9), (4, "crash", 0.7), (5, "kick", 0.9), (5, "ride", 0.9), (5.5, "kick", 0.3)]
          + [(t, k, 0.9) for t, _ in fill for k in ("tom", "tom1", "tom2", "floor")])
N = reader.from_ear(P, pieces)
at = lambda t: {n["p"] for n in N if abs(n["t"] - t) < 0.02}

assert all("snare" in at(t) for t in (1, 2, 3, 5)) and N == sorted(N, key=lambda n: n["t"])
assert at(2) == {"snare", "hat"}, "one stick isn't on two metals"
assert at(4) == {"snare", "ride"}, "two hands: the least likely of three goes"
assert at(5) == {"snare", "ride", "kick"}, "the foot is free"
assert not at(5.5), "an unlikely hit is no hit"
print("  ok two hands and a foot")
assert [n.get("o") for n in N if n["p"] == "hat"] == [None, None, 1]
print("  ok the open hi-hat")
v = {n["t"]: n["v"] for n in N if n["p"] == "snare"}
assert all(v[t] > 0.6 for t in backbeat) and all(v[t] < 0.4 for t in ghosts)
print("  ok ghost notes are soft")
assert [n["p"] for n in N if n["t"] > 6.3] == ["tom1", "tom1", "tom2", "tom2", "floor", "floor"]
print("  ok toms are named by their note")
run = [1 + 0.25 * i for i in range(20)]
P = heard(8, [(t, "hat", 0.35 if i % 4 == 2 else 0.8) for i, t in enumerate(run)] + [(2.13, "hat", 0.35), (7, "hat", 0.35)])
assert [round(n["t"], 2) for n in reader.from_ear(P, pieces)] == run
print("  ok a faint hi-hat counts in an even run, and only there")
assert reader.from_ear(heard(3, []), pieces) == []
print("drumreader: all good")

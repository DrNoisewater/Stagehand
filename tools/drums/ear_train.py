"""Teaches the network that hears the drum hits (engine/drumsep/ear.py). Not part of the app: needs PyTorch, soundfile, scikit-learn.

  python tools/drums/ear_train.py test  SONGS.json     every song heard by a network that never learned from it, with the score
  python tools/drums/ear_train.py write SONGS.json     learns from them and writes engine/drumsep/ear.npz (four networks that vote; hours on a processor)

SONGS.json: [{"name", "set", "weight" (MDB 2, the others 1), "pieces": file.npz (the six split pieces as int16, 44.1 kHz mono), "mix": the drums stem (wav),
  "marks": file.json [[seconds, drum, strength 0-1 or -1, 1 when open], ...]}]
  drum is one of kick snare tom1 tom2 floor hat ride crash. A song whose marks don't say which tom it is has "toms": false.

Learned from (4.65.0): MDB Drums (23 whole songs), STAR Drums (112 clips), E-GMD (112 clips: real drummers, laid over the
backing of other songs). Every song goes through the same splitting as in the app first (HTDemucs, then DrumSep): the
leaks and smears that leaves are what the network has to learn to see through.
"""
import json
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "engine"))
from drumsep import ear, reader  # noqa: E402

ROUNDS, LONG, BATCH, FOLDS = 16, 1000, 8, 3
WEIGHT = torch.tensor([1.0, 1.2, 3, 3, 3, 1.0, 1.5, 2.5, 1.2, 2.5])[:, None]  # the rarer a drum, the more a missed one counts
TOMS = ("tom1", "tom2", "floor")
KIND = {t: "tom" for t in TOMS}


def load(path):
    import soundfile as sf

    songs = []
    for j in json.load(open(path, encoding="utf-8")):
        with np.load(j["pieces"], allow_pickle=False) as z:
            pieces = {k: z[k].astype(np.float32) / 32768 for k in ear.PIECES}
        mix = sf.read(j["mix"], dtype="float32", always_2d=True)[0].mean(1)
        x = ear.look(pieces, mix).astype(np.float16)
        y = np.zeros((len(ear.OUT), x.shape[2]), np.float32)
        marks = json.load(open(j["marks"], encoding="utf-8"))
        for t, drum, _, wide in marks:
            i = int(round(t * ear.FPS))
            for c in [drum] + (["open"] if wide else []) + (["tom"] if drum in TOMS else []):
                for d, w in ((0, 1), (-1, 0.5), (1, 0.5)):
                    if 0 <= i + d < y.shape[1]:
                        k = ear.OUT.index(c)
                        y[k, i + d] = max(y[k, i + d], w)
        songs.append({**j, "x": x, "y": y, "marks": marks})
    return songs


def clip(song, R):
    """Ten seconds of a song, changed a little each time: speed, loudness, tone, a piece half lost, one leaking into another."""
    speed = R.uniform(0.9, 1.12) if R.rand() < 0.6 else 1.0
    n = int(LONG * speed)
    a = R.randint(0, max(1, song["x"].shape[2] - n))
    x, y = torch.from_numpy(song["x"][:, :, a : a + n].astype(np.float32)), torch.from_numpy(song["y"][:, a : a + n])
    x, y = F.pad(x, (0, n - x.shape[2]), value=-7.0), F.pad(y, (0, n - y.shape[1]))
    if n != LONG:
        x = F.interpolate(x, size=LONG, mode="linear", align_corners=False)
        y = F.interpolate(y[None], size=LONG, mode="linear", align_corners=False)[0]
    x = torch.clamp(x + torch.tensor(R.normal(0, 0.22, (7, 1, 1)) + R.normal(0, 0.35), dtype=torch.float32), min=-7.0)
    if R.rand() < 0.5:
        x = torch.roll(x, int(R.randint(-2, 3)), 1)
    if R.rand() < 0.7:  # another room, other microphones
        band = np.arange(ear.MELS)
        bend = lambda n, k: sum(R.normal(0, k, (n, 1)) * np.exp(-(((band - R.uniform(0, ear.MELS, (n, 1))) / R.uniform(5, 14, (n, 1))) ** 2)) for _ in range(3))
        x = torch.clamp(x + torch.tensor(bend(7, 0.18) + bend(1, 0.25), dtype=torch.float32)[:, :, None], min=-7.0)
    if R.rand() < 0.15:
        x[R.randint(0, 6)] -= float(R.uniform(0.5, 2))
    if R.rand() < 0.25:
        x[R.randint(0, 6)] = torch.maximum(x[R.randint(0, 6)], x[6] - float(R.uniform(1.5, 3)))
    k = torch.ones(len(ear.OUT), 1)
    k[2:5] = 2.0 if song.get("toms", True) else 0.0
    return x, y, k


def teach(songs, seed=0):
    torch.manual_seed(seed)
    R = np.random.RandomState(seed)
    m = ear.net().to(memory_format=torch.channels_last)
    torch.set_flush_denormal(True)
    much = np.array([s["x"].shape[2] * s.get("weight", 1) for s in songs], float)
    steps = max(1, int(much.sum()) // LONG // BATCH)
    op = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=2e-2)
    pace = torch.optim.lr_scheduler.OneCycleLR(op, 3e-3, total_steps=steps * ROUNDS, pct_start=0.15)
    mean = None  # what is kept is the average over the last rounds
    t0 = time.time()
    for e in range(ROUNDS):
        m.train()
        for _ in range(steps):
            x, y, k = map(torch.stack, zip(*(clip(songs[i], R) for i in R.choice(len(songs), BATCH, p=much / much.sum()))))
            p = m(x.contiguous(memory_format=torch.channels_last))  # (in full precision: with bfloat16 the processor gets some of the corrections wrong, a thousand times over)
            far = ((torch.sigmoid(p) - y).abs() ** 0.5).detach()  # what it already knows counts less
            loss = (F.binary_cross_entropy_with_logits(p, y, reduction="none") * (1 + (4 * WEIGHT - 1) * y) * far * k).mean()
            op.zero_grad()
            loss.backward()
            size = nn.utils.clip_grad_norm_(m.parameters(), 1.0)
            if torch.isfinite(loss) and torch.isfinite(size):  # (one bad step would spoil everything after it)
                op.step()
            pace.step()
            if e >= ROUNDS * 0.6:
                now = m.state_dict()
                if mean is None:
                    mean = {n: v.clone() for n, v in now.items()}
                for n, v in now.items():
                    mean[n] = mean[n] * 0.99 + v * 0.01 if v.is_floating_point() else v.clone()
        print(f"  round {e + 1} of {ROUNDS}, {time.time() - t0:.0f} s", flush=True)
    m.load_state_dict(mean)
    return m.eval()


def match(a, b, tol=0.05):
    a, b, i, j, n = np.sort(a), np.sort(b), 0, 0, 0
    while i < len(a) and j < len(b):
        d = a[i] - b[j]
        if abs(d) <= tol:
            n, i, j = n + 1, i + 1, j + 1
        elif d < 0:
            i += 1
        else:
            j += 1
    return n


def apart(t, gap=0.03):
    out = []
    for x in sorted(t):
        if not out or x - out[-1] > gap:
            out.append(x)
    return np.array(out)


def score(songs, parts):
    for name in sorted({s["set"] for s in songs}):
        total, line = np.zeros(3), ""
        for drum, ps in {"kick": ["kick"], "snare": ["snare"], "toms": TOMS, "hat": ["hat"], "cymbals": ["ride", "crash"]}.items():
            c = np.zeros(3)
            for s, part in zip(songs, parts):
                if s["set"] == name:
                    a, b = apart([h["t"] for h in part if h["p"] in ps]), apart([m[0] for m in s["marks"] if m[1] in ps])
                    c += match(a, b), len(a), len(b)
            total += c
            line += f"  {drum} {2 * c[0] / max(1, c[1] + c[2]):.2f}"
        print(f"{name}: {2 * total[0] / max(1, total[1] + total[2]):.3f} {line}")


def play(song, m):
    with np.load(song["pieces"], allow_pickle=False) as z:
        pieces = {k: z[k].astype(np.float32) / 32768 for k in ear.PIECES}
    return reader.from_ear(dict(zip(ear.OUT, ear.hear([m], song["x"]))), pieces)


if __name__ == "__main__":
    what, songs = sys.argv[1], load(sys.argv[2])
    if what == "test":
        heard = []
        for f in range(FOLDS):
            back = songs[f::FOLDS]
            m = teach([s for i, s in enumerate(songs) if i % FOLDS != f])
            heard += [(s, play(s, m)) for s in back]
        score(*zip(*heard))
    else:
        nets = [teach(songs)] + [teach([s for i, s in enumerate(songs) if i % FOLDS != f]) for f in range(FOLDS)]  # they vote
        np.savez_compressed(ear.FILE, count=len(nets), width=nets[0].l.weight.shape[0],
                            **{f"{k}/{n}": v.numpy().astype(np.float16 if v.is_floating_point() else np.int64) for k, m in enumerate(nets) for n, v in m.state_dict().items()})
        print("written", ear.FILE, os.path.getsize(ear.FILE) // 1024, "KB")

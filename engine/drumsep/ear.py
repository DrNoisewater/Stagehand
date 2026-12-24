"""Hears the drum hits: a small network that looks at the six split pieces and the drums stem together, 100 times a second,
and says how likely a hit of each drum is right there. Its numbers (ear.npz) are made by tools/drums/ear_train.py.

  listen(pieces, mix)   {drum: how likely, one value every 10 ms}, or None when the numbers aren't there
"""
import os

import numpy as np

RATE, HOP, NFFT, WIN, MELS = 44100, 441, 2048, 1024, 40
FPS = RATE / HOP
PIECES = ("kick", "snare", "toms", "hh", "ride", "crash")
OUT = ("kick", "snare", "tom1", "tom2", "floor", "hat", "ride", "crash", "open", "tom")  # open: a hi-hat, open; tom: any of the three
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ear.npz")


def bands(lo=30.0, hi=16000.0):
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    e = 700 * (10 ** (np.linspace(mel(lo), mel(hi), MELS + 2) / 2595) - 1)
    f = np.fft.rfftfreq(NFFT, 1 / RATE)
    w = np.maximum(0, np.minimum((f - e[:-2, None]) / (e[1:-1] - e[:-2])[:, None], (e[2:, None] - f) / (e[2:] - e[1:-1])[:, None]))
    return (w / np.maximum(w.sum(1, keepdims=True), 1e-9)).astype(np.float32)


def level(mix):
    """How loud the drums are where there are any (a long quiet start doesn't count)."""
    n = RATE // 10
    p = (np.asarray(mix[: len(mix) // n * n], np.float64).reshape(-1, n) ** 2).mean(1) if len(mix) >= n else np.zeros(1)
    loud = p[p > 0.05 * np.percentile(p, 95)]
    return float(np.sqrt(loud.mean())) if len(loud) else 0.0


def look(pieces, mix):
    """What the network sees: (7, bands, frames), the six pieces and the whole stem, evened out in loudness."""
    import torch

    n = min(len(mix), *(len(pieces[k]) for k in PIECES))
    g = 0.1 / max(1e-3, level(mix[:n]))
    fb, win = torch.from_numpy(bands()), torch.hann_window(WIN)
    out = []
    for x in [pieces[k] for k in PIECES] + [mix]:
        x = torch.from_numpy(np.ascontiguousarray(x[:n], np.float32)) * g
        parts, step = [], HOP * 6000  # a minute at a time: a long song needs little memory
        x = torch.nn.functional.pad(x, (NFFT // 2, NFFT // 2 + HOP))
        for a in range(0, n + 1, step):
            y = x[a : a + step - HOP + NFFT]
            if len(y) < NFFT:
                break
            s = torch.stft(y, NFFT, HOP, WIN, win, center=False, return_complex=True).abs() ** 2
            parts.append(torch.log10(fb @ s + 1e-7))
        out.append(torch.cat(parts, 1)[:, : n // HOP + 1])
    return torch.stack(out).numpy()


def net(width=128):
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    class Ear(nn.Module):
        def __init__(s):
            super().__init__()
            s.a, s.b = nn.Conv2d(14, 32, (5, 3), padding=(2, 1)), nn.Conv2d(32, 48, 3, padding=1)
            s.n1, s.n2, s.l = nn.BatchNorm2d(32), nn.BatchNorm2d(48), nn.Conv1d(48 * 5, width, 1)
            s.t = nn.ModuleList(
                nn.Sequential(
                    nn.BatchNorm1d(width), nn.GELU(), nn.Conv1d(width, width, 3, padding=d, dilation=d, groups=4),
                    nn.BatchNorm1d(width), nn.GELU(), nn.Dropout(0.15), nn.Conv1d(width, width, 1),
                )
                for d in (1, 2, 4, 8, 16, 32)
            )
            s.g = nn.GRU(width, width // 2, batch_first=True, bidirectional=True)  # what goes on around it: a drummer stays on the hi-hat or the ride for a while
            s.o = nn.Conv1d(width * 2, len(OUT), 1)
            s.o.bias.data.fill_(-3.0)

        def forward(s, x):
            x = x / 2 + 2.0
            d = x - torch.cat([x[..., :1], x[..., :1], x[..., :-2]], -1)  # how loud, and how that just changed
            x = F.max_pool2d(F.gelu(s.n1(s.a(torch.cat([x, d], 1)))), (4, 1))
            x = s.l(F.max_pool2d(F.gelu(s.n2(s.b(x))), (2, 1)).flatten(1, 2))
            for b in s.t:
                x = x + b(x)
            x = F.gelu(x)
            return s.o(torch.cat([x, s.g(x.transpose(1, 2))[0].transpose(1, 2)], 1))

    return Ear()


_EARS = {}


def ears(path=None):
    """The trained networks (several, asked together), or [] without their file."""
    path = path or FILE
    if path not in _EARS:
        import torch

        got = []
        if os.path.exists(path):
            with np.load(path, allow_pickle=False) as z:
                for k in range(int(z["count"])):
                    m = net(int(z["width"]))
                    m.load_state_dict({n[len(str(k)) + 1 :]: torch.from_numpy(np.asarray(z[n])).to(torch.int64 if n.endswith("tracked") else torch.float32) for n in z.files if n.startswith("%d/" % k)})
                    got.append(m.eval())
        _EARS[path] = got
    return _EARS[path]


def hear(models, x):
    """(10, frames) of how likely each drum is; a long song a minute at a time, with room either side."""
    import torch

    T, step, pad = x.shape[2], 6000, 1000
    out = np.zeros((len(OUT), T), np.float32)
    with torch.inference_mode():
        for a in range(0, T, step):
            lo, hi = max(0, a - pad), min(T, a + step + pad)
            y = torch.from_numpy(x[None, :, :, lo:hi].astype(np.float32))
            p = sum(torch.sigmoid(m(y))[0] for m in models) / len(models)
            out[:, a : min(T, a + step)] = p[:, a - lo : a - lo + min(T, a + step) - a].numpy()
    return out


def listen(pieces, mix, path=None):
    m = ears(path)
    return dict(zip(OUT, hear(m, look(pieces, mix)))) if m else None

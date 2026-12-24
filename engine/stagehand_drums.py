"""
Stagehand: writes a song's drum part from its drums stem.

  python stagehand_drums.py --input drums.wav --out part.json [--device auto|cpu|cuda]
                            [--beats beats.json] [--cpu-load full|half|low] [--gpu-load full|gentle]
  python stagehand_drums.py --prefetch        (downloads the drum splitter and stops)

The kit is split into kick, snare, toms, hi-hat, ride and crash (DrumSep MDX23C by aufr33 and jarredou,
CC BY-NC-SA 4.0: 438 MB, downloaded once on first use, beside the stem models), then every hit is found and
judged (drumsep/reader.py). Runs on the stem engine's Python with nothing extra to install, and talks to the
app the same way as stagehand_stems.py: one JSON object a line (status, device, progress, done, error).

part.json: {"rev", "seconds", "notes": [{"t", "p", "v", "c", "o"?}]} (see drumsep/reader.py).
"""
import argparse
import json
import os
import sys
import time
import traceback

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

import stagehand_stems as S  # noqa: E402  (its downloads, devices and WAV reading)

DRUMSEP = {
    "label": "the drum splitter",
    "file": "MDX23C-DrumSep-aufr33-jarredou.ckpt",
    "size": 437652699,
    "sha256": "d2a4aa53eb584d21eead358a4e66d1882ad182911be018f052b5da73be9096d0",
    "urls": [
        "https://huggingface.co/Politrees/UVR_resources/resolve/main/models/MDX23C/MDX23C-DrumSep-aufr33-jarredou.ckpt",
    ],
}


def load_splitter(path):
    import torch
    from drumsep.net import DrumSplitter

    model = DrumSplitter()
    state = torch.load(path, map_location="cpu", weights_only=True)
    model.load_state_dict(state.get("state_dict", state), strict=True)
    return model.eval()


def split_kit(model, wav, device, half=None, gentle=None, progress=None, on_gpu_error=None, overlap=None):
    """wav: float32 tensor (2, frames) at 44.1 kHz. Returns ({piece: mono float32 numpy}, the device it finished on)."""
    import numpy as np
    import torch
    from drumsep.net import CHUNK, NAMES

    n = wav.shape[-1]
    # every moment is worked on twice on a graphics card; on the processor only the edges are (nearly half the time)
    step = CHUNK // 2 if (overlap or (2 if device != "cpu" else 1)) == 2 else int(CHUNK * 0.8)
    edge = CHUNK - step
    x = torch.nn.functional.pad(wav, (edge, edge + CHUNK))
    fade = torch.sin(torch.linspace(0, 1, edge + 2)[1:-1] * torch.pi / 2) ** 2
    win = torch.ones(CHUNK)
    win[:edge] = fade
    win[-edge:] = torch.minimum(win[-edge:], fade.flip(0))
    starts = [s for s in range(0, n + edge, step) if float(x[:, s : s + CHUNK].abs().max()) > 1e-4]  # silence needs no work
    out = np.zeros((len(NAMES), x.shape[-1]), np.float32)
    weight = np.zeros(x.shape[-1], np.float32)
    w = win.numpy()
    if device != "cpu":
        model.to(device)
    full = {"half": half}
    begun = [0]

    def launch(pieces):
        xb = torch.stack([x[:, starts[j] : starts[j] + CHUNK] for j in pieces]).to(device)
        with torch.inference_mode():
            if full["half"] is not None:
                with torch.autocast(str(device).split(":")[0], dtype=full["half"]):
                    y = model(xb)
            else:
                y = model(xb)
            return y.mean(2).float()

    def take(pieces, y):
        if full["half"] is not None and not bool(torch.isfinite(y).all()):
            full["half"] = None  # this card gets half precision wrong: again, and full from here on
            y = launch(pieces).cpu()
        for r, j in enumerate(pieces):
            s = starts[j]
            out[:, s : s + CHUNK] += y[r].numpy() * w
            weight[s : s + CHUNK] += w
        if progress:
            progress((begun[0] + pieces[-1] + 1) / (begun[0] + len(starts)))

    done, err = S.feed(len(starts), launch, take, device, grow=device != "cpu", gentle=gentle)
    if err is not None:
        if device == "cpu":
            raise err
        if on_gpu_error:
            on_gpu_error(err)
        model.to("cpu")
        S.free_gpu()
        device = "cpu"
        full["half"] = None
        begun[0] = done
        starts = starts[done:]
        _, err = S.feed(len(starts), launch, take, "cpu")
        if err is not None:
            raise err
    out /= np.maximum(weight, 1e-6)
    return {name: out[k, edge : edge + n] for k, name in enumerate(NAMES)}, device


def write_part(args):
    import numpy as np
    import torch
    from drumsep import reader
    from drumsep.net import RATE

    t0 = time.time()
    path = S.fetch_model(DRUMSEP, S.model_dir())
    S.emit("status", message="Loading the drum splitter")
    model = load_splitter(path)
    device, name = S.pick_device(args.device)
    threads = S.apply_cpu_load(args.cpu_load)
    S.emit("device", device=device, name=name, threads=threads)
    audio, sr = S.read_wav(args.input)
    if audio.shape[0] == 1:
        audio = np.repeat(audio, 2, axis=0)
    wav = torch.from_numpy(audio[:2])
    if sr != RATE:
        import julius

        wav = julius.resample_frac(wav, sr, RATE)
    seconds = wav.shape[-1] / RATE
    S.emit("status", message="Taking the kit apart")
    last = [0.0]

    def progress(f):
        v = min(0.97, 0.97 * f)
        if v - last[0] >= 0.005:
            last[0] = v
            S.emit("progress", value=round(v, 4))

    def gpu_failed(e):
        S.emit("status", message="GPU %s, finishing on the CPU" % ("ran out of memory" if S.is_oom(e) else "failed (%s)" % S.first_line(e)))
        S.emit("device", device="cpu", name="CPU", threads=threads, fallback=True)

    easy = args.out + ".gentle"  # the app puts this file there while a song plays: the highway needs the card too
    pieces, device = split_kit(
        model, wav, device, half=S.gpu_precision() if device == "cuda" else None,
        gentle=lambda: args.gpu_load == "gentle" or os.path.exists(easy), progress=progress, on_gpu_error=gpu_failed,
    )
    S.emit("status", message="Writing down the hits")
    beats = None
    if args.beats and os.path.exists(args.beats):
        with open(args.beats, encoding="utf-8") as f:
            beats = json.load(f)
    notes = reader.read(pieces, wav.mean(0).numpy(), beats=beats)
    part = {"rev": reader.rules()[2], "seconds": round(seconds, 2), "notes": notes}
    with open(args.out + ".part", "w", encoding="utf-8") as f:
        json.dump(part, f, separators=(",", ":"))
    os.replace(args.out + ".part", args.out)
    S.emit("progress", value=1.0)
    S.emit("done", hits=len(notes), seconds=round(time.time() - t0, 1), device=device)
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input")
    ap.add_argument("--out")
    ap.add_argument("--beats")  # the song's beats: a json list of [seconds, 1 for a bar's first]
    ap.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"])
    ap.add_argument("--cpu-load", dest="cpu_load", default="full", choices=["full", "half", "low"])
    ap.add_argument("--gpu-load", dest="gpu_load", default="full", choices=["full", "gentle"])
    ap.add_argument("--priority", choices=["normal", "low"])
    ap.add_argument("--prefetch", action="store_true")
    args = ap.parse_args()
    try:
        if args.priority:
            S.set_priority(args.priority)
        if args.prefetch:
            S.fetch_model(DRUMSEP, S.model_dir())
            S.emit("done", hits=0)
            return 0
        if not args.input or not args.out:
            ap.error("--input and --out are required")
        return write_part(args)
    except Exception as e:  # noqa: BLE001
        sys.stderr.write(traceback.format_exc())
        S.emit("error", message=str(e) or e.__class__.__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())

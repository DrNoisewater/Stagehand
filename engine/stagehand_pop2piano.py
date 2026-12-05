"""Stagehand: a piano cover of a song with Pop2Piano (4.51, for trying side by side with Stagehand's own piano parts).

Pop2Piano (Choi & Lee, 2022) listens to the whole song and writes a two-hand piano cover. It normally finds the
song's beats with a library that doesn't install on Windows; Stagehand already knows every beat from the chart,
so they are passed in instead.

  --prefetch                 download the model (once) and stop
  --input song.wav --beats beats.json --out cover.json [--composer composer1]
Prints PROGRESS <0..1> lines; writes {"notes": [[start, end, midi, velocity], ...]} (seconds).
"""
import argparse
import json
import os
import sys

MODEL = "sweetcocoa/pop2piano"
REVISION = "142e8ed35614bcf77a3515b979e48ed528342349"


def say(*a):
    print(*a, flush=True)


def load(cache):
    from transformers.models.pop2piano.feature_extraction_pop2piano import Pop2PianoFeatureExtractor
    from transformers.models.pop2piano.modeling_pop2piano import Pop2PianoForConditionalGeneration
    from transformers.models.pop2piano.tokenization_pop2piano import Pop2PianoTokenizer

    kw = dict(revision=REVISION, cache_dir=cache)
    fe = Pop2PianoFeatureExtractor.from_pretrained(MODEL, **kw)
    tok = Pop2PianoTokenizer.from_pretrained(MODEL, **kw)
    model = Pop2PianoForConditionalGeneration.from_pretrained(MODEL, **kw)
    return fe, tok, model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prefetch", action="store_true")
    ap.add_argument("--input")
    ap.add_argument("--beats")
    ap.add_argument("--out")
    ap.add_argument("--cache", required=True)
    ap.add_argument("--composer", default="composer1")
    ap.add_argument("--rows", type=int, default=8, help="pieces of the song written at once")
    a = ap.parse_args()

    say("PROGRESS 0")
    fe, tok, model = load(a.cache)
    if a.prefetch:
        say("PROGRESS 1")
        say("ready")
        return

    import numpy as np
    import librosa
    import torch

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = model.to(device).eval()
    audio, sr = librosa.load(a.input, sr=fe.sampling_rate, mono=True)
    with open(a.beats, "r", encoding="utf-8") as f:
        beats = np.asarray([b for b in json.load(f) if 0 <= b < len(audio) / sr], dtype=np.float64)
    if beats.size < 8:
        raise SystemExit("This song has too few beats in its chart to write a cover.")
    # the chart's beats in place of the beat finder
    gaps = np.diff(beats)
    bpm = 60.0 / float(np.median(gaps)) if gaps.size else 120.0
    fe.extract_rhythm = lambda audio: (bpm, beats, None, None, None)
    feats = fe(audio=audio, sampling_rate=sr, return_tensors="pt")
    x = feats["input_features"]
    say("PROGRESS 0.05")
    # written a few pieces at a time, so progress can be shown (and a small graphics card keeps up)
    out = []
    n = x.shape[0]
    with torch.no_grad():
        for i in range(0, n, a.rows):
            part = x[i : i + a.rows].to(device)
            ids = model.generate(input_features=part, composer=a.composer)
            out.append(ids.cpu())
            say(f"PROGRESS {0.05 + 0.9 * min(1.0, (i + a.rows) / n):.3f}")
    width = max(t.shape[1] for t in out)
    ids = torch.cat([torch.nn.functional.pad(t, (0, width - t.shape[1]), value=tok.pad_token_id if tok.pad_token_id is not None else 0) for t in out])
    midi = tok.batch_decode(token_ids=ids, feature_extractor_output=feats)["pretty_midi_objects"][0]
    notes = []
    for inst in midi.instruments:
        for nn in inst.notes:
            notes.append([round(float(nn.start), 4), round(float(nn.end), 4), int(nn.pitch), int(nn.velocity)])
    notes.sort()
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"notes": notes, "composer": a.composer}, f)
    say("PROGRESS 1")
    say(f"done {len(notes)} notes")


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # one plain line for the app
        say(f"ERROR {e}")
        sys.exit(1)

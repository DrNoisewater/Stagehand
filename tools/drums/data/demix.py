# the drum stem out of the whole song, with the model Stagehand uses: demix.py outdir seconds mix...
import sys, os, json, time, numpy as np, torch, soundfile as sf
from fractions import Fraction
from safetensors.torch import load_file
from demucs.htdemucs import HTDemucs
from demucs.apply import apply_model
H = 'weights/'
def fix(v): return Fraction(v['numerator'], v['denominator']) if isinstance(v, dict) and v.get('_type') == 'fraction' else v
def load():
    j = json.load(open(H + '6s.json')); kw = {k: fix(v) for k, v in json.loads(j['kwargs']).items()}
    m = HTDemucs(*json.loads(j['args']), **kw); m.load_state_dict(load_file(H + '6s.safetensors')); return m.eval()
if __name__ == '__main__':
    out, secs = sys.argv[1], float(sys.argv[2]); os.makedirs(out, exist_ok=True); torch.set_num_threads(int(os.environ.get('T', '4'))); m = load()
    for f in sys.argv[3:]:
        name = os.path.basename(f).replace('_MIX.wav', '_Drum.wav'); x, sr = sf.read(f, dtype='float32', always_2d=True); assert sr == 44100; x = x.T[:, :int((secs + 2) * sr)]; x = np.repeat(x, 2, 0) if len(x) == 1 else x
        t = time.time(); r = x.mean(0); mu, sd = r.mean(), r.std() + 1e-8
        with torch.inference_mode(): y = apply_model(m, torch.from_numpy((x - mu) / sd)[None], shifts=0, overlap=0.25, split=True)[0]
        d = y[m.sources.index('drums')].numpy() * sd + mu; sf.write(f'{out}/{name}', d.T[:int(secs * sr)], sr, subtype='PCM_16'); print(name, f'{x.shape[1]/sr:.0f}s in {time.time()-t:.0f}s', flush=True)

# whole song or a stretch of it -> its drums stem and the six pieces: prep.py jobs.json worker workers
import json, os, sys, time, io, numpy as np, torch, soundfile as sf
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); torch.set_num_threads(2)
import demix, split
from demucs.apply import apply_model
J=json.load(open(sys.argv[1])); w,W=int(sys.argv[2]),int(sys.argv[3]); os.makedirs('full',exist_ok=True); dm=demix.load(); sm=split.load(); C=split.CHUNK
def pieces(x):
    step=int(C*.8); n=x.shape[1]; pad=C-step; y=np.pad(x,((0,0),(pad,pad+C))); f=C//5; win=np.ones(C,np.float32); win[:f]=np.linspace(0.01,1,f); win[-f:]=win[:f][::-1]; out=np.zeros((6,2,y.shape[1]),np.float32); ws=np.zeros(y.shape[1],np.float32)
    for a in range(0,n+pad,step):
        c=y[:,a:a+C]
        if c.shape[1]<C: break
        if np.abs(c).max()>1e-3:
            with torch.inference_mode(), torch.autocast('cpu',dtype=torch.bfloat16): out[:,:,a:a+C]+=sm(torch.from_numpy(c[None]).float())[0].float().numpy()*win
        ws[a:a+C]+=win
    return (out/np.maximum(ws,1e-6))[:,:,pad:pad+n]
for j in J[w::W]:
    o=f"full/{j['name']}"
    if os.path.exists(o+'.npz'): continue
    t=time.time()
    try:
        x,sr=sf.read(j['file'],dtype='float32',always_2d=True)
        if j.get('secs'): x=x[int(j['from']*sr):int((j['from']+j['secs'])*sr)]
        if sr!=44100:
            import torchaudio.functional as AF; x=AF.resample(torch.from_numpy(x.T.copy()),sr,44100).numpy().T
        x=x.T; x=np.repeat(x,2,0) if len(x)==1 else x[:2]; r=x.mean(0); mu,sd=r.mean(),r.std()+1e-8
        with torch.inference_mode(): y=apply_model(dm,torch.from_numpy((x-mu)/sd)[None].float(),shifts=0,overlap=0.1,split=True)[0]
        d=y[dm.sources.index('drums')].numpy()*sd+mu; p=pieces(d).mean(1)
        sf.write(o+'.wav',d.T,44100,subtype='PCM_16'); np.savez(o+'.tmp.npz',**{k:(v*32767).clip(-32768,32767).astype(np.int16) for k,v in zip(split.NAMES,p)}); os.replace(o+'.tmp.npz',o+'.npz')
        print(j['name'],f"{x.shape[1]/44100:.0f}s in {time.time()-t:.0f}s",flush=True)
    except Exception as e: print('FAILED',j['name'],repr(e)[:200],flush=True)

import json,os,random,numpy as np,soundfile as sf,sys
import torch, torchaudio.functional as AF
torch.set_num_threads(1); J=json.load(open('gmd/picked.json')); rnd=random.Random(9)
def rd(p,a=0,n=-1):
    sr=sf.info(p).samplerate; x,_=sf.read(p,dtype='float32',always_2d=True,start=int(a*sr),frames=int(n*sr) if n>0 else -1); x=x.T; x=np.repeat(x,2,0) if len(x)==1 else x[:2]
    return x if sr==44100 else AF.resample(torch.from_numpy(x.copy()),sr,44100).numpy()
B=[] # backing: the song less its drums
for j in json.load(open('jobs-star.json')):
    if os.path.exists(f"full/{j['name']}.npz"): B.append((j['file'],j['from'],f"full/{j['name']}.wav",0))
for j in json.load(open('jobs-mdb.json')):
    n=sf.info(f"full/{j['name']}.wav").duration
    if n>=30: B.append((j['file'],0,f"full/{j['name']}.wav",0))
rnd.shuffle(B); os.makedirs('gmix',exist_ok=True); out=[]; off=[]
for i,j in enumerate(J):
    d=rd(j['raw']); f,a,st,_=B[i%len(B)]; mix=rd(f,a,30); s=rd(st,0,30); n=min(d.shape[1],mix.shape[1],s.shape[1]); bk=mix[:,:n]-s[:,:n]; d=d[:,:n]
    r=lambda x:float(np.sqrt((x**2).mean())+1e-6); want=min(4,max(.35,r(s)/r(bk)))*10**(rnd.uniform(-3,4)/20); g=.1/r(d); b=.1/want/r(bk)*bk; y=d*g+b; y*=.95/max(.95,np.abs(y).max())
    p=f"gmix/{j['name']}.wav"; sf.write(p,y.T,44100,subtype='PCM_16'); out.append(dict(name=j['name'],file=p,ann=j['ann'],kit=j['kit'],drummer=j['drummer']))
    x=np.abs(d).max(0); M=json.load(open(j['ann']))
    for t,note,v in M: # is the sound where the mark is?
        k=int(t*44100)
        if note==36 and v>70 and k>8000 and k+4000<n and x[k-4000:k-900].max()<.12*x[k-900:k+4000].max(): e=x[k-900:k+4000]; off.append((np.argmax(e>.25*e.max())-900)/44.1)
json.dump(out,open('jobs-gmd.json','w')); print(len(out),'mixed; kick sound after its mark, ms:',np.percentile(off,[5,25,50,75,95]).round(1),len(off))

# learns to hear drum hits from the six split pieces and the drums stem: ear.py train fold|all out.pt [epochs] ; ear.py score fold out.pt
import json, os, sys, time, math, numpy as np, torch, torch.nn as nn, torch.nn.functional as Fn, soundfile as sf, glob
SR=44100; HOP=441; NM=40; PIECES=['kick','snare','toms','hh','ride','crash']
OUT=['kick','snare','tom1','tom2','floor','hat','ride','crash','open','tom']
MDB={'KD':'kick','SD':'snare','SDB':'snare','SDD':'snare','SDF':'snare','SDG':'snare','SDNS':'snare','SST':'snare','HIT':'tom1','MHT':'tom2','HFT':'floor','LFT':'floor','TT':'tom1','CHH':'hat','OHH':'hat','PHH':'hat','RDC':'ride','RDB':'ride','CRC':'crash','CHC':'crash','SPC':'crash'}
STAR={'BD':'kick','SD':'snare','SS':'snare','CHH':'hat','OHH':'hat','PHH':'hat','HT':'tom1','MT':'tom2','LT':'floor','RD':'ride','RB':'ride','CRC':'crash','SPC':'crash','CHC':'crash'}
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))+'/../../../engine'); from drumsep import ear as E; from gmdpick import NOTE
def feats(name):
    c=f'fe2/{name}.npy'
    if os.path.exists(c): return np.load(c)
    z=np.load(f'full/{name}.npz'); x,_=sf.read(f'full/{name}.wav',dtype='float32',always_2d=True); F=E.look({k:z[k].astype(np.float32)/32768 for k in PIECES},x.mean(1)).astype(np.float16); os.makedirs('fe2',exist_ok=True); np.save(c,F); return F
def marks(j):
    if j['name'][0]=='G': return [(t,NOTE[n],v/127,n in(46,26)) for t,n,v in json.load(open(j['ann'])) if n in NOTE and v>8]
    M=[]; m=MDB if j['name'][0]=='M' else STAR; a=j.get('from',0); e=j.get('secs',1e9); f=j['ann'] if j['name'][0]=='M' else j['file'][:-5]+'.txt'
    for l in open(f):
        p=l.split()
        if len(p)>1 and p[1] in m and a<=float(p[0])<a+e: M.append((float(p[0])-a,m[p[1]],int(p[2])/127 if len(p)>2 and j['name'][0]=='S' else -1,p[1] in('OHH',)))
    return M
def load(only=None):
    J=json.load(open('jobs-mdb.json'))+json.load(open('jobs-star.json'))+json.load(open('jobs-gmd.json')); D=[]
    for j in J:
        if only and j['name'][0] not in only: continue
        if not os.path.exists(f"full/{j['name']}.npz"): continue
        F=feats(j['name']); T=F.shape[2]; Y=np.zeros((len(OUT),T),np.float32)
        M=marks(j)
        for t,p,v,o in M:
            k=t*SR/HOP; i=int(round(k)); c=OUT.index(p)
            for c in [c]+([8] if o else [])+([9] if 2<=c<=4 else []):
                for d,w in ((0,1),(-1,.5),(1,.5)):
                    if 0<=i+d<T: Y[c,i+d]=max(Y[c,i+d],w)
        D.append(dict(name=j['name'],F=F,Y=Y,M=M))
    return D
Ear=E.net
def folds(D,f): # by song; versions of one MDB song are single tracks
    M=sorted(d['name'] for d in D if d['name'][0]=='M'); S=sorted(d['name'] for d in D if d['name'][0]=='S'); G=sorted(d['name'] for d in D if d['name'][0]=='G'); return set(M[f::3])|set(S[f*2::9])|set(G[f*2::9])
POSW=torch.tensor([1.,1.2,3,3,3,1.,1.5,2.5,1.2,2.5])[:,None]
def train(D,ep,seed=0,L=1000,B=8,tell=True):
    torch.manual_seed(seed); R=np.random.RandomState(seed); m=Ear().to(memory_format=torch.channels_last); torch.set_flush_denormal(True); op=torch.optim.AdamW(m.parameters(),2e-3,weight_decay=2e-2); n=sum(d['F'].shape[2]*(2 if d['name'][0]=='M' else 1) for d in D)//L; st=max(1,n//B); sch=torch.optim.lr_scheduler.OneCycleLR(op,3e-3,total_steps=st*ep,pct_start=.15); P=np.array([d['F'].shape[2]*(2. if d['name'][0]=='M' else 1.) for d in D]); P/=P.sum(); em=None; t0=time.time()
    for e in range(ep):
        m.train(); tot=0
        for _ in range(st):
            X=[];Y=[];Z=[]
            for i in R.choice(len(D),B,p=P):
                d=D[i]; T=d['F'].shape[2]; st2=R.rand()<.6; s=R.uniform(.9,1.12) if st2 else 1.; Q=int(L*s); a=R.randint(0,max(1,T-Q)); x=torch.from_numpy(d['F'][:,:,a:a+Q].astype(np.float32)); y=torch.from_numpy(d['Y'][:,a:a+Q])
                if x.shape[2]<Q: x=Fn.pad(x,(0,Q-x.shape[2]),value=-7.); y=Fn.pad(y,(0,Q-y.shape[1]))
                if st2: # a little slower or faster
                    x=Fn.interpolate(x,size=L,mode='linear',align_corners=False); y=Fn.interpolate(y[None],size=L,mode='linear',align_corners=False)[0]*1.0
                
                x=torch.maximum(x+torch.tensor(R.normal(0,.22,(7,1,1))+R.normal(0,.35),dtype=torch.float32),torch.tensor(-7.))
                if R.rand()<.5: x=torch.roll(x,int(R.randint(-2,3)),1)
                if R.rand()<.7: # another room, other microphones: each piece's tone bends its own way, and all of them together
                    c=np.arange(NM)[:,None]; bend=lambda n,k:sum(R.normal(0,k,(n,1))*np.exp(-((c[:,0]-R.uniform(0,NM,(n,1)))/R.uniform(5,14,(n,1)))**2) for _ in range(3)); x=torch.maximum(x+torch.tensor(bend(7,.18)+bend(1,.25),dtype=torch.float32)[:,:,None],torch.tensor(-7.))
                if R.rand()<.15: x[R.randint(0,6)]-=float(R.uniform(.5,2)) # a piece the splitting half lost
                if R.rand()<.25: x[R.randint(0,6)]=torch.maximum(x[R.randint(0,6)],x[6]-float(R.uniform(1.5,3))) # leaks
                X.append(x);Y.append(y); k=torch.ones(len(OUT),1); k[2:5]=0. if d['name'][0]=='S' else 2.; Z.append(k)
            X=torch.stack(X).contiguous(memory_format=torch.channels_last);Y=torch.stack(Y)
            p=m(X) # full precision: bf16's backward is wrong here (Conv2d weights)
            p=p.float(); l=Fn.binary_cross_entropy_with_logits(p,Y,reduction='none'); q=torch.sigmoid(p); l=(l*(1+(4*POSW-1)*Y)*((q-Y).abs()**.5).detach()*torch.stack(Z)).mean(); op.zero_grad(); l.backward(); gn=nn.utils.clip_grad_norm_(m.parameters(),1.)
            if torch.isfinite(l) and torch.isfinite(gn): op.step(); tot+=l.item()
            else: print(f'  skipped a step in round {e+1}: loss {l.item()} grad {gn.item()} p {torch.isfinite(p).all().item()} weights {all(torch.isfinite(v).all() for v in m.state_dict().values() if v.is_floating_point())}',flush=True)
            sch.step()
            if e>=ep*.6:
                sd=m.state_dict()
                if em is None: em={k:v.clone() for k,v in sd.items()}
                else:
                    for k,v in sd.items(): em[k]=em[k]*.99+v*.01 if v.is_floating_point() else v.clone()
        if tell and (e%4==3 or e==0): print(f'  {e+1} loss {tot/st*100:.3f} {time.time()-t0:.0f}s',flush=True)
    m.load_state_dict(em); return m.eval()
def hear(m,F):
    with torch.inference_mode(): return torch.sigmoid(m(torch.from_numpy(F.astype(np.float32))[None]))[0].numpy()
def peaks(p,th,gap=4):
    q=np.pad(p,1); i=np.where((p>=th)&(p>=q[:-2])&(p>q[2:]))[0]; out=[]
    for k in sorted(i,key=lambda k:-p[k]):
        if all(abs(k-o)>=gap for o in out): out.append(k)
    out=np.array(sorted(out),int); 
    if not len(out): return np.zeros(0),np.zeros(0)
    a,b,c=q[out],q[out+1],q[out+2]; return (out+np.clip((c-a)/(2*np.maximum(2*b-a-c,1e-6)),-.5,.5))*HOP/SR, p[out]
def match(e,r,tol=.05):
    i=j=n=0; e=np.sort(e); r=np.sort(r)
    while i<len(e) and j<len(r):
        d=e[i]-r[j]
        if abs(d)<=tol: n+=1;i+=1;j+=1
        elif d<0: i+=1
        else: j+=1
    return n
GR={'kick':['kick'],'snare':['snare'],'toms':['tom'],'hat':['hat'],'cym':['ride','crash'],'ride':['ride'],'crash':['crash']}
def merge(t,p,gap=.03):
    o=np.argsort(-p); k=[]
    for i in o:
        if all(abs(t[i]-t[j])>gap for j in k): k.append(i)
    k=sorted(k,key=lambda i:t[i]); return t[k],p[k]
def score(P,D,th=None,sets='MSG'):
    best={}
    for S in sets:
        W=[(p,d) for p,d in zip(P,D) if d['name'][0]==S]
        if not W: continue
        tot=np.zeros(3); s=''
        for g,cs in GR.items():
            pk=[merge(*[np.concatenate(z) for z in zip(*[peaks(p[OUT.index(c)],.08) for c in cs])]) for p,_ in W]; rs=['tom1','tom2','floor'] if g=='toms' else cs; rf=[np.array([m[0] for m in d['M'] if m[1] in rs]) for _,d in W]; rf=[merge(r,np.ones(len(r)))[0] if len(rs)>1 and len(r) else r for r in rf]; c=[]
            for h in np.arange(.1,.92,.05):
                a=np.array([0,0,0])
                for (t,v),r in zip(pk,rf): e=t[v>=h]; a+= [match(e,r),len(e),len(r)]
                c.append((2*a[0]/max(1,a[1]+a[2]),h,*a))
            if th: b=min(c,key=lambda x:abs(x[1]-th[g]))
            else: b=max(c)
            best.setdefault(g,b[1]); s+=f' {g} {b[0]:.2f}({b[2]}/{b[4]}+{b[3]-b[2]}@{b[1]:.2f})'
            if g in('kick','snare','toms','hat','cym'): tot+=b[2:]
        print(f'{S} ALL {2*tot[0]/max(1,tot[1]+tot[2]):.3f} |{s}',flush=True)
    return best
if __name__=='__main__':
    torch.set_num_threads(int(os.environ.get('T','4'))); what,f=sys.argv[1],sys.argv[2]; D=load()
    H=set() if f=='all' else folds(D,int(f)); A=[d for d in D if d['name'] not in H]; V=[d for d in D if d['name'] in H]; print(len(A),'songs to learn from,',len(V),'kept back; ',sum(d['F'].shape[2] for d in A)/6000,'min',flush=True)
    if what=='train': m=train(A,int(sys.argv[4])); torch.save(m.state_dict(),sys.argv[3])
    else: m=Ear(); m.load_state_dict(torch.load(sys.argv[3],weights_only=True)); m.eval()
    if V:
        P=[hear(m,d['F']) for d in V]; np.savez_compressed(sys.argv[3][:-3]+'-held.npz',**{d['name']:p.astype(np.float16) for d,p in zip(V,P)}); score(P,V)

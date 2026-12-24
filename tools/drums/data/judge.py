# the finished part (reader.from_ear, as in the app) against the marks, on songs kept back: judge.py v3 [sweep]
import sys,json,os,numpy as np,pickle; sys.path[:0]=['.',__import__('os').path.dirname(__import__('os').path.abspath(__file__))]; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))+'/../../../engine'); import train as e; from drumsep import reader as r
V=sys.argv[1]; P={}
for f in range(3):
    z=np.load(f'{V}-{f}-held.npz'); P.update({k:z[k].astype(np.float32) for k in z.files})
J={j['name']:j for q in('mdb','star','gmd') for j in json.load(open(f'jobs-{q}.json'))}; MK={n:e.marks(J[n]) for n in P}
KIN={'tom1':'tom','tom2':'tom','floor':'tom'}
def f1(c): return 2*c[0]/max(1,c[1]+c[2])
def sweep(S):
    best={}
    for k in('kick','snare','tom','hat','ride','crash'):
        c=[]; ths=np.arange(.2,.86,.05); pk={n:e.peaks(P[n][e.OUT.index(k)],.15) for n in P if n[0] in S}; rf={n:np.array(sorted(m[0] for m in MK[n] if KIN.get(m[1],m[1])==k)) for n in pk}
        if k=='tom': rf={n:(e.merge(v,np.ones(len(v)))[0] if len(v) else v) for n,v in rf.items()}
        for h in ths: c.append(sum(np.array([e.match(t[p>=h],rf[n]),(p>=h).sum(),len(rf[n])]) for n,(t,p) in pk.items()))
        i=int(np.argmax([f1(x) for x in c])); best[k]=round(float(ths[i]),2); print(f'   {S} {k:6} best {f1(c[i]):.3f} at {ths[i]:.2f} | '+' '.join(f'{f1(x):.3f}' for x in c))
    return best
def parts(sure,pieces=False):
    out={}
    for n in P:
        x={q:np.zeros(10,np.float32) for q in r.FROM.values()}
        if pieces: z=np.load(f'full/{n}.npz'); x={q:z[q].astype(np.float32)/32768 for q in x}
        out[n]=r.from_ear(dict(zip(e.OUT,P[n])),x,sure)
    return out
def report(A,S,show=False):
    T={}; tot=np.zeros(3); wt=np.zeros(2); op=np.zeros(2); per=[]
    for n,a in A.items():
        if n[0] not in S: continue
        s0=np.zeros(3)
        for k,cs in dict(kick=['kick'],snare=['snare'],tom=['tom1','tom2','floor'],hat=['hat'],ride=['ride'],crash=['crash'],cym=['ride','crash']).items():
            g=np.array(sorted(h['t'] for h in a if h['p'] in cs)); q=np.array(sorted(m[0] for m in MK[n] if m[1] in cs))
            if k in('tom','cym') and len(q): q=np.sort(e.merge(q,np.ones(len(q)))[0])
            c=np.array([e.match(g,q),len(g),len(q)],float); T[k]=T.get(k,0)+c
            if k not in('ride','crash'): s0+=c
        tot+=s0; per.append((f1(s0),n))
        for h in a:
            near=[m for m in MK[n] if abs(m[0]-h['t'])<.03]
            if h['p'] in KIN:
                q={m[1] for m in near if m[1] in KIN}
                if len(q)==1: wt+=[h['p'] in q,1]
            if h['p']=='hat':
                q=[m for m in near if m[1]=='hat']
                if len(q)==1: op+=[bool(h.get('o'))==bool(q[0][3]),1]
    print(f"{S} ALL {f1(tot):.3f} | "+' '.join(f'{k} {f1(c):.2f}({c[0]:.0f}/{c[2]:.0f}+{c[1]-c[0]:.0f})' for k,c in T.items())+f' | right tom {wt[0]:.0f}/{wt[1]:.0f} open {op[0]/max(1,op[1]):.2f}')
    if show: print('   '+' '.join(f'{n[2:].replace("MusicDelta_","")[:14]} {v:.2f}' for v,n in sorted(per)))
if __name__=='__main__':
    if len(sys.argv)>2:
        for S in 'MSG': sweep(S)
        print('together',sweep('MG'))
    A=parts({}); [report(A,S,S=='M') for S in 'MSG']

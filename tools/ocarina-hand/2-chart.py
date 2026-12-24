"""Chart: where every bit of the skin lies in the pictures, and what's there."""
import sys
from body import *
d=np.load(R+'h2.npz'); X=d['X'];N=d['N'];Q=d['Q'];JI=d['J'];KW=d['K'];names=d['names'].tolist();par=d['par'].tolist();pos=d['pos'];rot=d['rot'].copy();tips=d['tips'];coarse=d['coarse'];L=int(d['level'])
n4=4**L; nb=len(names); ix={n:i for i,n in enumerate(names)}
# --- nail plates: the 3x3 block of quads that's flattest, and where each corner is on it (0..3 along, 0..3 across)
nails={'1':(9036,0),'2':(8365,0),'3':(9122,0),'4':(9160,0),'5':(8920,0)}; v2f={} # nails: a quad in the middle of each
for i,f in enumerate(F):
    for v in f: v2f.setdefault(v,[]).append(i)
def nrm(f): a,b,c,e=[V[v] for v in F[f]]; n=np.cross(c-a,e-b); return n/np.linalg.norm(n)
def nbrs(i): return {b for v in F[i] for b in v2f[v]}-{i}
plate={}; nailn={}
for fi,(i0,_) in nails.items():
    best=None
    for c in {i0}|nbrs(i0):
        nb8=nbrs(c)
        if len(nb8)!=8: continue
        ang=max(np.degrees(np.arccos(np.clip(nrm(b)@nrm(c),-1,1))) for b in nb8)
        if best is None or ang<best[0]: best=(ang,c,nb8)
    print('nail',fi,'spread',round(best[0]),'deg'); plate['TIMRP'[int(fi)-1]]=(best[1],best[2])
# bones of the thumb: its back is where its nail looks (the joints alone can't tell which way it bends)
wrb=np.load(R+'h2.npz')
P=JP['joint-l-hand']; 
# rotation from MakeHuman's space to ours, by least squares over the kept coarse vertices is overkill: rebuild it as build.py did
def u(v): return v/np.linalg.norm(v)
# --- per-corner things on the fine mesh: MakeHuman's own texture address
def split(c):  # quads' corner values (n,4,k) → children in catmull's order
    e=(c+np.roll(c,-1,1))/2; m=c.mean(1)  # e[j]: between j and j+1
    out=[]
    for j in range(4): out.append(np.stack([c[:,j],e[:,j],m,e[:,j-1]],1))
    return np.stack(out,1).reshape(-1,4,c.shape[2])
uvc=np.array([[T[t] for t in FT[i]] for i in coarse]); nail=np.full((len(coarse),4,3),-9.0)
fine_of={int(b):k for k,b in enumerate(coarse)}
vn=np.zeros_like(X)
Nc=np.array([np.mean(N[Q[k*n4:(k+1)*n4]].reshape(-1,3),0) for k in range(len(coarse))]); Pc=np.array([X[Q[k*n4:(k+1)*n4]].reshape(-1,3).mean(0) for k in range(len(coarse))])
for f,(c,nb8) in plate.items():
    k=fine_of[c]; n=u(sum(Nc[fine_of[b]] for b in [c,*nb8])); nailn[f]=n
b_=lambda f,k:rot[ix[f'{f}{k}']]
for f,(c,nb8) in plate.items():
    # bone frames about the nail: -Z along the bone, +Y towards the nail side
    for k in ((1,2,3)):
        i=ix[f'{f}{k}']; z=rot[i][:,2]
        if f=='T':
            y=nailn[f]-z*(nailn[f]@z); y=u(y)
            if k<3: # the base turns with the hand a little
                pass
            rot[i]=np.stack([np.cross(y,z),y,z],1)
    i=ix[f'{f}3']; loc=lambda p:(p-pos[i])@rot[i]
    # logical address on the plate: walk from the centre quad
    fs=[c,*nb8]; ctr=loc(Pc[fine_of[c]])
    cell={}
    for b in fs:
        q=loc(Pc[fine_of[b]])-ctr; cell[b]=q
    # a grid from the shared vertices: 16 of them, sorted along then across
    vs=sorted({v for b in fs for v in F[b]}); assert len(vs)==16,(f,len(vs))
    edge={v:sum(1 for b in fs if v in F[b]) for v in vs}
    corner=[v for v in vs if edge[v]==1]
    adj={v:set() for v in vs}
    for b in fs:
        g=F[b]
        for a,e in zip(g,g[1:]+g[:1]): adj[a].add(e); adj[e].add(a)
    # positions of coarse vertices in our space ~ nearest fine corner
    vp={}
    for b in fs:
        kk=fine_of[b]
        for j,v in enumerate(F[b]): vp[v]=X[Q[kk*n4+j*(n4//4)][0]] if False else None
    def cpos(v):
        for b in fs:
            if v in F[b]: 
                j=F[b].index(v); return X[Q[fine_of[b]*n4+j*(n4//4)][0]]
    lp={v:loc(cpos(v)) for v in vs}
    # a corner nearest the tip and to the left
    tipc=sorted(corner,key=lambda v:lp[v][2])[:2]; s=min(tipc,key=lambda v:lp[v][0])
    o=max(tipc,key=lambda v:lp[v][0])
    def walk(a,b): # straight line of 4 between two corners
        import itertools
        for m1 in adj[a]:
            for m2 in adj[m1]:
                if b in adj[m2] and m2!=a and edge[m1]<=2 and edge[m2]<=2: return [a,m1,m2,b]
    row0=walk(s,o); addr={v:(0,j) for j,v in enumerate(row0)}
    prev=row0; 
    for r in range(1,4):
        nxt=[]
        for j,v in enumerate(prev):
            cand=[w for w in adj[v] if w not in addr]; assert len(cand)==1,(f,r,j,cand); nxt.append(cand[0])
        for j,v in enumerate(nxt): addr[v]=(r,j)
        prev=nxt
    for b in fs:
        nail[fine_of[b]]=[[addr[v][0],addr[v][1],1] for v in F[b]]
    ws=[np.linalg.norm(cpos(row0[0])-cpos(row0[3])),np.linalg.norm(cpos(s)-cpos(prev[0]))]; print(f,'nail across/along cm',np.round(ws,2))
for _ in range(L): uvc=split(uvc); nail=split(nail)
# --- laid flat, back up: every finger straight and spread, the thumb turned to lie on its side
R0=[rot[i] for i in range(nb)]; G={}
lay={'I':(9,),'M':(-1,),'R':(-15,),'P':(-31,),'T':(62,)}
def frame(a): z=-np.array([np.sin(np.radians(a)),0,-np.cos(np.radians(a))]); y=np.array([0,1.,0]); return np.stack([np.cross(y,z),y,z],1)
order=sorted(range(nb),key=lambda i:0 if names[i]in('arm','wrist') else int(names[i][1])+1)
for i in order:
    n=names[i]; p=par[i]
    if n in('arm','wrist') or n[1]=='0': G[i]=(np.eye(3),np.zeros(3)); continue
    f,k=n[0],int(n[1]); A=frame(lay[f][0])@rot[i].T
    pr,pt=G[ix[p]]; at=pr@pos[i]+pt; G[i]=(A,at-A@pos[i])
def skin(P,vec=False):
    out=np.zeros_like(P)
    for s in range(4):
        for i in range(nb):
            m=JI[:,s]==i
            if not m.any(): continue
            A,t=G[i]; out[m]+=KW[m,s:s+1]*(P[m]@A.T+(0 if vec else t))
    return out
Xf=skin(X); 
Nf=np.zeros_like(X); a,b,c,e=[Xf[Q[:,j]] for j in range(4)]; fn=np.cross(c-a,e-b)
for j in range(4): np.add.at(Nf,Q[:,j],fn)
Nf/=np.linalg.norm(Nf,axis=1,keepdims=True)
th=np.arccos(np.clip(np.abs(Nf[:,1]),0,1)); side=Nf[:,[0,2]]/np.maximum(np.hypot(Nf[:,0],Nf[:,2]),1e-6)[:,None]
r=np.full(len(X),0.8)
# (less round the webs, where two fingers' sides would land on each other)
al=np.full(len(X),9.0); fullw=np.zeros((len(X),nb)); [np.add.at(fullw,(np.arange(len(X)),JI[:,s]),KW[:,s]) for s in range(4)]
for f in 'IMRP':
    a_,b2=pos[ix[f+'1']],pos[ix[f+'2']]; ln_=np.linalg.norm(b2-a_); w_=fullw[:,[ix[f+str(k)] for k in(0,1,2,3)]].sum(1)
    m=w_>0.3; al[m]=np.minimum(al[m],((X[m]-a_)@((b2-a_)/ln_))/ln_)
t_=np.clip((al-.55)/.6,0,1); t2=np.clip((.02-al)/.35,0,1); r*=np.maximum(np.maximum(t_*t_*(3-2*t_),t2),.12)
flat=Xf[:,[0,2]]+(r*(th-np.sin(th)))[:,None]*side
up=(fn[:,1]>=0)
print('flat box',flat.min(0).round(1),flat.max(0).round(1),'back quads',up.sum(),'front',(~up).sum())
x2=lambda a,b:a[:,0]*b[:,1]-a[:,1]*b[:,0]
area=lambda p:0.5*np.abs(x2(p[:,2]-p[:,0],p[:,3]-p[:,1])) if p.shape[-1]==2 else 0.5*np.linalg.norm(np.cross(p[:,2]-p[:,0],p[:,3]-p[:,1]),axis=1)
st=area(flat[Q])/area(X[Q]); print('stretch pct',np.percentile(st,[1,5,25,50,75,95,99]).round(2))
np.savez(R+'chart.npz',flat=flat,up=up,uvc=uvc,nail=nail,rot=rot,Nf=Nf,Xf=Xf)
d2=dict(d); d2['rot']=rot; np.savez(R+'h2b.npz',**d2)

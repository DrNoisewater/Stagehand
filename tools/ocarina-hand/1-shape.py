"""MakeHuman's left hand (CC0) → a smooth, skinned hand in its own frame. cm; -Z along the hand, +Y out of its back."""
import sys,json,gzip,struct,numpy as np
import os
R=os.environ['HAND_WORK'].rstrip('/')+'/'; SRC=R+'mpfb2'; OUT=R+'h2.npz'; LEVEL=2
V=[];F=[];J={};g=''
for l in open(SRC+'/3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f':
        q=[int(x.split('/')[0])-1 for x in p[1:]]
        if g=='body': F.append(q)
        elif g.startswith('joint'): J.setdefault(g,set()).update(q)
V=np.array(V)
def target(name,k):
    for l in gzip.open(f'{SRC}/targets/{name}.target.gz','rt'):
        p=l.split()
        if len(p)==4 and not l.startswith('#'): V[int(p[0])]+=k*np.array([float(x) for x in p[1:]])
target('macrodetails/caucasian-male-young',1); target('macrodetails/universal-male-young-averagemuscle-averageweight',0.6); target('macrodetails/universal-male-young-maxmuscle-minweight',0.4)
JP={k:V[list(v)].mean(0)*10 for k,v in J.items()}; V=V*10
W=json.load(open(SRC+'/rigs/standard/weights.default.json'))['weights']
BONES=[('arm',None,['lowerarm02.L','lowerarm01.L']),('wrist','arm',['wrist.L'])]
for i,f in enumerate('TIMRP',1):
    for k in range(1,4): BONES.append((f'{f}{k}',('wrist' if f=='T' else f'{f}0') if k==1 else f'{f}{k-1}',[f'finger{i}-{k}.L']))
    if i>1: BONES.append((f'{f}0','wrist',[f'metacarpal{i-1}.L']))
order=['arm','wrist','T1','T2','T3']+[f'{f}{k}' for f in 'IMRP' for k in range(4)]
BONES=[next(b for b in BONES if b[0]==n) for n in order]
nb=len(BONES); w=np.zeros((len(V),nb))
for i,(n,p,src) in enumerate(BONES):
    for s in src:
        for v,k in W[s]: w[v,i]+=k
keep=[]
for f in F:
    k=w[f].sum(1)
    if k.min()>0.5: keep.append(f)
P=lambda n:JP['joint-l-'+n]
# the forearm is cut a little way up: the sleeve hides it
wr=P('hand'); el=P('elbow'); ax=(wr-el)/np.linalg.norm(wr-el)
keep=[f for f in keep if ((V[f]-wr)@ax).min()>-7.5]
bodyidx=[bi for bi,f in enumerate(F) if w[f].sum(1).min()>0.5 and ((V[f]-wr)@ax).min()>-7.5]; assert len(bodyidx)==len(keep)
ids=sorted({v for f in keep for v in f}); at={v:i for i,v in enumerate(ids)}
X=V[ids]; w=w[ids]; w/=w.sum(1,keepdims=True); Q=[[at[v] for v in f] for f in keep]
# biggest connected piece only
adj={}
for f in Q:
    for a in f: adj.setdefault(a,set()).update(f)
seen={}; 
for s in range(len(X)):
    if s in seen: continue
    st=[s]; seen[s]=s
    while st:
        a=st.pop()
        for b in adj.get(a,()):
            if b not in seen: seen[b]=s; st.append(b)
big=max(set(seen.values()),key=list(seen.values()).count); print('pieces',{r:list(seen.values()).count(r) for r in set(seen.values())})
def catmull(X,A,Q):
    n=len(X); C=np.hstack([X,A]); fp=np.array([C[f].mean(0) for f in Q])
    E={}
    for i,f in enumerate(Q):
        for a,b in zip(f,f[1:]+f[:1]): E.setdefault((min(a,b),max(a,b)),[]).append(i)
    ek={e:n+len(Q)+i for i,e in enumerate(E)}
    ep=np.array([(C[a]+C[b]+fp[fs[0]]+fp[fs[1]])/4 if len(fs)==2 else (C[a]+C[b])/2 for (a,b),fs in E.items()])
    R=np.zeros_like(C); M=np.zeros_like(C); val=np.zeros(n); Fa=np.zeros_like(C); fv=np.zeros(n)
    bd=np.zeros_like(C); bn=np.zeros(n)
    for (a,b),fs in E.items():
        m=(C[a]+C[b])/2
        for v in(a,b): M[v]+=m; val[v]+=1
        if len(fs)==1:
            for v in(a,b): bd[v]+=m; bn[v]+=1
    for i,f in enumerate(Q):
        for v in f: Fa[v]+=fp[i]; fv[v]+=1
    val=np.maximum(val,1); fv=np.maximum(fv,1)
    k=val[:,None]; R=(Fa/fv[:,None]+2*M/k+(k-3)*C)/k
    b=bn>0; R[b]=(bd[b]/bn[b][:,None]+C[b])/2
    C2=np.vstack([R,fp,ep]); Q2=[]
    for i,f in enumerate(Q):
        m=len(f)
        for j in range(m):
            a,b,c=f[j-1],f[j],f[(j+1)%m]
            Q2.append([b,ek[(min(b,c),max(b,c))],n+i,ek[(min(a,b),max(a,b))]])
    return C2[:,:3],C2[:,3:],Q2
for _ in range(LEVEL): X,w,Q=catmull(X,w,Q)
def unit(v): return v/np.linalg.norm(v)
# the frame: -Z wrist to middle knuckle, +Y out of the back
mid=P('finger-3-1'); z=-unit(mid-wr)
across=P('finger-2-1')-P('finger-5-1')
y=unit(np.cross(z,across)); 
N=np.zeros_like(X)
for f in Q:
    a,b,c,d=X[f[0]],X[f[1]],X[f[2]],X[f[3]]; nn=np.cross(c-a,d-b)
    for v in f: N[v]+=nn
N/=np.linalg.norm(N,axis=1,keepdims=True)
x=np.cross(y,z); R=np.stack([x,y,z]); # rows
X=(X-wr)@R.T; N=N@R.T
JL={k:(v-wr)@R.T for k,v in JP.items() if k.startswith('joint-l-hand') or k.startswith('joint-l-finger') or k=='joint-l-elbow'}
j=lambda n:JL['joint-l-'+n]
# each bone's frame: -Z along it, X the axis it bends about
bones=[]
def frame(p,q,xaxis):
    zz=-unit(q-p); yy=unit(np.cross(zz,xaxis)); xx=np.cross(yy,zz); return np.stack([xx,yy,zz],1)
for n,p,_ in BONES:
    if n=='arm': a,b=j('elbow'),j('hand'); m=frame(a,b,np.array([1.,0,0])); pos=b
    elif n=='wrist': m=np.eye(3); pos=j('hand')
    else:
        i='TIMRP'.index(n[0])+1; k=int(n[1]); c=[j(f'finger-{i}-{q}') for q in(1,2,3,4)]
        # the plane the finger curls in
        nrm=np.cross(c[1]-c[0],c[3]-c[1]); print(n,'curl',round(float(np.linalg.norm(nrm)/np.linalg.norm(c[1]-c[0])/np.linalg.norm(c[3]-c[1])),3),np.round(unit(nrm),2)) if k==1 else None
        axis=unit(nrm)
        if k==0: a=j('hand-3') if i<4 else j('hand-2'); b=c[0]
        else: a,b=c[k-1],c[k]
        if axis@np.array([1,0,0])>0 and n[0]!='T': axis=-axis
        m=frame(a,b,-axis if True else axis); pos=a
    bones.append((n,p,pos,m))
tips={f:j(f'finger-{i}-4') for i,f in enumerate('TIMRP',1)}
print(len(X),len(Q)); print('hand length',np.linalg.norm(tips['M']-0*tips['M']))
T4=np.argsort(-w,axis=1)[:,:4]; K=np.take_along_axis(w,T4,1); K/=K.sum(1,keepdims=True)
np.savez(OUT,coarse=np.array(bodyidx),level=LEVEL,X=X,N=N,Q=np.array(Q),J=T4,K=K,names=[b[0] for b in bones],par=[b[1] or '' for b in bones],pos=np.array([b[2] for b in bones]),rot=np.array([b[3] for b in bones]),tips=np.array([tips[f] for f in 'TIMRP']))
for b in bones: print(b[0],np.round(b[2],2),'back',np.round(b[3][:,1],2))

import sys,json,numpy as np,collections as C; sys.argv=['judge.py','v5']; sys.path[:0]=['.',__import__('os').path.dirname(__import__('os').path.abspath(__file__))]; import judge as jd, ear as e
from drumsep import reader as r
SU=dict(kick=.5,snare=.5,tom=.75,hat=.45,ride=.6,crash=.6,open=.4); A=jd.parts(SU); jd.report(A,'M'); jd.report(A,'G')
fam=lambda p: jd.KIN.get(p,p)
def pairs(H,M): # H, M: (t,kind) ; matched one drum at a time
    miss=[];ext=[]
    for k in('kick','snare','tom','hat','ride','crash'):
        a=sorted(t for t,p in H if p==k); b=sorted(t for t,p in M if p==k); i=j=0
        while i<len(a) or j<len(b):
            if j>=len(b) or (i<len(a) and a[i]<b[j]-.05): ext.append((a[i],k)); i+=1
            elif i>=len(a) or a[i]>b[j]+.05: miss.append((b[j],k)); j+=1
            else: i+=1;j+=1
    return miss,ext
def tell(H,M,name):
    miss,ext=pairs(H,M); c=C.Counter(); 
    for t,k in miss:
        q=[p for u,p in ext if abs(u-t)<.05]; c['miss '+k+(' heard as '+q[0] if q else '')]+=1
    for t,k in ext:
        if not any(abs(u-t)<.05 for u,p in miss): c['extra '+k+(' on '+'+'.join(sorted({p for u,p in M if abs(u-t)<.05})) if any(abs(u-t)<.05 for u,p in M) else ' alone')]+=1
    print(name,len(M),'|',', '.join(f'{a} {b}' for a,b in c.most_common(7)))
for n in sorted(A):
    if n[0]=='M': tell([(h['t'],fam(h['p'])) for h in A[n]],[(m[0],fam(m[1])) for m in jd.MK[n]],n[13:])

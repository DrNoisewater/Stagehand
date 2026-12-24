import numpy as np, json
import os
R=os.environ['HAND_WORK'].rstrip('/')+'/'
V=[];T=[];F=[];FT=[];J={};g=''
for l in open(R+'mpfb2/3dobjs/base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='vt': T.append([float(x) for x in p[1:3]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f':
        q=[x.split('/') for x in p[1:]]
        if g=='body': F.append([int(x[0])-1 for x in q]); FT.append([int(x[1])-1 for x in q])
        elif g.startswith('joint'): J.setdefault(g,set()).update(int(x[0])-1 for x in q)
V=np.array(V);T=np.array(T)
JP={k:V[list(v)].mean(0) for k,v in J.items()}
W=json.load(open(R+'mpfb2/rigs/standard/weights.default.json'))['weights']

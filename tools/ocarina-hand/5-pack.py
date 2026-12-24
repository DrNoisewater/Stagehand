"""→ hand.bin (one hand; the other is its mirror) for ocarina-hand.js"""
import json,sys,cv2,numpy as np
from scipy.spatial import cKDTree
import os
R=os.environ['HAND_WORK'].rstrip('/')+'/'; ART=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../src/renderer/art/ocarina/'); OUT=ART+'hand.bin'
d=np.load(R+'h2b.npz');c=np.load(R+'chart.npz');z=np.load(R+'texels.npz');rel=np.load(R+'relief.npz')
X,N,Q=d['X'],d['N'],d['Q']; UV=z['UV']; sheet=z['sheet']; up=c['up']; H,W=z['mask'].shape; names=d['names'].tolist(); rot=c['rot']; pos=d['pos']
key={}; idx=np.zeros_like(Q); src=[]; uv=[]
for i,q in enumerate(Q):
    for j,v in enumerate(q):
        k=(int(v),int(sheet[i]))
        if k not in key: key[k]=len(src); src.append(v); uv.append(UV[i,j]/[W,H])
        idx[i,j]=key[k]
src=np.array(src);uv=np.array(uv)
tri=np.concatenate([idx[:,[0,1,2]],idx[:,[0,2,3]]],1).reshape(-1,3)
full=np.zeros((len(X),len(names)));[np.add.at(full,(np.arange(len(X)),d['J'][:,s]),d['K'][:,s]) for s in range(4)]
fw=np.stack([full[:,[names.index(f+str(k)) for k in(1,2,3)]].sum(1) for f in 'TIMRP'],1)
px=np.clip((uv*[W,H]).astype(int),0,[W-1,H-1]); bend=rel['bend'][px[:,1],px[:,0]]
ex=np.stack([fw[src].argmax(1),np.clip(fw[src].max(1),0,1)*255,np.clip(bend,0,1)*255,np.zeros(len(src))],1).round().astype('u1')
sc=float(np.abs(X).max()); kk=np.floor(d['K'][src]*255+.5); kk[:,0]+=255-kk.sum(1)
parts=[('position',(X[src]/sc*32767).round().astype('<i2')),('normal',(N[src]*32767).round().astype('<i2')),('uv',(uv*65535).round().clip(0,65535).astype('<u2')),('skinIndex',d['J'][src].astype('u1')),('skinWeight',kk.astype('u1')),('extra',ex),('index',tri.astype('<u2'))]
assert len(src)<65536
b=b'';arr={}
for n,a in parts: arr[n]=[len(b),int(a.size),a.dtype.str[1:]]; b+=a.tobytes(); b+=b'\0'*(-len(b)%4)
bones=[]
for i,n in enumerate(names): bones.append([n,(str(d['par'][i]) or None),np.round(pos[i],4).tolist(),np.round(rot[i],5).T.reshape(-1).tolist()])
h=json.dumps({'scale':sc,'arrays':arr,'bones':bones,'tips':np.round(d['tips'],4).tolist()},separators=(',',':')).encode(); h+=b' '*(-len(h)%4)
open(OUT,'wb').write(len(h).to_bytes(4,'little')+h+b); print(len(src),'corners',len(tri),'triangles',len(b)//1024,'KB')

for s in('light','warm','dark'): cv2.imwrite(ART+f'skin-{s}.webp',cv2.imread(R+f'skin-{s}.png'),[cv2.IMWRITE_WEBP_QUALITY,92])
cv2.imwrite(ART+'skin-relief.jpg',cv2.imread(R+'normal.png'),[cv2.IMWRITE_JPEG_QUALITY,88,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,0x111111])

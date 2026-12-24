"""Every texel: what part of the hand it is (rest position, joint coordinates, nail)."""
import sys
from body import *
import cv2
d=np.load(R+'h2b.npz'); c=np.load(R+'chart.npz'); X=d['X'];N=d['N'];Q=d['Q'];JI=d['J'];KW=d['K'];names=d['names'].tolist();pos=d['pos'];rot=c['rot'];tips=d['tips']; ix={n:i for i,n in enumerate(names)}
flat=c['flat'];up=c['up'];uvc=c['uvc'];nail=c['nail']
nb=len(names); full=np.zeros((len(X),nb)); 
for s in range(4): np.add.at(full,(np.arange(len(X)),JI[:,s]),KW[:,s])
# concave or not, per vertex
acc=np.zeros_like(X);cnt=np.zeros(len(X))
for a in range(4):
    p,q=Q[:,a],Q[:,(a+1)%4]
    np.add.at(acc,p,X[q]);np.add.at(acc,q,X[p]);np.add.at(cnt,p,1);np.add.at(cnt,q,1)
conc=((acc/cnt[:,None]-X)*N).sum(1)
NV=np.full((len(X),2),9.0); NR=[]
for f in 'TIMRP':
    i=ix[f+'3']; l=(X-pos[i])@rot[i]; own=full[:,i]>0.35
    pv=np.unique(Q[nail[:,:,2].min(1)>0]); pv=pv[own[pv]]
    n=N@rot[i]; P=l[pv]; tipz=np.percentile(P[:,2],2)
    x0,x1=np.percentile(P[:,0],[1,99]); cx=(x0+x1)/2; w=(x1-x0)/2+0.03
    best=None
    for z in np.arange(tipz+0.62,tipz+1.6,0.02): # the groove at its root, down the middle
        m=own&(n[:,1]>0.3)&(np.abs(l[:,0]-cx)<0.2)&(np.abs(l[:,2]-z)<0.035)
        if m.sum()>1:
            k=conc[m].mean()
            if best is None or k>best[0]: best=(k,z)
    zr=best[1]-0.02; h=(zr-tipz)/2; cz=(zr+tipz)/2
    ok=own&(l[:,2]<zr+1.6)
    q=np.stack([(l[:,0]-cx)/w,(cz-l[:,2])/h],1); q[:,0]+=np.where(q[:,0]<0,-1,1)*np.maximum(0,.55-n[:,1])**1.3*2.2; m=ok; NV[m]=q[m] # across, along (+1 the free edge)
    print(f,'nail: wide %.2f long %.2f'%(2*w,2*h))
# rasterise
S=97; W1=2048; H=2048; ox,oz=8.35,21.5
def place(p,back): 
    x=(p[...,0]+ox); y=(p[...,1]+oz)
    if back: return np.stack([x*S-4,y*S],-1)
    return np.stack([W1+(x*S-4)/2,y*S/2],-1)
AT=1024+W1; attrs={}
UV=np.where(up[:,None,None],place(flat[Q],True),place(flat[Q],False))
VA=np.hstack([X,N,NV]); fw=np.stack([full[:,[ix[f+str(k)] for k in(1,2,3)]].sum(1) for f in 'TIMRP'],1)
img=np.zeros((H,AT,VA.shape[1]+2+5),'f4'); mask=np.zeros((H,AT),np.uint8)
corner=np.concatenate([VA[Q],uvc,fw[Q]],2)
# (a nail's address must not be blended with "no nail")
bad=(corner[:,:,6]==9).any(1); corner[bad,:,6:8]=9
def draw(k):
    P4=UV[k]
    for t in((0,1,2),(0,2,3)):
        p=P4[list(t)]; x0,y0=np.floor(p.min(0)-0.5).astype(int); x1,y1=np.ceil(p.max(0)+0.5).astype(int)
        x0=max(x0,0);y0=max(y0,0);x1=min(x1,AT-1);y1=min(y1,H-1)
        if x1<x0 or y1<y0: continue
        gx,gy=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        a,b,cc=p; D_=(b[1]-cc[1])*(a[0]-cc[0])+(cc[0]-b[0])*(a[1]-cc[1])
        if abs(D_)<1e-9: continue
        l0=((b[1]-cc[1])*(gx-cc[0])+(cc[0]-b[0])*(gy-cc[1]))/D_; l1=((cc[1]-a[1])*(gx-cc[0])+(a[0]-cc[0])*(gy-cc[1]))/D_; l2=1-l0-l1
        e=-0.02; m=(l0>=e)&(l1>=e)&(l2>=e)
        if not m.any(): continue
        v=corner[k][list(t)]
        yy=(gy[m]-.5).astype(int);xx=(gx[m]-.5).astype(int)
        img[yy,xx]=l0[m][:,None]*v[0]+l1[m][:,None]*v[1]+l2[m][:,None]*v[2]; mask[yy,xx]=255 if up[k] else 128
for k in range(len(Q)): draw(k)
# where two fingers' sides fall on the same spot, the one underneath gets a place of its own (lower right, half size)
mid=UV.mean(1); ix_=np.clip(mid.astype(int),0,[AT-1,H-1]); off=np.linalg.norm(img[ix_[:,1],ix_[:,0],:3]-X[Q].mean(1),axis=1)
lost=(off>0.12)&(mid[:,1]<H-6); low_=lost&~up; lost&=up
UV[low_]+=[0,1400]; [draw(k) for k in np.where(low_)[0]]
from collections import defaultdict
nbq=defaultdict(set)
for k in np.where(lost)[0]:
    for v in Q[k]: nbq[int(v)].add(int(k))
grow_=lost.copy()
sheet=up.astype(int); sheet[grow_]=2
UV[grow_]=np.stack([W1+(UV[grow_][...,0])/2,1024+UV[grow_][...,1]/2],-1)
for k in np.where(grow_)[0]: draw(k)
sheet[low_]=3
print('moved',grow_.sum()+low_.sum(),'of',len(Q))
np.savez(R+'texels.npz',img=img,mask=mask,UV=UV.astype('f4'),sheet=sheet)
print('covered',(mask>0).mean())
v=np.zeros((H,AT,3),np.uint8); v[mask>0]=(img[mask>0][:,3:6]*110+128)[:,::-1].clip(0,255); a_=np.abs(img[...,6]);b_=img[...,7]; q=a_**2.8+np.where(b_>0,np.abs(b_)**5,np.abs(b_)**2.4); v[(q<1)&(mask>0)]=(255,255,255)
cv2.imwrite(R+'tex.png',cv2.resize(v,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA))

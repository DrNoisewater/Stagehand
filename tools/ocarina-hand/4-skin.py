"""The skin: heights (cm) → normals, and colour. For every skin tone the same relief."""
import sys
from body import *
import cv2,time
from scipy.spatial import cKDTree
from scipy import ndimage as nd
t0=time.time()
d=np.load(R+'h2b.npz');pos=d['pos'];rot=np.load(R+'chart.npz')['rot'];names=d['names'].tolist();tips=d['tips'];ix={n:i for i,n in enumerate(names)}
z=np.load(R+'texels.npz');img=z['img'];mask=z['mask'];H,W=mask.shape
W1=2048
# grow the edges a few texels so nothing bleeds in from outside
m0=mask>0
def grow(a,m,it=12):
    idx=nd.distance_transform_edt(~m,return_distances=False,return_indices=True); return a[idx[0],idx[1]]
idx=nd.distance_transform_edt(~m0,return_indices=True); near=idx[0]<14; I0,I1=idx[1]
img=img[I0,I1]; mk=near
ys,xs=np.nonzero(mk); P=img[ys,xs,:3]; Nn=img[ys,xs,3:6]; Nn/=np.linalg.norm(Nn,axis=1,keepdims=True); NVv=img[ys,xs,6:8]; uv=img[ys,xs,8:10]; fw=img[ys,xs,10:15]
back=xs<W1; print('texels',len(P))
rng=np.random.default_rng(5)
def noise(p,s,seed,o=1):
    out=np.zeros(len(p));amp=1;tot=0
    for k in range(o):
        r=np.random.default_rng(seed+k); g=r.random((48,48,48)).astype('f4'); q=(p/s*(2**k)+r.random(3)*20)
        out+=amp*nd.map_coordinates(g,(q%48).T,order=1,mode='grid-wrap'); tot+=amp; amp*=.5
    return out/tot*2-1
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
ha=np.zeros(len(P)); red=np.zeros(len(P)); cre=np.zeros(len(P)); bendmask=np.zeros(len(P))
own=fw.argmax(1); ow=fw.max(1)
dors=ss(-0.05,0.55,Nn[:,1]) # (thumb: its own back)
loc={}
for fi,f in enumerate('TIMRP'):
    js=[pos[ix[f+'1']],pos[ix[f+'2']],pos[ix[f+'3']],tips[fi]]
    sel=(own==fi)&(ow>0.25); 
    for k,(sp,nm) in enumerate([(2,'PIP'),(3,'DIP')]):
        i=ix[f'{f}{sp}']; ip=ix[f'{f}{sp-1}']; A=(rot[i]+rot[ip])/2; A=np.linalg.svd(A); A=A[0]@A[2]
        l=(P[sel]-pos[i])@A; nl=Nn[sel]@A; r=np.hypot(l[:,0],l[:,1]); back_=ss(0.0,0.6,nl[:,1])
        w=noise(P[sel],.5,31+fi*7+k,2)*.07+noise(P[sel],.14,57+fi*7+k,2)*.03
        x=l[:,0]; zz=-l[:,2] # towards the tip
        thumb=f=='T'
        size={'T':1.15,'I':1,'M':1.05,'R':.97,'P':.82}[f]
        if nm=='PIP' and not thumb or (thumb and nm=='DIP'):
            zs=np.array([-.62,-.47,-.33,-.2,-.09,.03,.14,.26,.4,.55])*size+0.0; dep=np.array([.35,.55,.8,1,1,.9,1,.75,.5,.3])*.019; wid=np.array([.028,.03,.034,.036,.036,.034,.036,.032,.028,.026]); half=.66*size; red_=.55; sg=.5
        elif nm=='DIP':
            zs=np.array([-.24,-.12,-.02,.09,.2])*size; dep=np.array([.4,.8,1,.8,.4])*.0125; wid=np.array([.024,.028,.03,.028,.024]); half=.52*size; red_=.35; sg=.22
        else:
            zs=np.array([-.3,-.15,0,.16,.3])*size; dep=np.array([.4,.7,.8,.6,.4])*.008; wid=np.array([.03]*5); half=.7; red_=.45; sg=.35
        g=np.zeros(sel.sum())
        for j,(a,b,c) in enumerate(zip(zs,dep,wid)):
            bow=a*1.15*(x/half)**2*(-1 if abs(a)>.05 else .3)*-0.55 # they part round the bone's head, like an eye
            brk=.55+.45*ss(-.35,.25,noise(P[sel]*[1,1,1],.33,200+j+10*fi+k,1))
            hw=half*(.62+.38*((j*37%10)/10))
            fall=np.exp(-np.abs(x/hw)**4*1.1)
            dz=zz-(a+bow+w+.05*noise(P[sel],.3,900+j*3+fi*50+k,1))
            g-=b*fall*brk*np.exp(-(dz/c)**2)
            g+=b*.32*fall*brk*np.exp(-((np.abs(dz)-c*2.1)/(c*1.3))**2)
        ha[sel]+=g*back_; cre[sel]+=np.clip(-g/0.016,0,1)*back_
        red[sel]+=red_*np.exp(-(zz/sg)**2-(x/(.75*size))**2)*back_
        bendmask[sel]=np.maximum(bendmask[sel],np.exp(-(zz/.62)**2)*back_*(1 if nm=='PIP' or thumb else .6))
        # inside of the finger: one or two clean folds
        inn=ss(0.1,.7,-nl[:,1])
        for a,b in ([(-.05,1),(.1,.7)] if nm=='PIP' else [(0,.9)]):
            dz=zz-(a+w*.6+.05*(x/.6)**2); q=.028*b*np.exp(-(dz/.035)**2)*inn; ha[sel]-=q; cre[sel]+=q/.03
    red[sel]+=.5*ss(.9,0,np.linalg.norm(P[sel]-tips[fi],axis=1))*(1-.5*dors[sel])
# knuckles at the hand
for fi,f in enumerate('IMRP'):
    c=pos[ix[f+'1']]; l=(P-c)@rot[ix[f+'1']]; b=ss(.2,.8,(Nn@rot[ix[f+'1']])[:,1]); q=np.exp(-(l[:,2]/.75)**2-(l[:,0]/.7)**2)*b; red+=.62*q; bendmask=np.maximum(bendmask,.5*q)
    w=noise(P,.4,300+fi,2)*.09
    for j in range(7):
        a=(j-3)*.19; dz=-l[:,2]-(a+w+.05*l[:,0]); g=.0042*np.exp(-(dz/.035)**2)*q*(.5+.5*ss(-.3,.3,noise(P,.35,330+j+fi*9))); ha-=g; cre+=g/.012
print('creases',time.time()-t0)
# the fine net of lines all skin has, two sizes of it, drawn out across the hand
def net(cell,seed,warp):
    n=int(420/(cell*cell)); pick=np.random.default_rng(seed).integers(0,len(P),n); 
    st=np.array([1.0,1.0,1.32]) # cells a little longer across than along
    Q=P*st; q=Q+np.stack([noise(P,cell*3,seed+k)*warp*cell for k in range(3)],1)
    pts=Q[pick]+np.random.default_rng(seed+1).normal(0,cell*.15,(n,3))
    dd,_=cKDTree(pts).query(q,k=2,workers=-1); return (dd[:,1]-dd[:,0])/cell
palm=ss(.1,.6,-Nn[:,1])*(1-ss(.3,.7,fw[:,0]))
f1=net(.105,11,.7); f2=net(.045,12,.6)
g1=1-ss(0,.32,f1); g2=1-ss(0,.4,f2)
k1=(1-.75*palm)*(.75+.35*noise(P,1.4,71,2)); 
net_=.0019*g1*k1+.0008*g2*(1-.5*palm)
ha-=net_; print('net',time.time()-t0)
# pores and tiny bumps
ha+=.0007*noise(P,.05,81,2)+.006*noise(P,.9,83,2)
# palm lines and cushions
def curve(pts,n=200):
    pts=np.array(pts,float); t=np.linspace(0,1,len(pts)); from scipy.interpolate import CubicSpline
    return CubicSpline(t,pts)(np.linspace(0,1,n))
def along(cs,xy):
    T=cKDTree(cs); dd,i=T.query(xy,workers=-1); return dd,i/len(cs)
XZ=P[:,[0,2]]
for pts,dep,wid in [([(2.9,-8.6),(1.2,-8.2),(-.6,-6.8),(-2.0,-3.0),(-2.1,-1.2)][:0] or [(2.7,-8.9),(1.0,-7.6),(-.2,-5.4),(-.5,-3.0),(-.2,-1.4)],.034,.05),([(2.8,-9.0),(.8,-8.4),(-1.6,-7.2),(-3.4,-5.6)],.028,.045),([(-4.3,-8.4),(-2.4,-9.2),(-.4,-9.9),(1.0,-10.6)],.03,.045)]:
    dd,t=along(curve(pts),XZ+np.stack([noise(P,.4,400),noise(P,.4,401)],1)*.05); q=np.exp(-(dd/wid)**2)*palm*ss(0,.08,t)*ss(1,.9,t); ha-=dep*q; cre+=q
# veins on the back: soft ridges that branch, bluish
V_=[([(-3.0,-1.0),(-2.7,-3.4),(-3.1,-5.6),(-3.3,-7.8),(-3.05,-9.4)],.2,1),([(-2.8,-4.0),(-1.9,-5.7),(-1.2,-7.6),(-1.15,-9.6)],.17,.9),([(-.4,-.4),(.2,-2.6),(.7,-4.6),(.9,-6.6),(1.45,-8.4),(1.5,-10.0)],.19,.9),([(.75,-5.0),(-.2,-6.4),(-1.15,-7.4)],.14,.7),([(1.0,-6.8),(2.0,-6.0),(3.0,-4.6),(3.4,-3.4)],.15,.55),([(-3.2,-6.6),(-3.9,-7.6),(-4.1,-8.6)],.12,.5),([(-1.5,3.6),(-1.2,1.6),(-2.2,.2),(-3.0,-1.2)],.2,.8),([(1.4,4),(.6,1.8),(-.4,-.5)],.2,.8)]
vein=np.zeros(len(P)); wob=np.stack([noise(P,1.1,500,2),noise(P,1.1,503,2)],1)*.22
bk=ss(.35,.8,Nn[:,1])
for pts,wd,k in V_:
    dd,t=along(curve(pts),XZ+wob); vein=np.maximum(vein,k*np.exp(-(dd/(wd*1.15))**2)*ss(0,.12,t)*ss(1,.85,t))
vein*=bk*(1-ss(.2,.6,ow)); ha+=.026*vein
# nails: smooth, faintly ridged, a fold of skin round them
na,nbb=NVv[:,0],NVv[:,1]; hasn=(np.abs(na)<8.5)
e=np.where(hasn,np.abs(na)**2.8+np.where(nbb>0,np.abs(nbb)**4.5,np.abs(nbb)**2.4),9)
nk=1-ss(.86,1.0,e); fold=ss(1.0,1.12,e)*(1-ss(1.2,2.3,e))*(nbb<.9)
ha=ha*(1-nk)*(1-.6*ss(1.8,1.0,e)*(1-nk)); ha+=nk*(.0007*noise(np.stack([na*4,0*na,na*0],1),.1,600,2)+.0008*np.cos(nbb*2)); ha+=.012*fold; ha-=.02*np.exp(-((e-1.02)/.1)**2)*(nbb<.95)
cre+=.6*np.exp(-((e-1.03)/.09)**2)*(nbb<.95)
# finest hairs, on the back of the hand by the little finger and between the finger joints
hair=np.zeros((H,W1),'f4'); hr=np.random.default_rng(77)
chart=np.zeros((H,W),bool); chart[ys,xs]=True
full=np.zeros((H,W,3),'f4'); full[ys,xs]=P
ny=np.zeros((H,W),'f4'); ny[ys,xs]=Nn[:,1]; fo=np.zeros((H,W),'f4'); fo[ys,xs]=np.where(ow>.25,own,-1); nkk=np.zeros((H,W),'f4'); nkk[ys,xs]=e<2
bm=np.zeros((H,W),'f4'); bm[ys,xs]=bendmask
SS=3
hh=np.zeros((H*SS//1,1),'f4')
canvas=np.zeros((H*2,W1*2),np.uint8)
n=0
for _ in range(26000):
    x=hr.integers(60,W1-20);y=hr.integers(20,H-20)
    if not m0[y,x] or ny[y,x]<.35 or nkk[y,x]: continue
    p=full[y,x]; f=int(fo[y,x]); 
    if f<0: dens=.10+.42*ss(1.5,-4.5,p[0])*ss(-10.5,-7,p[2])+.25*ss(-2,2.5,p[2])
    elif f==0: dens=.05
    else:
        l=(p-pos[ix['TIMRP'[f]+'1']])@rot[ix['TIMRP'[f]+'1']]; L_=np.linalg.norm(pos[ix['TIMRP'[f]+'2']]-pos[ix['TIMRP'[f]+'1']]); dens=.75*np.exp(-((-l[2]/L_-.62)/.2)**2) 
    if hr.random()>dens*.42: continue
    base=np.array([-.75,-.65]) if f<0 else np.array([-.45,-.85]); a=np.arctan2(base[1],base[0])+hr.normal(0,.28); ln=hr.uniform(22,52)*(1 if f<0 else .7); cv=hr.normal(0,.5)
    pts=[]; q=np.array([x,y],float)
    for k in range(9): pts.append(q.copy()); q+=ln/8*np.array([np.cos(a+cv*k/8),np.sin(a+cv*k/8)])
    cv2.polylines(canvas,[np.round(np.array(pts)*2*8).astype(np.int32)],False,int(hr.integers(70,190)),1,cv2.LINE_AA,3); n+=1
hair=cv2.resize(canvas,(W1,H),interpolation=cv2.INTER_AREA).astype('f4')/255; print('hairs',n,time.time()-t0)
HM=np.zeros((H,W),'f4'); HM[ys,xs]=ha
HM[:,:W1]+=hair*.0018
HM=np.where(mk,HM,0)
# normals: the picture's own scale is 100 texels a cm on the back, 50 inside the hand
def slope(A,s): return cv2.Sobel(A,cv2.CV_32F,1,0,ksize=3,scale=s/8),cv2.Sobel(A,cv2.CV_32F,0,1,ksize=3,scale=s/8)
gx,gy=slope(HM,97.); gx[:,W1:]*=.5; gy[:,W1:]*=.5
inner=cv2.erode(mk.astype(np.uint8),np.ones((5,5)))>0; gx*=inner;gy*=inner
K=1.0
nx,ny_=-gx*K,gy*K; nz=np.ones_like(nx); ln=np.sqrt(nx**2+ny_**2+1); nrmM=np.stack([nx/ln,ny_/ln,nz/ln],-1)
B=lambda a,s:cv2.GaussianBlur(a,(0,0),s)
wM=B(mk.astype('f4'),3)+1e-4; cav=(HM-B(HM,3)/wM); cavb=(HM-B(HM,9)/(B(mk.astype('f4'),9)+1e-4))
def M(v): a=np.zeros((H,W),'f4'); a[ys,xs]=v; return a
rough=.47+.06*M(noise(P,.7,90,2))-6*cav+.10*np.clip(M(cre),0,1); rough+=-.04*np.clip(M(red),0,1); rough=np.where(M(nk)>0,rough*(1-M(nk))+.24*M(nk),rough); rough=np.clip(rough,.18,.85)
NM=np.dstack([nrmM[...,0]*.5+.5,nrmM[...,1]*.5+.5,rough])
NM[~mk]=(.5,.5,.5)
np.savez(R+'relief.npz',HM=HM,bend=bm)
cv2.imwrite(R+'normal.png',(NM[...,::-1]*255+.5).clip(0,255).astype(np.uint8))
print('normals',time.time()-t0)
D=R+'skins/'
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055)
SK=[('light','young_lightskinned_male_diffuse',1.0,(.50,.27,.205)),('warm','middleage_lightskinned_male_diffuse',1,None),('dark','young_darkskinned_male_diffuse',1.0,None)]
only=sys.argv[1:] or [s[0] for s in SK]
for sid,fn,gain,_ in SK:
    if sid not in only: continue
    T_=lin(cv2.imread(D+fn+'.png')[...,::-1].astype('f4')/255).astype('f4')
    T_=cv2.GaussianBlur(T_,(0,0),.6)
    c=np.stack([nd.map_coordinates(T_[...,k],[(1-uv[:,1])*2048-.5,uv[:,0]*2048-.5],order=3,mode='nearest') for k in range(3)],1).clip(.002,1)
    C=np.zeros((H,W,3),'f4'); C[ys,xs]=c
    # the photo's own nails and its painted light go: only its colours stay
    nn=(M(((np.abs(na)<1.9)&(nbb>-1.25)&(nbb<4.5)).astype('f4'))>0.02)&mk; far=nd.distance_transform_edt(nn|~mk,return_distances=False,return_indices=True); C=C[far[0],far[1]]; Cb=np.dstack([B(C[...,k_],14) for k_ in range(3)]); wn=B(nn.astype('f4'),5)[...,None]; C=C*(1-wn)+Cb*wn
    lum=C.mean(-1); wL=B(mk.astype('f4'),110)+1e-3; low=B(lum*mk,110)/wL; med=np.median(low[mk]); C*=(np.clip(med/np.maximum(low,1e-3),.6,1.7)**.7)[...,None]
    c=C[ys,xs]; base=np.median(c,0); print(sid,'colour',np.round(srgb(base),3))
    dk=np.clip(1-base.mean()/.3,0,1)
    mott=noise(P,1.6,700,3); mot2=noise(P,.35,705,3); 
    r=np.clip(red,0,1.3)
    c=c*(1+.15*mott[:,None]*np.array([.45,1,1.1])+.11*mot2[:,None]*np.array([.35,1,1.1]))
    c=c*(1-r[:,None]*np.array([.03,.38,.33])*(1-.5*dk)) # blood close under the skin
    yel=ss(.1,.6,ow)*dors*(1-np.clip(r,0,1)); c=c*(1+yel[:,None]*np.array([.03,.03,-.06]))
    c=c*(1-vein[:,None]*np.array([.21,.085,.05])*(1-.55*dk))
    cc=np.clip(cre,0,1.2); c=c*(1-cc[:,None]*np.array([.15,.24,.25])*(1-.2*dk))
    c=c*(1-(g1*k1)[:,None]*np.array([.03,.05,.055])-(g2[:,None])*np.array([.018,.03,.034]))
    cv=cav[ys,xs]; c=c*(1+np.clip(cv*16,-.16,.12)[:,None])
    # freckles
    fr=np.random.default_rng(9); pk=fr.integers(0,len(P),260); keep=(Nn[pk,1]>.3)&(e[pk]>3); pk=pk[keep]; dd,i=cKDTree(P[pk]).query(P,workers=-1); sz=fr.uniform(.018,.06,len(pk))[i]; st=fr.uniform(.12,.5,len(pk))[i]; q=(1-ss(.6,1.15,dd/sz+.15*noise(P,.03,740)))*st; c=c*(1-q[:,None]*np.array([.42,.6,.72]))
    # nails: pink bed, pale moon, the free edge
    bed=np.array([.60,.285,.235]) if sid!='dark' else np.array([.42,.235,.185]); 
    bedc=bed*(1+.05*noise(np.stack([na*5,0*na,0*na],1),.1,601,2)[:,None])*(1-.16*(np.abs(na)**3)[:,None])*(1+.10*ss(-.2,.5,nbb)[:,None])
    moon=1-ss(.0,.16,nbb+.93-.26*(1-np.clip(na/.62,-1,1)**2)**.5+.0*na); moon=np.where(nbb<-.2,moon,0)*(own!=4)*(1 if sid!='dark' else .6)
    bedc=bedc*(1-.24*moon[:,None])+np.array([.74,.52,.45])*(.24*moon[:,None])
    edge=ss(.83,.90,nbb-.10*na**2+.02*noise(P,.1,610)); bedc=bedc*(1-.62*edge[:,None])+np.array([.74,.60,.48])*(.62*edge[:,None])
    line=np.exp(-((nbb-.10*na**2-.83)/.035)**2); bedc*=1-.12*line[:,None]
    c=c*(1-nk[:,None])+bedc*nk[:,None]
    c=c*(1-fold[:,None]*np.array([.04,.18,.16]))
    O=np.zeros((H,W,3),'f4'); O[:]=base*.9; O[ys,xs]=c
    hc=np.array([.09,.05,.03]); a=(hair*.55)[...,None]; O[:,:W1]=O[:,:W1]*(1-a)+hc*a
    cv2.imwrite(R+f'skin-{sid}.png',(srgb(O)[...,::-1]*255+.5).clip(0,255).astype(np.uint8)); print(sid,time.time()-t0)

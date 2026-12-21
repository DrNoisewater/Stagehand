"""The knobs that turn on the pedal pictures (4.59).

Before, a round piece of the photo was cut out and turned: the light and shadow turned with it, an
off-centre circle wobbled, and slivers of the pedal's paint showed. Now the knob in the photo stays
put, light and all, and only its pointer turns. Each pedal has one small picture,
art/gear/knobs/<key>.webp, with a column per knob:
  top row     a patch that paints the pointer away (the knob's own face, filled in round the circle)
  bottom row  the pointer alone, cut out, turning round the middle of the cell
Knobs whose whole shape points (a bar, a lever, a key) have that shape cut out instead ('object'),
and round ones with a bar or a picture on top turn as a disc ('disc').

tools/gear/pointers.json holds every knob: x, y the middle it turns round (photo pixels), r the
face's radius (pixels), a the angle the photo's pointer shows (0 = up, clockwise), lo and hi where the
pointer starts and ends and T its width (all in r). Extras: noclip (don't cut it at the rim), box (cut
it by shape, for a pointer that hardly stands out), k, w, grow, src (use another knob's pointer),
mode 'disc' or 'object' (poly, circ, rect + grab: the shape to cut out).

  python3 tools/gear/knob_sprites.py build [key ...]          pictures + tools/gear/audit.json; then run build_photos.py
  python3 tools/gear/knob_sprites.py sheets <out> [key ...]   each knob: photo | -135 | -45 | 90, to look over
  python3 tools/gear/knob_sprites.py find <key> <knob> <x%> <y%> <r%> [angle]   measure a new knob from a rough spot

Needs numpy, opencv, Pillow (AVIF).
"""
import json, math, os, sys
from multiprocessing import Pool
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from knob_audit import ROOT, photo, px

POINTERS = ROOT + '/tools/gear/pointers.json'
AUDIT = ROOT + '/tools/gear/audit.json'
OUT = ROOT + '/src/renderer/art/gear/knobs'
W0 = 64.0  # knobs are measured at this radius

# ---------------------------------------------------------------- measuring a knob from a rough spot
def patch(key,v,span=1.75):
    im=photo(key).astype(np.float32); cx,cy,r=px(key,v); s=W0/r
    n=int(2*span*W0)|1; yy,xx=np.mgrid[0:n,0:n].astype(np.float32); c=n//2
    src=im if s>=0.7 else cv2.GaussianBlur(im,(0,0),0.45/s)
    X=cx+(xx-c)/s-.5; Y=cy+(yy-c)/s-.5
    return cv2.remap(src,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE),c,s
def detect(key,v,a0=None,wedge=22):
    P,c,s=patch(key,v); a0=v[3] if a0 is None else a0
    lab=cv2.cvtColor(np.clip(P,0,255).astype(np.uint8),cv2.COLOR_RGB2LAB)
    med=np.stack([cv2.medianBlur(lab[:,:,i],31) for i in range(3)],-1).astype(np.float32); lab=lab.astype(np.float32)
    dL=lab[...,0]-med[...,0]; D=np.sqrt((dL)**2+((lab-med)[...,1:]**2).sum(-1))
    n=P.shape[0]; yy,xx=np.mgrid[0:n,0:n]; dx=xx-c; dy=yy-c
    t=math.radians(a0); ux,uy=math.sin(t),-math.cos(t)
    al=dx*ux+dy*uy; la=-dx*uy+dy*ux
    zone=(al>0.05*W0)&(al<1.2*W0)&(np.abs(la)<0.12*W0+al*math.tan(math.radians(wedge))*0.8)
    best=None
    for sign in (1,-1):
        S=np.where(dL*sign>0,D,0)*zone
        if S.max()<12: continue
        hi=np.percentile(S[zone],99.0)
        for f in (0.5,0.35):
            m=(S>max(10,hi*f)).astype(np.uint8)
            k,lb,st,ce=cv2.connectedComponentsWithStats(m,connectivity=8)
            for i in range(1,k):
                if st[i][4]<40: continue
                M=lb==i; w=S[M]; x=dx[M].astype(float); y=dy[M].astype(float)
                mx,my=np.average(x,weights=w),np.average(y,weights=w)
                C=np.cov(np.stack([x,y]),aweights=w); e,V=np.linalg.eigh(C)
                L=math.sqrt(max(e[1],1e-6)*12); T=math.sqrt(max(e[0],1e-6)*12)
                d=V[:,1]; 
                if d[0]*ux+d[1]*uy<0: d=-d
                ang=math.degrees(math.atan2(d[0],-d[1])); da=(ang-a0+180)%360-180
                if abs(da)>30: continue
                off=abs(-mx*uy+my*ux)
                if L<14 or L/T<1.6: continue
                score=w.mean()*min(L,50)*min(L/T,6)*math.exp(-abs(da)/20)*math.exp(-off/14)
                if best is None or score>best['score']:
                    pr=x*d[0]+y*d[1]
                    best=dict(score=score,mx=mx,my=my,ang=ang,L=L,T=T,sign=sign,d=(float(d[0]),float(d[1])),lo=float(np.percentile(pr,1)),hi=float(np.percentile(pr,99)),con=float(w.mean()))
    return best,P,c,s
def fit(P,c,b):
    """pivot on the pointer's axis + face radius (working px)"""
    g=cv2.GaussianBlur(cv2.cvtColor(np.clip(P,0,255).astype(np.uint8),cv2.COLOR_RGB2GRAY).astype(np.float32),(0,0),1.2)
    gx=cv2.Sobel(g,cv2.CV_32F,1,0); gy=cv2.Sobel(g,cv2.CV_32F,0,1); n=P.shape[0]
    d=b['d']; perp=(-d[1],d[0]); la=b['mx']*perp[0]+b['my']*perp[1]
    na=72; th=np.linspace(0,2*np.pi,na,endpoint=False)
    ta=math.atan2(d[1],d[0]); keep=np.abs((th-ta+np.pi)%(2*np.pi)-np.pi)>math.radians(16); ct,st=np.cos(th[keep]),np.sin(th[keep])
    out=[]
    for t in np.arange(-24,25,1.0):
        x=perp[0]*la+d[0]*t; y=perp[1]*la+d[1]*t
        for r in np.arange(36,76,1.0):
            if b['hi']-t>r*1.06 or b['hi']-t<r*0.55: continue
            if b['lo']-t<-0.15*r: continue
            X=np.clip(np.rint(c+x+r*ct).astype(int),0,n-1);Y=np.clip(np.rint(c+y+r*st).astype(int),0,n-1)
            q=np.abs(gx[Y,X]*ct+gy[Y,X]*st)
            sc=np.percentile(q,35)+0.4*np.percentile(q,15)
            sc*=1-0.25*abs(t)/W0
            out.append((sc,x,y,r,t))
    out.sort(key=lambda o:-o[0]); return out

def tidy(P,c,b):
    """robust axis, true ends and width of the line, in working px"""
    L=cv2.cvtColor(np.clip(P,0,255).astype(np.uint8),cv2.COLOR_RGB2LAB).astype(np.float32)
    sg=b['sign']; d=np.array(b['d']); m=np.array([b['mx'],b['my']]); hw=max(2.0,min(b['T'],16)/2)
    def samp(al,la):  # al,la arrays -> lab
        X=c+m[0]+al*d[0]-la*d[1]; Y=c+m[1]+al*d[1]+la*d[0]
        return cv2.remap(L,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    m0=m@d; lo,hi=b['lo']-m0,b['hi']-m0
    for it in range(3):
        al=np.arange(lo+1,hi-1,1.0)
        la=np.arange(-hw*2.2-3,hw*2.2+3.01,0.5); S=samp(*np.meshgrid(al,la,indexing='ij'))[...,0]*sg
        S=S-np.percentile(S,25,axis=1,keepdims=True); S=np.maximum(S-0.35*S.max(1,keepdims=True),0); w=S.sum(1)+1e-6; ce=(S*la).sum(1)/w
        ok=w>0.3*np.median(w)
        for _ in range(5):
            if ok.sum()<6: break
            q=np.polyfit(al[ok],ce[ok],1); e=np.abs(ce-np.polyval(q,al)); ok=(e<max(0.8,1.5*np.median(e[ok])))&(w>0.3*np.median(w))
        if ok.sum()>=6:
            sl=max(-.3,min(.3,q[0])); n=np.array([-d[1],d[0]]); m=m+n*q[1]; d2=d+n*sl; d2/=np.linalg.norm(d2); d=d2
    # width at half height
    S=samp(*np.meshgrid(np.arange(lo+3,hi-3,1.0),np.arange(-16,16.01,0.5),indexing='ij'))[...,0]*sg; pr=np.median(S,0); la=np.arange(-16,16.01,0.5)
    i0=len(la)//2; pk=pr[i0-2:i0+3].max(); bg=np.percentile(pr,30); half=bg+(pk-bg)*.45
    a=i0
    while a>0 and pr[a]>half: a-=1
    z=i0
    while z<len(la)-1 and pr[z]>half: z+=1
    T=max(3.0,min(18.0,(la[z]-la[a]))); hw=T/2
    # true ends: middle against its flanks, colour and all
    al=np.arange(lo-40,hi+30,1.0); mid=np.mean([samp(al,np.full_like(al,o)) for o in (-hw*.4,0,hw*.4)],0).reshape(-1,3); fl=np.mean([samp(al,np.full_like(al,o)) for o in (-hw-4,-hw-6,hw+4,hw+6)],0).reshape(-1,3)
    D=(mid[:,0]-fl[:,0])*sg
    core=np.median(D[(al>lo+2)&(al<hi-2)]); on=D>0.28*core
    i=int(np.argmin(np.abs(al-(lo+hi)/2))); a=i; g=0
    while a>0 and g<4: a-=1; g=0 if on[a] else g+1
    a+=g; z=i; g=0
    while z<len(al)-1 and g<3: z+=1; g=0 if on[z] else g+1
    z-=g
    nlo,nhi=al[a],al[z]; nhi=min(nhi,hi+9)
    b=dict(b); b.update(mx=float(m[0]),my=float(m[1]),d=(float(d[0]),float(d[1])),ang=math.degrees(math.atan2(d[0],-d[1])),T=float(T),lo=float(nlo+m@d),hi=float(nhi+m@d)); return b

def find(key, v, a0=None):
    """v = [x %, y %, r % of the width, rough angle] -> an entry for pointers.json, or None"""
    b, P, c, s = detect(key, v, a0)
    if b is None: return None
    b = tidy(P, c, b); o = fit(P, c, b)
    if not o: return None
    _, x, y, r, t = o[0]; cx, cy, _ = px(key, v)
    return dict(x=cx + x / s, y=cy + y / s, r=float(r / s), a=b['ang'], lo=(b['lo'] - t) / r, hi=(b['hi'] - t) / r, T=b['T'] / r, sign=b['sign'])

# ---------------------------------------------------------------- cutting it out
def line(key,p,grow=4.0,k=1.0):
    """p: x,y (native px pivot), r, a, lo, hi (in r), T (in r). Returns eraser RGBA, pointer RGBA, R, (X0,Y0)"""
    im=photo(key).astype(np.float32); H,W=im.shape[:2]
    r=p['r']; X0,Y0=int(round(p['x'])),int(round(p['y'])); u=r/64.0
    pad=max(2.0,p.get('grow',grow)*u); hi=p['hi']*r+pad+2; R=int(math.ceil(hi+pad+4)); 
    big=cv2.copyMakeBorder(im,R,R,R,R,cv2.BORDER_REPLICATE)
    P=big[Y0:Y0+2*R,X0:X0+2*R].copy()  # pivot at pixel corner R,R
    yy,xx=np.mgrid[0:2*R,0:2*R].astype(np.float32); dx=xx+.5-R; dy=yy+.5-R
    t=math.radians(p['a']); ux,uy=math.sin(t),-math.cos(t); al=dx*ux+dy*uy; la=-dx*uy+dy*ux
    lo=p['lo']*r; hw=p['T']*r*0.5; h2=p['hi']*r
    # signed distance to the pointer's box
    qx=np.maximum(lo-al,al-h2); qy=np.abs(la)-hw*p.get('w',1.0); d=np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)
    M=np.clip((pad*1.0-d)/max(1.2,pad*0.45)+0.0,0,1)          # feathered eraser
    hard=(d<pad*1.25).astype(np.uint8)
    # fill, along the circle
    na=1440; nr=2*R; th=np.arange(na)*2*np.pi/na; rr=(np.arange(nr)+.5)*R*1.42/nr
    mx=(R+np.outer(rr,np.sin(th))-.5).astype(np.float32); my=(R-np.outer(rr,np.cos(th))-.5).astype(np.float32)
    Q=cv2.remap(P,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); q=cv2.remap(hard,mx,my,cv2.INTER_NEAREST)>0
    sh=int(round(p['a']/360*na)); roll=na//2-sh
    Q=np.roll(Q,roll,1); q=np.roll(q,roll,1); F=Q.copy(); bad=np.zeros(nr,bool)
    for i in range(nr):
        j=np.flatnonzero(q[i])
        if not len(j): continue
        a,b=j[0],j[-1]+1; w=b-a
        if w>na*0.42: bad[i]=True; continue
        n=max(4,int(na*(2.2/(2*np.pi*max(rr[i],1))))); A=Q[i,max(0,a-n):a].mean(0); B=Q[i,b:b+n].mean(0)
        s=(np.arange(w)+.5)/w; base=A[None]*(1-s[:,None])+B[None]*s[:,None]
        # texture borrowed from beside the line
        src=Q[i,b+n:b+n+w] if b+n+w<na else Q[i,b-w:b]; 
        if len(src)==w:
            kk=max(3,w//2*2+1); sm=cv2.blur(src[None].astype(np.float32),(kk,1),borderType=cv2.BORDER_REFLECT)[0]; hf=np.clip(src-sm,-10,10); base=base+hf*0.8
        F[i,a:b]=base
    F=np.roll(F,-roll,1)
    ang=(np.arctan2(dx,-dy)%(2*np.pi))/(2*np.pi)*na; rad=np.hypot(dx,dy)/(R*1.42)*nr-.5
    Fw=np.concatenate([F,F[:,:2]],1); C=cv2.remap(Fw,ang.astype(np.float32),rad.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    if bad.any():
        rb=rr[bad].max()+1; tel=cv2.inpaint(np.clip(P,0,255).astype(np.uint8),hard,max(3,int(4*u)),cv2.INPAINT_TELEA).astype(np.float32)
        z=np.clip((rb-np.hypot(dx,dy))/2+.5,0,1)[...,None]; C=C*(1-z)+tel*z
    C=np.where(hard[...,None]>0,C,P)
    er=np.dstack([np.clip(C,0,255),M*255]).astype(np.uint8)
    # pointer matte
    D=P-C; core=(np.maximum(qx,qy)<-0.15*hw)&(hard>0)
    if core.sum()<6: core=(d<=0)
    mag=np.sqrt((D**2).sum(-1)); th_=np.percentile(mag[core],50); sel=core&(mag>=th_*0.9)
    f=np.median(P[sel],0); fd=np.median(D[sel],0)
    # brightness can vary along the line: compare with the core on the same row
    nb=8; idx=np.clip(((al-lo)/max(h2-lo,1)*nb).astype(int),0,nb-1); FD=np.zeros((nb,3)); FC=np.zeros((nb,3))
    for i in range(nb):
        s2=core&(idx==i)
        if s2.sum()>=3:
            mm=mag[s2]; g=mm>=np.percentile(mm,40); FD[i]=np.median(D[s2][g],0); FC[i]=np.median(P[s2][g],0)
            if np.linalg.norm(FD[i])<0.45*np.linalg.norm(fd): FD[i]=fd; FC[i]=f
        else: FD[i]=fd; FC[i]=f
    e=FD[idx]; a=(D*e).sum(-1)/np.maximum((e**2).sum(-1),1); a=np.clip(a*1.08-0.04,0,1)*np.clip((pad*1.0-d)/1.5,0,1)
    if p.get('box'): a=np.clip(.6-d,0,1)
    col=np.where(a[...,None]>0.9,P,np.clip(FC[idx]*0.7+0.3*np.clip((P-(1-a[...,None])*C)/np.maximum(a[...,None],.05),0,255),0,255))
    pt=np.dstack([col,a*255]).astype(np.float32)
    kk=p.get('k',k)
    if kk!=1:
        Mx=np.float32([[kk,0,(1-kk)*(R-.5)],[0,kk,(1-kk)*(R-.5)]]); pm=pt.copy(); pm[...,:3]*=pm[...,3:]/255; pm=cv2.warpAffine(pm,Mx,(2*R,2*R),flags=cv2.INTER_AREA); al_=np.maximum(pm[...,3:],1e-3); pm[...,:3]=pm[...,:3]/al_*255; pt=pm
    return er,np.clip(pt,0,255).astype(np.uint8),R,(X0,Y0)

def blur_edge(m,s): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
def cellof(key,p,R):
    im=photo(key).astype(np.float32); X0,Y0=int(round(p['x'])),int(round(p['y'])); big=cv2.copyMakeBorder(im,R,R,R,R,cv2.BORDER_REPLICATE)
    return big[Y0:Y0+2*R,X0:X0+2*R].copy(),X0,Y0
def cut(key,p,T=None):
    """(patch RGBA, pointer RGBA, half the cell in px, the middle on the photo in px); T: the pedal's other knobs"""
    mode=p.get('mode'); r=p['r']; u=r/64.
    if mode=='disc':
        R=int(math.ceil(r+4)); P,X0,Y0=cellof(key,p,R); yy,xx=np.mgrid[0:2*R,0:2*R]+.5; d=np.hypot(xx-R,yy-R)
        a=np.clip((r-d)/max(1.2,1.6*u)+.5,0,1)*255; e=np.dstack([P,np.zeros_like(a)]).astype(np.uint8); return e,np.dstack([P,a]).astype(np.uint8),R,(X0,Y0)
    if mode=='object':
        pts=[]
        if 'poly' in p: pts+=[tuple(q) for q in p['poly']]
        if 'circ' in p: pts+=[(c[0]+s*c[2],c[1]+t*c[2]) for c in p['circ'] for s in(-1,1) for t in(-1,1)]
        if 'rect' in p: x0,y0,x1,y1=p['rect']; pts+=[(x0,y0),(x1,y1),(x0,y1),(x1,y0)]
        R=int(math.ceil(max(math.hypot(q[0]-p['x'],q[1]-p['y']) if 'rect' not in p else max(abs(q[0]-p['x']),abs(q[1]-p['y'])) for q in pts)+10*u)); P,X0,Y0=cellof(key,p,R); L=lambda q:(q[0]-X0+R,q[1]-Y0+R); n=2*R
        S=4; m=np.zeros((n*S,n*S),np.uint8)
        if 'poly' in p: cv2.fillPoly(m,[np.int32([[a*S for a in L(q)] for q in p['poly']])],255,cv2.LINE_AA)
        for c in p.get('circ',[]): cv2.circle(m,tuple(int(a*S) for a in L(c[:2])),int(c[2]*S),255,-1,cv2.LINE_AA)
        M=cv2.resize(m,(n,n),interpolation=cv2.INTER_AREA).astype(np.float32)/255
        if p.get('grab'):
            a,b=L(p['rect'][:2]),L(p['rect'][2:]); g=np.full((n,n),cv2.GC_BGD,np.uint8); x0,y0,x1,y1=[int(max(0,min(n,v))) for v in (*a,*b)]; g[y0:y1,x0:x1]=cv2.GC_PR_FGD
            if key!='Pedal_BluePrince': cv2.circle(g,(R,R),int(r*.9),cv2.GC_FGD,-1)
            else:
                yy,xx=np.mgrid[0:n,0:n]; I=P; gold=(I[...,0]>120)&(I[...,0]-I[...,2]>35); g[y0:y1,x0:x1]=np.where(gold[y0:y1,x0:x1],cv2.GC_PR_FGD,cv2.GC_PR_BGD)
                hw=int(7*u); g[int(R-10*u):int(y1-6*u),R-hw//2:R+hw//2]=cv2.GC_FGD
            bg=np.zeros((1,65));fg=np.zeros((1,65)); cv2.grabCut(np.clip(P,0,255).astype(np.uint8)[...,::-1].copy(),g,None,bg,fg,6,cv2.GC_INIT_WITH_MASK)
            q=((g==1)|(g==3)).astype(np.uint8); k=max(3,int(2.2*u)|1); q=cv2.morphologyEx(q,cv2.MORPH_OPEN,np.ones((k,k),np.uint8))
            if key!='Pedal_BluePrince': q=cv2.morphologyEx(q,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(4*k+1,4*k+1)))
            nn,lb,st,_=cv2.connectedComponentsWithStats(q); q=(lb==1+int(np.argmax(st[1:,4]))).astype(np.float32)
            M=np.clip((blur_edge(q,max(.8,.9*u))-.35)/.5,0,1)
        hard=(cv2.dilate((M>.05).astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(int(p.get('grow',5)*u)|1,)*2))>0).astype(np.uint8)
        fill=cv2.inpaint(np.clip(P,0,255).astype(np.uint8),hard,max(3,int(5*u)),cv2.INPAINT_TELEA).astype(np.float32)
        if p.get('from') or key=='Pedal_Parasite':
            # round plate under it: borrow the same ring from the other side
            rot=[cv2.warpAffine(P,cv2.getRotationMatrix2D((R-.5+p.get('ox',0),R-.5+p.get('oy',0)),t,1),(n,n),borderMode=cv2.BORDER_REPLICATE) for t in p.get('from',(60,-60,120))]; hm=[cv2.warpAffine(hard*255,cv2.getRotationMatrix2D((R-.5+p.get('ox',0),R-.5+p.get('oy',0)),t,1),(n,n),borderValue=255)>8 for t in p.get('from',(60,-60,120))]
            acc=np.zeros_like(P); w=np.zeros((n,n,1),np.float32)
            for a,b in zip(rot,hm): z=(~b)[...,None].astype(np.float32); acc+=a*z; w+=z
            yy,xx=np.mgrid[0:n,0:n]+.5; inn=(np.hypot(xx-R-p.get('ox',0),yy-R-p.get('oy',0))<p.get('plate',r))[...,None]
            fill=np.where((w>0)&inn,acc/np.maximum(w,1),fill)
        sm=blur_edge(hard,1.0*max(1,u))
        er=np.dstack([np.where(hard[...,None]>0,fill,P),np.clip(sm*1.3,0,1)*255]); return np.clip(er,0,255).astype(np.uint8),np.clip(np.dstack([P,M*255]),0,255).astype(np.uint8),R,(X0,Y0)
    q=dict(p); 
    if not p.get('noclip'):
        c=clip_at(key,p)
        q['clip']=c
    er,pt,R,o=line(key,q)
    yy,xx=np.mgrid[0:2*R,0:2*R]+.5; t=math.radians(p['a']); al=(xx-R)*math.sin(t)-(yy-R)*math.cos(t)
    if q.get('clip'): pt=pt.copy(); pt[...,3]=(pt[...,3]*np.clip((q['clip']*r-al)/max(1.,1.2*u)+.5,0,1)).astype(np.uint8)
    if p.get('clone'):
        P,_,_=cellof(key,p,R); n=2*R; d=math.degrees(math.asin(min(1,(p['T']/2+.12)/max(.3,(p['lo']+p['hi'])/2))))*2+4
        A=[cv2.warpAffine(P,cv2.getRotationMatrix2D((R-.5,R-.5),s*d,1),(n,n),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE) for s in(1,-1)]
        la=(xx-R)*math.cos(t)+(yy-R)*math.sin(t); w=np.clip(.5+la/(p['T']*r*.35),0,1)[...,None]; f=A[0]*(1-w)+A[1]*w if p['clone']==2 else A[0]
        er=er.copy(); er[...,:3]=np.clip(f,0,255)
    if p.get('src') and T is not None:
        s=T[p['src']]; e2,p2,R2,_=cut(key,s); k=r/s['r']; n=2*R; M=cv2.getRotationMatrix2D((R2-.5,R2-.5),s['a']-p['a'],k); M[0,2]+=R-R2; M[1,2]+=R-R2
        pm=p2.astype(np.float32); pm[...,:3]*=pm[...,3:]/255; pm=cv2.warpAffine(pm,M,(n,n),flags=cv2.INTER_LINEAR); pm[...,:3]=pm[...,:3]/np.maximum(pm[...,3:],1e-3)*255; pt=np.clip(pm,0,255).astype(np.uint8)
    return er,pt,R,o
def clip_at(key,p):
    """where a line drops over the rim and shows as a separate dash, stop it at the rim"""
    im=photo(key).astype(np.float32); r=p['r']; t=math.radians(p['a']); ux,uy=math.sin(t),-math.cos(t); al=np.arange(max(p['lo'],0)*r+1,p['hi']*r+1,.5); hw=p['T']*r/2
    def s(o): return cv2.remap(im,(p['x']+al*ux-o*uy-.5).astype(np.float32),(p['y']+al*uy+o*ux-.5).astype(np.float32),cv2.INTER_LINEAR).reshape(-1,3).mean(1)
    mid=np.mean([s(-hw*.4),s(0),s(hw*.4)],0); fl=np.minimum(s(-hw-3*r/64),s(hw+3*r/64)) if p.get('sign',1)>0 else np.maximum(s(-hw-3*r/64),s(hw+3*r/64)); D=np.abs(mid-fl); core=np.median(D[:max(4,int(len(D)*.7))])
    i=np.flatnonzero((al>.6*p['hi']*r)&(D<.55*core))
    return float(al[i[0]]/r) if len(i) else None

def comp(key,p,tgt,span=1.45,size=130,cell=None):
    er,pt,R,(X0,Y0)=cell or cut(key,p); r=p['r']; S=int(math.ceil(max(R,r*span))); im=photo(key).astype(np.float32)
    big=cv2.copyMakeBorder(im,S,S,S,S,cv2.BORDER_CONSTANT,value=(60,60,60)); B=big[Y0:Y0+2*S,X0:X0+2*S].copy()
    if tgt is not None:
        o=S-R; a=er[...,3:]/255.; sub=B[o:o+2*R,o:o+2*R]; sub[:]=sub*(1-a)+er[...,:3]*a
        if tgt!='body':
            pm=pt.astype(np.float32); pm[...,:3]*=pm[...,3:]/255; Mx=cv2.getRotationMatrix2D((R-.5,R-.5),-(tgt-p['a']),1); pm=cv2.warpAffine(pm,Mx,(2*R,2*R),flags=cv2.INTER_LINEAR)
            sub[:]=sub*(1-pm[...,3:]/255)+pm[...,:3]
    c=int(S-r*span); 
    if c>0: B=B[c:-c,c:-c]
    return cv2.resize(np.clip(B,0,255).astype(np.uint8),(size,size),interpolation=cv2.INTER_AREA if B.shape[0]>size else cv2.INTER_CUBIC), size/B.shape[0]


# ---------------------------------------------------------------- the pictures and the table
def one_sheet(a):
    key, name, p, sib = a; cell = cut(key, p, sib); size = 112
    return np.concatenate([comp(key, p, t, size=size, cell=cell)[0] for t in (None, -135, -45, 90)], 1)

def sheets(T, out, cols=3, rows=12):
    L = [(k, n, p, T[k]) for k in T for n, p in T[k].items()]
    with Pool() as pool: tiles = pool.map(one_sheet, L, chunksize=8)
    h, w = tiles[0].shape[:2]
    for q, s in enumerate(range(0, len(L), cols * rows)):
        part = L[s:s + cols * rows]; S = np.full((math.ceil(len(part) / cols) * (h + 15), cols * (w + 8), 3), 30, np.uint8)
        for j, (k, n, p, _) in enumerate(part):
            y, x = (j // cols) * (h + 15), (j % cols) * (w + 8); S[y + 15:y + 15 + h, x:x + w] = tiles[s + j]
            cv2.putText(S, f'{k[:26]} | {n[:14]} {p["a"]:.0f}', (x + 2, y + 11), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (120, 255, 200), 1, cv2.LINE_AA)
        Image.fromarray(S).save(f'{out}-{q:02d}.png')

def build_one(a):
    key, knobs = a; cells = {n: cut(key, p, knobs) for n, p in knobs.items()}; R = max(c[2] for c in cells.values()); H, W = photo(key).shape[:2]
    A = np.zeros((4 * R, 2 * R * len(cells), 4), np.uint8); K = {}
    for i, (n, (er, pt, r, (x, y))) in enumerate(cells.items()):
        for row, im in ((0, er), (1, pt)): o = R - r; A[row * 2 * R + o:row * 2 * R + o + 2 * r, i * 2 * R + o:i * 2 * R + o + 2 * r] = im
        K[n] = [round(x / W * 100, 3), round(y / H * 100, 3), round(knobs[n]['r'] / W * 100, 3), round(knobs[n]['a'], 1)]
    A[A[..., 3] == 0] = 0
    Image.fromarray(A).save(f'{OUT}/{key}.webp', quality=88, alpha_quality=95, method=6)
    return key, K, {'r': round(R / W * 100, 3), 'names': list(cells)}

def build(T):
    os.makedirs(OUT, exist_ok=True); audit = json.load(open(AUDIT))
    with Pool() as pool: done = pool.map(build_one, list(T.items()), chunksize=2)
    for key, K, tops in done: audit[key].setdefault('knobs', {}).update(K); audit[key]['tops'] = tops
    open(AUDIT, 'w').write(json.dumps(audit, indent=0) + '\n'); print(len(done), 'pictures,', sum(len(k) for _, k, _ in done), 'knobs')

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd in ('build', 'sheets'):
        T = json.load(open(POINTERS)); only = set(sys.argv[2 if cmd == 'build' else 3:]); T = {k: v for k, v in T.items() if not only or k in only}
        build(T) if cmd == 'build' else sheets(T, sys.argv[2])
    elif cmd == 'find':
        v = [float(x) for x in sys.argv[4:7]] + [float(sys.argv[7]) if len(sys.argv) > 7 else 0]
        e = find(sys.argv[2], v); print(json.dumps({sys.argv[3]: e and {k: round(x, 3) for k, x in e.items()}}))
    else:
        print(__doc__)

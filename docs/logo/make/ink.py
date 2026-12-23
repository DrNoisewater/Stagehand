import sys,json,os,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
v=sys.argv[1]; small=v.endswith('_s'); S=1600; rs=np.random.default_rng(7)
Y,X=np.mgrid[0:S,0:S].astype(np.float32)
blur=lambda a,s: nd.gaussian_filter(a,s,truncate=3)
def rgb(h): return np.array([int(h[i:i+2],16) for i in (1,3,5)],np.float32)/255
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def noise(cells,sx=1,sy=1,seed=0,oct=3):
    r=np.random.default_rng(seed); out=np.zeros((S,S),np.float32); amp=1; tot=0
    for o in range(oct):
        gx,gy=max(2,int(cells*sx*2**o)),max(2,int(cells*sy*2**o)); g=r.random((gy+3,gx+3)).astype(np.float32)
        out+=amp*nd.map_coordinates(g,[Y/S*gy+1,X/S*gx+1],order=3,mode='nearest',prefilter=False); tot+=amp; amp*=.5
    out/=tot; return (out-out.mean())/out.std()
def load(k):
    a=np.asarray(Image.open(f'{v}-{k}.png').convert('RGBA'),np.float32)/255
    if a.shape[0]!=S: raise SystemExit('size')
    n=a[...,:3]*2-1; n/=np.maximum(np.linalg.norm(n,axis=2,keepdims=True),1e-4); return n,a[...,3]
C=np.zeros((S,S,3),np.float32); A=np.zeros((S,S),np.float32)
def over(col,a):
    global C,A
    a=np.clip(a,0,1); na=a+A*(1-a); C=np.where(na[...,None]>1e-5,(col*a[...,None]+C*(A*(1-a))[...,None])/np.maximum(na,1e-5)[...,None],C); A=na
def add(col,a):  # light on top of what is there, and a glow where nothing is
    global C,A
    a=np.clip(a,0,1)[...,None]; inside=1-(1-C)*(1-col*a); C=np.where(A[...,None]>.02,inside*A[...,None]+col*(1-A[...,None]),col); A=np.clip(A+(1-A)*a[...,0],0,1)
grain=blur(rs.random((S,S)).astype(np.float32),1.1); grain=(grain-grain.mean())/grain.std()
L1=np.array([-.42,.74,.52]); L1/=np.linalg.norm(L1)
def shade(n,a,ramp,hatch=1.,per=11.,ang=.9,bias=0.,spec=.0,speccol='#ffffff',flat=0):
    d=n@L1.astype(np.float32); t=np.clip(d*.5+.5+bias,0,1)
    inner=blur(a,14); t=t-(1-ss(.45,.95,inner))*.22
    stops=np.linspace(0,1,len(ramp)); cols=np.stack([rgb(c) for c in ramp])
    q=t+grain*.011; k=len(ramp)-1; f=q*k; st=np.clip(np.floor(f)+ss(.38,.62,f-np.floor(f)),0,k)/k
    col=np.stack([np.interp(st,stops,cols[:,i]) for i in range(3)],-1).astype(np.float32)
    # ink lines that follow the form and thicken in the shade
    ph=(X*np.cos(ang)+Y*np.sin(ang))/per+n[...,0]*2.6-n[...,1]*3.4+grain*.10
    line=np.abs((ph%1)-.5)*2; w=np.clip((.60-t)*1.45,0,.86)*hatch
    ink=ss(w+.10,w-.10,line)*(w>.02)
    ph2=(X*np.cos(ang+1.25)+Y*np.sin(ang+1.25))/per-n[...,0]*2.+n[...,1]*2.; w2=np.clip((.34-t)*1.6,0,.7)*hatch
    ink=np.maximum(ink,ss(w2+.1,w2-.1,np.abs((ph2%1)-.5)*2)*(w2>.02))
    if spec:
        h=L1+np.array([0,0,1]); h/=np.linalg.norm(h); s=np.clip(n@h.astype(np.float32),0,1)**(60); col=col+(rgb(speccol)-col)*(ss(.35,.6,s)*spec)[...,None]
    return col,ink*a
def outline(a,px): d=nd.distance_transform_edt(a<.5); return ss(px+1,px-1,d)
def creases(n,a,r=3):
    e=np.zeros((S,S),np.float32)
    for i in range(3): e=np.maximum(e,nd.maximum_filter(n[...,i],2*r+1)-nd.minimum_filter(n[...,i],2*r+1))
    m=(e>.95)&(nd.minimum_filter(a,2*r+5)>.5); lab,k=nd.label(m,np.ones((3,3)))
    if k: big=np.bincount(lab.ravel()); m=(big[lab]>900*(r/3)**2)&m
    return ss(.35,.65,blur(m.astype(np.float32),2.2))
def layer(n,a,ramp,ink='#0d0a0c',edge=9,rim=None,rimdir=(.8,-.2),fold=0,tint=None,**k):
    if small: edge*=1.7; k['hatch']=.35*k.get('hatch',1); fold=fold*3
    col,ik=shade(n,a,ramp,**k); 
    if rim is not None:
        r=np.clip(n[...,0]*rimdir[0]+n[...,1]*rimdir[1],0,1)*(1-np.clip(n[...,2],0,1)); col=col+(rgb(rim)-col)*(ss(.22,.5,r)*.85)[...,None]; ik=ik*(1-ss(.22,.5,r)*.8)
    if tint is not None: col=tint(col)
    if fold: ik=np.maximum(ik,creases(n,a,fold))
    col=col+(rgb(ink)-col)*(ik*.92)[...,None]
    over(np.broadcast_to(rgb(ink),C.shape),outline(a,edge)); over(col,a)
def flames(seed,rise,steps,sd,width=9.,lean=0.):
    # heat drifts up, wanders and dies out: classic fire, drawn small and enlarged
    n=400; s=np.asarray(Image.fromarray(seed).resize((n,n),Image.BILINEAR)); r=np.random.default_rng(sd)
    g=lambda sy,sx:(lambda q:(q-q.mean())/q.std())(nd.gaussian_filter(r.random((n*3,n)).astype(np.float32),(sy,sx),mode='wrap'))
    dec=g(17,4.6); wig=g(17,11); a=s.copy(); yy,xx=np.mgrid[0:n,0:n].astype(np.float32)
    for t in range(steps):
        o=(t*2)%(n*2); w=wig[o:o+n]; d=dec[o:o+n]
        a=nd.map_coordinates(a,[yy+1.0,xx+w*.62+lean],order=1,mode='constant'); a=np.maximum(s,a-(1/rise)*np.clip(1+d*1.15,.16,4))
    return np.clip(np.asarray(Image.fromarray(nd.gaussian_filter(a,.8)).resize((S,S),Image.BICUBIC)),0,1)
def burn(f,cols,edge=None,lo=.05):
    k=len(cols)
    if edge: over(np.broadcast_to(rgb(edge),C.shape),outline((f>lo).astype(np.float32),6))
    for i,c in enumerate(cols): t=lo+(.93-lo)*(i/k)**.85; over(np.broadcast_to(rgb(c),C.shape),ss(t-.012,t+.012,f))
def halo_glow(col,cx,cy,r,amt): add(rgb(col)*np.ones_like(C),amt*np.exp(-(((X-cx*S)**2+(Y-cy*S)**2)/(r*S)**2)))
def bump(n,h,k):
    gx,gy=nd.sobel(h,1),nd.sobel(h,0); m=n-np.dstack([gx,-gy,0*gx])*k; return m/np.linalg.norm(m,axis=2,keepdims=True)
def rays(col,cx,cy,r0,r1,count,amt,sd=3,col2='#ff9a2a'):
    if small: return
    an=np.arctan2(Y-cy*S,X-cx*S); q=np.random.default_rng(sd); w=np.zeros((S,S),np.float32)
    for i in range(count):
        c=(i+q.uniform(-.25,.25))/count*2*np.pi-np.pi; h=q.uniform(.045,.10); w=np.maximum(w,ss(h,h*.55,np.abs((an-c+np.pi)%(2*np.pi)-np.pi))*q.uniform(.6,1))
    d=np.hypot(X-cx*S,Y-cy*S)/S; m=ss(0,r1*.7,d)[...,None]; add(rgb(col)+(rgb(col2)-rgb(col))*m,amt*w*np.clip(1-d/r1,0,1)**1.15*ss(.0,r0,d))
J={k:(p[0]*S,p[1]*S) for k,p in json.load(open(f'{v}.json')).items()}
note_n,note_a=load('note'); ys,xs=np.nonzero(note_a>.5); ncx,ncy=xs.mean()/S,ys.mean()/S
def cracks(starts,sd,w0=9,step=26):
    # jagged splits that thin out and fork
    r=np.random.default_rng(sd); a=Image.new('L',(S,S)); b=Image.new('L',(S,S)); da,db=ImageDraw.Draw(a),ImageDraw.Draw(b); q=[(x,y,g,n,w0) for x,y,g,n in starts]
    while q:
        x,y,g,n,w=q.pop(); base=g
        for i in range(n):
            g=base+r.uniform(-.75,.75); L=step*r.uniform(.6,1.35); x2,y2=x+np.cos(g)*L,y-np.sin(g)*L; k=w*(1-i/n)**.7
            for d,e in ((da,k+7),(db,k)):
                d.line((x,y,x2,y2),255,max(1,int(round(e)))); d.ellipse((x2-e/2,y2-e/2,x2+e/2,y2+e/2),255)
            x,y=x2,y2
            if r.random()<.22 and n-i>3: q.append((x,y,base+r.choice([-1,1])*r.uniform(.6,1.1),(n-i)//2+1,k*.75))
    f=lambda m: blur(np.asarray(m,np.float32)/255,1.2)
    return f(a),f(b)
def palmlines(keep,amt=.62,col='#0d0a0c',only=None):
    # the creases on the inside of a hand
    m=Image.new('L',(S,S)); d=ImageDraw.Draw(m); T=[np.array(J['thumb-'+x]) for x in ('metacarpal','phalanx-proximal','phalanx-distal')]
    def stroke(p,w):
        for i in range(len(p)-1): u=i/(len(p)-1); e=max(1.2,w*np.sin(np.pi*min(1,max(0,.08+u*.84)))); d.line((*p[i],*p[i+1]),255,int(round(e)))
    for f in ('index','middle','ring','pinky'):
        A_,B,D,E_=[np.array(J[f'{f}-finger-{x}']) for x in ('phalanx-proximal','phalanx-intermediate','phalanx-distal','tip')]
        for c,u,h,off in ((A_,B-A_,40,.16),(B,D-B,32,0),(B,D-B,24,.16),(D,E_-D,25,0)):
            u=u/np.hypot(*u); c=c+u*off*100; v_=np.array([-u[1],u[0]])
            if min(np.hypot(*(c-T[1]-(T[2]-T[1])*z)) for z in (0,.5,1,1.3))<74: continue
            stroke([c+v_*h*z+u*7*(1-z*z)-u*3 for z in np.linspace(-.62,.72,14)],7)
    k=blur(np.asarray(m,np.float32)/255,1.1)*(blur(keep,6)>.86); over(np.broadcast_to(rgb(col),C.shape),k*amt)
def ground(inner,outer,cx=.5,cy=.42):
    d=np.clip(np.hypot(X/S-cx,Y/S-cy)/.72,0,1)[...,None]; over(rgb(inner)+(rgb(outer)-rgb(inner))*ss(0,1,d),np.ones((S,S),np.float32))
def under(a,col,dx,dy,s,amt,on): over(np.broadcast_to(rgb(col),C.shape),amt*np.clip(np.roll(blur(a,s),(dy,dx),(0,1))-a,0,1)*(on>.5))
def finish():
    Image.fromarray((np.dstack([np.clip(C,0,1),A])*255+.5).astype(np.uint8)).resize((1024,1024),Image.LANCZOS).save(f'art-{v}.png')
BN=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../src/renderer/vendor/ghostpiano/art/bone%d.png')
def bone(i,p,q,w,pad=8,crop=None):
    im=Image.open(BN%i).convert('RGBA'); 
    if crop: im=im.crop((0,0,im.width,crop))
    p=np.array(p,float);q=np.array(q,float);d=q-p;L=np.hypot(*d);u=d/L;H=L+2*pad;r=np.array([-u[1],u[0]])*1.0
    # picture (sx,sy): top of the sprite is the far end
    o=q+u*pad-r*(-w/2)*-1
    ox=q+u*pad-r*w/2
    sx=im.width/w; sy=im.height/H
    a=np.array([r[0]*sx,r[1]*sx,-(ox@r)*sx, -u[0]*sy,-u[1]*sy,(ox@u)*sy])
    big=np.asarray(im.transform((S,S),Image.AFFINE,a,Image.BICUBIC),np.float32)/255
    over(big[...,:3],big[...,3])
exec(open('v_%s.py'%v.removesuffix('_s')).read()); finish()

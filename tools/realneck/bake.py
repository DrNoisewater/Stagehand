import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter as G, map_coordinates
from scipy.spatial import cKDTree
from scipy.signal import fftconvolve
Image.MAX_IMAGE_PIXELS=None
R=np.random.default_rng(5)
# usage: bake.py [guitar|bass] [rose maple ebony birds]; every board is made 24 frets long (the view shows as many as it needs)
BASS='bass' in sys.argv; OUT='art/'+('bass-' if BASS else '')
L,W0,W12,NS=(86.4,3.9,5.3,4) if BASS else (64.8,4.3,5.25,6); NF=24
fx=lambda n: L*(1-2**(-n/12))
wat=lambda x: W0+(W12-W0)*np.maximum(x,0)/(L/2)
XE=fx(NF)+.7; WB=wat(XE)+.4
W,H=4096,512
X=(np.arange(W)+.5)/W*XE; Z=((np.arange(H)+.5)/H-.5)*WB   # row 0 = far side (-z) .. row H = player's side
XX,ZZ=np.meshgrid(X,Z); PX=W/XE
def noise(sx,sz,seed):
    r=np.random.default_rng(seed); a=G(r.standard_normal((H,W)).astype('f4'),(sz,sx)); return (a-a.mean())/a.std()
def lin(a): return (a/255.)**2.2
def smooth(e0,e1,x): t=np.clip((x-e0)/(e1-e0),0,1); return t*t*(3-2*t)
src=Image.open('dl/wm/rose1_diff.png').convert('RGB').rotate(90,expand=True)
def strip(x,w,a,n):
    c=src.crop((a,3840-x-w,a+n,3840-x)).resize((W,H),Image.LANCZOS)
    return lin(np.asarray(c).astype('f4'))
def pores(seed,n,lo,hi):
    im=Image.new('L',(W,H*2),0); d=ImageDraw.Draw(im); r=np.random.default_rng(seed)
    for _ in range(n):
        x,y=r.random()*W,r.random()*H*2; l=r.uniform(lo,hi); s=(r.random()-.5)*l*.03
        d.line([(x,y),(x+l,y+s)],fill=int(r.uniform(90,255)),width=1 if r.random()<.8 else 2)
    return np.asarray(im.resize((W,H),Image.LANCZOS)).astype('f4')/255
def inlay_mask(kind):
    im=Image.new('L',(W*2,H*2),0); d=ImageDraw.Draw(im)
    P=lambda x,z:(x/XE*W*2,(z/WB+.5)*H*2)
    for k in [3,5,7,9,12,15,17,19,21,24]:
        a,b=fx(k-1),fx(k); m=(a+b)/2; w=wat(m); g=b-a
        if kind=='trap':
            i=.17*g; t=w/2-.55
            d.polygon([P(a+i,-t*.72),P(b-i,-t),P(b-i,t),P(a+i,t*.72)],fill=255)
        elif kind=='block':
            i=.2*g; t=w/2-.75; d.rounded_rectangle([P(a+i,-t),P(b-i,t)],6,fill=255)
        else:
            for z in ([-w*.24,w*.24] if k%12==0 else [0]):
                x0,y0=P(m,z); r=.31*PX*2; d.ellipse([x0-r,y0-r,x0+r,y0+r],fill=255)
    return np.asarray(im.resize((W,H),Image.LANCZOS)).astype('f4')/255
def flock():
    """the birds, flying up the neck: each as big as its fret and the strings allow"""
    from birds import FLOCK,N
    m=Image.new('L',(W*2,H*2),0); g=Image.new('L',(W*2,H*2),0); qx,qz=W*2/XE,H*2/WB
    for k,(f,tilt) in FLOCK.items():
        a=[Image.fromarray((v*255).astype('u1')).rotate(90-tilt,expand=True,resample=Image.BICUBIC) for v in f()]   # flying towards the nut, tipped up
        bx=a[0].getbbox(); a=[i.crop(bx) for i in a]; w,h=a[0].size; x0,x1=fx(k-1),fx(k); mx=(x0+x1)/2
        c=min((x1-x0)*.95/w,(wat(mx)-.62)/h); size=(int(w*c*qx),int(h*c*qz)); at=(int(mx*qx-size[0]/2),int(H-size[1]/2))
        for o,i in zip((m,g),a): o.paste(i.resize(size,Image.LANCZOS),at)
    return [np.asarray(i.resize((W,H),Image.LANCZOS)).astype('f4')/255 for i in (m,g)]
def shell(seed,cell,dark):
    """mother of pearl: soft folded layers, each catching the light its own way"""
    r=np.random.default_rng(seed)
    wx=XX+.16*noise(34,26,seed+1)+.05*noise(9,8,seed+2); wz=ZZ+.16*noise(34,26,seed+3)+.05*noise(9,8,seed+4)
    n=int(XE*WB/cell**2); p=np.c_[r.random(n)*XE,(r.random(n)-.5)*WB]
    d,i=cKDTree(p*[1,.55]).query(np.c_[wx.ravel(),wz.ravel()*.55],k=3)
    w=np.exp(-(d-d[:,:1])/.045); w/=w.sum(1,keepdims=True)
    q=r.random(n); v=(q[i]*w).sum(1).reshape(H,W); ph=((r.random(n)[i])*w).sum(1).reshape(H,W)
    fold=np.sin(26*(wz*.8+wx*.35)+7*ph+2.2*noise(60,40,seed+9))
    v=v+.09*fold; ph=np.clip(ph+.05*fold,0,1)
    if dark:
        c=np.stack([.55+.42*np.cos(6.28*(ph*1.1)),.85+.25*np.cos(6.28*(ph*1.1+.36)),.82+.32*np.cos(6.28*(ph*1.1+.62))],-1).clip(.1)
        a=np.array([.24,.27,.25])*c*(.25+1.0*v.clip(0,1.2))[...,None]
    else:
        c=np.stack([1+.05*np.cos(6.28*ph),1+.025*np.cos(6.28*(ph+.33)),1+.07*np.cos(6.28*(ph+.6))],-1)
        a=np.array([.50,.475,.415])*c*(.34+.72*v.clip(0,1.2))[...,None]
    return a,ph
def finish(name,alb,rough,height,mask,ph):
    s=lambda a:(np.clip(a,0,1)**(1/2.2)*255+.5).astype('u1')
    Image.fromarray(s(alb)).save(f'{OUT}{name}-color.webp',quality=90,method=5)
    m=np.stack([np.clip(height,0,1),np.clip(rough,0,1),np.where(mask>.02,.15+.85*ph*1.0,0)*(mask>.4)],-1)
    Image.fromarray((m*255+.5).astype('u1')).save(f'{OUT}{name}-maps.webp',quality=92,method=5)
near=np.min([np.abs(XX-fx(k)) for k in range(0,NF+1)],0)
fretbay=np.exp(-near/.32)
sp=(wat(XX)-.72)/(NS-1); sidx=(sp*(NS-1)/2-ZZ)/sp; betw=.5-np.abs(sidx-np.round(sidx))   # 0 between strings -> .5 on a string
finger=np.exp(-((XX-18*L/64.8)/(17*L/64.8))**2)                                               # where hands live most
def board(name,kind):
    cut=None
    if kind=='birds': mask,cut=flock()
    else: mask=inlay_mask({'rose':'trap','ebony':'block','maple':'dot'}[kind])
    if kind in ('rose','birds'):
        a=strip(1040,360,1000,1500); lum=a.mean(-1); hi=G(lum,(26,60)); g=lum/hi          # flat lighting, grain kept
        g=np.clip(g,.25,1.8)**1.35
        tone=1+.16*noise(420,14,3)+.10*noise(160,5,4)
        base=np.array([.062,.026,.0145]); red=np.array([.088,.030,.0150])
        t=smooth(-1,1,noise(300,20,8))[...,None]
        alb=(base*(1-t)+red*t)*(g*tone)[...,None]
        po=pores(11,15000,14,70); alb*=(1-.62*po)[...,None]
        hgt=.62+.16*(g-1)-.5*po
        rough=.50+.10*noise(60,18,21)*.4-.05*(g-1)+.25*po
        grime=fretbay*(.55+.3*noise(20,12,31).clip(-1,1))*finger; alb*=(1-.30*grime.clip(0,1))[...,None]; rough-=.10*grime
        worn=smooth(.25,1.2,noise(38,16,41))*finger*(betw>.0); alb*=(1+.16*worn)[...,None]; rough-=.05*worn
    elif kind=='ebony':
        a=strip(2240,360,900,1500); lum=a.mean(-1); g=np.clip(lum/G(lum,(26,60)),.3,1.7)
        t=smooth(.9,2.3,noise(500,9,5)+.35*noise(120,3,6))[...,None]
        alb=(np.array([.0125,.0112,.0105])*(1-t)+np.array([.055,.034,.021])*t)*(g**1.1)[...,None]
        po=pores(12,9000,8,36); alb*=(1-.4*po)[...,None]; hgt=.6+.07*(g-1)-.28*po
        rough=.36+.05*noise(80,20,22)*.5+.16*po
        grime=fretbay*finger*(.5+.3*noise(20,12,31).clip(-1,1)); rough+=.05*grime
    else:
        a=strip(2240,360,1000,1200); lum=a.mean(-1); g=np.clip(lum/G(lum,(26,60)),.4,1.6)
        fl=pores(13,26000,5,16)
        curl=.05*np.sin(XX*5.2+1.3*noise(70,60,7)+.6*ZZ)*smooth(-.6,1.2,noise(260,60,9))
        alb=np.array([.62,.365,.150])*(1+.17*(g-1)+curl+.05*noise(500,30,3))[...,None]*(1-.16*fl)[...,None]
        # years of playing: lacquer worn through to grey wood between the strings, in the bays hands visit
        bay=(1-np.exp(-near/.38))*finger**.8
        lane=smooth(.10,.34,betw)                                                      # skin rubs beside each string, not under it
        wn=smooth(.2,2.4,noise(46,7,51)*.55+noise(120,16,52)*.5+1.5*bay-.55)*bay*(.35+.65*lane); wn=G(wn,(1.2,5))
        dirt=np.array([.27,.185,.110])*(.72+.3*(g-1)+.06*noise(14,2,53))[...,None]
        alb=alb*(1-.62*wn[...,None])+dirt*.62*wn[...,None]
        alb*=(1-.22*fretbay)[...,None]
        hgt=.6+.03*(g-1)-.10*wn; rough=.17+.36*wn+.03*noise(120,40,23)
    if kind=='maple':
        ph=np.zeros((H,W)); m=mask[...,None]; alb=alb*(1-m)+np.array([.012,.011,.010])*m; rough=rough*(1-mask)+.16*mask; hgt=hgt*(1-mask)+.6*mask; mk=mask*0
    else:
        sh,ph=shell(77 if kind=='rose' else 78,.34 if kind=='rose' else .26,kind=='ebony'); m=mask[...,None]
        if cut is not None:                                                              # bright pearl with a green and rose fire, the feathers cut in dark
            ab,p2=shell(91,.42,True); t=smooth(-.5,1.1,noise(26,22,92))[...,None]; sh=np.array([1.0,.97,.88])*(.72+.45*(sh/sh[mask>.5].mean(0)-.4).clip(0,1.3))*(1-.55*t)+ab/ab[mask>.5].mean(0)*np.array([.34,.66,.58])*.75*t
            sh=sh*(1-.86*cut.clip(0,1)[...,None]); ph=np.where(cut>.4,0,ph)
        rim=(G(mask,1.6)-mask).clip(0)*2.2; alb*=(1-.75*rim.clip(0,1))[...,None]       # the dark line of filler round each one
        alb=alb*(1-m)+sh*m; rough=rough*(1-mask)+.17*mask; hgt=hgt*(1-mask)+.64*mask; mk=mask
    finish(name,alb,rough,hgt,mk,ph)
def wood(name,rgb,x,a,con,size=(1024,512)):
    c=lin(np.asarray(src.crop((a,3840-x-300,a+900,3840-x)).resize(size,Image.LANCZOS)).astype('f4')).mean(-1); g=np.clip(c/G(c,40),.4,1.6)
    Image.fromarray((np.clip(np.array(rgb)*(g**con)[...,None],0,1)**(1/2.2)*255).astype('u1')).save(f'art/{name}.webp',quality=88)
if __name__=='__main__':
    from concurrent.futures import ProcessPoolExecutor as P
    want=[a for a in sys.argv[1:] if a not in ('guitar','bass')] or ['rose','maple','ebony','birds']
    with P(2) as p: list(p.map(board,want,want))
    if not BASS: wood('mahogany',(.17,.062,.030),1640,900,.8); wood('maplewood',(.60,.36,.155),2240,1000,.22)

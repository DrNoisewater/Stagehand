import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as G, map_coordinates
from scipy.signal import fftconvolve
Image.MAX_IMAGE_PIXELS=None
CM=(320,200); S=5; W,H=CM[0]*S,CM[1]*S           # a floor 320 x 200 cm, 5 dots to the cm
yy,xx=np.mgrid[0:H,0:W].astype('f4'); X=xx/S-CM[0]/2; Y=yy/S-CM[1]/2      # cm, middle of the floor at 0; +Y is nearer the player
lin=lambda a:(np.asarray(a).astype('f4')/255)**2.2
def noise(s,seed):
    a=G(np.random.default_rng(seed).standard_normal((H,W)).astype('f4'),s); return a/a.std()
def disc(img,r,sides=7,rot=.3):
    n=int(r)+2; v,u=np.mgrid[-n:n+1,-n:n+1]; a=np.arctan2(v,u)+rot; d=np.hypot(u,v)
    k=np.pi/sides; edge=r*np.cos(k)/np.cos((a%(2*k))-k)*.55+r*.45                  # a lens opening, not quite round
    m=np.clip(edge-d+.5,0,1)*(1+.35*np.clip(d/r,0,1)**4); m/=m.sum()
    P=np.pad(img,((n,n),(n,n),(0,0)),mode='edge')
    return np.stack([fftconvolve(P[...,c],m,'same') for c in range(3)],-1)[n:-n,n:-n].clip(0)
def save(name,a,mx): Image.fromarray((np.clip(a/mx,0,1)**(1/2.2)*255+.5).astype('u1')).resize((W*3//4,H*3//4),Image.LANCZOS).save(f'art/floor-{name}.webp',quality=90); print(name,a.mean().round(3),a.max().round(2))
def planks(rgb,wd,seed):
    src=Image.open('dl/wm/rose1_diff.png').convert('L').rotate(90,expand=True); r=np.random.default_rng(seed); out=np.zeros((H,W),'f4')
    n=int(np.ceil(CM[1]/wd))
    for i in range(n):
        y0,y1=int(i*wd*S),min(H,int((i+1)*wd*S)); x=int(r.integers(0,3400)); a=int(r.integers(0,2000))
        c=np.asarray(src.crop((a,x,a+1700,x+300)).resize((W,y1-y0),Image.LANCZOS)).astype('f4')/255; c=(c/c.mean())**1.2*r.uniform(.75,1.2)
        cut=int(r.integers(W*.2,W*.8)); c[:,cut:]*=r.uniform(.7,1.2); c[:,cut:cut+3]*=.3; c[:2]*=.3; out[y0:y1]=c
    return out[...,None]*np.array(rgb)
def rug(w,h,ang,cx,cy,pal):
    """a worn Persian rug: borders, a field of small flowers, a medallion"""
    c,s=np.cos(ang),np.sin(ang); u=(X-cx)*c+(Y-cy)*s; v=-(X-cx)*s+(Y-cy)*c
    e=np.minimum(w/2-np.abs(u),h/2-np.abs(v)); m=np.clip(e*2,0,1)
    red,navy,cream,gold,teal=[np.array(p) for p in pal]
    col=np.ones((H,W,3))*red
    def put(mask,c_): nonlocal col; k=np.clip(mask,0,1)[...,None]; col=col*(1-k)+c_*k
    fl=np.sin(u*.9)*np.sin(v*.9); put((fl>.55)*1.,cream*.8); put((np.sin(u*.45+1)*np.sin(v*.45)>.8)*1.,gold); put((np.sin(u*.9+2)*np.sin(v*.9+2)>.72)*1.,teal)
    r=np.hypot(u/1.55,v)+2.5*np.cos(8*np.arctan2(v,u/1.55)); put((r<27)*1.,navy); put((np.abs(r-27)<1.3)*1.,cream); put((r<17)*1.,red*1.1); put((np.abs(r-17)<1)*1.,gold); put((r<8)*1.,cream*.9); put((r<4)*1.,navy)
    b=(e<22)*1.; put(b,navy); p=np.where(w/2-np.abs(u)<h/2-np.abs(v),v,u)
    put(b*(np.sin(p*.62)*np.sin((e-11)*.42+1.57)>.45),red); put(b*(np.sin(p*.62+3.14)*np.sin((e-11)*.42+1.57)>.6),gold)
    for q,wd,c_ in [(22,1.2,cream),(18.5,.8,gold),(4.5,1,cream),(2,1.6,red)]: put((np.abs(e-q)<wd)*1.,c_)
    wear=1-.35*np.clip(noise(50,3)*.6+.2,0,1); col=col*(wear*(1+.10*noise(1.2,4)))[...,None]
    return col,m
def shadow(img,mask,dx,dy,bl,k): return img*(1-k*G(np.roll(mask,(int(dy*S),int(dx*S)),(0,1)),bl*S))[...,None]
def lay(img,col,m): return img*(1-m[...,None])+col*m[...,None]
def box(cx,cy,w,h,ang,r=1.2):
    c,s=np.cos(ang),np.sin(ang); u=(X-cx)*c+(Y-cy)*s; v=-(X-cx)*s+(Y-cy)*c
    d=np.hypot(np.maximum(np.abs(u)-w/2+r,0),np.maximum(np.abs(v)-h/2+r,0))-r; return np.clip(.5-d*S,0,1),u,v
def cable(img,pts,w,col):
    im=Image.new('L',(W*2,H*2),0); d=ImageDraw.Draw(im); P=np.array(pts,float); t=np.linspace(0,len(P)-1,400)
    from scipy.interpolate import CubicSpline
    q=CubicSpline(np.arange(len(P)),P)(t); d.line([((x+CM[0]/2)*S*2,(y+CM[1]/2)*S*2) for x,y in q],fill=255,width=int(w*S*2),joint='curve')
    m=np.asarray(im.resize((W,H),Image.LANCZOS)).astype('f4')/255; return lay(shadow(img,m,.4,.6,.5,.6),np.ones((H,W,3))*np.array(col),m)
def stage():
    a=planks((.055,.034,.022),11,2)
    c,m=rug(215,135,-.10,-6,-4,[(.20,.022,.018),(.018,.024,.055),(.34,.27,.17),(.30,.16,.04),(.03,.11,.11)]); a=lay(shadow(a,m,.5,.8,1,.6),c*.9,m)
    glow=np.zeros((H,W,3))
    board,_,_=box(34,-34,84,34,-.05,1); a=lay(shadow(a,board,1.5,2.5,2.5,.85),np.ones((H,W,3))*.010,board)
    ped=[(3,(.45,.13,.02),(1,.05,.02)),(17,(.02,.10,.28),(.1,.35,1)),(31,(.36,.34,.30),(1,.05,.02)),(45,(.05,.22,.07),(.15,1,.25)),(59,(.40,.02,.05),(1,.5,.08)),(70,(.02,.02,.02),(1,.05,.02))]
    for i,(px,pc,led) in enumerate(ped):
        y=-35-(px-34)*-.0-.05*(px-34); m,u,v=box(px+1.5,y,9.5 if i<5 else 7,15,-.05,1); a=lay(shadow(a,m,.8,1.4,1,.8),np.array(pc)[None,None]*(1+.5*(v<-6)[...,None]),m)
        for k in (-2.6,2.6): q,_,_=box(px+1.5+k,y-4.2,2.4,2.4,0,1.2); a=lay(a,np.ones((H,W,3))*(.5 if i%2 else .02),q)
        q,_,_=box(px+1.5,y+4.4,2.6,2.6,0,1.3); a=lay(a,np.ones((H,W,3))*.55,q)
        if i in (0,1,3,4): q,_,_=box(px+1.5,y-1.2,1.0,1.0,0,.5); glow+=q[...,None]*np.array(led)*42
    a=cable(a,[(-8,-34),(-30,-22),(-62,-40),(-84,-14),(-60,10),(-92,34),(-150,30)],.75,(.012,.012,.014))
    a=cable(a,[(78,-40),(100,-30),(112,-60),(160,-70)],.75,(.25,.02,.02))
    paper,u,v=box(-70,-52,21,29,.24,.2); a=lay(shadow(a,paper,.3,.4,.4,.5),np.ones((H,W,3))*np.array([.62,.57,.47])*(1-.75*((np.sin(v*1.7)>.2)&(np.abs(u)<7+2*np.sin(v*3))))[...,None],paper)
    for ang in (.5,2.07): q,_,_=box(112,28,24,4.6,ang,.1); a=lay(a,np.ones((H,W,3))*np.array([.55,.50,.36]),q)
    # the lights: a warm pool, amber from the left, violet from the far right
    P=lambda x,y,sx,sy:np.exp(-(((X-x)/sx)**2+((Y-y)/sy)**2))[...,None]
    light=.10*np.array([.6,.5,.9])+2.6*P(-5,-18,95,58)*np.array([1,.70,.42])+1.2*P(-125,-25,60,70)*np.array([1,.36,.10])+1.35*P(120,-40,70,70)*np.array([.42,.20,1])
    save('stage',disc(a*light+glow,3.6*S),2.2)
def sun():
    a=planks((.40,.245,.125),9,6)*(1+.08*noise(60,9))[...,None]
    # sun through a window: slanted panes on the boards
    c,s=np.cos(.42),np.sin(.42); p=X*c+Y*s; q=-X*s+Y*c+.35*p
    pane=np.zeros((H,W),'f4')
    for i in range(-2,3):
        for j in range(-1,2): pane+=np.clip(3-np.abs(p-(i*44-8))/7*1.0,0,1)*np.clip(3.4-np.abs(q-(j*36-14))/6*1.0,0,1)
    pane=G(pane,4); a=a*(.42*np.array([.9,.98,1.12])+2.6*pane[...,None]*np.array([1.05,.90,.66]))
    c_,m=rug(150,95,.22,-66,52,[(.50,.44,.34),(.18,.24,.27),(.62,.57,.47),(.50,.30,.13),(.25,.33,.32)]); lt=.42*np.array([.9,.98,1.1])+1.9*pane[...,None]*np.array([1.05,.92,.70]); a=lay(shadow(a,m,1,1.5,1.5,.4),c_*lt,m)
    a=cable(a,[(160,-60),(110,-30),(84,-52),(50,-38),(66,-8),(120,6),(165,-4)],.8,(.02,.02,.02))
    m,u,v=box(96,38,26,18,-.3,1.5); a=lay(shadow(a,m,2,3,2,.5),np.array([.62,.20,.06])*lt,m)
    save('sun',disc(a,3.6*S),2.4)
def bird():
    # a back room in the evening: walnut boards, a straw-coloured rug, a small amp with its lamp on
    a=planks((.20,.095,.045),12,14)*(1+.08*noise(60,19))[...,None]
    c,m=rug(170,104,.16,-34,6,[(.42,.25,.10),(.16,.055,.03),(.56,.45,.28),(.50,.30,.10),(.13,.14,.12)]); a=lay(shadow(a,m,.8,1.2,1.2,.5),c,m)
    glow=np.zeros((H,W,3))
    m,u,v=box(82,-44,58,44,-.10,2); tw=(.50,.33,.13); a=lay(shadow(a,m,4,6,4,.85),np.array(tw)[None,None]*(1+.18*np.sin((u+v)*5))[...,None],m)
    q,_,_=box(80,-34,46,20,-.10,1); a=lay(a,np.ones((H,W,3))*np.array([.10,.055,.03]),q); q,_,_=box(84,-60,50,6,-.10,.6); a=lay(a,np.ones((H,W,3))*np.array([.5,.46,.38]),q)
    q,_,_=box(62,-58,1.6,1.6,0,.8); glow+=q[...,None]*np.array([1,.10,.03])*46
    a=cable(a,[(70,-22),(40,2),(66,28),(20,46),(-30,30),(-100,64),(-160,50)],.8,(.30,.13,.03))
    m,u,v=box(-104,-46,16,16,.3,8); a=lay(shadow(a,m,1,1.6,1.2,.5),np.array([.50,.47,.42])*1.0,m); q,_,_=box(-104,-46,12,12,.3,6); a=lay(a,np.array([.055,.022,.010])*1.0,q)
    P=lambda x,y,sx,sy:np.exp(-(((X-x)/sx)**2+((Y-y)/sy)**2))[...,None]
    light=.16*np.array([.55,.75,1.1])+2.2*P(-20,-34,110,56)*np.array([1,.74,.44])+.9*P(125,20,70,80)*np.array([.36,.62,1])
    save('bird',disc(a*light+glow,3.6*S),2.2)
def studio():
    P=lambda x,y,sx,sy:np.exp(-(((X-x)/sx)**2+((Y-y)/sy)**2))[...,None]
    a=.020*np.array([.8,.95,1.2])+.17*P(-30,-60,110,60)*np.array([.75,.92,1.1])+.05*P(110,10,80,80)*np.array([1.2,.8,.5])
    save('studio',np.ones((H,W,1))*a*(1+.012*noise(30,1))[...,None],.6)
if __name__=='__main__':
    import sys
    from concurrent.futures import ProcessPoolExecutor as Q
    with Q(3) as p:
        for f in [p.submit(globals()[k]) for k in (sys.argv[1:] or ['stage','sun','studio','bird'])]: f.result()

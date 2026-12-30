"""Birds in flight for the fretboard, drawn feather by feather. Our own drawings of real kinds of birds.
Each lives in a square of about -1..1: x is the bird's right, y is the way it flies."""
import numpy as np
from PIL import Image, ImageDraw
N=900
def spline(P,n=24):
    P=np.array(P,float); m=len(P); o=[]
    for i in range(m):
        a,b,c,d=P[(i-1)%m],P[i],P[(i+1)%m],P[(i+2)%m]; t=np.linspace(0,1,n,endpoint=False)[:,None]
        o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t**2+(3*b-a-3*c+d)*t**3))
    return np.concatenate(o)
def feather(base,ang,l,w,curve=0):
    """one feather: narrow at the root, widest two thirds out, a rounded tip"""
    t=np.linspace(0,1,26); half=w*np.sin(np.pi*np.clip(t*.86+.10,0,1))**.62*(1-.25*(1-t)); half[-1]=0
    a=ang+curve*t**1.5; dx=np.cumsum(np.r_[0,np.cos(a[1:])])*l/25; dy=np.cumsum(np.r_[0,np.sin(a[1:])])*l/25
    nx,ny=-np.sin(a),np.cos(a)
    return np.r_[np.c_[base[0]+dx+nx*half,base[1]+dy+ny*half],np.c_[base[0]+dx-nx*half,base[1]+dy-ny*half][::-1]]
def wing(sh,el,wr,tip,prim,sec,pa,sa,np_=9,ns=9,pw=.05,sw=.065,curve=0,cover=.42):
    """feathers off the arm (shoulder, elbow, wrist, tip of the hand); prim and sec: lengths near the wrist and at the far end; pa, sa: their angles"""
    sh,el,wr,tip=[np.array(p,float) for p in (sh,el,wr,tip)]; f=[]
    for i in range(ns):
        t=i/(ns-1); q=t*2; b=sh+(el-sh)*q if q<1 else el+(wr-el)*(q-1); f.append(feather(b,sa[0]+(sa[1]-sa[0])*t,sec[0]+(sec[1]-sec[0])*t,sw))
    for i in range(np_):
        t=(i+.5)/np_; b=wr+(tip-wr)*t; f.append(feather(b,pa[0]+(pa[1]-pa[0])*t**.85,prim[0]+(prim[1]-prim[0])*np.sin(t*np.pi/2)**1.2,pw,curve))
    arm=[]
    for i in range(ns+4):                                                                  # the short feathers that cover the roots
        t=i/(ns+3); q=t*2.6; b=sh+(el-sh)*min(q,1) if q<1 else el+(wr-el)*min(q-1,1) if q<2 else wr+(tip-wr)*(q-2)
        arm.append(feather(b,sa[0]+(pa[0]-sa[0])*t,cover*(sec[0]+(prim[0]-sec[0])*t),sw*.95))
    lead=np.array([sh+[0,.05],el+[0,.045],wr+[0,.035],tip,wr-[0,.05],el-[0,.07],sh-[0,.09]])
    return f,arm+[spline(lead,10)]
def flip(p): return np.asarray(p)*[-1,1]
def draw(parts,body):
    """parts: list of (feathers, covers); returns shape and the fine cut lines"""
    *body,eye=body
    allp=np.concatenate([p for f,c in parts for p in list(f)+list(c)]+[np.asarray(p) for p in body]); lo,hi=allp.min(0),allp.max(0); mid=(lo+hi)/2; k=1.94/(hi-lo).max()
    S=N*2; m=Image.new('L',(S,S),0); g=Image.new('L',(S,S),0); dm=ImageDraw.Draw(m); dg=ImageDraw.Draw(g)
    T=lambda p:[(((x-mid[0])*k*.5+.5)*S,(.5-(y-mid[1])*k*.5)*S) for x,y in p]
    def put(p,w):
        q=T(p); dm.polygon(q,fill=255); dg.polygon(q,fill=0); dg.line(q+[q[0]],fill=255,width=w,joint='curve')
    for f,c in parts:
        for p in f: put(p,12)
        for p in c: put(p,8)
    for p in body: put(p,12)
    B=np.asarray(body[1]); top,bot=B[:,1].max(),B[:,1].min()
    for r in range(7):
        y=top-(top-bot)*(.36+.075*r); near=B[np.abs(B[:,1]-y)<.03]; x0,x1=near[:,0].min(),near[:,0].max(); n=4-(r%2)-(r>4); w=(x1-x0)*.8/n
        for q in range(n):
            cx=(x0+x1)/2+(q-(n-1)/2)*w; u=np.linspace(0,np.pi,14); dg.line(T(np.c_[cx+w*.46*np.cos(u),y-.032*np.sin(u)]),fill=190,width=7)
    x,y=T([eye])[0]; r=13; dg.ellipse([x-r,y-r,x+r,y+r],fill=255)
    a=[np.asarray(i.resize((N,N),Image.LANCZOS)).astype('f4')/255 for i in (m,g)]
    return a
D=np.pi/180
def both(**k):
    """the same wing left and right"""
    f,c=wing(**k); return [(f,c),([flip(p) for p in f],[flip(p) for p in c])]
def tail(y,n,l,spread,w,fork=0,x=.0):
    f=[]
    for i in sorted(range(n),key=lambda i:-abs(i-(n-1)/2)):
        t=(i-(n-1)/2)/((n-1)/2); f.append(feather((t*.03+x,y),(-90+t*spread)*D,l*(1+fork*abs(t)**1.6),w))
    return f,[]
def torso(head=.42,back=-.38,w=.12,hw=.075,beak=.07,hook=0,turn=.0):
    """one line from beak to rump: head, neck and breast in one piece, the head turned a little"""
    y=head*.86; c=np.array([turn*.35,y]); k=np.array([np.sin(turn),np.cos(turn)]); n=np.array([k[1],-k[0]])
    side=lambda q:[(q*w*.30,back),(q*w*.78,back*.5),(q*w,head*.02),(q*w*.86,head*.40)]
    pts=side(1)+[tuple(c+n*hw*.98-k*hw*.55),tuple(c+n*hw*.95+k*hw*.45),tuple(c+n*hw*.45+k*hw*1.0),tuple(c-n*hw*.45+k*hw*1.0),tuple(c-n*hw*.95+k*hw*.45),tuple(c-n*hw*.98-k*hw*.55)]+side(-1)[::-1]
    t=c+k*hw*.95; bk=np.array([t+n*hw*.46,t+k*beak*.55+n*hw*.24,t+k*beak+n*hook,t+k*beak*.5-n*hw*.2,t-n*hw*.46])
    return [bk,spline(pts),c+n*hw*.42+k*hw*.35]
def bank(parts,near,far,lift,drop):
    """the bird leans into a turn: one wing foreshortened and raised, the other stretched and lowered"""
    o=[]
    for i,(f,c) in enumerate(parts):
        q,k,a=(1,near,lift) if i==0 else (-1,far,drop)
        ca,sa=np.cos(a),np.sin(a)
        def T(p):
            p=np.asarray(p,float); x=p[:,0]*q; y=p[:,1]-.12; X=(x*ca-y*sa)*k; Y=x*sa+y*ca+.12; return np.c_[X*q,Y]
        o.append(([T(p) for p in f],[T(p) for p in c]))
    return o
def hawk():      # soaring, fingers spread
    return draw([tail(-.26,7,.40,26,.055)]+bank(both(sh=(.06,.16),el=(.34,.27),wr=(.62,.26),tip=(.78,.20),prim=(.50,.36),sec=(.40,.42),pa=(-80*D,22*D),sa=(-92*D,-84*D),np_=8,pw=.042,sw=.07,curve=.12),0.86,1.0,0.2,-0.1),torso(.42,-.34,.115,.07,.05,turn=-0.3))
def falcon():    # long pointed wings, swept, stooping
    return draw([tail(-.28,6,.46,9,.05)]+bank(both(sh=(.05,.18),el=(.24,.36),wr=(.46,.40),tip=(.60,.27),prim=(.46,.66),sec=(.36,.36),pa=(-92*D,-52*D),sa=(-95*D,-94*D),np_=9,pw=.04,sw=.055,curve=-.05),1.0,0.82,-0.12,0.26),torso(.46,-.36,.12,.075,.05,turn=0.22))
def eagle():     # wings high, tail wide: the big one at the 12th
    return draw([tail(-.24,9,.42,38,.055)]+bank(both(sh=(.07,.12),el=(.28,.40),wr=(.56,.52),tip=(.72,.56),prim=(.56,.40),sec=(.44,.50),pa=(-72*D,58*D),sa=(-94*D,-74*D),np_=9,pw=.043,sw=.07,curve=.10),0.84,1.0,0.1,-0.16),torso(.44,-.32,.125,.08,.075,turn=-0.35))
def swallow():   # long streamers
    return draw([tail(-.22,6,.34,15,.032,1.35)]+bank(both(sh=(.05,.16),el=(.20,.30),wr=(.40,.36),tip=(.56,.26),prim=(.36,.68),sec=(.26,.26),pa=(-92*D,-38*D),sa=(-95*D,-92*D),np_=9,pw=.034,sw=.045,curve=-.16),1.0,0.8,-0.18,0.3),torso(.36,-.30,.10,.07,.045,turn=0.28))
def tern():      # thin angled wings
    return draw([tail(-.26,6,.32,13,.03,.95)]+bank(both(sh=(.05,.14),el=(.30,.34),wr=(.56,.30),tip=(.74,.14),prim=(.26,.44),sec=(.24,.24),pa=(-88*D,-32*D),sa=(-92*D,-92*D),np_=8,pw=.03,sw=.045,curve=-.08),0.8,1.0,0.34,-0.14),torso(.42,-.36,.09,.06,.13,turn=-0.3))
def hummer():    # beats its wings, long bill
    w=both(sh=(.05,.12),el=(.14,.24),wr=(.24,.32),tip=(.34,.40),prim=(.40,.56),sec=(.24,.30),pa=(-60*D,42*D),sa=(-88*D,-64*D),np_=9,ns=6,pw=.04,sw=.045,curve=.05)
    return draw([tail(-.28,6,.34,20,.045,.12)]+bank(w,1.0,0.84,-0.08,0.14),torso(.34,-.36,.115,.085,.44,turn=0.12))
def owl():       # broad and round
    return draw([tail(-.24,6,.24,24,.06)]+bank(both(sh=(.09,.14),el=(.34,.28),wr=(.58,.26),tip=(.72,.18),prim=(.46,.34),sec=(.46,.46),pa=(-86*D,8*D),sa=(-92*D,-88*D),np_=8,pw=.055,sw=.075,curve=.05),1.0,0.88,-0.06,0.16),torso(.36,-.30,.16,.125,.012,turn=0.15))
def dove():      # wings up, landing
    return draw([tail(-.24,8,.38,34,.05)]+bank(both(sh=(.07,.12),el=(.20,.36),wr=(.40,.50),tip=(.52,.58),prim=(.44,.42),sec=(.34,.40),pa=(-66*D,60*D),sa=(-92*D,-70*D),np_=9,ns=7,pw=.045,sw=.055),0.86,1.0,0.16,-0.12),torso(.38,-.32,.12,.065,.045,turn=-0.32))
def swift():     # a crescent
    return draw([tail(-.22,5,.24,10,.03,.5)]+bank(both(sh=(.05,.14),el=(.18,.30),wr=(.36,.34),tip=(.50,.24),prim=(.36,.60),sec=(.20,.20),pa=(-90*D,-48*D),sa=(-95*D,-92*D),np_=8,ns=6,pw=.032,sw=.04,curve=-.22),1.0,0.84,-0.16,0.28),torso(.32,-.28,.095,.07,.025,turn=0.2))
FLOCK={3:(falcon,38),5:(hawk,22),7:(hummer,58),9:(tern,20),12:(eagle,34),15:(swallow,48),17:(dove,24),19:(owl,36),21:(swift,46),24:(falcon,30)}   # which one at which fret, and how far it is tipped up
if __name__=='__main__':
    o=Image.new('L',(9*300,300))
    for i,(k,(f,a)) in enumerate(FLOCK.items()):
        m,g=f(); o.paste(Image.fromarray((m*(1-.75*g)*255).astype('u1')).resize((300,300)),(i*300,0))
    o.crop((0,0,2700,300)).save('birds.png')

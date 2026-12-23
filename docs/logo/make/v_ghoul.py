# bones from the Ghost Piano, skin melting off them, the note slightly alight
ground('#22352b','#0b100e',.52,.40); halo_glow('#ff7a1a',ncx,ncy-.02,.24,.42); halo_glow('#2fd07a',.56,.74,.26,.16)
f=flames(note_a,22,100,23); burn(f,['#8c1f08','#e2480c','#ff8a14','#ffc23c','#fff0b0'],edge='#2a0a04')
layer(note_n,note_a,['#5a1c05','#b8480a','#f08a18','#ffb93c','#ffe9a6'],ink='#2a0c04',edge=7,hatch=.75,per=10,spec=.9)
P=lambda k:np.array(J[k]); bx,by=J['band']; br=json.load(open(f'{v}.json'))['band'][2]*S
bone(0,(-90,by-br*.34),(bx+20,by-br*.40),128,10); bone(1,(-90,by+br*.62),(bx+20,by+br*.46),108,10)
F=['pinky','ring','middle','index']
for k in F:
    m,p,i,d,t=[P(f'{k}-finger-{x}') for x in ('metacarpal','phalanx-proximal','phalanx-intermediate','phalanx-distal','tip')]
    z={'pinky':.9,'ring':1,'middle':1.06,'index':1.06}[k]
    bone(2,m,p,112*z,12); bone(3,p,i,118*z,10); bone(4,i,d,112*z,10); bone(5,d,d+(t-d)*2.15,108*z,8)
bones=A.copy(); n,skin_a=load('skin')
def seg(p,q): p=np.array(p);q=np.array(q);d=q-p;t=np.clip(((X-p[0])*d[0]+(Y-p[1])*d[1])/(d@d),0,1);return np.hypot(X-p[0]-t*d[0],Y-p[1]-t*d[1])
# where the skin still holds: palm and thumb root, torn toward the fingers, and scraps left on the knuckles
root=[P(f'{k}-finger-phalanx-proximal') for k in F]; reach=np.interp(Y,[r[1] for r in root],[r[0] for r in root])
nz=noise(7,seed=3,oct=2); hold=np.minimum((reach-46-X)/120,.9)+noise(10,seed=12,oct=2)*.50
hole=lambda x,y,r,q=1.: ss(1.2,.6,np.hypot((X-x)/r,(Y-y)/(r*q))+nz*.14)
tm,tp,td,tt=[P('thumb-'+x) for x in ('metacarpal','phalanx-proximal','phalanx-distal','tip')]; tq=tp*.45+td*.55
hold=np.maximum(hold,(108-seg(tm,tq))/55+nz*.12)
for k,u in (('pinky',.30),('ring',.62),('middle',.22),('index',.40)): p,i=P(f'{k}-finger-phalanx-proximal'),P(f'{k}-finger-phalanx-intermediate'); m=P(f'{k}-finger-metacarpal'); hold=np.maximum(hold,(46-seg(p+(m-p)*.4,p+(i-p)*u))/24+nz*.30)
a,b=P('ring-finger-metacarpal'),P('ring-finger-phalanx-proximal'); h=a*.52+b*.48; w=noise(12,seed=15,oct=2)*.10
rip=lambda x,y,r,q,s: ss(1.15,.7,np.hypot((X-x)/r,((Y-y)-(X-x)*s)/(r*q))+w)
hold=hold-4*rip(h[0],h[1]-2,118,.50,-.24)-4*rip(bx+128,by+br*.42,46,.55,.1)
keep=(ss(-.02,.06,hold)*(skin_a>.5)).astype(np.float32)
scraps=[('index',.84,1.04)]
for k,u,w in scraps:
    p,i=P(f'{k}-finger-phalanx-proximal'),P(f'{k}-finger-phalanx-intermediate'); keep=np.maximum(keep,((ss(-.3,.3,(50-seg(p+(i-p)*u,p+(i-p)*w))/26+nz*.55))*(skin_a>.5)))
def drip(x,y,l,w):
    global keep,n
    t=np.clip((Y-y)/l,0,1); hw=w*(1.0+1.5*np.clip(1-t*3.2,0,1)**2-.38*np.sin(np.clip(t/.72,0,1)*np.pi/2)+.62*np.exp(-((t-.86)/.13)**2)); end=(Y-(y+l-w*1.25))/(w*1.25); hw=np.where(end>0,hw*np.sqrt(np.clip(1-end*end,0,1)),hw)
    m=(np.abs(X-x)<hw)&(Y>=y-6)&(Y<=y+l); u=np.clip((X-x)/np.maximum(hw,1),-1,1); nn=np.dstack([u*.9,np.where(end>-.6,-.75*np.clip(end+.6,0,1),0.12),np.sqrt(np.clip(1-u*u*.81,0.05,1))]); nn/=np.linalg.norm(nn,axis=2,keepdims=True)
    n=np.where(m[...,None],nn,n); keep=np.maximum(keep,m.astype(np.float32))
low=lambda x:(lambda c: c.max() if len(c) else None)(np.nonzero(keep[:,int(x)]>.5)[0])
x0=bx+95; span=reach.min()+0; x1=J['index-finger-phalanx-proximal'][0]-34
for u,l,q in ((.02,80,14),(.19,165,23),(.37,80,14),(.56,140,20),(.77,92,15),(.97,165,19)):
    y=low(x0+(x1-x0)*u)
    if y: drip(x0+(x1-x0)*u,y-26,l,q)
for k,u,l,q in (('index',.86,105,13),('index',1.02,58,9)):
    p,i=P(f'{k}-finger-phalanx-proximal'),P(f'{k}-finger-phalanx-intermediate'); c=p+(i-p)*u; col=np.nonzero(keep[int(c[1])-20:int(c[1])+110,int(c[0])]>.5)[0]
    if len(col): drip(c[0],int(c[1])-20+col.max()-22,l,q)
keep=ss(.40,.60,blur(keep,4)); nb=np.dstack([blur(n[...,i],4) for i in range(3)]); n=nb/np.maximum(np.linalg.norm(nb,axis=2,keepdims=True),1e-4)
under(keep,'#04140c',8,14,12,.66,bones)
thick=np.clip(blur(keep,5)-np.roll(blur(keep,5),(9,0),(0,1)),0,1)
n=bump(n,noise(26,seed=5,oct=2),.10)
layer(n,keep,['#06150c','#143d1f','#2f7d36','#72ba46','#c8e67e'],ink='#04120a',edge=8,per=12,hatch=.95,spec=.9,speccol='#f6ffd8',bias=-.06,fold=3)
over(np.broadcast_to(rgb('#dcf59a'),C.shape),ss(.12,.28,thick)*keep*.75)
bone(5,tp*.10+td*.90,td+(tt-td)*3.0,126,14)
bn,ba=load('band'); under(ba,'#04140c',16,4,12,.7,A); layer(bn,ba,['#050506','#131216','#26242b','#45404a','#857d8c'],edge=8,per=9,spec=.4,bias=-.08)
sn,sa=load('studs')
if not small: layer(sn,sa,['#1a1b20','#5d626e','#aab0bb','#e8ebf0','#ffffff'],edge=6,per=8,hatch=.55)
add(rgb('#ff8a2a')*np.ones_like(C),.26*(bones>.5)*np.exp(-(((X-ncx*S)/480)**2+((Y-.58*S)/160)**2)))

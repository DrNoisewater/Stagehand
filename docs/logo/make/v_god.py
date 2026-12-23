# a marble hand, its cracks mended with gold, holding a note that burns in hellfire
ground('#2b3154','#0c0e1a',.5,.40); rays('#ffe9b0',.50,.70,.16,.70,28,.42,5,'#e8a23a'); halo_glow('#ffdf9a',.50,.74,.26,.30); halo_glow('#ff3a08',ncx,ncy-.02,.21,.60)
f=flames(note_a,26,105,23); burn(f,['#5a060a','#b3140c','#f04408','#ff9218','#ffe58a'],edge='#160203')
nx0,ny0,nx1,ny1=xs.min(),ys.min(),xs.max(),ys.max(); nw,nh=nx1-nx0,ny1-ny0
_,crack=cracks([(nx0+nw*.44,ny0+nh*.12,-1.9,6),(nx1-nw*.16,ny0,-1.4,5),(nx1-nw*.02,ny0+nh*.42,-2.4,6),(nx0+nw*.03,ny1-nh*.12,.5,7),(nx1-nw*.05,ny1-nh*.18,2.8,7),(nx0+nw*.34,ny0+nh*.52,-1.2,5)],4,8,24); heat=blur(crack,10)*1.6
def lava(c): c=c+(rgb('#e2400c')-c)*np.clip(heat*1.5,0,.85)[...,None]; return c+(rgb('#ffdc78')-c)*crack[...,None]
layer(note_n,note_a,['#080304','#200609','#4c0c0c','#93200e','#f06a22'],ink='#080203',edge=8,hatch=.6,per=10,spec=.7,speccol='#ffc08a',tint=lava,rim='#ff6a1a',rimdir=(.5,.5))
M=['#3f3a58','#7f7690','#c3b5b4','#f0e4d4','#fffdf6']; I='#241d30'
an,aa=load('arm'); sk,sa_=load('skin'); bx,by,br=[z*S for z in json.load(open(f'{v}.json'))['band']]; ip=np.array(J['index-finger-phalanx-proximal']); pp=np.array(J['pinky-finger-phalanx-proximal']); mi=np.array(J['middle-finger-phalanx-intermediate']); tp_=np.array(J['thumb-phalanx-proximal'])
wide,vn=cracks([(bx+60,by-br*.15,.25,11),(ip[0]-60,ip[1]+110,1.9,8),(pp[0]-70,pp[1]-50,-1.3,6),(mi[0]+20,mi[1]+50,2.2,4),(tp_[0]+70,tp_[1]+30,2.9,5),(bx-150,by-br*1.0,-1.1,7)],12,9 if not small else 0,30); dark=np.clip(wide-vn,0,1)
def marble(c): c=c+(rgb('#4a3320')-c)*(dark*.9)[...,None]; return c+(rgb('#ffc23a')-c)*vn[...,None]
layer(an,aa,M,ink=I,edge=9,per=12,hatch=.85,tint=marble,bias=-.08)
layer(sk,sa_,M,ink=I,edge=9,per=12,hatch=.85,tint=marble,fold=3,spec=.7,bias=-.08)
palmlines(sa_,.5,'#5a4a60')
G=['#3f2206','#a0620f','#e6a722','#ffdd70','#fffbe0']
bn,ba=load('band'); under(ba,'#1a1430',16,4,12,.6,sa_); layer(bn,ba,G,ink='#2a1604',edge=8,per=9,hatch=.7,spec=1)
sn,sa=load('studs')
if not small: layer(sn,sa,['#3d0408','#8e0d14','#d92a26','#ff7a5a','#ffffff'],ink='#2a1604',edge=6,per=8,hatch=.5,spec=1)
add(rgb('#ff7a2a')*np.ones_like(C),.20*(sa_>.5)*np.exp(-(((X-ncx*S)/420)**2+((Y-.58*S)/110)**2)))

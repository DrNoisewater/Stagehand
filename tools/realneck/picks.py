"""The four picks in the top bar, each cut from its guitar's own fretboard. Run in the folder that holds art/."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from bake import fx,wat,XE,WB,W,H
from birds import spline
S=4; w,h=120,132                                   # shown at a third of this
def shape():
    m=Image.new('L',(w*S,h*S),0); p=spline([(.5,.985),(.36,.90),(.16,.58),(.035,.27),(.08,.085),(.28,.03),(.5,.018),(.72,.03),(.92,.085),(.965,.27),(.84,.58),(.64,.90)],20)
    ImageDraw.Draw(m).polygon([(x*w*S,y*h*S) for x,y in p],fill=255); return np.asarray(m.resize((w,h),Image.LANCZOS)).astype('f4')/255
M=shape(); blur=lambda a,r:np.asarray(Image.fromarray((a*255).astype('u1')).filter(ImageFilter.GaussianBlur(r))).astype('f4')/255
def pick(name,board,x,cm,dz=0,gain=1.):
    im=Image.open(f'art/{board}-color.webp').convert('RGB'); px=W/XE; pz=H/WB; r=cm/2
    c=im.crop((int((x-r)*px),int(H/2+(dz-r*h/w)*pz),int((x+r)*px),int(H/2+(dz+r*h/w)*pz))).resize((w,h),Image.LANCZOS)
    a=(np.asarray(c).astype('f4')/255)**2.2*gain
    b=blur(M,5); gy,gx=np.gradient(b); lit=(-gx*.5-gy*1.0)*-9                                 # a rounded edge, lit from above
    yy=np.linspace(0,1,h)[:,None]; a=a*(1.12-.35*yy)[...,None]+(np.clip(-lit,0,1)*.0)[...,None]
    a=a*(1-.55*np.clip(-lit,0,1))[...,None]+np.clip(lit,0,1)[...,None]*np.array([.42,.36,.27])*.55
    o=np.dstack([(np.clip(a,0,1)**(1/2.2)*255),M*255]); Image.fromarray((o+.5).astype('u1'),'RGBA').save(f'art/pick-{name}.webp',quality=90,method=6)
mid=lambda k:(fx(k-1)+fx(k))/2
if __name__=='__main__':
    pick('bird','birds',mid(3)+.05,3.5,0,1.5); pick('stage','rose',mid(5),3.3,0,1.6); pick('sun','maple',mid(5),1.9,0,1.05); pick('studio','ebony',mid(5),3.3,0,1.9)
    o=Image.new('RGB',(4*140,150),(7,10,18))
    for i,n in enumerate(('bird','stage','sun','studio')): p=Image.open(f'art/pick-{n}.webp'); o.paste(p,(i*140+10,9),p)
    o.save('picks.png')

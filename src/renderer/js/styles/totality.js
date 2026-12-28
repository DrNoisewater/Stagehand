// Totality • Gold leaf and obsidian. One static mesh for every column,
// broken crown, orbital band and satellite. Only the GPU moves them.
function observatory(THREE) {
  const pos = [], attr = [], norms = [];
  const tau = 2 * Math.PI;
  function tri(a,b,c,kind,phase,side,depth) {
    const ab = new THREE.Vector3().subVectors(b,a);
    const ac = new THREE.Vector3().subVectors(c,a);
    ab.cross(ac).normalize();
    for (const p of [a,b,c]) {
      pos.push(p.x,p.y,p.z);
      attr.push(kind,phase,side,depth);
      norms.push(ab.x,ab.y,ab.z);
    }
  }
  for (const side of [-1,1]) for (let i=0; i<3; i++) {
    const depth = [7,20,42][i], phase = 1.7*i + side*0.75;
    const h = [3.65,2.85,4.45][i], r = 0.51 + i*0.12;
    const v = (x,y,z) => new THREE.Vector3(x,y,z);
    const quad = (a,b,c,d,k) => {
      tri(a,b,c,k,phase,side,depth);
      tri(a,c,d,k,phase,side,depth);
    };
    // Tapered hexagonal basalt, split by two recessed gilded seams.
    function column(x,z,rad,top,cap) {
      const length = (cap ? 6.2 : 2.6) + i*0.54;
      const layers = [[top-length,0.002,0],[top-length+rad*2.45,0.68,0],[top-length+rad*2.6,0.77,1],
        [top-length+rad*2.68,0.83,0],[top-1.6,1,0],[top-1.53,1,1],
        [top-1.4,0.97,0],[top-1.37,0.97,1],[top-0.48,0.91,0],[top-0.39,0.72,0],
        [top-0.32,0.5,1],[top-0.14,0.5,2],[top-0.06,0.76,1],[top,0.89,0],[top+rad*2,0.001,0]];
      const point = (j,k) => {
        const a = tau*k/6 + phase*0.16;
        const [y,w] = layers[j];
        return v(x+Math.cos(a)*w*rad,y+(j===layers.length-1 ? Math.sin(phase)*0.2 : 0),z+Math.sin(a)*w*rad);
      };
      for (let j=1;j<layers.length;j++) for (let k=0;k<6;k++)
        quad(point(j-1,k),point(j-1,k+1),point(j,k+1),point(j,k),layers[j][2]+(cap && j>=layers.length-3 ? 3 : 0));
    }
    column(0,0,r,h,true);
    column(side*r*1.87,-0.4,r*0.36,h-2.46,false);
    column(-side*r*1.67,-0.7,r*0.31,h-1.74,false);
    // Inclined concentric brass orbits, with a solid diamond tracing the outer orbit.
    for (let j=0;j<2;j++) {
      const orbit = (a,w,y=0) => v(Math.cos(a)*w,h-0.22+y+(j ? -0.34 : 0.3)*Math.cos(a)*w, Math.sin(a)*w);
      const radius = r*(j?2.25:1.82);
      const segments = [48,32,20][i];
      for (let k=0;k<segments;k++) {
        const a = k*tau/segments, b = (k+1)*tau/segments;
        quad(orbit(a,radius,-0.019),orbit(a,radius,0.019),orbit(b,radius,0.019),orbit(b,radius,-0.019),5);
      }
      if (!j) continue;
      for (let k=0;k<4;k++) {
        const a = v(radius+0.12*Math.cos(k*tau/4),h-0.22,0.12*Math.sin(k*tau/4));
        const b = v(radius+0.12*Math.cos((k+1)*tau/4),h-0.22,0.12*Math.sin((k+1)*tau/4));
        quad(a,v(radius,h+0.06,0),b,v(radius,h-0.5,0),6);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [key,values,n] of [['position',pos,3],['normal',norms,3],['detail',attr,4]])
    geometry.setAttribute(key,new THREE.Float32BufferAttribute(values,n));
  return { geometry, vs: ROOM_VS, fs: ROOM_FS };
}

const ROOM_VS = /* glsl */ `
attribute vec4 detail;
varying vec3 vRock;
varying vec3 vLight;
uniform vec2 uRes;
void main(){
  float k=detail.x, phase=detail.y, side=detail.z, z=detail.w;

  vec3 p=position;
  float t=0.42*uTime;
  if(k>2.5 && k<4.5) p.y+=0.095*sin(t*2.+phase)*uMotion;
  if(k>5.5) {
    float a=t*uMotion+phase;
    p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
    p.y-=0.34*p.x;
  }
  vRock=p;
  float lit=max(0.,dot(-normal,normalize(vec3(-side,0.28,0.41))));
  vLight=vec3(k,lit,z);
  float aspect=clamp(uRes.x/uRes.y,1.1,3.5);
  p.y+=0.17*uMotion*sin(1.35*t+phase);
  p.x+=mix(6.8,uCamPos.x,0.79) + side*(7.8+0.244*z)*aspect/1.78 - 0.075*z;
  p.z-=z;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  // Preserve self-occlusion, but place all scenery behind playable geometry.
  gl_Position.z=gl_Position.w*0.99995-0.025;
}`;
const ROOM_FS = /* glsl */ `
varying vec3 vRock;
varying vec3 vLight;
void main(){
  float k=floor(vLight.x+0.5), l=vLight.y, z=vLight.z;
  vec3 gold=vec3(1.,0.58,0.21);
  float grain=0.5;
  if(uQ>0.5) grain=hdNoise(vRock.xz*22.+vRock.y*vec2(0.44,0.97));
  vec3 c=vec3(0.016,0.028,0.046)*(0.62+grain)+vec3(0.18,0.17,0.14)*l*l*(0.17+grain)+gold*0.39*pow(l,16.);
  if(k==1. || k==4. || k>4.5) c=gold*(0.54+0.42*l+0.22*uPulse*uFx+0.4*uHeat);
  if(k==2.) c=gold*1.6+0.35;
  if(k==0. || k==3.) {
    float crack=0.14*(abs(fract(vRock.y*0.7)-0.5)-0.25)+0.035*abs(fract(vRock.y*2.4)-0.5);
    float fissure=abs(vRock.x+crack);
    c+=gold*0.17/(1.+fissure*fissure*125.);
    float w=max(fwidth(vRock.x),0.004);
    c+=gold*(1.-smoothstep(0.,w+0.012,fissure))*min(1.,0.028/w)*(0.68+uPulse*uFx*0.4);
  }
  c=mix(c,vec3(0.18,0.225,0.26),smoothstep(2.,62.,z)*0.72);
  gl_FragColor=vec4(c*uGain,1.);
}`;

const SKY = /* glsl */ `
vec3 hdSky(HDSky s) {
  vec2 p=s.p/s.res;
  // The camera may be ultrawide or in a small window. Keep the eclipse
  // circular above the vanishing point and compress only the outer sky.
  float aspect=s.res.x/s.res.y;
  float cy=clamp(0.145+51./s.res.y,0.171,0.241);
  float scale=clamp(1.03-222./s.res.y,0.54,0.94);
  vec2 d=(p-vec2(0.5,cy))*vec2(aspect,1.)/scale;
  vec2 uv=vec2(0.5,0.185)+d*vec2(0.5628,1.);
  float x=abs(p.x-0.5);
  float margin=min(0.13,0.15*scale/aspect);
  float start=margin*aspect*0.5628/scale;
  if(x>margin) uv.x=0.5+sign(p.x-0.5)*mix(start,0.498,(x-margin)/(0.5-margin));
  if(d.y>0.15) uv.y=mix(0.335,0.997,(p.y-cy-0.15*scale)/(1.-cy-0.15*scale));
  float r=length(d);
  float pulse=uPulse*uFx;
  float drift=uTime*0.27;
  if(uMotion>0.5 && uv.y>0.545){
    float wave=sin(uv.y*225.+drift*4.)+0.45*sin(uv.y*103.-drift*3.+uv.x*8.);
    uv.x+=0.0016*wave*smoothstep(0.545,0.62,uv.y);
  }
  vec3 c=texture2D(uEclipse,clamp(uv,0.002,0.998)).rgb;
  float rim=abs(r-0.114);
  vec3 gold=vec3(1.,0.58,0.21);
  if(uEclipseOn<0.5) c=vec3(0.035,0.06,0.1)+gold*exp(-rim*26.)*smoothstep(0.111,0.116,r);
  float rays=max(0.,c.r-c.b);
  float corona=1./(1.+rim*rim*490.);
  float breathe=sin(d.x*37.+drift*3.)*sin(d.y*23.-drift);
  c+=gold*(0.25*pulse+0.24*uHeat+0.15*breathe*uMotion)*corona*rays;
  // Darken the distant chart behind the first notes without dimming the mountains.
  c*=1.-0.62*(1.-smoothstep(0.02,0.22,abs(p.x-0.52)))*smoothstep(cy+scale*0.105,0.38,p.y);
  return c*(1.-0.38*smoothstep(0.5,0.93,p.y));
}`;

const FLOOR = /* glsl */ `
vec4 hdFloor(HDFloor f) {
  float inside=f.inLane, x=f.lane, w=f.fw.x;
  // The drums' road is far wider than a hand position: its pattern is laid side by side at its own size, never stretched.
  float tiles=uGrid.y>0. ? max(1.,floor(f.laneW/3.9+0.5)) : 1.;
  float tw=f.laneW/tiles;
  float tu=tiles>1. ? fract(clamp(f.laneU,0.,0.9999)*tiles) : f.laneU;
  float tx=tiles>1. && x<0. ? max(x,(abs(tu-0.5)-0.5)*tw) : x; // to the nearest edge of its own panel
  float pulse=uFx*uPulse;
  vec3 brass=vec3(1.,0.595,0.195);
  vec3 gold=mix(vec3(1.,0.78,0.415),vec3(1.,0.94,0.8),uHeat);
  vec3 steel=vec3(0.41,0.76,0.92);
  float gleam=0.5+0.5*cos(tu*6.2832);
  vec3 c=mix(vec3(0.016,0.029,0.05),vec3(0.027,0.068,0.105),inside);
  c+=inside*vec3(0.016,0.031,0.054)*(gleam+0.6*f.cur);
  c+=steel*hdLine(f.fret,0.007,w)*(0.07+0.27*inside);
  c+=mix(steel,gold,f.beat)*f.beat*(0.12+0.39*inside);
  // Gilt outer rail, a strip of enamel, and an inner hairline.
  float edge=abs(x);
  float gain=(0.85+0.26*pulse+0.28*uHeat)*(0.72+0.28*f.cur);
  float glint=0.5+0.5*sin(0.58*f.p.y+uTime*1.25*uMotion);
  float halo=1./(1.+edge*edge*48.);
  c+=brass*halo*(0.19+0.18*glint)*gain;
  c+=gold*hdLine(x,0.023,w)*gain*(0.87+glint*0.48);
  if(uQ>0.5 && edge<0.36){
    float detail=1.-smoothstep(0.015,0.075,w);
    float u=abs(fract(f.track*0.49)-0.5);
    float diamond=abs(x+0.121)+0.33*u;
    float aa=w+0.16*f.fw.y;
    float etch=hdLine(diamond-0.061,0.008,aa);
    c+=gold*(0.49*hdLine(x+0.122,0.006,w)+0.72*etch)*detail;
    c+=brass*hdLine(x-0.088,0.008,w)*0.56*detail;
  }
  // Black enamel panels, floating gold bezels and an engraved orrery.
  float z=f.track;
  float panel=abs(fract(z*0.55)-0.5)/0.55;
  float bevel=panel-0.78+0.92*max(0.,tx+0.38);
  float aa=f.fw.y+0.6*w;
  float close=1.-smoothstep(0.05,0.32,aa);
  float shoulder=1.-smoothstep(0.22,0.245,x);
  float inset=1.-smoothstep(0.00,0.018+w,abs(x+0.19));
  c+=gold*inset*0.56*close;
  c+=brass*hdLine(bevel,0.013,aa)*shoulder*0.22*close;
  c+=steel*hdLine(bevel+0.055,0.009,aa)*shoulder*0.12*close;
  c+=steel*0.047*inside*close*(1.-smoothstep(0.56,0.79,panel));
  c+=gold*hdLine(x-0.21,0.013,w)*0.77;
  if(inside>0. && uQ>0.5 && close>0.){
    vec2 q=vec2((tu-0.5)*3.2,(fract(z*0.1375)-0.5)*4.5);
    float r=length(q);
    float a=0.55*aa;
    float dial=hdLine(r-0.71,0.016,a)+hdLine(r-0.84,0.008,a);
    float orbit=hdLine(length(q*vec2(0.65,1.45))-0.77,0.011,a);
    vec2 v=abs(q);
    float star=hdLine(min(v.x,v.y)+0.25*max(v.x,v.y)-0.158,0.016,a);
    float ray=0.;
    if(r>0.86 && r<1.05 && aa<0.10){
      float t=abs(fract(atan(q.y,q.x)*7.63944)-0.5);
      ray=hdLine(t,0.05,a*7.)*(1.-smoothstep(0.02,0.10,aa));
    }
    c+=gold*(0.28*dial+0.23*orbit+0.35*star+0.35*ray)*close;
    c+=steel*0.12*close/(1.+r*r*4.);
  }
  if(f.p.y<3. && uHitN>0.){
    float flash=0.;
    for(int i=0;i<4;i++){
      if(float(i)>=uHitN) break;
      vec4 h=uHits[i];
      vec2 q=(f.p-h.xz)*vec2(3.3,1.9);
      flash=max(flash,h.w/(1.+dot(q,q)));
    }
    c+=gold*flash*0.64;
  }
  // Leave the lake and the real 3D room visible on both sides.
  float fade=1.-smoothstep(0.23,0.39,max(x,0.));
  return vec4(c,max(inside*0.975,fade*(0.91+0.07*halo)));
}`;

// Octagonal step cut. Duplicate vertices at facet boundaries for hard
// normals. One instanced mesh serves fretted notes, opens and chord frames.
function cutStone(THREE) {
  const g = new THREE.InstancedBufferGeometry();
  const points = [];
  const outline = [[-0.64,-1],[0.64,-1],[1,-0.47],[1,0.47],
    [0.64,1],[-0.64,1],[-1,0.47],[-1,-0.47]];
  const ring = (r,z) => outline.map(([x,y]) => [x*r,y*r,z]);
  const rings = [ring(0.59,-1),ring(0.87,-0.46),ring(0.92,-0.51),
    ring(1,-0.25),ring(1,0.66),ring(0.88,1)];
  for (let i=0;i<8;i++) {
    const j=(i+1)%8;
    for (let k=1;k<rings.length;k++) {
      const a=rings[k-1], b=rings[k];
      points.push(...a[i],...b[i],...b[j], ...a[i],...b[j],...a[j]);
    }
  }
  for (let i=1;i<7;i++) {
    points.push(...rings[0][0],...rings[0][i],...rings[0][i+1]);
    points.push(...rings[5][0],...rings[5][i+1],...rings[5][i]);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  // Three mirrors the song depth axis, so visible triangles wind inward here.
  g.computeVertexNormals();
  const normals=g.getAttribute('normal');
  for (let i=0;i<normals.array.length;i++) normals.array[i]*=-1;
  return g;
}

const GEM = /* glsl */ `
vec4 hdGem(HDGem g) {
  vec3 gold=vec3(1.,0.63,0.23);
  vec3 col=g.col;
  float light=clamp(0.52+0.48*dot(g.nl,vec3(-0.5,0.82,-0.2)),0.,1.);
  vec3 c;
  if(g.kind>2.5){
    vec2 xy=abs(g.l.xy);
    float r=max(max(xy.x,xy.y),dot(xy,vec2(0.53,0.36))/0.6992);
    if(r<0.79) discard;
    return vec4(col*(0.82+g.near*0.68)+0.12*light,0.49+0.49*g.near);
  }
  if(g.kind>1.5){
    c=mix(vec3(0.22,0.094,0.035),gold,light)+vec3(0.56,0.51,0.38)*g.spec;
    c+=vec3(0.42,0.37,0.24)*step(0.98,-g.nl.z);
  }else{
    // Distinct dark and bright pavilion facets around a luminous table.
    vec2 p=g.l.xy;
    float table=step(0.995,-g.nl.z);
    float band=step(-0.45,g.l.z);
    float split=smoothstep(-0.025,0.025,p.x*p.y);
    float glint=1.-smoothstep(0.,0.17,abs(p.y-0.27+0.28*p.x));
    float body=0.11+0.85*light+0.24*split;
    c=col*body+mix(col,vec3(1.),0.66)*pow(light,6.)*0.68;
    vec3 core=col*(0.82+0.33*(1.-abs(p.y)))+vec3(0.34)*glint;
    c=mix(c,core,table);
    c=mix(c, gold*(0.22+0.86*light)+0.32*g.spec,band);
    if(g.l.z>0.) c=col*(0.16+0.46*light)+gold*0.13;
    if(g.nl.z>0.05) c=gold*1.2+0.16;
    if(g.kind<0.5){
      float d=abs(p.x)*0.53+abs(p.y)*0.36;
      float rim=max(max(abs(p.x),abs(p.y)),d/0.6992);
      float w=max(fwidth(rim),0.015);
      c*=1.-0.56*(1.-smoothstep(0.,w+0.048,abs(rim-0.80)))*min(1.,0.12/w);
      c+=mix(col,vec3(1.),0.72)*0.44*(1.-smoothstep(0.,w+0.02,abs(rim-0.58)))*min(1.,0.12/w);
    }
    c+=vec3(0.4)*g.spec+col*(g.near*0.1+g.accent*0.22);
    if(g.kind>0.5) c+=col*(0.24+0.16*cos(p.x*9.42));
  }
  c+=mix(col,vec3(1.),0.52)*(1.5*g.hit+0.23*g.hold)*uFx;
  if(g.missed>0.5) c=vec3(0.19,0.21,0.26)*(0.41+light);
  return vec4(c,1.);
}`;

const TUBE = /* glsl */ `
vec4 hdTube(HDTube t) {
  float n=max(0.,dot(t.n,normalize(t.v+vec3(-0.2,0.65,0.14))));
  float s=n*n; s*=s; s*=s;
  vec3 gold=vec3(1.,0.72,0.35);
  vec3 c=t.col*(0.64+0.49*n)+vec3(0.3)*s*s;
  if(t.kind>0.5 && t.kind<2.5) c=mix(vec3(0.21,0.19,0.17),vec3(0.84,0.81,0.71),n)+gold*s*s*0.45;
  if(t.kind>2.5) c=gold*(0.62+0.6*n)+vec3(0.42)*s;
  if(t.kind>3.5){
    float strip=abs(fract((t.wp.z+uSong*uZs)*0.55)-0.5);
    float collar=1.-smoothstep(0.026,0.055,strip);
    float sheen=pow(max(0.,t.n.y*0.74+t.n.z*0.67),12.);
    c=mix(vec3(0.055,0.058,0.085),t.col,0.22+0.45*n+0.33*collar);
    c+=vec3(1.,0.91,0.68)*sheen+gold*(0.21*uPulse*uFx+collar*0.3);
  }
  c+=mix(t.col,vec3(1.),0.6)*t.glow*uFx;
  // a string: metal in the gold of the eclipse while it sleeps
  if(t.kind<0.5) c=mix(hdSteel(t,vec3(1.,0.76,0.42)),c*hdTurns(t),t.up);
  return vec4(c,1.);
}`;

const TRAIL = /* glsl */ `
vec4 hdTrail(HDTrail r) {
  float u=abs(r.u);
  float line=1.-smoothstep(0.07,0.13+r.fu,abs(u-0.76));
  float body=1.-smoothstep(0.85,1.+r.fu,u);
  float pulse=0.5+0.5*cos(8.*(r.t-uSong));
  vec3 c=r.col*(0.28*body+0.8*line+0.38/(1.+u*u*3.));
  c+=mix(r.col,vec3(1.),0.5)*line*(0.26+0.36*r.holding*pulse);
  return vec4(c*(1.-0.85*r.missed),1.);
}`;

export default function build(K) {
  const flecks=K.emitter({max:256,life:[0.24,0.64],speed:[2.1,5.1],spread:2.05,up:1,
    toward:[-0.9,0.5],accel:[0,-5.5,0],drag:1.8,size:[0.042,0.009],shape:1,stretch:0.042,
    colA:[1.4,1.1,0.62],colB:[0.92,0.29,0.054],alpha:0.86,jitter:0.045});
  K.field({count:104,box:[-18,18,-0.6,7,1,35],vel:[0.08,0.18,-0.2],size:[0.014,0.034],
    colA:'#ffcf7f',colB:'#ff8b36',alpha:0.48,sway:0.18});
  return {
    room:observatory(K.THREE),
    sky:{glsl:SKY,textures:{uEclipse:'totality'}},
    floor:{glsl:FLOOR,rails:{offset:0.086,y:0.024,radius:0.046,color:'#ffbf55'}},gem:{glsl:GEM,cut:cutStone(K.THREE)},tube:{glsl:TUBE},trail:{glsl:TRAIL,add:true},
    haze:0,chordGlass:['#0b1924','#284358'],
    onHit(e){ flecks.burst(e.x,e.y,e.z-0.04,e.chord?5:12,e.rgb,e.dead?0.68:1); },
  };
}

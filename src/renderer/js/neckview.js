/**
 * Watch on real guitar: the song's notes on a realistic 3D guitar or bass neck, seen from the
 * player's side (Watch › Watch on real guitar, top bar of the highway).
 *
 * Gold finger dots (1 to 4, 0 for an open string) land on the beat inside a closing ring; the
 * string you pick shimmers from the fret to the bridge; bends curve the string sideways to a ghost
 * ring (½, full, release); slides leave a trail; hammer-ons and pull-offs get a small arc; vibrato
 * wobbles; a chord gets an outline and its name. A tab strip runs along the top.
 *
 * It reads the same song clock as the highway (pause, seek and speed all follow) and only reads
 * the chart: nothing is scored here. Everything it makes on the graphics card is freed on close.
 *
 *   openNeckView({ engine, toggle, tab, title, sub, onClose }) → { close }
 *   neckOpen() → true while the view is up
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { h, icon, esc } from './ui.js';

const KEY = 'stagehand.neckview';
const K = 92 / 60; // the scene counts in beats at 92 per minute; the song's seconds are scaled to that
const LOOK = 1.6; // beats of notes shown ahead
const OPEN = { guitar: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] };
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const SHAPES = {
  guitar: { L: 64.8, w0: 4.3, w12: 5.25, n: 6, frets: 22, joint: 16, cm: 0.58, body: 1, r: [0.058, 0.046, 0.036, 0.022, 0.017, 0.0135], wound: 3 },
  bass: { L: 86.4, w0: 3.9, w12: 5.3, n: 4, frets: 20, joint: 15, cm: 0.62, body: 1.22, r: [0.1, 0.085, 0.067, 0.05], wound: 4 },
};

let current = null;
export const neckOpen = () => !!current;

const loadPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
const savePrefs = (p) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (_) {}
};

const lowerBound = (arr, t) => {
  let a = 0;
  let b = arr.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (arr[m].t < t) a = m + 1;
    else b = m;
  }
  return a;
};

/** The chart's notes and chords as the scene wants them: times in beats, one list, fingers worked out. */
function prepare(tab, kind) {
  const nStr = kind === 'bass' ? 4 : 6;
  const anchors = (tab.anchors || []).slice().sort((a, b) => a.t - b.t);
  const anchorAt = (t) => {
    if (!anchors.length) return { fret: 1 };
    const i = Math.max(0, lowerBound(anchors, t + 0.0001) - 1);
    return anchors[i];
  };
  const out = [];
  const make = (x, t, sus, finger, chordName) => {
    if (!(x.s >= 0 && x.s < nStr) || !(x.f >= 0)) return;
    const slide = x.slideTo !== undefined ? x.slideTo : x.slideUnpitchTo;
    const n = { t: t * K, s: x.s, f: x.f, d: Math.max(sus || 0, 0.14) * K, g: 0 };
    if (x.f > 0) n.g = finger > 0 ? finger : Math.max(1, Math.min(4, x.f - Math.max(1, anchorAt(t).fret) + 1));
    if (slide !== undefined && slide > 0 && slide !== x.f) n.slide = slide;
    if (x.hammerOn) n.tech = 'H';
    else if (x.pullOff) n.tech = 'P';
    if (x.vibrato) n.vib = 1;
    if (chordName) n.chord = chordName;
    const pts = x.bends || [];
    if (pts.length) {
      const rel = pts[pts.length - 1].t < t - 0.05; // bend times are song times, or from the note's start
      const arr = pts.map((p) => [Math.max(0, rel ? p.t : p.t - t) * K, Math.min(3, Math.max(0, p.step))]);
      if (arr[0][0] > 0.02) arr.unshift([0, 0]);
      for (let i = 1; i < arr.length; i++) if (arr[i][0] <= arr[i - 1][0]) arr[i][0] = arr[i - 1][0] + 0.01;
      if (Math.max(...arr.map((p) => p[1])) > 0) n.bend = arr;
    } else if (x.bend > 0) n.bend = [[0, 0], [Math.max(0.08, Math.min(0.3, (sus || 0) * 0.3)) * K, Math.min(3, x.bend)]];
    out.push(n);
  };
  for (const x of tab.notes || []) make(x, x.t, x.sus, 0, null);
  for (const ce of tab.chordEvents || []) {
    const shape = (tab.chords || [])[ce.chord];
    ce.strings.forEach((x, i) => make(x, ce.t, ce.sus, shape && shape.fingers ? shape.fingers[x.s] : 0, i === 0 && shape && shape.name ? shape.name : null));
  }
  out.sort((a, b) => a.t - b.t || a.s - b.s);
  const lastOn = [];
  let maxD = 0;
  let maxF = 0;
  for (const n of out) {
    const p = lastOn[n.s];
    if (n.tech && p && n.t - p.t < 1.2 * K && n.t > p.t) n.prev = p;
    lastOn[n.s] = n;
    if (n.d > maxD) maxD = n.d;
    maxF = Math.max(maxF, n.f, n.slide || 0);
  }
  return { notes: out, maxD, maxF, anchorAt };
}

function stringNames(tab, kind) {
  return OPEN[kind].map((m, i) => {
    const nm = NOTE_NAMES[(((m + (Number(tab.tuning && tab.tuning[i]) || 0)) % 12) + 12) % 12];
    return kind === 'guitar' && i === 5 && nm === 'E' ? 'e' : nm;
  });
}

export function openNeckView({ engine, toggle, tab, title = '', sub = '', onClose } = {}) {
  if (current || !tab) return current;
  const kind = tab.type === 'bass' || tab.strings === 4 ? 'bass' : 'guitar';
  let label = loadPrefs().dots === 'fret' ? 'fret' : 'finger';
  const data = prepare(tab, kind);
  const texs = [];

  // the page: a top bar and the picture
  const back = h('button.hw-back', { type: 'button', title: 'Back (Esc)', html: `${icon('chevronLeft')}<span>Back</span>` });
  const titleBox = h('div.hw-title', { html: `<b>${esc(title)}</b><span>${esc(sub)}</span>` });
  const playBtn = h('button.hw-play', { type: 'button', title: 'Play / pause (Space)' });
  const timeEl = h('div.hw-time');
  const dotsBtn = h('button.hw-chip', { type: 'button', title: 'What the gold dots show: which finger, or which fret' });
  const top = h('div.nv-top', null, back, titleBox, h('div.hw-transport', null, playBtn, timeEl), h('span.nv-grow'), dotsBtn);
  const stageEl = h('div.nv-stage');
  const cvs = h('canvas.nv-gl');
  const tabC = h('canvas.nv-tab');
  stageEl.append(cvs, tabC);
  const root = h('div.nv-root', { role: 'dialog', 'aria-label': 'Watch on real guitar' }, top, stageEl);
  const paintDots = () => (dotsBtn.textContent = label === 'finger' ? 'Dots: finger' : 'Dots: fret');
  paintDots();
  dotsBtn.onclick = () => {
    label = label === 'finger' ? 'fret' : 'finger';
    savePrefs({ ...loadPrefs(), dots: label });
    paintDots();
  };
  document.body.append(root);

  const tc = tabC.getContext('2d');
  let win = [];
  const near = (a, b) => {
    const out = [];
    for (let i = lowerBound(data.notes, a - data.maxD); i < data.notes.length && data.notes[i].t <= b; i++) if (data.notes[i].t + data.notes[i].d >= a) out.push(data.notes[i]);
    return out;
  };

  // the scene (the neck's look is the mockup's)
  let strings = [];
  let fretNums = [];
  let camX = null;
  let anchorS = 1;
  let bgTick = 0;
  const NV = { ...SHAPES[kind] };
  NV.frets = Math.max(NV.frets, Math.min(24, data.maxF));
  NV.names = stringNames(tab, kind);

  const renderer=new THREE.WebGLRenderer({canvas:cvs,antialias:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,1,600);
  // multisampled target so edges (strings, frets, fingers) stay smooth
  const msRT=new THREE.WebGLRenderTarget(512,512,{samples:8,type:THREE.HalfFloatType});
  const composer=new EffectComposer(renderer,msRT);composer.addPass(new RenderPass(scene,camera));
  const bloom=new UnrealBloomPass(new THREE.Vector2(512,512),.42,.4,1.2);composer.addPass(bloom);composer.addPass(new OutputPass());

  // stage-coloured reflections for the metal and lacquer
  {const pm=new THREE.PMREMGenerator(renderer),env=new THREE.Scene();
   env.add(new THREE.Mesh(new THREE.SphereGeometry(60,32,16),new THREE.MeshBasicMaterial({color:0x15120f,side:THREE.BackSide})));
   for(const [c,k,p,s] of [[0xfff2dd,.9,[0,45,0],[60,1,30]],[0xffe2c0,.5,[30,30,-20],[30,1,14]],[0xd02cff,.9,[-45,8,25],[1,22,30]],[0x2c6bff,.9,[45,4,-25],[1,22,30]],[0xff2c50,.7,[10,-20,45],[30,14,1]]]){
     const m=new THREE.Mesh(new THREE.BoxGeometry(...s),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k)}));m.position.set(...p);env.add(m);}
   scene.environment=pm.fromScene(env,.06).texture;scene.environmentIntensity=.6;env.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});pm.dispose();}
  // key (soft shadows) + cool fill + warm/purple rim from behind
  const key=new THREE.DirectionalLight(0xfff0dc,2.6);key.castShadow=true;key.shadow.mapSize.set(3072,3072);
  Object.assign(key.shadow.camera,{left:-17,right:17,top:17,bottom:-17,near:1,far:120});key.shadow.bias=-.0003;key.shadow.normalBias=.03;key.shadow.radius=5;
  const fill=new THREE.DirectionalLight(0x9fb4ff,.65),rim=new THREE.DirectionalLight(0xff9a6a,1.1);
  scene.add(key,key.target,fill,fill.target,rim,rim.target,new THREE.HemisphereLight(0xa9aaff,0x3a1a10,.55));

  // ---------- textures ----------
  function canvasTex(w,h,draw,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
    const t=new THREE.CanvasTexture(c);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=16;texs.push(t);return t;}
  let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  // rosewood: long grain, pores, dark streaks; the same picture also serves as the bump map
  const woodTex=canvasTex(4096,512,(g,w,h)=>{const bgr=g.createLinearGradient(0,0,0,h);bgr.addColorStop(0,'#3a2217');bgr.addColorStop(.5,'#4a2c1c');bgr.addColorStop(1,'#33200f');g.fillStyle=bgr;g.fillRect(0,0,w,h);
    for(let i=0;i<260;i++){const y=rnd()*h,hh=4+rnd()*26;g.fillStyle=rnd()<.6?`rgba(20,8,4,${.05+rnd()*.12})`:`rgba(120,70,40,${.04+rnd()*.07})`;g.fillRect(0,y,w,hh);}
    for(let i=0;i<2600;i++){const y=rnd()*h,a=.05+rnd()*.3;g.strokeStyle=rnd()<.62?`rgba(10,4,2,${a})`:`rgba(140,90,58,${a*.5})`;g.lineWidth=.35+rnd()*1.6;
      const x0=rnd()*w,len=200+rnd()*1600;g.beginPath();g.moveTo(x0,y);for(let x=x0;x<=x0+len;x+=40)g.lineTo(x,y+Math.sin(x*.004+i)*3+Math.sin(x*.03+i*3)*.7);g.stroke();}
    for(let i=0;i<5000;i++){const x=rnd()*w,y=rnd()*h;g.fillStyle=`rgba(5,2,1,${.25+rnd()*.4})`;g.fillRect(x,y,2+rnd()*9,.6+rnd()*.7);}});
  woodTex.wrapS=woodTex.wrapT=THREE.RepeatWrapping;
  const burstTex=canvasTex(1024,1024,(g,w,h)=>{const r=g.createRadialGradient(w*.55,h*.5,10,w*.5,h*.5,w*.56);
    r.addColorStop(0,'#f6b347');r.addColorStop(.45,'#e08a2a');r.addColorStop(.75,'#9c3a12');r.addColorStop(.92,'#4a1408');r.addColorStop(1,'#220904');g.fillStyle=r;g.fillRect(0,0,w,h);
    g.globalAlpha=.07;for(let i=0;i<300;i++){g.strokeStyle=rnd()<.5?'#000':'#ffd28a';g.lineWidth=rnd()*3;g.beginPath();const y=rnd()*h;g.moveTo(0,y);g.bezierCurveTo(w*.3,y+rnd()*30-15,w*.7,y+rnd()*30-15,w,y+rnd()*20-10);g.stroke();}});
  // pearl: milky base with soft pink/green/blue swirls and fine flecks
  const pearlTex=canvasTex(512,512,(g,w,h)=>{g.fillStyle='#e9e4da';g.fillRect(0,0,w,h);
    for(let i=0;i<70;i++){const x=rnd()*w,y=rnd()*h,r=40+rnd()*110,c=['255,190,215','190,240,220','190,215,255','255,245,200'][i%4];const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,`rgba(${c},.4)`);gr.addColorStop(1,`rgba(${c},0)`);g.fillStyle=gr;g.fillRect(x-r,y-r,r*2,r*2);}
    g.lineWidth=1.2;for(let i=0;i<120;i++){g.strokeStyle=`rgba(255,255,255,${.1+rnd()*.25})`;g.beginPath();const y=rnd()*h;g.moveTo(0,y);g.bezierCurveTo(w*.3,y+rnd()*60-30,w*.7,y+rnd()*60-30,w,y+rnd()*40-20);g.stroke();}
    for(let i=0;i<500;i++){g.fillStyle=`rgba(${rnd()<.5?'120,110,100':'255,255,255'},${.1+rnd()*.2})`;g.fillRect(rnd()*w,rnd()*h,1+rnd()*2,1+rnd()*2);}});
  pearlTex.wrapS=pearlTex.wrapT=THREE.RepeatWrapping;pearlTex.repeat.set(.25,.25);
  // winding on wound strings: slanted fine stripes (bump)
  const windTex=canvasTex(64,64,(g,w,h)=>{g.fillStyle='#808080';g.fillRect(0,0,w,h);for(let i=-2;i<10;i++){const x=i*8;const gr=g.createLinearGradient(x,0,x+8,0);gr.addColorStop(0,'#fff');gr.addColorStop(.5,'#2a2a2a');gr.addColorStop(1,'#fff');g.fillStyle=gr;
    g.beginPath();g.moveTo(x,0);g.lineTo(x+8,0);g.lineTo(x+8+16,h);g.lineTo(x+16,h);g.fill();}},false);
  windTex.wrapS=windTex.wrapT=THREE.RepeatWrapping;

  // ---------- materials ----------
  const M={
   board:new THREE.MeshStandardMaterial({map:woodTex,bumpMap:woodTex,bumpScale:1.4,color:0xe0bca8,roughness:.6,envMapIntensity:.3}),
   neck:new THREE.MeshStandardMaterial({color:0x6a3418,roughness:.38,envMapIntensity:.6}),
   bind:new THREE.MeshStandardMaterial({color:0xf0e6cf,roughness:.32,envMapIntensity:.5}),
   fret:new THREE.MeshStandardMaterial({color:0xd9dbe0,metalness:1,roughness:.22,envMapIntensity:.9}),
   pearl:new THREE.MeshPhysicalMaterial({map:pearlTex,color:0xffffff,roughness:.22,iridescence:.8,iridescenceIOR:1.4,iridescenceThicknessRange:[200,550],clearcoat:1,clearcoatRoughness:.1,envMapIntensity:.6}),
   chrome:new THREE.MeshStandardMaterial({color:0xc4c7cc,metalness:1,roughness:.18,envMapIntensity:.8}),
   plain:new THREE.MeshStandardMaterial({color:0xf2f4f7,metalness:1,roughness:.2,envMapIntensity:.8}),
   wound:new THREE.MeshStandardMaterial({color:0xd6d6d2,metalness:1,roughness:.36,bumpMap:windTex,bumpScale:1.5,envMapIntensity:.8}),
   black:new THREE.MeshPhysicalMaterial({color:0x0e0e0f,roughness:.35,clearcoat:.8,clearcoatRoughness:.25,envMapIntensity:.5}),
   body:new THREE.MeshPhysicalMaterial({map:burstTex,roughness:.5,clearcoat:.55,clearcoatRoughness:.3,envMapIntensity:.35}),
   beam:new THREE.MeshBasicMaterial({color:new THREE.Color(1,.72,.18).multiplyScalar(2.4),toneMapped:false,transparent:true,opacity:.95}),
  };

  // ---------- geometry helpers ----------
  let I,fx,wAt,group;
  const shapeOf=pts=>{const s=new THREE.Shape();pts.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();return s;};
  function slab(shape,depth,mat,top,bevel=0){const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:4,curveSegments:64});
    g.rotateX(-Math.PI/2);g.translate(0,top-depth-bevel,0);const m=new THREE.Mesh(g,mat);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
  function box(sx,sy,sz,mat,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
  function cyl(r,h,mat,x,y,z,axis){const g=new THREE.CylinderGeometry(r,r,h,16);if(axis==='z')g.rotateX(Math.PI/2);if(axis==='x')g.rotateZ(Math.PI/2);
    const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}

  // string geometry: low E at -z, high e at +z (treble side)
  const sz=(s,x)=>{const sp=wAt(x)-.75;return -sp/2+s*sp/(I.n-1);};
  const sh=x=>.27+.3*Math.min(x,I.L)/I.L;
  const dotX=fr=>fr<=.001?-.7:fx(fr)-.36*(fx(fr)-fx(fr-1));
  const dirOf=s=>s>=2?-1:1; // treble strings are pushed toward the low strings
  class SCurve extends THREE.Curve{constructor(f,a,b){super();this.f=f;this.a=a;this.b=b;}getPoint(t,o=new THREE.Vector3()){return this.f(this.a+(this.b-this.a)*t,o);}}

  function rrect(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
  function rbox(sx,sy,sz_,mat,x,y,z,r=.2){const g=new THREE.ExtrudeGeometry(rrect(sx,sz_,Math.min(r,sx/2-.01,sz_/2-.01)),{depth:sy-r*1.2,bevelEnabled:true,bevelThickness:r*.6,bevelSize:r*.6,bevelSegments:3,curveSegments:6});
    g.rotateX(-Math.PI/2);g.translate(0,-(sy-r*1.2)/2+ (sy-r*1.2)/2*0,0);g.computeBoundingBox();const c=(g.boundingBox.max.y+g.boundingBox.min.y)/2;g.translate(0,-c,0);
    const m=new THREE.Mesh(g,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;group.add(m);return m;}
  function build(){
    if(group){scene.remove(group);group.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
    group=new THREE.Group();group.scale.z=-1;scene.add(group);
    fx=n=>I.L*(1-Math.pow(2,-n/12));wAt=x=>I.w0+(I.w12-I.w0)*Math.max(x,0)/(I.L/2);
    const xe=fx(I.frets)+.6,w0=I.w0,we=wAt(xe),L=I.L;
    woodTex.repeat.set(1/xe*1.6,1/7);woodTex.offset.set(0,.5);
    // fretboard, binding, neck
    slab(shapeOf([[0,-w0/2],[xe,-we/2],[xe,we/2],[0,w0/2]]),.55,M.board,0);
    for(const sg of [1,-1])slab(shapeOf([[0,sg*w0/2],[xe,sg*we/2],[xe,sg*(we/2+.19)],[0,sg*(w0/2+.19)]]),.58,M.bind,.012);
    slab(shapeOf([[-1,-w0/2],[xe+2,-we/2],[xe+2,we/2],[-1,w0/2]]),2.3,M.neck,-.5,.25);
    // headstock and tuners (on the low-string side)
    const hs=I.n===6?18:21;
    slab(shapeOf([[0,-w0/2],[-2,-w0/2-.5],[-hs,-w0/2-1],[-hs,w0/2+3.6],[-2,w0/2+.6],[0,w0/2]]),1.4,M.black,-.15,.25);
    rbox(.55,.6,w0+.35,M.bind,-.28,.18,0,.12);
    // frets: crowned wire with rounded ends
    for(let n=1;n<=I.frets;n++){const x=fx(n),len=wAt(x)+.1;const g=new THREE.CapsuleGeometry(.078,len,6,14);g.rotateX(Math.PI/2);
      const m=new THREE.Mesh(g,M.fret);m.position.set(x,.03,0);m.castShadow=m.receiveShadow=true;group.add(m);}
    // pearl block inlays
    for(const n of [3,5,7,9,12,15,17,19,21]){if(n>I.frets)continue;const a=fx(n-1),b=fx(n),sp=b-a,w=wAt((a+b)/2),hh=w*(n===12?.41:.3);
      const sh_=shapeOf([[a+sp*.26,-hh],[b-sp*.26,-hh],[b-sp*.36,hh],[a+sp*.26,hh]]);
      const g=new THREE.ExtrudeGeometry(sh_,{depth:.02,bevelEnabled:true,bevelThickness:.02,bevelSize:.06,bevelSegments:2});g.rotateX(-Math.PI/2);
      const m=new THREE.Mesh(g,M.pearl);m.position.y=.0;m.receiveShadow=true;group.add(m);}
    // body with glossy finish and cream binding
    const j=fx(I.joint),k=I.body,P=(x,y)=>[j+x*k,y*k];
    const bs=new THREE.Shape();bs.moveTo(...P(0,3.4));
    bs.bezierCurveTo(...P(-4,7),...P(-2,14.5),...P(7,15.6));bs.bezierCurveTo(...P(14,16.6),...P(17,13),...P(21,14));
    bs.bezierCurveTo(...P(30,16.8),...P(43,17.2),...P(43,0));bs.bezierCurveTo(...P(43,-17.2),...P(30,-16.6),...P(21,-14));
    bs.bezierCurveTo(...P(16.5,-12.6),...P(13,-15),...P(7,-14.2));bs.bezierCurveTo(...P(3,-13.6),...P(1.2,-10),...P(2.6,-6));
    bs.bezierCurveTo(...P(3.4,-4),...P(1.2,-3.4),...P(0,-3.4));
    const cx=j+21*k,cy=0,bp=bs.getPoints(48).map(p=>[cx+(p.x-cx)*1.022,cy+(p.y-cy)*1.022]);
    slab(shapeOf(bp),4.2,M.bind,-1.55,0);
    slab(bs,4.6,M.body,-1.35,.7);
    burstTex.repeat.set(1/(47*k),1/(36*k));burstTex.offset.set(-(j-4*k)/(47*k),.5);
    // pickups: bezel, two coils, two rows of pole pieces
    const ps=I.n===6?[xe+3,L-5.2]:[L-17,L-9];
    for(const px of ps){const spp=(wAt(px)-.75)/(I.n-1),zl=spp*(I.n-1)+2.6;
      rbox(4.9,.55,zl+.8,M.black,px,-1.1,0,.25);
      for(const dx of [-1.1,1.1]){rbox(1.9,.36,zl,M.black,px+dx,-.72,0,.14);
        for(let s=0;s<I.n;s++){cyl(.2,.2,M.chrome,px+dx,-.5,sz(s,px),'y');}}
      for(const zz of [-1,1])cyl(.22,.1,M.chrome,px,-.78,zz*(zl/2+.1),'y');}
    // bridge with saddles + posts, and a tailpiece
    const sp0=(wAt(L)-.75)/(I.n-1),zb=sp0*(I.n-1)+2.4;
    rbox(1.1,.9,zb,M.chrome,L+.4,-.7,0,.18);
    for(let s=0;s<I.n;s++){rbox(.8,.5,.75,M.chrome,L,-.02,sz(s,L),.12);cyl(.07,.7,M.chrome,L+.1,.05,sz(s,L)+.1,'y');}
    for(const zz of [-1,1]){cyl(.3,1.3,M.chrome,L,-.6,zz*(zb/2+.6),'y');}
    rbox(1.6,1,zb+1.6,M.chrome,L+5.2,-.85,0,.3);
    // strings behind the nut, to the tuners
    const lowS=[];
    for(let s=0;s<I.n;s++){const px=-4-s*(I.n===6?2.4:3.6),pz=-(w0/2+2.4);
      cyl(.34,1.0,M.chrome,px,.4,pz,'y');cyl(.2,1.6,M.chrome,px,.2,pz-.9,'z');rbox(.9,.45,1.5,M.chrome,px,.15,pz-1.9,.18);
      const a=new THREE.Vector3(0,sh(0),sz(s,0)),b=new THREE.Vector3(px,.6,pz);
      const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a,b),8,I.r[s]*1.25,6),s<I.wound?M.wound:M.plain);m.castShadow=true;group.add(m);}
    windTex.repeat.set((L+5)/(I.r[0]*1.1)/8,1);
    strings=[];for(let s=0;s<I.n;s++){const m=new THREE.Mesh(undefined,s<I.wound?M.wound:M.plain);m.castShadow=true;group.add(m);strings.push({m,key:'-'});}
    // fret number column on the treble side
    fretNums=[];for(let n=1;n<=I.frets;n++){const sp=sprite(),x=(fx(n-1)+fx(n))/2;sp.position.set(x,.3,-(wAt(x)/2+1.5));fretNums.push(sp);group.add(sp);}
    pool.forEach(p=>group.add(p));ribs.forEach(r=>group.add(r.mesh));
  }

  // ---------- sprites (dots, labels) ----------
  const texCache={};
  function tex(key,w,h,draw){return texCache[key]||(texCache[key]=canvasTex(w,h,draw));}
  const CS=384,CR=150,CK=2*CR/CS; // coin texture size, coin radius, share of the picture the coin fills
  function coinTex(kind,txt){return tex('c'+kind+txt,CS,CS,(g)=>{const c=CS/2,r=CR;
    g.fillStyle='rgba(0,0,0,.6)';g.beginPath();g.arc(c,c,r+16,0,7);g.fill();   // dark outline: contrast on any wood
    if(kind==='gold'){const gr=g.createRadialGradient(c-52,c-62,6,c,c,r);gr.addColorStop(0,'#fffbe0');gr.addColorStop(.28,'#ffd852');gr.addColorStop(.74,'#e2a21a');gr.addColorStop(1,'#a2660a');
      g.fillStyle=gr;g.beginPath();g.arc(c,c,r,0,7);g.fill();g.lineWidth=9;g.strokeStyle='#6b4304';g.beginPath();g.arc(c,c,r-4,0,7);g.stroke();
      g.lineWidth=9;g.lineCap='round';g.strokeStyle='rgba(255,255,255,.6)';g.beginPath();g.arc(c,c,r-24,Math.PI*1.08,Math.PI*1.5);g.stroke();g.fillStyle='#3a2400';}
    else if(kind==='next'){g.fillStyle='#1b1610';g.beginPath();g.arc(c,c,r,0,7);g.fill();g.lineWidth=18;g.strokeStyle='#f2b93b';g.beginPath();g.arc(c,c,r-9,0,7);g.stroke();g.fillStyle='#ffd878';}
    else{g.fillStyle='rgba(22,20,18,.95)';g.beginPath();g.arc(c,c,r,0,7);g.fill();g.lineWidth=14;g.strokeStyle='#d2c9b6';g.beginPath();g.arc(c,c,r-7,0,7);g.stroke();g.fillStyle='#f0e9db';}
    g.font=`900 ${txt.length>1?124:168}px system-ui,Segoe UI,sans-serif`;g.textAlign='center';g.textBaseline='middle';
    if(kind==='gold'){g.fillStyle='rgba(255,244,190,.75)';g.fillText(txt,c,c+13);g.fillStyle='#3a2400';}
    g.fillText(txt,c,c+10);});}
  function numTex(n,hot){return tex('n'+n+hot,160,128,(g)=>{g.font=`${hot?900:700} ${hot?104:74}px system-ui,Segoe UI,sans-serif`;g.textAlign='center';g.textBaseline='middle';
    g.shadowColor='rgba(0,0,0,.9)';g.shadowBlur=10;g.fillStyle=hot?'#ffc847':'#d9d0c0';g.fillText(n,80,68);});}
  function pillTex(t,sm){return tex('p'+t+sm,512,128,(g,w,h)=>{let fs=sm?64:60;g.font=`800 ${fs}px system-ui,Segoe UI,sans-serif`;while(g.measureText(t).width+70>w-12&&fs>20){fs-=2;g.font=`800 ${fs}px system-ui,Segoe UI,sans-serif`;}const tw=g.measureText(t).width+(sm?46:70),x=(w-tw)/2;
    g.fillStyle='rgba(22,17,10,.92)';g.beginPath();g.roundRect(x,14,tw,h-28,(h-28)/2);g.fill();g.lineWidth=6;g.strokeStyle='#e6b13a';g.stroke();
    g.fillStyle='#ffd877';g.textAlign='center';g.textBaseline='middle';g.fillText(t,w/2,h/2+3);});}
  function glowTex(){return tex('glow',128,128,(g)=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,244,200,1)');r.addColorStop(.25,'rgba(255,210,100,.55)');r.addColorStop(1,'rgba(255,170,40,0)');g.fillStyle=r;g.fillRect(0,0,128,128);});}
  function shadowTex(){return tex('shadow',128,128,(g)=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(0,0,0,.85)');r.addColorStop(.55,'rgba(0,0,0,.5)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,128,128);});}
  // the marker where a bend or slide must arrive: dashed ring, or a solid bright ring once it has been reached
  function ghostTex(lock){return tex('ghost'+lock,CS,CS,(g)=>{const c=CS/2,r=CR;
    g.fillStyle=lock?'rgba(255,205,80,.35)':'rgba(255,205,80,.10)';g.beginPath();g.arc(c,c,r,0,7);g.fill();
    g.lineWidth=lock?20:14;g.strokeStyle=lock?'#ffe08a':'#f0c050';g.lineCap='round';if(!lock)g.setLineDash([34,26]);g.beginPath();g.arc(c,c,r-8,0,7);g.stroke();});}
  function tagTex(t){return tex('tag'+t,128,128,(g)=>{g.fillStyle='rgba(20,15,8,.92)';g.beginPath();g.arc(64,64,52,0,7);g.fill();g.lineWidth=7;g.strokeStyle='#f0b93f';g.stroke();
    g.font='900 64px system-ui,Segoe UI,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#ffd877';g.fillText(t,64,68);});}
  function sprite(){const s=new THREE.Sprite(new THREE.SpriteMaterial({depthTest:false,depthWrite:false,toneMapped:false,transparent:true}));s.renderOrder=10;return s;}
  const pool=Array.from({length:200},sprite);
  let used=0;
  function put(t,x,y,z,size,op=1,glow=1,order=10,aspect=1,add=false){const s=pool[used++];if(!s)return;s.visible=true;s.material.map=t;s.material.opacity=op;s.material.blending=add?THREE.AdditiveBlending:THREE.NormalBlending;
    s.material.color.setScalar(glow);s.position.set(x,y,z);s.scale.set(size*aspect,size,1);s.renderOrder=order;}

  // ---------- ribbons: soft glowing lines that always face the camera (string glow, trails, arcs, rings, outlines) ----------
  const RIBN=64,RIBP=96,ribs=[];let ribUsed=0;
  const camL=new THREE.Vector3(),camR=new THREE.Vector3(),camU=new THREE.Vector3(),_T=new THREE.Vector3(),_S=new THREE.Vector3(),_V=new THREE.Vector3();
  {const mat=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthTest:false,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
   const idx=[];for(let k=0;k<RIBP-1;k++)for(let j=0;j<3;j++){const a=k*4+j,b=a+1,c=a+4,d=a+5;idx.push(a,b,c,b,d,c);}
   for(let i=0;i<RIBN;i++){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(RIBP*12),3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(RIBP*16),4).setUsage(THREE.DynamicDrawUsage));g.setIndex(idx);
    const mesh=new THREE.Mesh(g,mat);mesh.frustumCulled=false;mesh.visible=false;ribs.push({mesh,g});}}
  const GOLD=[1.9,1.3,.33],HOTG=[2.6,2.1,1.1];
  // pts: points of the line; hw: half width (number or fn(u)); al: opacity (number or fn(u)); fe: how soft the edges are
  function ribbon(pts,hw,rgb,al,order=8,fe=.5){const r=ribs[ribUsed];if(!r)return;const n=Math.min(pts.length,RIBP);if(n<2)return;ribUsed++;
    const P=r.g.attributes.position.array,C=r.g.attributes.color.array,off=[-1,-(1-fe),1-fe,1];
    for(let i=0;i<n;i++){const a=pts[Math.max(0,i-1)],b=pts[Math.min(n-1,i+1)];_T.subVectors(b,a);_V.subVectors(camL,pts[i]);_S.crossVectors(_T,_V);if(_S.lengthSq()<1e-12)_S.copy(camU);_S.normalize();
      const u=i/(n-1),w=typeof hw==='function'?hw(u):hw,A=typeof al==='function'?al(u):al;
      for(let j=0;j<4;j++){const k=i*4+j;P[k*3]=pts[i].x+_S.x*w*off[j];P[k*3+1]=pts[i].y+_S.y*w*off[j];P[k*3+2]=pts[i].z+_S.z*w*off[j];
        C[k*4]=rgb[0];C[k*4+1]=rgb[1];C[k*4+2]=rgb[2];C[k*4+3]=(j===0||j===3)?0:A;}}
    r.g.attributes.position.needsUpdate=true;r.g.attributes.color.needsUpdate=true;r.g.setDrawRange(0,(n-1)*18);r.mesh.visible=true;r.mesh.renderOrder=order;}
  function circlePts(c,R,seg=40,a0=0,a1=Math.PI*2){const o=[];for(let i=0;i<=seg;i++){const a=a0+(a1-a0)*i/seg;o.push(new THREE.Vector3().copy(c).addScaledVector(camR,Math.cos(a)*R).addScaledVector(camU,Math.sin(a)*R));}return o;}
  // outline round a group of dots: convex hull pushed outward by R with round corners (points in the neck's x and z)
  function hullOutline(pts,R,y){const q=pts.map(p=>[p.x,p.z]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    const lo=[],up=[];for(const p of q){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
    for(const p of q.slice().reverse()){while(up.length>1&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
    const h=lo.slice(0,-1).concat(up.slice(0,-1)),m=h.length,out=[];
    for(let i=0;i<m;i++){const a=h[(i+m-1)%m],b=h[i],c=h[(i+1)%m];
      const a0=Math.atan2(-(b[0]-a[0]),b[1]-a[1]),a1=Math.atan2(-(c[0]-b[0]),c[1]-b[1]);let da=a1-a0;while(da<0)da+=Math.PI*2;
      const st=Math.max(2,Math.ceil(da/.3));for(let k=0;k<=st;k++){const an=a0+da*k/st;out.push(new THREE.Vector3(b[0]+R*Math.cos(an),y,b[1]+R*Math.sin(an)));}}
    out.push(out[0].clone());return out;}

  // ---------- note state ----------
  const ease=u=>u*u*(3-2*u),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function nFret(n,now){if(n.slide==null)return n.f;return n.f+(n.slide-n.f)*ease(clamp(((now-n.t)-.1*n.d)/(.7*n.d),0,1));}
  // the bend in semitones (without vibrato), and with vibrato
  function bendOnly(n,now){const u=now-n.t,p=n.bend;let b=0;
    if(p){if(u<=p[0][0])b=p[0][1];else if(u>=p[p.length-1][0])b=p[p.length-1][1];
      else for(let i=1;i<p.length;i++)if(u<p[i][0]){b=p[i-1][1]+(p[i][1]-p[i-1][1])*ease((u-p[i-1][0])/(p[i][0]-p[i-1][0]));break;}}
    return b;}
  function nBend(n,now){let b=bendOnly(n,now);const u=now-n.t;if(n.vib&&u>.25)b+=.9*Math.sin((u-.25)*Math.PI*7)*clamp((u-.25)/.4,0,1);return b;}
  // the next bend move still to come (or just reached): where the string must go and when
  function bendGoal(n,now){const P=n.bend;if(!P)return null;const u=now-n.t;
    for(let i=1;i<P.length;i++){if(P[i][1]===P[i-1][1])continue;let fin=true;for(let k=i+1;k<P.length;k++)if(P[k][1]!==P[k-1][1])fin=false;
      if(u<P[i][0]+(fin?n.d:.35))return{from:P[i-1][1],to:P[i][1],t1:P[i][0]};}
    return null;}
  function activeOn(s,now){let a=null;for(const n of win)if(n.s===s&&now>=n.t&&now<n.t+n.d)a=n;return a;}
  // a string's shape: pressed onto its fret, pushed sideways in a smooth curve by a bend, shimmering after it's picked
  const KB=11;
  function stringFn(s,st){const L=I.L;return (x,o)=>{let y=sh(x),z=sz(s,x);
    if(st&&st.fr>0){const xF=fx(st.fr),yF=.13;y=x<=xF?sh(0)+(yF-sh(0))*(x/xF):yF+(sh(L)-yF)*clamp((x-xF)/(L-xF),0,1);
      if(st.off){const xd=dotX(st.fr),xx=Math.min(x,L),a=xx/xd,b=(L-xx)/(L-xd);z+=st.off*(-Math.log(Math.exp(-KB*a)+Math.exp(-KB*b))/KB)/(1-Math.log(2)/KB);}}
    if(st&&st.amp){const x0=st.fr>0?fx(st.fr):0;if(x>x0&&x<L){const w=Math.sin(Math.PI*(x-x0)/(L-x0));y+=st.amp*w*.5;z+=st.amp*w;}}
    if(x>L)y=sh(L)-(x-L)*.12;return o.set(x,y,z);};}

  // ---------- background: stage lights and crowd ----------
  const bgC=document.createElement('canvas');bgC.width=640;bgC.height=640;const bg=bgC.getContext('2d');
  const bgTex=new THREE.CanvasTexture(bgC);texs.push(bgTex);bgTex.colorSpace=THREE.SRGBColorSpace;scene.background=bgTex;
  const crowd=[];for(let i=0;i<46;i++)crowd.push([i/45,rnd(),rnd()]);
  function drawBg(sec){const w=640,h=640;const gr=bg.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#1d120b');gr.addColorStop(.6,'#0c070a');gr.addColorStop(1,'#050307');
    bg.globalCompositeOperation='source-over';bg.filter='none';bg.fillStyle=gr;bg.fillRect(0,0,w,h);
    bg.globalCompositeOperation='lighter';bg.filter='blur(10px)';
    const beams=[[.12,'90,70,255',0],[.3,'255,60,170',1.3],[.5,'255,235,210',2.1],[.68,'190,60,255',3],[.86,'255,50,80',4.2],[.98,'70,120,255',5]];
    for(const [bx,c,ph] of beams){const a=Math.sin(sec*.35+ph)*.32,x0=bx*w,y0=h*1.02,len=h*1.15,spr=.09;
      const g=bg.createLinearGradient(x0,y0,x0+Math.sin(a)*len,y0-Math.cos(a)*len);g.addColorStop(0,`rgba(${c},.75)`);g.addColorStop(1,`rgba(${c},0)`);
      bg.fillStyle=g;bg.beginPath();bg.moveTo(x0,y0);bg.lineTo(x0+Math.sin(a-spr)*len,y0-Math.cos(a-spr)*len);bg.lineTo(x0+Math.sin(a+spr)*len,y0-Math.cos(a+spr)*len);bg.fill();}
    bg.globalCompositeOperation='source-over';bg.filter='none';bg.fillStyle='#030203';
    for(const [px,r1,r2] of crowd){const x=px*w,top=h*(.9+r1*.04)+Math.sin(sec*2.2+r2*9)*2;bg.beginPath();bg.arc(x,top,9+r2*4,0,7);bg.fill();bg.fillRect(x-14,top+6,28,h);
      if(r1>.72){bg.lineWidth=6;bg.strokeStyle='#030203';bg.beginPath();bg.moveTo(x+8,top+10);bg.lineTo(x+16+r2*8,top-34-Math.sin(sec*3+r2*7)*6);bg.stroke();}}
    bgTex.needsUpdate=true;}

  // ---------- tab strip ----------
  function drawTab(now){const d=Math.min(2,devicePixelRatio||1),w=tabC.clientWidth,h=tabC.clientHeight;
    if(tabC.width!==Math.round(w*d)||tabC.height!==Math.round(h*d)){tabC.width=w*d;tabC.height=h*d;}
    tc.setTransform(d,0,0,d,0,0);tc.clearRect(0,0,w,h);
    const gr=tc.createLinearGradient(0,0,0,h);gr.addColorStop(0,'rgba(8,6,4,.92)');gr.addColorStop(.8,'rgba(8,6,4,.75)');gr.addColorStop(1,'rgba(8,6,4,0)');tc.fillStyle=gr;tc.fillRect(0,0,w,h);
    const n=I.n,top=h*.2,gap=(h*.68)/(n-1),px=w*.3,ppb=Math.min(w/7,h*1.3),fs=clamp(gap*1.05,11,22);
    tc.font=`600 ${fs*.6}px system-ui`;tc.textAlign='left';tc.textBaseline='middle';
    for(let i=0;i<n;i++){const s=n-1-i,y=top+i*gap;tc.fillStyle='#6d6556';tc.fillText(I.names[s],8,y);tc.strokeStyle='rgba(200,190,170,.18)';tc.lineWidth=1;tc.beginPath();tc.moveTo(26,y);tc.lineTo(w,y);tc.stroke();}
    tc.strokeStyle='rgba(242,185,59,.9)';tc.lineWidth=2;tc.beginPath();tc.moveTo(px,top-gap*.6);tc.lineTo(px,top+gap*(n-.4));tc.stroke();
    tc.textAlign='center';
    for(const nt of near(now-1.5,now+(w-px)/ppb+1.5)){const x=px+(nt.t-now)*ppb;if(x<20||x>w+40)continue;const y=top+(n-1-nt.s)*gap,act=now>=nt.t&&now<nt.t+nt.d,past=nt.t+nt.d<=now;
      const col=act?'#ffc847':past?'rgba(200,190,170,.35)':'#efe9dd';tc.font=`800 ${fs}px system-ui`;
      const t=String(nt.f),tw=tc.measureText(t).width;tc.fillStyle='rgba(8,6,4,.95)';tc.fillRect(x-tw/2-3,y-fs*.55,tw+6,fs*1.1);tc.fillStyle=col;tc.fillText(t,x,y+1);
      tc.strokeStyle=col;tc.fillStyle=col;tc.lineWidth=1.6;tc.font=`700 ${fs*.5}px system-ui`;
      if(nt.bend){const up=nt.bend[0][1]<nt.bend[nt.bend.length-1][1],amt=Math.max(...nt.bend.map(b=>b[1])),lb=amt>=2?'full':'½';
        tc.beginPath();if(up){tc.moveTo(x+tw/2+2,y);tc.quadraticCurveTo(x+tw/2+12,y,x+tw/2+12,y-gap*.9);}else{tc.moveTo(x-tw/2-10,y-gap*.9);tc.quadraticCurveTo(x-tw/2-10,y,x-tw/2-2,y);}tc.stroke();
        if(up){tc.fillText(lb,x+tw/2+12,y-gap*1.15);}}
      if(nt.vib){tc.beginPath();for(let i=0;i<=16;i++)tc.lineTo(x-8+i*1.6,y-fs*.85+Math.sin(i*1.4)*2);tc.stroke();}
      if(nt.slide!=null){tc.fillText('╱ '+nt.slide,x+tw/2+fs*.8,y);}
      if(nt.tech)tc.fillText(nt.tech==='H'?'h':'p',x-tw/2-5,y+fs*.75);}
  }
  const v3=new THREE.Vector3();
  const AP=1.1; // beats the timing ring takes to close on a dot
  const spcAt=x=>(wAt(x)-.75)/(I.n-1);
  const ampName=a=>a>=3?'1½':a>=2?'full':'½';
  function techLabel(n){let t=null;
    if(n.bend){const P=n.bend,a=P[0][1],mx=Math.max(...P.map(b=>b[1])),e=P[P.length-1][1];
      t=a>0?(e<a?'pre-bend + release':'pre-bend '+ampName(a)):(e<mx?'bend + release':ampName(mx)+' bend');
      if(a===0&&e===mx&&mx<2)t='½ bend';}
    if(n.vib)t=t?t+' + vibrato':'vibrato';
    return t||(n.tech==='H'?'hammer-on':n.tech==='P'?'pull-off':n.chord||(n.slide!=null?'slide':null));}
  const _a=new THREE.Vector3(),_b=new THREE.Vector3(),_c=new THREE.Vector3();

  const NV_CAM = { fov: 34, x: 16, y: 20, z: 22, ux: 0, uy: 1, uz: 0 };
  // one picture: songT in seconds; dt and sec in real seconds
  function frame(songT, dt, sec) {
    const now = songT * K;
    win = near(now - 0.3, now + LOOK + 0.05);
    const a = Math.max(1, data.anchorAt(songT).fret);
    if (camX === null) anchorS = a;
    anchorS += (a - anchorS) * Math.min(1, dt * 4);
    const tgt = fx(anchorS + 1.5);
    camX = camX === null ? tgt : camX + (tgt - camX) * Math.min(1, dt * 3);
    const look = new THREE.Vector3(camX + 2, 0, -1.2);
    // the player's own view: eyes above the thick-string edge and toward the body, looking down
    // along the neck, so the fretboard is seen at a steep slant, not flat as on a lap
    camera.fov = NV_CAM.fov * Math.max(1, Math.min(1.8, 1.78 / Math.max(0.5, camera.aspect)));
    camera.updateProjectionMatrix();
    camera.position.copy(look).add(v3.set(NV_CAM.x, NV_CAM.y, NV_CAM.z));
    camera.up.set(NV_CAM.ux, NV_CAM.uy, NV_CAM.uz).normalize();
    camera.lookAt(look);
  
  camera.updateMatrixWorld();const me=camera.matrixWorld.elements;
    camL.set(camera.position.x,camera.position.y,-camera.position.z);camR.set(me[0],me[1],-me[2]);camU.set(me[4],me[5],-me[6]);
    key.position.set(camX+27,36,12);key.target.position.set(camX+2,0,0);
    fill.position.set(camX-20,20,-24);fill.target.position.set(camX,0,0);rim.position.set(camX-10,12,28);rim.target.position.set(camX,0,0);
    if((bgTick++&1)===0)drawBg(sec);
    ribs.forEach(r=>r.mesh.visible=false);ribUsed=0;pool.forEach(p=>p.visible=false);used=0;
    // strings: the part from the pressed fret to the bridge shimmers; the part behind the fret stays still
    for(let s=0;s<I.n;s++){const n=activeOn(s,now);let st=null;
      if(n){const age=now-n.t,fr=nFret(n,now),env=Math.max(.14,Math.exp(-age*2.2))*clamp((n.t+n.d-now)/.2,0,1);
        st={fr:fr>0?fr:0,off:dirOf(s)*nBend(n,now)*I.cm,amp:.2*env*Math.sin(sec*44+s*1.7),env};}
      const k=st?`${st.fr.toFixed(3)}|${st.off.toFixed(3)}|${st.amp.toFixed(3)}`:'';const S=strings[s];S.st=st;S.n=n;
      if(k!==S.key){S.key=k;if(S.m.geometry)S.m.geometry.dispose();S.m.geometry=new THREE.TubeGeometry(new SCurve(stringFn(s,st),0,I.L+5),220,I.r[s]*1.7,8);}}
    // glow of every picked string: a soft blurred envelope that decays, with a bright core
    for(let s=0;s<I.n;s++){const S=strings[s],st=S.st;if(!st)continue;const x0=st.fr>0?dotX(st.fr):0,f=stringFn(s,{fr:st.fr,off:st.off,amp:0}),pts=[];
      for(let i=0;i<=56;i++){const x=x0+(I.L-x0)*i/56;f(x,_a);pts.push(new THREE.Vector3(_a.x,_a.y+.04,_a.z));}
      const A=.3*st.env,fl=u=>.8+.2*Math.sin(sec*58-u*9+s),r=I.r[s];
      ribbon(pts,u=>.12+A*1.7*Math.sin(Math.PI*u)**.7,GOLD,u=>.09*(.3+st.env)*fl(u),7,.9);
      ribbon(pts,u=>r*1.2+A*.7*Math.sin(Math.PI*u)**.7,GOLD,u=>.24*(.3+.7*st.env)*fl(u),8,.7);
      ribbon(pts,r*.95+.015,GOLD,.85*(.6+.4*st.env),9,.3);}
    // ---- dots ----
    const items=[],hot=new Set();
    for(const n of win){if(!(n.t-now<LOOK&&now<n.t+n.d+.15))continue;
      const act=now>=n.t&&now<n.t+n.d,past=now>=n.t+n.d,dtA=n.t-now,fr=nFret(n,now);if(act)hot.add(Math.round(fr));
      const st=n.f>0?{fr,off:dirOf(n.s)*nBend(n,now)*I.cm,amp:0}:null,sf=stringFn(n.s,st),x=dotX(fr);
      items.push({n,act,past,dtA,fr,x,sf,st,p:sf(x,new THREE.Vector3())});}
    const live=items.filter(i=>!i.past),nextT=Math.min(...live.filter(i=>i.dtA>0).map(i=>i.n.t));
    // size every dot to the string spacing, then shrink any that would touch a neighbour (chords sit side by side without overlapping)
    for(const it of live){const chord=live.some(o=>o!==it&&Math.abs(o.n.t-it.n.t)<1e-6),sp=spcAt(it.x);it.base=(chord?sp*.94:Math.min(2.2,sp*1.75))*(!it.act&&it.n.t!==nextT&&!chord?.85:1);it.fit=1;}
    for(const a of live)for(const b of live){if(a===b)continue;const d=Math.hypot(a.p.x-b.p.x,a.p.z-b.p.z);if(d<.35)continue;a.fit=Math.min(a.fit,Math.max(.4,2*d*.8/(a.base+b.base)));}
    for(const it of items){const goal=it.past?(it.n.sm||it.base):it.base*it.fit;it.n.sm=it.n.sm==null||it.n.t-now>LOOK-.05?goal:it.n.sm+(goal-it.n.sm)*Math.min(1,dt*10);it.size=it.n.sm;}
    const byT={};for(const it of live)(byT[it.n.t.toFixed(3)]||(byT[it.n.t.toFixed(3)]=[])).push(it);
    let pill=null,pillAt=null;
    for(const it of items){const {n,act,past,dtA,fr,x,sf,st,p}=it,hitAge=now-n.t;
      const kind=act?'gold':(n.t===nextT?'next':'dim'),txt=label==='finger'?String(n.g||0):String(Math.round(fr));
      const op=act?1:dtA>0?clamp(1.5-dtA/LOOK,.8,1):clamp(1-(now-n.t-n.d)/.15,0,1);
      const covered=!act&&!past&&live.some(o=>o.act&&o.n.s===n.s&&Math.hypot(o.p.x-p.x,o.p.z-p.z)<.5*it.size),sAct=live.some(o=>o.act&&o.n.s===n.s);
      const pop=act&&hitAge<.3?1+.34*Math.pow(1-hitAge/.3,2):1,dia=it.size*pop,py=p.y+.55;
      // pressed string: a bright spot where the string meets the fret wire
      if(act&&n.f>0){const xF=fx(fr);sf(xF,_a);put(glowTex(),_a.x,_a.y+.12,_a.z,dia*.95,.75,1,10,1,true);}
      // path of a slide, shown ahead of time, plus the place it ends
      if(n.slide!=null&&!past){const x1=dotX(n.slide),x0=dotX(n.f),ss={fr:n.slide,off:0,amp:0},sf2=stringFn(n.s,ss),pts=[],tr=[];
        for(let i=0;i<=24;i++){sf2(x0+(x1-x0)*i/24,_a);pts.push(new THREE.Vector3(_a.x,_a.y+.55,_a.z));}
        ribbon(pts,.055,GOLD,.17*op,9,.6);
        if(act&&x>x0+.05){for(let i=0;i<=24;i++){const xx=x0+(x-x0)*i/24;sf(xx,_a);tr.push(new THREE.Vector3(_a.x,_a.y+.55,_a.z));}
          ribbon(tr,u=>.05+.16*u,GOLD,u=>.9*u,13,.55);}
        sf2(x1,_a);put(ghostTex(0),_a.x,_a.y+.55,_a.z,dia*.95/CK,.8*op,1,12);}
      // hammer-on / pull-off: a small arc from the previous dot, labelled h or p
      if(n.tech&&n.prev&&!past&&(act||!sAct)&&(act||dtA<.5)){const q=n.prev,qf=q.f>0?{fr:q.f,off:0,amp:0}:null,qp=stringFn(q.s,qf)(dotX(nFret(q,q.t)),_b);
        const A=new THREE.Vector3(_b.x,_b.y+.55,_b.z),B=new THREE.Vector3(p.x,py,p.z),M=A.clone().add(B).multiplyScalar(.5);M.y+=A.distanceTo(B)*.55+.9;
        const pts=new THREE.QuadraticBezierCurve3(A,M,B).getPoints(28);ribbon(pts,.07,GOLD,.95*op,13,.5);
        const m=new THREE.Vector3().copy(A).multiplyScalar(.25).addScaledVector(M,.5).addScaledVector(B,.25);
        put(tagTex(n.tech==='H'?'h':'p'),m.x,m.y,m.z,.95,op,1,17);}
      // bends: a ghost marker where the string has to reach, filling and locking in when it gets there
      if(n.bend&&!past&&(act||(!sAct&&dtA<.7))){const gl=bendGoal(n,now);if(gl){const lbl=gl.to<gl.from?'release':ampName(gl.to-gl.from),
          q=stringFn(n.s,{fr,off:dirOf(n.s)*gl.to*I.cm,amp:0})(x,_c).clone(),cur=bendOnly(n,now),prog=clamp((cur-gl.from)/(gl.to-gl.from),0,1),locked=act&&prog>.985,ga=act?1:.6*op;
          const gd=it.size*1.18;
          if(!locked&&prog<.985){const C=[new THREE.Vector3(p.x,py,p.z),new THREE.Vector3(q.x,q.y+.55,q.z)];ribbon(C,.06,GOLD,.45*ga,9,.6);}
          put(ghostTex(locked?1:0),q.x,q.y+.55,q.z,gd/CK,ga,1,12);
          if(prog>.02&&!locked)put(glowTex(),q.x,q.y+.55,q.z,gd*2.2*prog,.55*ga,1,12,1,true);
          if(locked){const ag=now-n.t-gl.t1;if(ag<.35){const e=ag/.35;ribbon(circlePts(new THREE.Vector3(q.x,q.y+.55,q.z),gd/2*(1+.9*e),36),.07*(1-e)+.02,HOTG,1-e,16,.5);
            put(glowTex(),q.x,q.y+.55,q.z,gd*(2+2*e),.8*(1-e),1,16,1,true);}}
          const side=dirOf(n.s)*(gl.to>gl.from?1:-1);put(pillTex(lbl,1),q.x,q.y+.6,q.z+side*(gd*.5+.55),.9,.95*ga,1,18,4);}}
      // contact shadow, then the dot itself
      if(!covered){put(shadowTex(),p.x-.14,p.y+.18,p.z+.16,dia*1.7,.7*op,1,11);
      put(coinTex(kind,txt),p.x,py,p.z,dia/CK,op,act?1.25:.95,act?15:kind==='next'?13:12);}
      // timing: a ring shrinks onto the dot and lands exactly on the beat; on the hit it bursts outward
      if(dtA>0&&dtA<AP){const u=dtA/AP;ribbon(circlePts(new THREE.Vector3(p.x,py,p.z),dia/2*(1.05+.75*u),48),.045+.045*(1-u),GOLD,.3+.7*(1-u),16,.5);}
      if(act&&hitAge<.32){const e=hitAge/.32;ribbon(circlePts(new THREE.Vector3(p.x,py,p.z),dia/2*(1.05+1.1*e),48),.08*(1-e)+.02,GOLD,(1-e)*(1-e),17,.5);
        put(glowTex(),p.x,py,p.z,dia*(1.6+1.4*e),.6*(1-e)*(1-e),1,14,1,true);}
      // extra fingers holding the notes behind a bend
      if(n.sup&&act)for(const [sf1,sg] of n.sup){const q=stringFn(n.s,st)(dotX(sf1),_b);if(!live.some(o=>o!==it&&Math.hypot(o.p.x-q.x,o.p.z-sz(n.s,q.x))<1.2))put(coinTex('dim',label==='finger'?String(sg):String(sf1)),q.x,q.y+.5,q.z,.85/CK*.9,.9,.95,12);}
      const lb=techLabel(n);if(lb&&dtA<.9&&(act||dtA>0)&&(!pillAt||n.t<pillAt)){pill=[lb,x,wAt(x)];pillAt=n.t;}}
    // chords: a soft outline joining the dots of one chord
    for(const k in byT){const G=byT[k];if(G.length<2)continue;const a0=G[0],act=G.some(i=>i.act),dtA=a0.dtA,op=act?1:clamp(1.35-dtA/LOOK,.6,1);
      const R=Math.max(...G.map(i=>i.size))/2+.22;ribbon(hullOutline(G.map(i=>i.p),R,G[0].p.y+.5),.04,GOLD,(act?.65:.4)*op,10,.55);
      ribbon(hullOutline(G.map(i=>i.p),R,G[0].p.y+.5),.16,GOLD,(act?.1:.05)*op,9,.95);}
    if(pill)put(pillTex(pill[0]),clamp(pill[1],camX-3,camX+8)-1.5,.6,pill[2]/2+.8,1.25,1,.95,20,4);
    fretNums.forEach((sp,i)=>{const h=hot.has(i+1);sp.material.map=numTex(i+1,h);sp.material.color.setScalar(h?1.2:.9);sp.scale.set(h?2.1:1.25,h?1.68:1,1);});
    composer.render();drawTab(now);}


  function resize() {
    const w = stageEl.clientWidth;
    const hh = stageEl.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false);
    composer.setSize(w, hh);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stageEl);

  // the same song clock the highway reads, smoothed between its small steps
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let vclock = engine.position || 0;
  let lastNow = performance.now();
  let lastTimeText = '';
  let lastPlaying = null;
  let raf = 0;
  let closed = false;
  const step = (ts) => {
    if (closed) return;
    raf = requestAnimationFrame(step);
    const realDt = Math.min(0.25, (ts - lastNow) / 1000);
    lastNow = ts;
    const raw = engine.position || 0;
    if (!engine.playing || !Number.isFinite(vclock) || Math.abs(raw - vclock) > 0.2) {
      if (Math.abs(raw - vclock) > 1) camX = null; // a jump: the camera lands there at once
      vclock = raw;
    } else {
      vclock += realDt * (engine.speed || 1);
      vclock += (raw - vclock) * Math.min(1, realDt * 4);
    }
    frame(vclock, Math.min(0.05, realDt), ts / 1000);
    const tt = `${fmt(Math.max(0, raw))} / ${fmt(engine.duration || 0)}`;
    if (tt !== lastTimeText) timeEl.textContent = lastTimeText = tt;
    if (lastPlaying !== !!engine.playing) {
      lastPlaying = !!engine.playing;
      playBtn.innerHTML = icon(lastPlaying ? 'pause' : 'play');
    }
  };

  const onKey = (e) => {
    if (e.target && e.target.closest && e.target.closest('input, select, textarea')) return;
    if (document.querySelector('.menu[role="menu"]')) return;
    if (e.key === 'Escape') close();
    else if (e.code === 'Space') toggle();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('keydown', onKey, true);
  back.onclick = () => close();
  playBtn.onclick = () => toggle();

  // closing frees everything made here
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose();
    });
    for (const m of Object.values(M)) m.dispose();
    for (const t of texs) t.dispose();
    if (scene.environment) scene.environment.dispose();
    bloom.dispose();
    composer.dispose();
    msRT.dispose();
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch (_) {}
    root.remove();
    current = null;
    if (onClose) onClose();
  }

  I = NV;
  build();
  resize();
  raf = requestAnimationFrame(step);
  current = { close };
  return current;
}

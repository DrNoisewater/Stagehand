import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {GEAR_PHOTOS,gearPhotoInfo} from '../src/renderer/js/gear-photos.js';
import {knobDrag} from '../src/renderer/js/knobdrag.js';
// the drag asks the page who holds the pointer: nobody does here
globalThis.document={pointerLockElement:null,addEventListener(){},removeEventListener(){},exitPointerLock(){}};
globalThis.window={addEventListener(){},removeEventListener(){}};

// Exercise the production control functions with a small DOM event adapter.
// Browser layout / pointer-capture behavior still needs the renderer audit.
class Element extends EventTarget {
  constructor(tag,cls='') {super();this.tagName=tag;this.children=[];this.attrs={};this.disabled=false;this.style={setProperty:(k,v)=>this.style[k]=v};this.classes=new Set(cls.split('.').filter(Boolean));this.classList={add:k=>this.classes.add(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};}
  append(...nodes){this.children.push(...nodes.filter(Boolean));}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  querySelectorAll(selector){const out=[];for(const c of this.children){if(!(c instanceof Element))continue;if(c.classes.has(selector.slice(1)))out.push(c);out.push(...c.querySelectorAll(selector));}return out;}
  focus(){}
  setPointerCapture(){}
}
function h(tag,attrs,...children){const [name,...classes]=tag.split('.');const el=new Element(name,classes.join('.'));for(const [k,v]of Object.entries(attrs||{})){if(k==='style')Object.assign(el.style,v);else if(k==='disabled')el.disabled=v;else if(k==='text')el.textContent=v;else el.setAttribute(k,v);}el.append(...children);return el;}
class Custom extends Event{constructor(type,opts={}){super(type);this.detail=opts.detail;}}
const source=readFileSync(new URL('../src/renderer/js/rigui.js',import.meta.url),'utf8');
const a=source.indexOf('export function rotaryKnob('),b=source.indexOf('/** The signal chain:');
const ctx={h,CustomEvent:Custom,MouseEvent:Event,gearPhotoInfo,modal:()=>{},knobDrag,showKnobGuide:()=>{},
  // 4.20: The Lab's footswitches talk to the rig; here nothing is listening
  rig:{lab:{labHold:0,labLever:0},addEventListener(){},removeEventListener(){}},holdable:()=>()=>{},labHeld:()=>false,labLit:()=>false,labLights:()=>({cells:[],dispose(){}}),LOOP_KEY:'Util_LoopSwitch',labLever:()=>{},momentsOf:()=>[],esc:(x)=>x,CSS:{escape:(x)=>x}};
vm.createContext(ctx);vm.runInContext(source.slice(a,b).replaceAll('export function','function')+';this.controls={rotaryKnob,gearFaceplate};',ctx);
const {rotaryKnob,gearFaceplate}=ctx.controls;
const fmtOf=(labels)=>(v)=>labels[Math.round(v)];
function event(target,type,data={}){const e=new Event(type,{cancelable:true});for(const [k,v]of Object.entries(data))Object.defineProperty(e,k,{value:v});target.dispatchEvent(e);}
let live=5,calls=0;
const knob=rotaryKnob({name:'PreAmp',min:0,max:10,value:5,def:3,step:.1,onInput:v=>{live=v;calls++;}});
event(knob,'keydown',{key:'ArrowUp'});assert(Math.abs(live-5.1)<1e-10);
event(knob,'keydown',{key:'End'});assert.equal(live,10);
event(knob,'keydown',{key:'ArrowUp'});assert.equal(live,10);
event(knob,'dblclick');assert.equal(live,3);
knob.disabled=true;event(knob,'keydown',{key:'Home'});assert.equal(live,3,'read-only song tones cannot change');knob.disabled=false;
const row=h('div',null,knob),face=gearFaceplate('Amp_MarshallJCM800',row);
const overlay=face.querySelectorAll('.gear-hotspot')[0];assert(overlay,'photo maps the actual preamp control');
event(overlay,'keydown',{key:'ArrowUp'});assert(live>3);assert.equal(Number(knob.getAttribute('aria-valuenow')),live);
knob.setValue(7,{emit:true});assert.equal(Number(overlay.getAttribute('aria-valuenow')),7,'labeled and faceplate controls synchronize both ways');
event(overlay,'dblclick');assert.equal(live,3,'photo reset reaches the real default');
const before=calls;knob.setValue(NaN,{emit:true});assert.equal(calls,before);
const fractional=rotaryKnob({name:'Range',min:.3,max:1.05,value:.3,step:.2,onInput:v=>live=v});event(fractional,'keydown',{key:'End'});assert(live<=1.05&&live>=.3,'rounding never escapes endpoints');
for(const [key,item]of Object.entries(GEAR_PHOTOS)){
 assert(existsSync(new URL('../src/renderer/art/gear/'+item.file,import.meta.url)),key+' image exists');
 for(const point of Object.values(item.knobs||{}))assert(point[0]>=0&&point[0]<=100&&point[1]>=0&&point[1]<=100,key+' control is inside image');
}
assert.equal(gearPhotoInfo('Cab_Marshall1960a_57_Cone'),gearPhotoInfo('Cab_Marshall1960a_Condenser_Cone'),'microphone variants share the same physical cabinet');
console.log('gear controls: live updates, keyboard, reset, limits, read-only mode, linked faceplates and asset integrity passed');
// 4.10: a slider on the photo is the same control as its strip knob, both ways
{
  let eq = 0;
  const band = rotaryKnob({ name: '200HZ', min: -15, max: 15, value: -8, def: 0, onInput: (v) => (eq = v) });
  const eqFace = gearFaceplate('Pedal_EQ8', h('div', null, band));
  const slider = eqFace.querySelectorAll('.gear-slider')[0];
  assert(slider, 'the 8-band EQ has its sliders on the photo');
  assert.equal(Number(slider.getAttribute('aria-valuenow')), -8, 'the slider starts where the tone has it');
  event(slider, 'keydown', { key: 'End' });
  assert.equal(eq, 15, 'moving the slider changes the real control');
  assert.equal(Number(band.getAttribute('aria-valuenow')), 15);
  band.setValue(-3, { emit: true });
  assert.equal(Number(slider.getAttribute('aria-valuenow')), -3, 'and the strip moves the slider');
  for (const [key, item] of Object.entries(GEAR_PHOTOS)) {
    for (const [name, v] of Object.entries(item.sliders || {})) assert(v.length === 6 && v[1] < v[2] && v[4] > 0 && v[5] > 0 && !(item.knobs || {})[name], `${key} ${name} slider is sane`);
    // 4.72.1: the slider in the photo is painted out, so every one needs its cut-out cap and the empty slots
    for (const name of Object.keys({ ...item.sliders, ...item.hsliders })) assert(item.slots && (item.slots.caps[name] || []).length === 4, `${key} ${name} has its cap`);
    if (item.slots) for (const f of [`${key}.avif`, `${key}-caps.webp`]) assert(existsSync(new URL(`../src/renderer/art/gear/sliders/${f}`, import.meta.url)), `${f} is there`);
    for (const [name, v] of Object.entries(item.knobs || {})) assert(Math.abs(v[3]) <= 180 && v[2] > 0.3 && v[2] < 30, `${key} ${name} knob is sane`);
  }
  console.log('gear sliders: photo and strip stay together; every knob and slider entry is sane');
}
// 4.19: a knob drags any natural way: up or right is more, down or left is less, and the way the
// hand sets off is the only one that counts (a wobble the other way changes nothing)
{
  let val = 5, done = null;
  const k = rotaryKnob({ name: 'Gain', min: 0, max: 10, value: 5, def: 5, onInput: (v) => (val = v), onChange: (v) => (done = v) });
  const drag = (dx, dy, wobble = 0) => {
    k.setValue(5);
    event(k, 'pointerdown', { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
    for (let i = 1; i <= 8; i++) event(k, 'pointermove', { clientX: 100 + (dx * i) / 8 + (dy && i > 1 ? (i % 2 ? wobble : -wobble) : 0), clientY: 100 + (dy * i) / 8 + (dx && i > 1 ? (i % 2 ? wobble : -wobble) : 0) });
    event(k, 'pointerup');
    return val;
  };
  assert(Math.abs(drag(0, -48) - 8) < 0.01, 'up is more');
  assert.equal(done, val, 'letting go reports the change');
  assert(Math.abs(drag(48, 0) - 8) < 0.01, 'right is more');
  assert(Math.abs(drag(0, 48) - 2) < 0.01, 'down is less');
  assert(Math.abs(drag(-48, 0) - 2) < 0.01, 'left is less');
  assert(Math.abs(drag(48, 0, 30) - 8) < 0.01, 'going right, a wobble up and down changes nothing');
  assert(Math.abs(drag(0, -48, 30) - 8) < 0.01, 'going up, a wobble left and right changes nothing');
  let sw = 0;
  const mode = rotaryKnob({ name: 'Mode', min: 0, max: 2, value: 0, step: 1, onChange: (v) => (sw = v) });
  event(mode, 'pointerdown', { button: 0, clientX: 5, clientY: 5, pointerId: 1 });
  event(mode, 'pointerup');
  assert.equal(sw, 1, 'a click steps a switch');
  console.log('knob drag: up or right is more, down or left is less, a wobble is ignored, a click steps a switch');
}

// 4.20 (The Lab): a selector points at its printed positions; a horizontal fader, a toggle switch and
// push buttons on the picture are the same controls as the strip, both ways
{
  let v = 1;
  const vowel = rotaryKnob({ name: 'Vowel', min: 0, max: 2, value: 1, def: 1, labels: ['AH', 'OW', 'EE'], fmt: fmtOf(['AH', 'OW', 'EE']), onInput: (x) => (v = x) });
  const face = gearFaceplate('Pedal_Gobble', h('div', null, vowel));
  const sel = face.querySelectorAll('.gear-hotspot')[0];
  assert(sel, 'Gobble has its Vowel selector on the picture');
  assert.equal(sel.children[0].style['--rot'], '0deg', 'OW points straight up, where it is printed');
  event(sel, 'keydown', { key: 'ArrowUp' });
  assert.equal(v, 2);
  assert.equal(sel.children[0].style['--rot'], '59deg', 'EE points at EE');
  assert.equal(sel.getAttribute('aria-valuetext'), 'EE', 'and says its name');
}
{
  let rise = 350, flow = 1;
  const r = rotaryKnob({ name: 'Rise', min: 5, max: 1500, value: 350, def: 350, log: true, onInput: (x) => (rise = x) });
  const f = rotaryKnob({ name: 'Single/Flow', min: 0, max: 1, value: 1, def: 1, labels: ['SINGLE', 'FLOW'], fmt: fmtOf(['SINGLE', 'FLOW']), onInput: (x) => (flow = x) });
  const face = gearFaceplate('Pedal_Slug', h('div', null, r, f));
  const fader = face.querySelectorAll('.gear-slider')[0];
  assert(fader && fader.getAttribute('aria-orientation') === 'horizontal', 'Slug has its Rise fader on the picture');
  event(fader, 'keydown', { key: 'End' });
  assert.equal(rise, 1500, 'the fader moves the real control');
  event(r, 'keydown', { key: 'ArrowDown' });
  assert(rise < 1500 && rise > 1300, `Rise turns in small multiplying steps (log): ${rise}`);
  const sw = face.querySelectorAll('.gear-switch')[0];
  assert(sw, 'Slug has its Single/Flow switch on the picture');
  sw.onclick();
  assert.equal(flow, 0, 'a click flips it (Flow to Single)');
  const marks = face.querySelectorAll('.gear-mark');
  assert(marks.length === 2 && marks[0].classes.has('on') && !marks[1].classes.has('on'), 'the word SINGLE lights up, FLOW goes dark');
  f.setValue(1, { emit: true });
  assert(marks[1].classes.has('on'), 'and back when the strip changes it');
}
{
  let voice = 1;
  const k = rotaryKnob({ name: 'Voice', min: 0, max: 3, value: 1, def: 1, labels: ['BASS', 'LEAD', 'LASER', 'STEP'], fmt: fmtOf(['BASS', 'LEAD', 'LASER', 'STEP']), onInput: (x) => (voice = x) });
  const face = gearFaceplate('Pedal_Invader', h('div', null, k));
  const bs = face.querySelectorAll('.gear-pushbtn');
  assert.equal(bs.length, 4, 'Invader has its four voice buttons on the picture');
  assert(bs[1].classes.has('on') && !bs[0].classes.has('on'), 'LEAD glows to start');
  bs[2].onclick();
  assert.equal(voice, 2, 'LASER picks the Laser voice');
  assert(bs[2].classes.has('on') && !bs[1].classes.has('on'), 'and alone glows');
}
console.log('The Lab: selectors on their printed positions, faders, switches with lit words and push buttons passed');

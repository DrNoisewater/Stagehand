/* Stagehand Ghost Piano. Canvas 2D, no dependencies. Coordinates are in the
   original screenshot space. The scene viewport starts at (60,94). */
(function (root) {
'use strict';
const W=1416,H=936,PI=Math.PI,TAU=PI*2;
const phases=['stems','chart','tune','bass','write','ready'];
const pitch=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t;
const valid=n=>Number.isInteger(n)&&n>=21&&n<=108;
const name=n=>pitch[n%12]+(Math.floor(n/12)-1);
const hz=n=>440*2**((n-69)/12);
const keys={}, whites=[], blacks=[];
for(let n=21;n<=108;n++){
 const black=[1,3,6,8,10].includes(n%12);
 keys[n]={n,black,x:106.5+(whites.length+(black?0:.5))*1323/52};
 (black?blacks:whites).push(keys[n]);
}
function ctx(w,h){const a=document.createElement('canvas');a.width=w;a.height=h;return a.getContext('2d')}
function grad(g,x,y,X,Y,...colors){
 const c=g.createLinearGradient(x,y,X,Y);
 colors.forEach((v,i)=>c.addColorStop(i/(colors.length-1),v));return c
}
function box(g,x,y,w,h,fill,r=0,line=null){
 g.fillStyle=fill;if(!r&&!line){g.fillRect(x,y,w,h);return}
 g.beginPath();g.roundRect(x,y,w,h,r);g.fill();if(line){g.strokeStyle=line;g.lineWidth=1;g.stroke()}
}
function circle(g,x,y,r,c){g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=c;g.fill()}
function stroke(g,c,w=1){g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function line(g,x,y,X,Y,c,w=1){g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);stroke(g,c,w)}
function label(g,str,x,y,size,color,max=500,weight=700,align='center'){
 g.font=weight+' '+size+'px Arial,DejaVu Sans,sans-serif';g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y,max)
}
function light(g,x,y,w,h,c){
 const a=g.createRadialGradient(0,0,0,0,0,1);a.addColorStop(0,c);a.addColorStop(1,c.startsWith('#')?c.slice(0,7)+'00':'rgba(165,232,162,0)');
 g.save();g.translate(x,y);g.scale(w,h);g.fillStyle=a;g.fillRect(-1,-1,2,2);g.restore()
}
function poly(g,points,color){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=color;g.fill()}
function arcPath(g){g.beginPath();g.moveTo(120,558);g.lineTo(120,311);g.bezierCurveTo(120,163,761,166,761,311);g.lineTo(761,558);g.closePath()}
const candleX=[126.5,164,201,239,276.5,314,351.5,389,426,464,501.5,539];
const brass=['#643015','#f7bd5b','#ffe9a4','#c67820','#602709'];
const controls=['title','status','reels','bar','speed','spectrum','roll','cables','voice','guitar','bass','candles','chord','match','stage','key','count','metronome','spark','keyboard','left','right','progress','play'];
function keyboardBase(){
 let g=ctx(1330,130);g.translate(-103,-727);
 for(let {x,n} of whites){
  let v=n*137%7;
  box(g,x-12.6,728,25.1,127,'#716047',3);
  box(g,x-12.2,728,24.4,121,grad(g,0,728,0,853,'#746047','#d6c8a8','#f6edcc','#eae2c8','#c6b792'),2.4);
  box(g,x-12.1,729,1.7,118,'#fff6d944');
  if(!v){let y=801+n%35;g.beginPath();g.moveTo(x+2,y);g.lineTo(x+5,y+9);g.lineTo(x+3,847);stroke(g,'#76513155',.8)}
 }return g.canvas
}
function darkKey(){
 let g=ctx(21,84);box(g,1,2,20,82,'#3d210951',3);
 box(g,1,0,17.5,81,'#080405',3);box(g,2,0,15,76,grad(g,2,0,17,0,'#4a3831','#201b18','#120e0f','#060406'),2);
 line(g,3,3,3,72,'#ffedac2d');line(g,4,75,15,75,'#a4917b50');return g.canvas
}
function keyboard(g,o){
 const {pressed,white,black}=o;
 g.drawImage(white,103,727);
 for(let k of whites)if(pressed[k.n]>.01){
  let x=k.x,t=pressed[k.n];g.save();g.globalAlpha=t;
  box(g,x-12,728,24,126,grad(g,0,728,0,854,'#288748','#bcff9d','#82ef72','#45bf50'),2);
  box(g,x-12,729,24,6,'#15381e');line(g,x-10,851,x+10,851,'#ddffbc',2);g.restore()
 }
 for(let k of blacks){
  let x=k.x,p=pressed[k.n];g.drawImage(black,x-9.5,727,21,84-3*p);
  if(p>.01){g.save();g.globalAlpha=p;box(g,x-7,729,14,75,grad(g,0,729,0,804,'#13371d','#4ec363','#d5ff97'),2);g.restore()}
 }
 for(let k of o.active)light(g,k.x,k.black?787:811,k.black?21:28,52,'#86ff7ba6');
 box(g,105,727,1326,24,grad(g,0,727,0,751,'#19090088','#2b140000'));
}
// Each hand has a separate target and individual knuckle, joint and tip positions.
// Finger IDs run thumb to pinky. Negative handedness mirrors the right hand.
const restX=[-60,-28,-4,20,43],restY=[823,792,784,790,802];
function pose(hand,events,lastX){
 const sign=hand==='left'?-1:1;
 let ns=events.filter(v=>v.hand===hand).sort((a,b)=>sign*(keys[a.midi].x-keys[b.midi].x));
 const prev=lastX|| (sign<0?611:841);
 let best=Infinity,plan=[],center=prev;
 if(ns.length){
  // Fit a monotonic assignment. Large, unplayable spans still light every key.
  if(ns.length>5)ns=ns.slice(0,5);
  while(ns.length>1&&Math.abs(keys[ns[0].midi].x-keys[ns.at(-1).midi].x)>179)ns.pop();
  function test(ids,start){
   if(ids.length<ns.length){
    for(let f=start;f<=5-ns.length+ids.length;f++) test([...ids,f],f+1);
    return
   }
   let xs=ns.map((ev,i)=>keys[ev.midi].x-sign*restX[ids[i]]);
   let c=xs.reduce((a,b)=>a+b,0)/xs.length;
   let score=Math.abs(c-prev)*3+Math.max(0,165-c,c-1370)*80;
   ids.forEach((f,i)=>{
    score+=(xs[i]-c)**2+(ns[i].finger!=null&&ns[i].finger!==f+1?4000:0);
    if(keys[ns[i].midi].black&&f===0)score+=1650;
    if(ns.length===1)score+=[270,5,0,30,150][f];
   });
   if(score<best){best=score;center=c;plan=ids.slice()}
  }test([],0)
 }
 const offset=ns.length?ns.reduce((sum,v,i)=>sum+(keys[v.midi].black?774:restY[plan[i]]<800?815:822)-restY[plan[i]],0)/ns.length:0;
 const dy=clamp(offset,-22,17);
 const tips=restX.map((x,i)=>({x:center+x*sign,y:restY[i]+dy,p:0}));
 plan.forEach((f,i)=>{let k=keys[ns[i].midi];tips[f]={x:k.x,y:k.black?776+(f===0?13:0):[823,815,811,816,820][f],p:1,n:k.n}});
 for(let i=1;i<5;i++)if(!tips[i].p&&sign*(tips[i].x-tips[i-1].x)<15)tips[i].x=tips[i-1].x+sign*15;
 for(let i=3;i>=0;i--)if(!tips[i].p&&sign*(tips[i+1].x-tips[i].x)<15)tips[i].x=tips[i+1].x-sign*15;
 return {x:center,y:891+dy,tips,sign}
}
function updatePose(a,target,dt,snap){
 if(!a||snap)return target;
 const t=1-Math.exp(-dt*30);
 a.x=mix(a.x,target.x,t);a.y=mix(a.y,target.y,t);
 target.tips.forEach((v,i)=>{
  let q=a.tips[i],r=v.p?1-Math.exp(-dt*46):t;
  q.x=mix(q.x,v.x,r);q.y=mix(q.y,v.y,r);q.p=mix(q.p,v.p,r);q.n=v.n
 });return a
}
function drawHand(g,o,h,sec){
 const {x,y,sign:s,tips}=h;
 const air=Math.sin(sec*2.8+s)*2;
 const wy=y+air,wx=x+s*6;
 const l=o.handLayer;
 l.setTransform(1,0,0,1,0,0);l.clearRect(0,0,460,252);l.translate(230-x,-710);
 const bone=(i,X,Y,U,V,w,pad=3)=>{
  let len=Math.hypot(U-X,V-Y);l.save();l.translate(X,Y);l.rotate(Math.atan2(U-X,Y-V));l.scale(s,1);
  l.imageSmoothingQuality='high';l.drawImage(o.img['bone'+i],-w/2,-len-pad,w,len+2*pad);l.restore()
 };
 function knot(X,Y,r){
  circle(l,X,Y,r+1.2,'#0a3d28');circle(l,X,Y,r,grad(l,X-r,Y-r,X+r,Y+r,'#fcffdd','#abedbd','#309265'));
  line(l,X-r*.6,Y-r*.33,X-r*.1,Y-r*.55,'#ffffd9',1.5)
 }
 // Haze and a pair of tapering wisps behind the wrist.
 light(l,wx,wy-30,91,114,'#58ffa353');light(l,wx,wy-37,48,70,'#80ffb273');
 for(let j=0;j<7;j++){
  const u=wx+(j-3)*10;
  l.beginPath();l.moveTo(u,wy-22);
  l.bezierCurveTo(u+Math.sin(j+sec*3)*35,wy+26,u+s*54+Math.cos(sec*3+j)*37,wy+41,u+s*12,wy+112);
  stroke(l,j%2?'#86ffb762':'#5afba845',j%3===0?2:6)
 }
 bone(0,wx+s*8,wy+122,wx-s*10,wy+8,34,6);
 bone(1,wx+s*39,wy+122,wx+s*13,wy+8,26,5);
 for(let j=0;j<2;j++)for(let k=0;k<4;k++){let X=wx+s*((k-1.5)*10+j*2),Y=wy+7-j*9+Math.sin(k*2)*2; l.drawImage(o.img.bone2,0,0,o.img.bone2.width,48,X-8,Y-8,17,17)};
 const knuckles=[];
 for(let i=0;i<5;i++){
  let tip=tips[i], kx=x+s*[-38,-26,-6,14,33][i]+(tip.x-(x+s*restX[i]))*.19;
  let ky=wy-[22,46,50,47,37][i]+tip.p*1.6;
  knuckles.push([kx,ky]);
  bone(2,wx+s*[-14,-13,-4,6,14][i],wy-4,kx,ky,i===0?21:20,5);
 }
 for(let i of [4,3,2,1,0]){
  let [kx,ky]=knuckles[i],v=tips[i],p=v.p;
  let tx=v.x,ty=v.y-(1-p)*(3+Math.sin(4*sec+i+s)*2.4);
  let dx=tx-kx,d=ky-ty;
  const bend=(1-p)*4.6;
  let jx=kx+dx*.37+s*(i-2.4)*1.7+s*(1-p)*3,jy=ky-d*.54-bend;
  let ux=kx+dx*.75+s*(i-2)*1.2+s*(1-p)*3,uy=ky-d*.79-bend*.6;
  let w=[19,17,17,16,14][i];
  if(i===0){
   jx=kx+dx*.55;jy=ky-d*.59-3;
   bone(3,kx,ky,jx,jy,w,4);bone(5,jx,jy,tx,ty,w-2,3)
  }else{
   bone(3,kx,ky,jx,jy,w+1,4);
   bone(4,jx,jy,ux,uy,w,3);
   bone(5,ux,uy,tx,ty,w-2,3)
  }
  if(p>.02)light(l,tx,ty,16,13,'rgba(190,255,161,'+p*.55+')');
  light(g,tx+2,ty+6,15,12,'rgba(29,32,5,'+(.17+p*.24)+')');
 }
 l.globalCompositeOperation='source-atop';box(l,x-214,710,428,252,grad(l,0,755,0,953,'#40d58c10','#51eb9d20','#1cff9566'));l.globalCompositeOperation='destination-in';
  l.resetTransform();box(l,0,0,460,252,grad(l,0,178,0,250,'#fff','#ffffffa8','#ffffff00'));l.globalCompositeOperation='source-over';
 g.save();g.globalAlpha=.21;g.globalCompositeOperation='screen';g.drawImage(l.canvas,x-235,706,470,260);g.globalAlpha=.94;g.globalCompositeOperation='source-over';g.drawImage(l.canvas,x-230,710);g.restore()
}
function scope(g,s,o,t){
 g.save();arcPath(g);g.clip();
 const peaks=s.peaks??s.notes.slice(0,4).map(v=>({midi:v.midi,level:v.velocity??.8}));
 let bins=s.spectrum;
 const xfor=f=>136+601*clamp(Math.log(f/40)/Math.log(125));
 let points=o.scope;
 const now=new Float32Array(176);
 for(let i=0;i<now.length;i++){
  let x=135+i*3.5;
  if(bins?.length)now[i]=clamp(bins[Math.floor(i*bins.length/now.length)]);
  else for(let v of peaks){
   let f=v.hz||hz(v.midi),level=v.level??.8;
   for(let j=1;j<=5;j++){
    let d=(x-xfor(f*j))/(j===1?13:6);
    if(Math.abs(d)<4&&f*j<=5000)now[i]+=level*Math.exp(-d*d)/(j**1.27)
   }
  }
  now[i]=Math.min(1.18,now[i])
 }
 if(o.lastSample!==s.time||!points.length){points.unshift(now);points.length=Math.min(points.length,18);o.lastSample=s.time}
 else points[0]=now;
 const color=grad(g,138,0,730,0,'#ffb344','#fff0a3','#c2ff85','#8cf4cd','#d2f9ff');
 for(let q=points.length-1;q>=0;q--){
  g.beginPath();let data=points[q];
  for(let i=0;i<data.length;i++){
   let x=135+i*3.5+(88-i)*q*.035;
   let y=532-q*6.3-139*data[i]*(1-.024*q);
   if(i===0)g.moveTo(x,y);else g.lineTo(x,y)
  }
  g.globalAlpha=q===0?1:.12+.36*(1-q/18);
  if(!q){g.globalAlpha=.15;stroke(g,color,6);g.globalAlpha=1}
  stroke(g,color,q===0?2:1)
 }
 peaks.slice(0,4).forEach((v,i)=>{
  let f=v.hz||hz(v.midi),a=165+138*i,x=xfor(f),lev=v.level??.8;
  let n=v.midi??Math.round(69+12*Math.log2(f/440));
  label(g,name(n),a,286,15,'#ffde94',46,700,'left');label(g,f.toFixed(1)+' Hz',a+45,286,12,'#e5e0ba',78,400,'left');
  label(g,v.db!=null?Math.round(v.db)+' dB':Math.round(lev*100)+'%'+(v.confidence!=null?'  ·  '+v.confidence.toFixed(2):''),a,304,11,'#a0a98b',118,400,'left');
  g.beginPath();g.moveTo(a-7,278);g.lineTo(a-7,314);g.lineTo(x,348);g.lineTo(x,532-139*lev);stroke(g,'#dfd99a60');
  light(g,x,532-139*lev,12,12,'#fffaacac')
 });
 g.restore()
}
function roll(g,s,o){
 let time=s.time,head=371,rate=s.rollRate||63;
 g.save();g.beginPath();g.rect(1020,218,362,317);g.clip();
 for(let i=-11;i<12;i++){
  let y=371+(time*rate%15)+i*15;for(let x of [1026,1376])circle(g,x,y,2.3,'#573919')
 }
 let period=s.bpm>0?60/s.bpm*rate:52;
 if(Number.isFinite(period)&&period>=6&&period<100000)for(let y=head-((Math.ceil(160/period)+1)*period)+(time*rate%period);y<536;y+=period)line(g,1031,y,1371,y,'#6d4a2359');
 let strikes=[];
 // Keep visible work bounded even on long songs. Incoming timestamps are seconds.
 for(let v of o.window){
  let x=1042+(v.midi-21)*3.64;
  let y=head+(time-v.start)*rate,h=Math.max(5,v.duration*rate);
  if(y<215||y-h>536)continue;
  let c=v.hand==='left'?'#0e7766':'#ad591a';
  box(g,x-2.6,y-h,5.4,h,'#fff0bd25',2,'#745326aa');
  if(y>head)box(g,x-2.6,Math.max(head,y-h),5.4,Math.min(h,y-head),c,2,'#382614');
  if(y-head>=-2&&y-head<Math.max(h,8))strikes.push(x)
 }
 g.restore();
 box(g,1009,358,384,26,grad(g,0,358,0,384,'#ac5c21','#59250f','#311006','#9e4819'),4,'#230b04');
 box(g,1027,370,346,7,'#160805',2);for(let x of [1018,1384])circle(g,x,371,3.7,'#d89944');
 for(let x of strikes){light(g,x,376,16,24,'#ffffa6');box(g,x-1.4,368,3,16,'#fffbd0')}
}
function valve(g,s,k,i,t,showTube,showCable){
 let x=817.5+i*55,v=clamp(s.levels[k]||0);
 if(showCable){
  let p=[x,350,x+3,243+i*12,948,255+i*9,974,332+i*3];
  let spline=()=>{g.beginPath();g.moveTo(x,350);g.bezierCurveTo(...p.slice(2))};
  spline();stroke(g,'#1b0b02',8);stroke(g,['#5bafa3','#8cbd52','#dfa244'][i],4);stroke(g,'#fff3cd7a',1.3);
  circle(g,974,332+i*3,3,'#d88f29');
  if(v>0){
   let u=(t*1.22+i*.28)%1,a=1-u;
   let point=d=>a**3*p[d]+3*a*a*u*p[2+d]+3*a*u*u*p[4+d]+u**3*p[6+d];
   light(g,point(0),point(1),17,17,['#99ffeb','#bcff77','#ffbd56'][i]);circle(g,point(0),point(1),1+v*2,'#fffed2')
  }
 }
 if(showTube&&v>0){
  g.save();g.globalAlpha=clamp(.2+.85*v);g.globalCompositeOperation='lighter';
  light(g,x,455,23,64,'#ee4800ab');light(g,x,455,8,36,'#ff8a00cd');
  for(let j=0;j<10;j++){line(g,x-2.8,437+4*j,x+2.8,435+4*j,'#ff7800',2.7);line(g,x-2.8,437+4*j,x+2.8,435+4*j,'#fff8b3',1)}
  light(g,x,485,16,6,'#ff7b13b8');light(g,x,357,10,12,'#eaba5f');g.restore()
 }
}
function fire(g,x,y,h,t){
 let wind=Math.sin(x+5*t)*h*.08;
 light(g,x,y-h*.5,24,h+12,'#ff8915a5');
 g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x-9,y-5,x+wind,y-h+6,x+wind,y-h);
 g.bezierCurveTo(x+wind,y-h+9,x+10,y-8,x,y);g.fillStyle=grad(g,0,y-h,0,y,'#ff810a','#ffe34d','#fffbe3');g.fill();
 light(g,x,y-4,6,9,'#fffabc')
}
function glyphs(g,o,counter,value){
 if(value==null||value==='')return;
 let seq=counter?String(Math.min(9999,Math.max(0,Math.round(value)))).padStart(4,'0'):Array.isArray(value)?value:[...String(value)].slice(0,3);
 Array.from(seq).slice(0,counter?4:3).forEach((c,i)=>{
  let token=({m:'minor',b:'flat','♭':'flat','#':'sharp','♯':'sharp','♮':'natural'})[c]||c;
  const img=o.img[(counter?'counter/':'chord/')+token];if(!img)return;
  if(counter)g.drawImage(img,1070+30*i,613,30,52);else g.drawImage(img,569+44*i,587,44,93)
 })
}
function pointer(g,x,y,angle,len,w=2,color='#eac77c'){
 line(g,x,y,x+len*Math.sin(angle),y-len*Math.cos(angle),color,w);circle(g,x,y,3.5,'#aa6322')
}
function panel(g,s,o,t,on){
 const phase=phases.indexOf(s.stage);
 if(on('title'))label(g,s.title??(s.stage==='ready'?'Your piano part is ready':s.stage==='error'?'Needs attention':s.stage==='idle'?'Piano':'Creating your piano part'),291,124,21,'#2b0e02',312);
 if(on('status'))label(g,[s.status??({stems:'Separating stems',chart:'Reading the chart',tune:'Listening to the singer',bass:'Finding the bass',write:'Writing the piano part',ready:'Ready',error:'Needs attention'})[s.stage],s.progress==null?'':Math.floor(clamp(s.progress)*100+1e-7)+'%'].filter(Boolean).join(' · '),1255,123,16,'#cbf6a2',331);
 if(on('reels'))for(let x of [136,747]){
  g.save();g.translate(x,207);g.rotate(t*(x===136?1.25:-1.25)+(x===136?0:.5));for(let i=0;i<3;i++){
   g.rotate(TAU/3);poly(g,[[-4,-5],[-9,-30],[7,-30],[3,-4]],grad(g,-8,-25,6,0,...brass))
  }circle(g,0,0,8,'#683917');line(g,-4,-6,4,6,'#e8a743',2);g.restore()
 }
 if(on('bar')){circle(g,827,211,17,grad(g,810,190,841,228,...brass));label(g,s.bar??'–',827,212,14,'#250b05',29)}
 if(on('speed'))pointer(g,920,214,-2+4*clamp(s.speed??0),14);
 if(on('spectrum'))scope(g,s,o,t);
 if(on('roll'))roll(g,s,o);
 ['voice','guitar','bass'].forEach((k,i)=>valve(g,s,k,i,t,on(k),on('cables')));
 if(on('candles'))candleX.forEach((x,i)=>{
  let v=s.candles?.[i]??o.classes[i];
  fire(g,x,644,14+Math.sin(t*8+i*5)*2.3+17*clamp(v||0),t)
 });
 if(on('chord'))glyphs(g,o,false,s.chord);
 if(on('count'))glyphs(g,o,true,s.count);
 if(on('match')){
  g.beginPath();g.arc(747,637,21,PI*.75,PI*2.25);stroke(g,'#4e371e',12);
  if(s.match!=null){g.beginPath();g.arc(747,637,21,PI*.75,PI*(.75+1.5*clamp(s.match)));stroke(g,'#91ef76',12);
  label(g,Math.round(clamp(s.match)*100)+'%',747,638,11,'#fff6be',31)}
 }
 if(on('stage')){
  let a=[-2.1,-1.05,0,1.05,2.1,2.1][phase]||0;
  for(let i=0;i<5;i++){let u=(i-2)*1.05,x=865+24*Math.sin(u),y=659-24*Math.cos(u);circle(g,x,y,3.2,i<=phase?'#9ece58':'#594b39');if(i===phase)light(g,x,y,12,12,'#b8ff96')}
  pointer(g,865,659,a,19,3,'#fff5d3')
 }
 if(on('key')){
  const m=String(s.key||'').match(/^([A-G])([#♯♭b]?)/);
  if(m){let root={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+({'#':1,'♯':1,b:-1,'♭':-1}[m[2]]||0);pointer(g,996,643,((root+12)%12-5.5)*.235,35,2,'#55210a')}
  label(g,s.key??'–',996,665,13,'#ffe2a3',76)
 }
 if(on('metronome')){
  let a=s.bpm>0?Math.sin((s.beat??(s.time*s.bpm/60))*PI)*.31:0;
  g.save();g.translate(1257,675);g.rotate(a);line(g,0,0,0,-81,'#fff3cf',2.3);box(g,-9,-62,18,14,'#efb34b',1,'#371609');g.restore();
  label(g,s.bpm?Math.round(s.bpm)+' BPM':'–',1257,687,13,'#ffdfa1',73)
 }
 if(on('spark')){
  let v=clamp(s.spark??(s.notes.length/3));
  if(v>0){let y=672-54*((t*1.65)%1),w=6+(672-y)*.31;
   g.beginPath();for(let i=0;i<=10;i++){let x=1375-w+i*w/5,Y=y+(i===0||i===10?0:Math.sin(Math.floor(t*28)+i*14)*4);i?g.lineTo(x,Y):g.moveTo(x,Y)}stroke(g,'#95aaff82',4);stroke(g,'#fcffff',1.4);light(g,1375,y,26,15,'#82cfff6a')}
 }
 if(on('progress')){
  if(s.progress!=null&&s.progress>0)box(g,103,971,1171*clamp(s.progress),12,grad(g,0,971,0,983,'#fff099','#f6a639','#833609'),5);
  label(g,s.footer??'',111,1005,16,'#f4e4c9',1120,400,'left')
 }
 if(on('play'))label(g,s.playLabel??'Play now',1366,990,18,s.canPlay?'#240b04':'#603813',120)
}
const defaults=()=>({stage:'idle',time:0,progress:null,notes:[],levels:{},layers:{},status:null});
const parseNote=v=>{
 if(typeof v==='number')v={midi:v};
 if(!v||!valid(v.midi))throw new RangeError('Expected integer piano MIDI pitch 21–108');
 return {...v,hand:['left','right'].includes(v.hand)?v.hand:(v.midi<60?'left':'right')}
};
function timed(v){
 if(!Number.isFinite(v.start)||!Number.isFinite(v.duration)||v.duration<=0)throw new RangeError('Use finite start and positive duration in seconds');
 return parseNote(v)
}
function load(url){return new Promise((ok,no)=>{let img=new Image();img.onload=()=>ok(img);img.onerror=()=>no(new Error('Missing Stagehand art '+url.slice(0,80)));img.src=url})}
let artPromise;
async function images(base){
 const names=['cabinet','bone0','bone1','bone2','bone3','bone4','bone5',...Array.from('0123456789ABCDEFG',k=>'chord/'+k),'chord/sharp','chord/flat','chord/minor','chord/natural',...Array.from('0123456789',k=>'counter/'+k)];
 let out={};await Promise.all(names.map(async k=>{out[k]=await load(root.GHOST_ART?.[k]||base+k+'.png')}));return out
}
class Ghost {
 constructor(canvas,img,options){
  this.canvas=canvas;canvas.width=W;canvas.height=H;this.g=canvas.getContext('2d',{alpha:false});
  this.img=img;this.white=keyboardBase();this.black=darkKey();this.handLayer=ctx(460,252);
  this.fps=clamp(options.fps||30,1,60);this.click=e=>{
   let b=canvas.getBoundingClientRect(),x=(e.clientX-b.left)*W/b.width+60,y=(e.clientY-b.top)*H/b.height+94;
   if(this.state.canPlay&&this.state.layers.play!==false&&x>=1299&&x<=1435&&y>=969&&y<=1010)options.onPlay?.()
  };
  canvas.addEventListener('click',this.click);this.reset();this.draw(0,true)
 }
 reset(initial={}){
  this.score=[];this.index=0;this.window=[];this.maxDuration=0;this.state=defaults();this.lastTime=-1;
  this.scope=[];this.active=[];this.pressed=new Float32Array(109);this.classes=new Float32Array(12);
  this.left=this.right=null;this.target={};this.lastPose='';this.motion=0;this.update(initial);return this
 }
 update(patch){
  if(this.dead)return this;
  const s=this.state;
  let p={...patch};
  if(p.notes!=null)p.notes=p.notes.map(parseNote);
  if(p.rollRate!==undefined&&(!Number.isFinite(p.rollRate)||p.rollRate<5))throw new RangeError('rollRate must be at least 5');
  if(p.time!=null&&!Number.isFinite(p.time))throw new TypeError('time is in seconds');
  if(p.hands)for(let list of Object.values(p.hands))if(list!=null)list.forEach(parseNote);
  if(p.progress!=null&&!Number.isFinite(p.progress))throw new TypeError('progress must be a number or null');
  if(p.rollRate!=null&&p.rollRate!==s.rollRate)this.index=0;
  if(p.layers)p.layers={...s.layers,...p.layers};
  if(p.hands)p.hands={...s.hands,...p.hands};
  if(p.levels)p.levels={...s.levels,...p.levels};
  Object.assign(s,p);return this
 }
 // A score drives the paper roll. Use followScore to play it or send notes directly.
 append(list){
  const parsed=list.map(timed);let sorted=true,last=this.score.at(-1)?.start??-Infinity;
  for(let v of parsed){if(v.start<last)sorted=false;last=v.start;this.maxDuration=Math.max(this.maxDuration,v.duration);this.score.push(v)}
  if(!sorted)this.score.sort((a,b)=>a.start-b.start);
  if(!sorted)this.index=0;
  return this
 }
 setScore(list){const parsed=list.map(timed);this.score=[];this.maxDuration=0;this.index=0;return this.append(parsed)}
 draw(seconds=performance.now()/1000,snap=false){
  if(this.dead)return;
  let s=this.state,g=this.g,dt=clamp(seconds-(this.clock??seconds-.033),0,.1);this.clock=seconds;
  if(!s.paused)this.motion+=dt;
  if(snap)this.motion=seconds;
  if(snap||s.time<this.lastTime){this.index=0;this.scope=[]}
  this.lastTime=s.time;
  let range=170/(s.rollRate||63);
  while(this.index<this.score.length&&this.score[this.index].start<s.time-this.maxDuration-range)this.index++;
  this.window.length=0;
  for(let i=this.index;i<this.score.length;i++){
   let v=this.score[i];if(v.start>s.time+range)break;
   if(v.start+v.duration>=s.time-range)this.window.push(v)
  }
  if(s.followScore)s.notes=this.window.filter(v=>v.start<=s.time&&s.time<v.start+v.duration);
  this.active=[];this.classes.fill(0);
  const down=new Set(s.notes.map(v=>v.midi));
  for(let n=21;n<=108;n++){
   let v=down.has(n)?1:0;
   let p=this.pressed[n]=snap?v:mix(this.pressed[n],v,1-Math.exp(-dt*(v?60:19)));
   if(p>.01){this.active.push(keys[n]);this.classes[n%12]=Math.max(this.classes[n%12],p)}
  }
  const hands=s.hands?['left','right'].flatMap(hand=>s.hands[hand]!=null?s.hands[hand].map(v=>({...parseNote(v),hand})):s.notes.filter(v=>v.hand===hand)):s.notes;
  let signature=hands.map(v=>v.hand+v.midi+':'+v.finger).join('|');
  for(let h of ['left','right']){
   if(!this.target[h]||signature!==this.lastPose||snap)this.target[h]=pose(h,hands,snap?undefined:this[h]?.x);
   this[h]=updatePose(this[h],this.target[h],s.paused?0:dt,snap)
  }
  this.lastPose=signature;
  const on=k=>s.layers[k]!==false;
  g.save();g.translate(-60,-94);g.drawImage(this.img.cabinet,60,94);
  panel(g,s,this,this.motion,on);
  if(on('keyboard'))keyboard(g,this);
  if(on('left'))drawHand(g,this,this.left,this.motion);
  if(on('right'))drawHand(g,this,this.right,this.motion);
  g.restore()
 }
 start(){
  if(this.raf||this.dead)return this;
  let last=-Infinity;
  const tick=ms=>{
   if(this.dead)return;
   if(!document.hidden&&ms-last>=1000/this.fps-.6){this.draw(ms/1000);last=ms}
   this.raf=requestAnimationFrame(tick)
  };this.raf=requestAnimationFrame(tick);return this
 }
 stop(){if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;this.clock=undefined;return this}
 destroy(){this.stop();this.dead=true;this.canvas.removeEventListener('click',this.click);this.window=[];this.score=[];this.scope=[];this.state=defaults();this.handLayer=this.white=this.black=null}
}
root.GhostPiano={width:W,height:H,layers:controls,key:n=>keys[n]?{...keys[n],x:keys[n].x-60}:null,
 create:async(canvas,options={})=>{
  const img=options.base?await images(options.base):await (artPromise??=images('art/').catch(e=>{artPromise=null;throw e}));
  return new Ghost(canvas,img,options)
 }};
})(window);

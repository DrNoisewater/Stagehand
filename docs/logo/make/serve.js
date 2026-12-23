// render a page from disk in Chromium: node serve.js page.html out.png W H
const fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const [,,page,out,W=900,H=900,q='']=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:+W,height:+H}});
p.on('console',m=>console.log(m.text()));p.on('pageerror',e=>console.log('ERR',e.message));
await p.route('http://x/**',r=>{const f=path.join(__dirname,decodeURIComponent(new URL(r.request().url()).pathname));
 if(!fs.existsSync(f)) return r.fulfill({status:404});
 r.fulfill({body:fs.readFileSync(f),contentType:{'.html':'text/html','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png'}[path.extname(f)]||'application/octet-stream'})});
await p.goto('http://x/'+page+q);await p.waitForFunction('window.done',null,{timeout:85000});
const many=await p.evaluate('window.pngs');if(many){for(const k in many)fs.writeFileSync(out+'-'+k+'.png',Buffer.from(many[k].split(',')[1],'base64'))}else if(await p.evaluate('typeof window.png')==='string'){fs.writeFileSync(out,Buffer.from((await p.evaluate('window.png')).split(',')[1],'base64'))}
else await p.screenshot({path:out,omitBackground:true});await b.close();})();

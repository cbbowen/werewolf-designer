import {createRequire} from 'module';const {chromium}=createRequire(import.meta.url)('playwright');
// Share of one lamp's light that the furred body sends back out, summed over all directions. Must stay below 1.
// node tests/energy.mjs http://localhost:8123/ 8 'white:{"coat":"#ffffff"}' 'all shine:{"sheen":3,"second":3,"glow":2.5}'  (settings as in fur.js; "rim":1 uses the back lamp)
const [base,nd,...cfg]=process.argv.slice(2);
const b=await chromium.launch({channel:'chromium',args:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:900,height:700}});p.on('console',m=>/404/.test(m.text())||console.log(m.text().slice(0,500)));
const patch=(f,rs)=>p.route('**/'+f,async r=>{const q=await r.fetch();let s=await q.text();for(const [a,c] of rs){if(!s.includes(a))throw Error('patch '+a);s=s.replace(a,c);}await r.fulfill({response:q,body:s});});
await patch('shaders.js',[['return c / (1. + max(c.r, max(c.g, c.b)));','return c;'],['o.c = vec4f(squeeze(c), 1.); return o;','o.c = vec4f(squeeze(c), 1.) * 0.; o.z = 1.; return o;']]);
await patch('fur.js',[["t('rgba16float', 20), t('rgba16float', 20)]","t('rgba16float', 20), t('rgba16float', 21)]"]]);
await p.addInitScript(()=>{window.__ww={hold:true}});await p.goto(base);await p.waitForFunction(()=>window.__ww.model);
await p.evaluate(()=>{window.Q=.34;window.half=h=>{const e=h>>10&31,m=h&1023;return (h&32768?-1:1)*(e?2**(e-15)*(1+m/1024):m*2**-24)};
window.shot=async dir=>{const W=__ww,f=W.fur,d=f.device,c=document.getElementById('view'),w=224,h=224;c.width=w;c.height=h;const H=W.model.height,at=[0,H*.5,0],D=9;f.camera={eye:at.map((v,i)=>v+dir[i]*D),at,fov:2*Math.atan(H*.66/D)};f.moved();
const t=d.createTexture({size:[w,h],format:f.format,usage:17}),k=f.ctx;f.ctx={getCurrentTexture:()=>t};f.render(0,Q);f.ctx=k;const bpr=2048,B=d.createBuffer({size:bpr*h,usage:9}),e=d.createCommandEncoder();e.copyTextureToBuffer({texture:f.tex[3]},{buffer:B,bytesPerRow:bpr},[w,h]);d.queue.submit([e.finish()]);await B.mapAsync(1);const s=new Uint16Array(B.getMappedRange()),o=[0,0,0,0];for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let j=0;j<4;j++)o[j]+=half(s[y*1024+x*4+j]);B.destroy();t.destroy();await new Promise(r=>setTimeout(r,20));return o;};});
const out=await p.evaluate(async([cfg,nd])=>{const res=[];await __ww.rebase();__ww.advance(0);
for(const [name,look] of cfg){const g=look.coat??'#ffffff',rim=look.rim;delete look.coat;delete look.rim;const L={sheen:1,second:1,glow:1,roughness:.36,tilt:6,glints:.6,density:.8,keyPower:1,keyColor:'#ffffff',rimPower:0,rimAz:205,rimEl:32,envPower:0,keyAz:38,keyEl:42,pattern:'solid',strength:0,pale:0,variation:0,base:g,mark:g,paleColor:g,under:g,warmth:0,eye:'#000000',...look};if(rim)Object.assign(L,{keyPower:0,rimPower:1,rimColor:'#ffffff'});const lampAz=rim?205:L.keyAz,lampEl=rim?32:L.keyEl;
 __ww.change({},L,false,{base:'original',pose:'stand',flip:false});__ww.advance(0);__ww.fur.set(L);
 const az=lampAz*Math.PI/180,el=lampEl*Math.PI/180,l=[Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)];
 const A=(await shot(l))[3];let S=[0,0,0],hi=0;for(let i=0;i<nd;i++){const y=1-(2*i+1)/nd,r=Math.sqrt(1-y*y),a=i*2.399963;const o=await shot([Math.cos(a)*r,y,Math.sin(a)*r]);for(let j=0;j<3;j++)S[j]+=o[j];hi=Math.max(hi,o[0]/o[3]);}
 res.push([name,__ww.fur.drawn,S.map(s=>(4*s/nd/A/(__ww.fur.dim??1)).toFixed(3)).join(' '),'brightest view '+hi.toFixed(2)].join('  '));console.log(res.at(-1));}
return res.concat(__ww.fur.errors.length);},[cfg.map(c=>{const i=c.indexOf(':');return [c.slice(0,i),JSON.parse(c.slice(i+1))]}),+nd]);
console.log('gpu errors', out.at(-1));await b.close();

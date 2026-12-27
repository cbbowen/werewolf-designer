import {createRequire} from 'module';const {chromium}=createRequire(import.meta.url)('playwright');
// How long hair (5 cm and up) lies against the real mesh, on a sample of hairs. "in": hairs that enter the body by over 5 mm. "far": tips more than half their length from it.
// Each first without, then with "Follow the body". node tests/drape.mjs http://localhost:8123/ original:stand,strut:howl '{"chest":1}'  (or "all" for every base and pose)
const [url,what='all',set='{}',part='0/1']=process.argv.slice(2);
const b=await chromium.launch({channel:'chromium',args:['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader','--use-vulkan=swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:500,height:500}});p.on('console',m=>/404/.test(m.text())||console.log(m.text().slice(0,300)));p.on('pageerror',e=>console.log('ERR',e.message));
await p.addInitScript(()=>{window.__ww={hold:true}});await p.goto(url);await p.waitForFunction(()=>window.__ww.model);
let list=what==='all'?await p.evaluate(async()=>{const {BASES}=await import('/choices.js'),{POSES}=await import('/pose.js');return Object.keys(BASES).flatMap(b=>Object.keys(POSES).map(p=>b+':'+p));}):what.split(',');
const [i,n]=part.split('/').map(Number);list=list.filter((_,k)=>k%n===i);
for(const item of list){const [base,pose]=item.split(':');console.log(item.padEnd(22),await p.evaluate(async([base,pose,set])=>{
 const W=__ww,f=W.fur,d=f.device,c=document.getElementById('view');c.width=c.height=16;const D=Object.fromEntries(Object.keys(W.model.params).map(k=>[k,0])),out=[];
 for(const drape of[0,1]){W.change({...D,...set},{chestTuft:1,trail:1,pits:1,drape},false,{base,pose,flip:false});await W.rebase();W.advance(0);f.camera={eye:[0,1,6],at:[0,1,0],fov:.5};
  const T=d.createTexture({size:[16,16],format:f.format,usage:17}),k=f.ctx;f.ctx={getCurrentTexture:()=>T};f.render(0,.05);f.ctx=k;
  const from=f.nUnder,N=60000,B=d.createBuffer({size:N*64,usage:9}),e=d.createCommandEncoder();e.copyBufferToBuffer(f.bStrand,from*64,B,0,N*64);d.queue.submit([e.finish()]);await B.mapAsync(1);const S=new Float32Array(B.getMappedRange().slice(0));B.destroy();T.destroy();
  const P=W.model.arrays.position,M=W.model.arrays.normal,skin=f.mesh.groups.find(g=>g.name==='skin'),V=[...new Set(f.mesh.index.subarray(skin.start,skin.start+skin.count))],cell=.03,map=new Map(),key=(x,y,z)=>(x+500)*1e6+(y+500)*1e3+z+500;
  for(const v of V){const q=key(...[0,1,2].map(i=>Math.floor(P[v*4+i]/cell)));(map.get(q)??map.set(q,[]).get(q)).push(v);}
  const height=q=>{let best=1e9,h=9;const a=q.map(v=>Math.floor(v/cell));for(let r=1;r<8&&best===1e9||r===2;r++)for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(let z=-r;z<=r;z++)for(const v of map.get(key(a[0]+x,a[1]+y,a[2]+z))??[]){const e=[0,1,2].map(i=>q[i]-P[v*4+i]),l=e[0]**2+e[1]**2+e[2]**2;if(l<best){best=l;const o=e[0]*M[v*4]+e[1]*M[v*4+1]+e[2]*M[v*4+2];h=Math.sign(o)*(Math.abs(o)<.5*Math.sqrt(l)?Math.abs(o):Math.sqrt(l));}}return h;};
  let n=0,inn=0,far=0,bad=0;for(let i=0;i<N&&n<1500;i++){const o=i*16,len=S[o+14];if(!(len>=0)||[0,1,2,4,5,6,8,9,10].some(j=>!Number.isFinite(S[o+j]))){bad++;continue;}if(len<.05)continue;n++;
   const at=t=>[0,1,2].map(j=>(1-t)**2*S[o+j]+2*t*(1-t)*S[o+4+j]+t*t*S[o+8+j]);const hs=[.5,.75,1].map(t=>height(at(t)));if(Math.min(...hs)<-.005)inn++;if(hs[2]>len*.5)far++;}
  out.push(`in ${(inn/n*100).toFixed(1)}% far ${(far/n*100).toFixed(1)}%${bad?' BAD '+bad:''}`);}
 return out.join('  ->  ')+(f.errors.length?' GPU ERRORS '+f.errors[0]:'');},[base,pose,JSON.parse(set)]));}
await b.close();

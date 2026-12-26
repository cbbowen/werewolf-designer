import fs from 'fs';import {WerewolfModel,PARAMS,DEFAULTS,toHead} from '../werewolf-model.js';
const b=fs.readFileSync(new URL('../werewolf.bin',import.meta.url));let t=performance.now();const m=new WerewolfModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));console.log('load ms',(performance.now()-t).toFixed(0));
if(process.argv[3]){const o=fs.readFileSync(new URL('../'+process.argv[3],import.meta.url));m.setBase(m.readBase(o.buffer.slice(o.byteOffset,o.byteOffset+o.length)));} // node tests/test2.mjs 60 bodybuilder.bin
const F=m.arrays.index,n=m.vertexCount,skin=m.groups[0].count;
const areaN=P=>{const o=new Float32Array(F.length);for(let t=0;t<F.length;t+=3){const a=F[t]*4,b=F[t+1]*4,c=F[t+2]*4;const u=[0,1,2].map(k=>P[b+k]-P[a+k]),v=[0,1,2].map(k=>P[c+k]-P[a+k]);o[t]=u[1]*v[2]-u[2]*v[1];o[t+1]=u[2]*v[0]-u[0]*v[2];o[t+2]=u[0]*v[1]-u[1]*v[0];}return o;};
const tris=skin+m.groups[2].count;
function check(p,name){m.set({...DEFAULTS,...p});m.update();const P=m.arrays.position,N=m.arrays.normal;let nan=0;for(let i=0;i<P.length;i++)if(!Number.isFinite(P[i])||!Number.isFinite(N[i]))nan++;
 // fold: neighbouring faces turned against the averaged normal; stretch: edge ratio vs rest
 const A=areaN(P);let fold=0,where={};const R=m.arrays.rest;let st=0;const isSkin=t=>t<skin||(t>=m.groups[2].start&&t<m.groups[2].start+m.groups[2].count);
 for(let t=0;t<F.length;t+=3){if(!isSkin(t))continue;const l=Math.hypot(A[t],A[t+1],A[t+2]);let s=0;for(let k=0;k<3;k++){const i=F[t+k]*4;s+=(A[t]*N[i]+A[t+1]*N[i+1]+A[t+2]*N[i+2])/l;}if(s/3<.15){fold++;const i=F[t]*4,q=toHead(R[i],R[i+1],R[i+2]);const reg=[];m.regionNames.forEach((r,k)=>{const v=m.arrays['regions'+'ABCD'[k>>2]][F[t]*4+k%4];if(v>120&&r!=='dark')reg.push(r)});const w=reg.join('+');where[w]=(where[w]||0)+1;}}
 return{name,nan,fold,where,h:m.height};}
const base=check({},'default');console.log('default',JSON.stringify(base));
t=performance.now();for(let i=0;i<20;i++){m.set({chest:i/20});m.update();}console.log('update ms',((performance.now()-t)/20).toFixed(1));
let moved=[];for(const p of PARAMS)for(const e of[p.min,p.max]){if(e===p.def)continue;m.set(DEFAULTS);m.update();const P0=m.arrays.position.slice();const r=check({[p.id]:e},p.id+'='+e);let mx=0;for(let i=0;i<P0.length;i+=4)mx=Math.max(mx,Math.hypot(P0[i]-m.arrays.position[i],P0[i+1]-m.arrays.position[i+1],P0[i+2]-m.arrays.position[i+2]));console.log(r.name.padEnd(18),'max move cm',(mx*100).toFixed(1).padStart(5),'folds',r.fold-base.fold,r.nan?'NAN':'',r.fold-base.fold>5?JSON.stringify(r.where):'');}
let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;let worst=[];for(let k=0;k<(+process.argv[2]||60);k++){const p={};for(const q of PARAMS)p[q.id]=rnd()<.5?q.min:q.max;const r=check(p,'corner'+k);worst.push(r.fold);if(r.nan)console.log('NAN',k);if(r.fold>base.fold+150)console.log(k,r.fold,JSON.stringify(r.where));}
worst.sort((a,b)=>a-b);console.log('corner combos: folded tris median',worst[worst.length>>1],'max',worst.at(-1),'of',tris/3);

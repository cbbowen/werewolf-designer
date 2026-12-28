// Every place on both sides: the middle of the shape lies where it should, distances on the flat skin match the body, and nothing lands on the other side.
import fs from 'fs';import {WerewolfModel} from '../werewolf-model.js';import {MarkMaps,PLACES,SHAPES,SHAPE_IDS,placesFor,newMark,cleanMarks,bakeShape,icon} from '../marks.js';
const b=fs.readFileSync(new URL('../werewolf.bin',import.meta.url)),m=new WerewolfModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),M=new MarkMaps(m),R=m._canon,F=m.arrays.index,skin=m.groups[0];let fails=0;
const ok=(n,v,x='')=>{if(!v){fails++;console.log('FAIL',n,x);}},un=e=>e===0x80008000?null:[(e<<16>>16)/32767,(e>>16)/32767];
for(const [id,p] of Object.entries(PLACES))for(const side of p.middle?['left']:['left','right'])for(const shape of ['claws','rings']){
  if(!placesFor(shape).includes(id))continue;const band=shape==='rings',{map}=M.get(shape,id,side),s=side==='right'?-1:1;let wrong=0,n=0,ratio=[];
  for(let t=skin.start;t<skin.start+skin.count;t+=3){const a=F[t],c=F[t+1],u=un(map[a]),v=un(map[c]);if(!u||!v)continue;if(!band&&Math.hypot(...u)>p.r)continue;if(band&&Math.abs(u[1])>p.band.r)continue;n++;if(!p.middle&&R[a*4]*s<-.01)wrong++;
    if(!band)ratio.push(Math.hypot(u[0]-v[0],u[1]-v[1])/Math.max(1e-5,Math.hypot(R[a*4]-R[c*4],R[a*4+1]-R[c*4+1],R[a*4+2]-R[c*4+2])));}
  ratio.sort((a,b)=>a-b);const mid=ratio[ratio.length>>1]??1;ok(id+' '+side+' '+shape,n>40&&!wrong&&mid>.75&&mid<1.2,`triangles ${n}, wrong side ${wrong}, scale ${mid.toFixed(2)}`);
  if(!band)console.log(id.padEnd(10),side.padEnd(6),n,'triangles, scale',mid.toFixed(2),'spread',ratio[ratio.length*.1|0].toFixed(2),ratio[ratio.length*.9|0].toFixed(2));}
for(const id of SHAPE_IDS){const f=bakeShape(id);let i=0;for(const v of f)if(v>127)i++;ok('shape '+id,i>f.length*.01&&i<f.length*.7&&!/NaN/.test(icon(id)),i);const d=newMark(id);ok('start place '+id,placesFor(id).includes(d.place));ok('clean keeps '+id,JSON.stringify(cleanMarks([d]))===JSON.stringify([d]));const w=M.draw([d])[0];ok('draw '+id,Object.values(w).flat().every(v=>typeof v!=='number'||Number.isFinite(v)));}
ok('junk',!cleanMarks([null,3,{shape:'toString'}]).length&&!cleanMarks('x').length&&cleanMarks(Array(20).fill(newMark('claws'))).length===8);
console.log(fails?fails+' failed':'all ok');process.exit(fails?1:0);

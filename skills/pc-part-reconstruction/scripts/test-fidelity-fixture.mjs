// Synthetic software fixture only: these files are synthetic test images, not physical evidence.
import {readFile,writeFile,mkdir} from 'node:fs/promises';import path from 'node:path';import {deflateSync} from 'node:zlib';import {hash} from './job-files.mjs';import {encodePng} from './render.mjs';import {LAYOUT,workFile} from './paths.mjs';
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(buf){let c=0xffffffff;for(const b of buf)c=crcTable[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function pngChunk(type,data){const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'latin1');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;}
// Valid black 8-bit grayscale PNG of the given size. The label goes in a tEXt chunk so different labels give different bytes.
export function syntheticPng(width,height,label){
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=0;
 const pixels=Buffer.alloc((width+1)*height);
 return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),pngChunk('IHDR',header),pngChunk('tEXt',Buffer.from('Comment\0SYNTHETIC '+label,'latin1')),pngChunk('IDAT',deflateSync(pixels)),pngChunk('IEND',Buffer.alloc(0))]);
}
export async function prepareFidelity(root,state){
 const read=async file=>JSON.parse(await readFile(path.join(root,file),'utf8')),put=async(file,v)=>{await mkdir(path.dirname(path.join(root,file)),{recursive:true});await writeFile(path.join(root,file),JSON.stringify(v));};
 await mkdir(path.join(root,LAYOUT.work),{recursive:true});
 const a=await read(LAYOUT.asset),m=await read(LAYOUT.model),q=await read(LAYOUT.review),bytes=await readFile(path.join(root,m.glb));const g=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 const children=new Set((g.nodes??[]).flatMap(n=>n.children??[])),roots=g.nodes.map((n,i)=>i).filter(i=>!children.has(i));const app=g.nodes.push({name:'appearance',mesh:0})-1,mate=g.nodes.push({name:'mating',children:roots})-1;g.scenes=[{nodes:[app,mate]}];g.scene=0;let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);const out=Buffer.concat([h,j]);await writeFile(path.join(root,m.glb),out);const digest=hash(out);await put(m.formatReport,{tool:'Khronos glTF Validator',errors:0,warnings:0,modelSha256:digest,note:'MOCK SYNTHETIC TEST'});m.layers={appearance:['appearance'],interfaces:['mating']};await put(LAYOUT.model,m);q.modelSha256=digest;
 const source=state.sources[0].id;async function cap(id,extra){const file=workFile('test-fidelity-'+encodeURIComponent(id)+'.png'),b=syntheticPng(512,512,id);await writeFile(path.join(root,file),b);return {renderFile:file,renderSha256:hash(b),referenceSourceId:source,camera:{position:[0,10,20],target:[0,0,0],projection:'perspective',fov:45},renderer:{viewport:[512,512],colorSpace:'srgb',toneMapping:'none',exposure:1,lighting:'synthetic-test'},...extra};}
 const pass=keys=>Object.fromEntries(keys.map(key=>[key,{status:'pass',reason:'SYNTHETIC fixture assertion'}]));const comparisons=[];for(const view of state.part.kind==='motherboard'?['front','side','rear_io']:['front','side'])for(const mode of ['beauty','geometry_only'])comparisons.push(await cap(view+'-'+mode,{view,mode,framing:'whole_part'}));q.appearance={modelSha256:digest,features:pass(['silhouette','componentPlacement','surfaceDetail','materials','referenceLikeness']),comparisons,details:['markings','surfacePattern','smallComponents','materialFinish'].map(kind=>({kind,referenceSourceId:source,nodeName:'appearance'}))};q.socketGeometry=[];for(const i of a.interfaces){const captures=[];for(const mode of ['mating_face','oblique','geometry_only'])captures.push(await cap(i.id+'-'+mode,{mode,interfaceId:i.id,framing:'interface',interfacePixels:256}));q.socketGeometry.push({interfaceId:i.id,features:pass(['housingProfile','cavity','contactShape','contactLayout','polarization','retention','matingFace','orientation']),captures});}await put(LAYOUT.review,q);return q;
}

// A SYNTHETIC RGB photo drawn in the test: a background colour, then each rectangle filled in order.
// rects: [{box: [x0, y0, x1, y1], color: [r, g, b]}], in pixels, x1 and y1 exclusive.
export function drawnPng(width, height, rects, background = [235, 235, 230]) {
 const rgb = Buffer.alloc(width * height * 3);
 for (let p = 0; p < width * height; p++) rgb.set(background, p * 3);
 for (const {box: [x0, y0, x1, y1], color} of rects) for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) rgb.set(color, (y * width + x) * 3);
 return encodePng(width, height, rgb);
}

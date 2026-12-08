import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {audit} from './workflow.mjs';
import {prepareFidelity,syntheticPng} from './test-fidelity-fixture.mjs';
import {imageInfo} from './image-info.mjs';
const root=await mkdtemp(path.join(tmpdir(),'pc-part-workflow-test-')),sha=b=>createHash('sha256').update(b).digest('hex'),put=async(n,v)=>writeFile(path.join(root,n),JSON.stringify(v)),field=value=>({value,status:'verified',sourceIds:['s']});
const source=Buffer.from('SYNTHETIC CAD TEST FIXTURE, NOT REAL HARDWARE');await writeFile(path.join(root,'source.step'),source);await writeFile(path.join(root,'render.png'),syntheticPng(64,64,'review image'));
const a={schemaVersion:'1.0',assetId:'test',identity:{model:'Synthetic test header'},coordinateFrame:{units:'mm',handedness:'right'},dimensions:{},sources:[{id:'s',kind:'manufacturer_cad',title:'SYNTHETIC TEST ONLY',file:'source.step',locator:'Synthetic fixture'}],interfaces:[{id:'h',nodeName:'interface:h',label:'Test header',family:'pc-fan',matingRole:'board_header',identityStatus:'verified',sourceIds:['s'],key:'k',polarization:{code:'k',status:'verified',sourceIds:['s']},contacts:{gender:field('male_pin'),positions:field(4),populated:field(4),layout:{rows:1,columns:4,status:'verified',sourceIds:['s']},pitch:null,modeledCount:4,pin1:{status:'verified',sourceIds:['s']},pinout:{status:'verified',view:'synthetic mating face',sourceIds:['s'],pins:[1,2,3,4].map(position=>({position,function:'test',direction:'input',sourceIds:['s']}))}},electrical:{},geometry:{status:'verified',sourceIds:['s'],complete:true,omittedFeatures:[],criticalDimensions:[{name:'width',value:10,unit:'mm',status:'verified',toleranceMm:.1,sourceIds:['s'],raw:{value:1,unit:'cm',locator:'synthetic test drawing'}}]},frame:{positionMm:[0,0,0],quaternion:[0,0,0,1],status:'verified',sourceIds:['s']},insertion:{outwardNormal:[0,0,1],status:'verified',sourceIds:['s']},keepOut:{status:'verified',sourceIds:['s'],volumes:[{}]},checks:[]}],claims:{mechanicalFit:'unknown',assemblyReady:false}};
function glb(contactCount=4){const g={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'interface:h',children:Array.from({length:contactCount},(_,i)=>i+1)},...Array.from({length:contactCount},(_,i)=>({name:'pin'+(i+1),mesh:0,extras:{interfaceId:'h',featureType:'contact',contactPosition:i+1}}))],meshes:[{}]};let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);return Buffer.concat([h,j]);}
const state={schemaVersion:'1.0',part:{kind:'fan',model:a.identity.model},target:'dimensioned',maxModelRevisions:3,files:{asset:'asset.json',inventory:'inventory.json',model:'model.json',review:'review.json',knowledge:'knowledge.json'},sources:[{id:'s',kind:'manufacturer_cad',file:'source.step',sha256:sha(source)}],revisions:[]};
const inv={complete:true,interfaces:[{id:'h',sourceIds:['s']}]},knowledge={assetId:'test',facts:[{id:'f',subject:'h',predicate:'pin_count',value:4,status:'verified',sourceIds:['s']}]},model={glb:'model.glb',units:'metres',formatReport:'format.json'};
let review;
async function baseline(){await writeFile(path.join(root,'source.step'),source);await writeFile(path.join(root,'render.png'),syntheticPng(64,64,'review image'));await put('asset.json',a);await put('inventory.json',inv);await put('knowledge.json',knowledge);await put('model.json',model);const bytes=glb();await writeFile(path.join(root,'model.glb'),bytes);await put('format.json',{tool:'Khronos glTF Validator',errors:0,warnings:0,modelSha256:sha(bytes),note:'MOCK validator result; this test verifies orchestration only'});review={renderSha256:{'render.png':sha(await readFile(path.join(root,'render.png')))},modelSha256:sha(bytes),assetSha256:sha(await readFile(path.join(root,'asset.json'))),inventorySha256:sha(await readFile(path.join(root,'inventory.json'))),knowledgeSha256:sha(await readFile(path.join(root,'knowledge.json'))),sockets:[{interfaceId:'h',features:Object.fromEntries(['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation'].map(k=>[k,{status:'pass',reason:'SYNTHETIC TEST ONLY'}])),renderFiles:['render.png'],referenceSourceIds:['s']}],dimensions:[{interfaceId:'h',name:'width',modelValueMm:10,method:'synthetic test measurement',sourceIds:['s']}]};await put('review.json',review);review=await prepareFidelity(root,state);state.revisions=[{modelSha256:sha(await readFile(path.join(root,'model.glb')))}];}
let passed=0;async function test(n,fn){await baseline();await fn();passed++;console.log('PASS '+n);}
await test('Complete synthetic review can pass the coordinator',async()=>assert.equal((await audit(root,state)).ready,true));
await test('A specific socket gender failure blocks release',async()=>{review.sockets[0].features.contactGender.status='fail';await put('review.json',review);assert.equal((await audit(root,state)).ready,false);});
await test('A missing contact mesh is caught independently of appearance',async()=>{await writeFile(path.join(root,'model.glb'),glb(3));const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'fail');});
await test('Model changes invalidate previous review',async()=>{review.modelSha256='old';await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='review').status,'fail');});
await test('Knowledge changes invalidate previous review',async()=>{await put('knowledge.json',{...knowledge,facts:[...knowledge.facts,{...knowledge.facts[0],id:'f2'}]});assert.equal((await audit(root,state)).ready,false);});
await test('Dimension outside source tolerance fails',async()=>{review.dimensions[0].modelValueMm=11;await put('review.json',review);assert.equal((await audit(root,state)).ready,false);});
await test('Changed source bytes fail provenance',async()=>{await writeFile(path.join(root,'source.step'),'changed');assert.equal((await audit(root,state)).gates.find(g=>g.id==='references').status,'unknown');});
await test('Incomplete inventory blocks release',async()=>{await put('inventory.json',{...inv,complete:false});assert.equal((await audit(root,state)).ready,false);});
await test('Unknown physical contact count blocks dimensioned release',async()=>{const x=structuredClone(a);x.interfaces[0].contacts.populated={value:null,status:'unknown',sourceIds:[]};x.interfaces[0].contacts.modeledCount=null;await put('asset.json',x);assert.equal((await audit(root,state)).gates.find(g=>g.id==='measurements').status,'unknown');});
await test('Artifact paths cannot escape a job directory',async()=>{await put('model.json',{...model,glb:'../outside.glb'});assert.equal((await audit(root,state)).gates.find(g=>g.id==='model').status,'fail');});
await test('Revision exhaustion requests review instead of indefinite regeneration',async()=>{review.sockets[0].features.keying.status='fail';await put('review.json',review);const s={...state,revisions:[{},{},{}]};assert.equal((await audit(root,s)).status,'needs_review');});
await test('Release command refuses a failed job',async()=>{review.sockets[0].features.pinCount.status='fail';await put('review.json',review);await put('workflow.json',state);let status;try{execFileSync(process.execPath,[fileURLToPath(new URL('./workflow.mjs',import.meta.url)),'release',root],{windowsHide:true,stdio:'pipe'});}catch(e){status=e.status;}assert.equal(status,2);await assert.rejects(access(path.join(root,'release.json')));});

await test('Missing layer ownership blocks appearance approval',async()=>{await put('model.json',model);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Blockout appearance fails even with correct contact count',async()=>{review.appearance.features.referenceLikeness={status:'fail',reason:'Generic boxes lose source detail'};await put('review.json',review);const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'pass');assert.equal(r.gates.find(g=>g.id==='appearance').status,'fail');});
await test('Correct pin count cannot approve wrong socket contact shape',async()=>{review.socketGeometry[0].features.contactShape={status:'fail',reason:'Actual contact profile is wrong'};await put('review.json',review);const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'pass');assert.equal(r.gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('Shared layer ownership is rejected',async()=>{const m=JSON.parse(await readFile(path.join(root,'model.json'),'utf8'));m.layers.appearance=m.layers.interfaces;await put('model.json',m);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('A texture/beauty view cannot replace geometry-only review',async()=>{review.appearance.comparisons=review.appearance.comparisons.filter(c=>c.mode!=='geometry_only');await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('A whole board screenshot cannot stand in for a socket close-up',async()=>{review.socketGeometry[0].captures[0].framing='whole_part';await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('One screenshot cannot satisfy all socket inspection passes',async()=>{review.socketGeometry[0].captures=review.socketGeometry[0].captures.map(c=>({...c,renderFile:review.socketGeometry[0].captures[0].renderFile,renderSha256:review.socketGeometry[0].captures[0].renderSha256}));await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('Unimplemented detail inventory cannot pass',async()=>{review.appearance.details[0].nodeName='not-in-glb';await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Stale appearance render bytes invalidate fidelity review',async()=>{await writeFile(path.join(root,review.appearance.comparisons[0].renderFile),'changed image');assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Changed model hash invalidates appearance approval',async()=>{review.appearance.modelSha256='old';await put('review.json',review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});

await test('An unrecorded GLB fails the model gate',async()=>{
 const r=await audit(root,{...state,revisions:[]});
 assert.ok(r.gates.find(g=>g.id==='model').issues.some(i=>/not a recorded model revision/.test(i)));
});
await test('Image headers report format and pixel size',async()=>{
 assert.deepEqual(imageInfo(syntheticPng(3,2,'header test')),{format:'png',width:3,height:2});
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x04,0x00,0x00,0xff,0xc0,0x00,0x11,0x08,0x01,0xe0,0x02,0x80,0x03,0,0,0,0,0,0,0,0,0,0,0,0,0,0]);
 assert.deepEqual(imageInfo(jpeg),{format:'jpeg',width:640,height:480});
 assert.equal(imageInfo(Buffer.from('SYNTHETIC not an image')),null);
});
await test('Non-image bytes cannot stand in for a fidelity render',async()=>{
 const c=review.appearance.comparisons[0],bytes=Buffer.from('not an image');
 await writeFile(path.join(root,c.renderFile),bytes);c.renderSha256=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/not a PNG or JPEG/.test(i)));
});
await test('Fidelity render size must match the declared viewport',async()=>{
 const c=review.appearance.comparisons[0],bytes=syntheticPng(256,256,'wrong size');
 await writeFile(path.join(root,c.renderFile),bytes);c.renderSha256=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/declares viewport 512x512/.test(i)));
});
await test('Socket review renders must be images',async()=>{
 const bytes=Buffer.from('not an image');
 await writeFile(path.join(root,'render.png'),bytes);review.renderSha256['render.png']=sha(bytes);await put('review.json',review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='review').issues.some(i=>/not a PNG or JPEG/.test(i)));
});
console.log(passed+' workflow tests passed; all fixtures synthetic, no real fit approval. Temp evidence: '+root);

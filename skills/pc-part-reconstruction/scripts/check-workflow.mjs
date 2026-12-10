import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {audit} from './workflow.mjs';
import {prepareFidelity,syntheticPng} from './test-fidelity-fixture.mjs';
import {imageInfo} from './image-info.mjs';
import {BUILD_OUTPUTS,LAYOUT,jobPaths,resourceFile,workFile} from './paths.mjs';
const L=LAYOUT;
const root=await mkdtemp(path.join(tmpdir(),'pc-part-workflow-test-')),at=rel=>path.join(root,rel),sha=b=>createHash('sha256').update(b).digest('hex'),field=value=>({value,status:'verified',sourceIds:['s']});
const write=async(rel,bytes)=>{await mkdir(path.dirname(at(rel)),{recursive:true});await writeFile(at(rel),bytes);},put=async(rel,v)=>write(rel,JSON.stringify(v));
const sourceFile=resourceFile('s','.step'),renderFile=workFile('render.png');
const source=Buffer.from('SYNTHETIC CAD TEST FIXTURE, NOT REAL HARDWARE');
const a={schemaVersion:'1.0',assetId:'test',identity:{model:'Synthetic test header'},coordinateFrame:{units:'mm',handedness:'right'},dimensions:{},sources:[{id:'s',kind:'manufacturer_cad',title:'SYNTHETIC TEST ONLY',file:sourceFile,locator:'Synthetic fixture'}],interfaces:[{id:'h',nodeName:'interface:h',label:'Test header',family:'pc-fan',matingRole:'board_header',identityStatus:'verified',sourceIds:['s'],key:'k',polarization:{code:'k',status:'verified',sourceIds:['s']},contacts:{gender:field('male_pin'),positions:field(4),populated:field(4),layout:{rows:1,columns:4,status:'verified',sourceIds:['s']},pitch:null,modeledCount:4,pin1:{status:'verified',sourceIds:['s']},pinout:{status:'verified',view:'synthetic mating face',sourceIds:['s'],pins:[1,2,3,4].map(position=>({position,function:'test',direction:'input',sourceIds:['s']}))}},electrical:{},geometry:{status:'verified',sourceIds:['s'],complete:true,omittedFeatures:[],criticalDimensions:[{name:'width',value:10,unit:'mm',status:'verified',toleranceMm:.1,sourceIds:['s'],raw:{value:1,unit:'cm',locator:'synthetic test drawing'}}]},frame:{positionMm:[0,0,0],quaternion:[0,0,0,1],status:'verified',sourceIds:['s']},insertion:{outwardNormal:[0,0,1],status:'verified',sourceIds:['s']},keepOut:{status:'verified',sourceIds:['s'],volumes:[{}]},checks:[]}],claims:{mechanicalFit:'unknown',assemblyReady:false}};
function glb(contactCount=4){const g={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'interface:h',children:Array.from({length:contactCount},(_,i)=>i+1)},...Array.from({length:contactCount},(_,i)=>({name:'pin'+(i+1),mesh:0,extras:{interfaceId:'h',featureType:'contact',contactPosition:i+1}}))],meshes:[{}]};let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);return Buffer.concat([h,j]);}
const state={schemaVersion:'1.0',part:{kind:'fan',model:a.identity.model},target:'dimensioned',maxModelRevisions:3,sources:[{id:'s',kind:'manufacturer_cad',file:sourceFile,sha256:sha(source)}],revisions:[]};
const inv={complete:true,interfaces:[{id:'h',sourceIds:['s']}]},knowledge={assetId:'test',facts:[{id:'f',subject:'h',predicate:'pin_count',value:4,status:'verified',sourceIds:['s']}]},model={glb:L.glb,units:'metres',formatReport:L.format};
let review;
async function baseline(){await write(sourceFile,source);await write(renderFile,syntheticPng(64,64,'review image'));await put(L.asset,a);await put(L.inventory,inv);await put(L.knowledge,knowledge);await put(L.model,model);const bytes=glb();await write(L.glb,bytes);await put(L.format,{tool:'Khronos glTF Validator',errors:0,warnings:0,modelSha256:sha(bytes),note:'MOCK validator result; this test verifies orchestration only'});review={renderSha256:{[renderFile]:sha(await readFile(at(renderFile)))},modelSha256:sha(bytes),assetSha256:sha(await readFile(at(L.asset))),inventorySha256:sha(await readFile(at(L.inventory))),knowledgeSha256:sha(await readFile(at(L.knowledge))),sockets:[{interfaceId:'h',features:Object.fromEntries(['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation'].map(k=>[k,{status:'pass',reason:'SYNTHETIC TEST ONLY'}])),renderFiles:[renderFile],referenceSourceIds:['s']}],dimensions:[{interfaceId:'h',name:'width',modelValueMm:10,method:'synthetic test measurement',sourceIds:['s']}]};await put(L.review,review);review=await prepareFidelity(root,state);state.revisions=[{modelSha256:sha(await readFile(at(L.glb)))}];}
let passed=0;async function test(n,fn){await baseline();await fn();passed++;console.log('PASS '+n);}
await test('Complete synthetic review can pass the coordinator',async()=>assert.equal((await audit(root,state)).ready,true));
await test('A specific socket gender failure blocks release',async()=>{review.sockets[0].features.contactGender.status='fail';await put(L.review,review);assert.equal((await audit(root,state)).ready,false);});
await test('A missing contact mesh is caught independently of appearance',async()=>{await write(L.glb,glb(3));const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'fail');});
await test('Model changes invalidate previous review',async()=>{review.modelSha256='old';await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='review').status,'fail');});
await test('Knowledge changes invalidate previous review',async()=>{await put(L.knowledge,{...knowledge,facts:[...knowledge.facts,{...knowledge.facts[0],id:'f2'}]});assert.equal((await audit(root,state)).ready,false);});
await test('Dimension outside source tolerance fails',async()=>{review.dimensions[0].modelValueMm=11;await put(L.review,review);assert.equal((await audit(root,state)).ready,false);});
await test('Changed source bytes fail provenance',async()=>{await write(sourceFile,'changed');assert.equal((await audit(root,state)).gates.find(g=>g.id==='references').status,'unknown');});
await test('Incomplete inventory blocks release',async()=>{await put(L.inventory,{...inv,complete:false});assert.equal((await audit(root,state)).ready,false);});
await test('Unknown physical contact count blocks dimensioned release',async()=>{const x=structuredClone(a);x.interfaces[0].contacts.populated={value:null,status:'unknown',sourceIds:[]};x.interfaces[0].contacts.modeledCount=null;await put(L.asset,x);assert.equal((await audit(root,state)).gates.find(g=>g.id==='measurements').status,'unknown');});
await test('Artifact paths cannot escape a job directory',async()=>{await put(L.model,{...model,glb:'../outside.glb'});assert.equal((await audit(root,state)).gates.find(g=>g.id==='model').status,'fail');});
await test('Revision exhaustion requests review instead of indefinite regeneration',async()=>{review.sockets[0].features.keying.status='fail';await put(L.review,review);const s={...state,revisions:[{},{},{}]};assert.equal((await audit(root,s)).status,'needs_review');});
await test('Release command refuses a failed job',async()=>{review.sockets[0].features.pinCount.status='fail';await put(L.review,review);await put(L.workflow,state);let status;try{execFileSync(process.execPath,[fileURLToPath(new URL('./workflow.mjs',import.meta.url)),'release',root],{windowsHide:true,stdio:'pipe'});}catch(e){status=e.status;}assert.equal(status,2);await assert.rejects(access(at(L.release)));});

await test('Missing layer ownership blocks appearance approval',async()=>{await put(L.model,model);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Blockout appearance fails even with correct contact count',async()=>{review.appearance.features.referenceLikeness={status:'fail',reason:'Generic boxes lose source detail'};await put(L.review,review);const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'pass');assert.equal(r.gates.find(g=>g.id==='appearance').status,'fail');});
await test('Correct pin count cannot approve wrong socket contact shape',async()=>{review.socketGeometry[0].features.contactShape={status:'fail',reason:'Actual contact profile is wrong'};await put(L.review,review);const r=await audit(root,state);assert.equal(r.gates.find(g=>g.id==='model').status,'pass');assert.equal(r.gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('Shared layer ownership is rejected',async()=>{const m=JSON.parse(await readFile(at(L.model),'utf8'));m.layers.appearance=m.layers.interfaces;await put(L.model,m);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('A texture/beauty view cannot replace geometry-only review',async()=>{review.appearance.comparisons=review.appearance.comparisons.filter(c=>c.mode!=='geometry_only');await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('A whole board screenshot cannot stand in for a socket close-up',async()=>{review.socketGeometry[0].captures[0].framing='whole_part';await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('One screenshot cannot satisfy all socket inspection passes',async()=>{review.socketGeometry[0].captures=review.socketGeometry[0].captures.map(c=>({...c,renderFile:review.socketGeometry[0].captures[0].renderFile,renderSha256:review.socketGeometry[0].captures[0].renderSha256}));await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='socket_geometry').status,'fail');});
await test('Unimplemented detail inventory cannot pass',async()=>{review.appearance.details[0].nodeName='not-in-glb';await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Stale appearance render bytes invalidate fidelity review',async()=>{await write(review.appearance.comparisons[0].renderFile,'changed image');assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});
await test('Changed model hash invalidates appearance approval',async()=>{review.appearance.modelSha256='old';await put(L.review,review);assert.equal((await audit(root,state)).gates.find(g=>g.id==='appearance').status,'fail');});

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
 await write(c.renderFile,bytes);c.renderSha256=sha(bytes);await put(L.review,review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/not a PNG or JPEG/.test(i)));
});
await test('Fidelity render size must match the declared viewport',async()=>{
 const c=review.appearance.comparisons[0],bytes=syntheticPng(256,256,'wrong size');
 await write(c.renderFile,bytes);c.renderSha256=sha(bytes);await put(L.review,review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='appearance').issues.some(i=>/declares viewport 512x512/.test(i)));
});
await test('Socket review renders must be images',async()=>{
 const bytes=Buffer.from('not an image');
 await write(renderFile,bytes);review.renderSha256[renderFile]=sha(bytes);await put(L.review,review);
 assert.ok((await audit(root,state)).gates.find(g=>g.id==='review').issues.some(i=>/not a PNG or JPEG/.test(i)));
});

// The job layout (paths.mjs): workflow.json at the root, everything else in one of the six folders, and jobPaths
// gives each path under the job directory.
const FOLDERS=['resources','spec','evidence','work','output','scripts'];
await test('The job layout puts every file in its folder, and jobPaths places it under the job',async()=>{
 assert.deepEqual(FOLDERS.map(f=>L[f]),FOLDERS);
 for(const [key,relative] of Object.entries(L))assert.ok(relative===L.workflow||FOLDERS.some(f=>relative===f||relative.startsWith(f+'/')),key+' '+relative);
 assert.deepEqual(['part','knowledge','components'].map(k=>L[k].split('/')[0]),['spec','spec','spec']);
 assert.deepEqual(['ledger','review','renders','observations','registrations','placements','dimensions','format','build','release','cropIndex','cropLock'].map(k=>L[k].split('/')[0]),Array(12).fill('evidence'));
 assert.deepEqual(['crops','closeups','views','overlays','report','handoff'].map(k=>L[k].split('/')[0]),Array(6).fill('work'));
 assert.deepEqual(['glb','model','asset','inventory','manifest'].map(k=>L[k].split('/')[0]),Array(5).fill('output'));
 // The release record is committed with the evidence; output/ holds only what part_build regenerates.
 assert.equal(L.release,'evidence/release.json');
 assert.deepEqual(Object.values(L).filter(p=>p.startsWith('output/')).sort(),[...BUILD_OUTPUTS].sort());
 const paths=jobPaths(root+'/');
 assert.equal(paths.asset,path.join(root,L.asset));
 assert.equal(paths.registrationFile('front-top'),path.join(root,L.registrations,'front-top.json'));
 assert.equal(paths.closeupFile('J1','oblique'),path.join(root,L.closeups,'J1-oblique.png'));
});

// The static check: no module but paths.mjs names a job file. It reads the tools, gates, fixtures, generators,
// the kernel, the viewer and the hook (the check-*.mjs suites assert the layout and the messages, and docs are exempt) and
// flags each string literal without spaces that names a job path, by the layout paths.mjs gives: a LAYOUT path
// with its folder (output/asset.json), a LAYOUT file name as a path segment (asset.json), or a LAYOUT folder name
// followed by a slash (registrations/). A name a library standard, the library sources or the skill shares
// (review.json, review.lock, release.json, renders/renders.json, library/sources/index.json, a job's spec/components/
// beside the old library/components/, skills/pc-part-reconstruction/scripts/) counts only with its job folder.
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const SHARED_NAMES=new Set(['review.json','review.lock','release.json','renders.json','index.json','components','scripts']);
const layoutPaths=Object.values(L).filter(p=>p.includes('/'));
const layoutNames=[...new Set(Object.values(L).map(p=>p.split('/').at(-1)))].filter(n=>!SHARED_NAMES.has(n));
const fileNames=layoutNames.filter(n=>n.includes('.')),folderNames=layoutNames.filter(n=>!n.includes('.'));
export function namesJobFile(literal){
 if(!literal||/\s/.test(literal))return null;
 const wrapped='/'+literal+'/';
 return layoutPaths.find(p=>wrapped.includes('/'+p+'/'))??fileNames.find(n=>wrapped.includes('/'+n+'/'))??folderNames.find(f=>('/'+literal).includes('/'+f+'/'))??null;
}
// The string literals of a module, each template literal split at its ${...} parts. Comments and regular
// expression literals are skipped; a slash starts a regular expression after an operator, a bracket or a keyword.
export function stringLiterals(source){
 const found=[];let i=0,prev='';
 const regexAfter=/[(,=:[!&|?{};+\-*%<>~^]$|^$|\b(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/;
 while(i<source.length){
  const c=source[i];
  if(c==='/'&&source[i+1]==='/'){i=source.indexOf('\n',i);if(i<0)break;continue;}
  if(c==='/'&&source[i+1]==='*'){i=source.indexOf('*/',i+2)+2;if(i<2)break;continue;}
  if(c==='\''||c==='"'){let j=i+1,s='';while(j<source.length&&source[j]!==c){if(source[j]==='\\'){s+=source[j+1];j+=2;continue;}s+=source[j++];}found.push(s);i=j+1;prev='x';continue;}
  if(c==='`'){let j=i+1,s='';while(j<source.length&&source[j]!=='`'){if(source[j]==='\\'){s+=source[j+1];j+=2;continue;}if(source[j]==='$'&&source[j+1]==='{'){found.push(s);s='';let depth=1;const start=j+=2;while(j<source.length&&depth){if(source[j]==='{')depth++;else if(source[j]==='}')depth--;j++;}found.push(...stringLiterals(source.slice(start,j-1)));continue;}s+=source[j++];}found.push(s);i=j+1;prev='x';continue;}
  if(c==='/'&&regexAfter.test(prev.trimEnd())){let j=i+1,inClass=false;while(j<source.length&&source[j]!=='\n'){if(source[j]==='\\'){j+=2;continue;}if(source[j]==='[')inClass=true;else if(source[j]===']')inClass=false;else if(source[j]==='/'&&!inClass)break;j++;}i=j+1;while(/[a-z]/i.test(source[i]??''))i++;prev='x';continue;}
  if(!/\s/.test(c))prev=(/[\w$]/.test(c)&&/[\w$]$/.test(prev)?prev:prev.slice(-12))+c;
  i++;
 }
 return found;
}
async function modulesOf(dir,recursive){
 const entries=await readdir(path.join(repo,dir),{withFileTypes:true});
 const files=[];
 for(const e of entries){const rel=dir+'/'+e.name;if(e.isDirectory()&&recursive)files.push(...await modulesOf(rel,true));else if(e.isFile()&&/\.(mjs|js)$/.test(e.name))files.push(rel);}
 return files;
}
await test('No module but paths.mjs names a job file; check-*.mjs suites and docs are exempt',async()=>{
 const skill='skills/pc-part-reconstruction';
 const modules=[...await modulesOf(skill+'/scripts',false),...await modulesOf(skill+'/generators',true),...await modulesOf(skill+'/kernel',true),...await modulesOf('viewer',false),...await modulesOf('.claude/hooks',false)]
  .filter(f=>!/\/check-[^/]*\.mjs$/.test(f)&&!f.endsWith('/paths.mjs'));
 assert.ok([skill+'/scripts/workflow.mjs',skill+'/generators/motherboard/generate.mjs',skill+'/kernel/1/profile.mjs','viewer/app.js','.claude/hooks/protect-evidence.mjs'].every(f=>modules.includes(f)));
 const offenders=[];
 for(const file of modules)for(const literal of stringLiterals(await readFile(path.join(repo,file),'utf8'))){const name=namesJobFile(literal);if(name)offenders.push(file+": '"+literal+"' names "+name);}
 assert.deepEqual(offenders,[],'Take these paths from paths.mjs:\n'+offenders.join('\n'));
 // The check itself: each kind of name is caught, prose and library files are not.
 for(const literal of ['output/asset.json','asset.json','x/evidence-ledger.jsonl','model.glb','spec/part.json','registrations/','evidence/measurements','work/crops/','evidence/review.json','evidence/release.json'])assert.ok(namesJobFile(literal),literal);
 for(const literal of ['part.json is missing','review.json','release.json','renders/renders.json','sources/index.json','dimensions','registrations','skills/pc-part-reconstruction/scripts','asset.json.bak'])assert.equal(namesJobFile(literal),null,literal);
 assert.deepEqual(stringLiterals("const a='x'; // 'asset.json'\nconst r=/model\\.glb'/; const t=`a${'b'}c`; x=a/2/'d';"),['x','a','b','c','d']);
});
console.log(passed+' workflow tests passed; all fixtures synthetic, no real fit approval. Temp evidence: '+root);

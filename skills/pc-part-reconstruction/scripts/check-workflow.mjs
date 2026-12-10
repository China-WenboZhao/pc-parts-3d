// The audit (workflow.mjs) on a SYNTHETIC tiered job, the job layout (paths.mjs) and the static check that no module
// but paths.mjs names a job file. Every test changes its own copy of one reviewed job that passes every gate.
import assert from 'node:assert/strict';
import {writeFile,readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {audit} from './workflow.mjs';
import {syntheticPng} from './test-fidelity-fixture.mjs';
import {AGENT_REVIEWER,copyJob,createLibrary,releaseStandards,reviewedBuildJob,rewriteGlb,tempRoot} from './test-library-fixture.mjs';
import {resolveRoots} from './roots.mjs';
import {imageInfo} from './image-info.mjs';
import {BUILD_OUTPUTS,LAYOUT,closeupFile,jobPaths} from './paths.mjs';
const L=LAYOUT,sha=b=>createHash('sha256').update(b).digest('hex');
const library=await createLibrary();await releaseStandards(library);
const roots=resolveRoots(library),template=await reviewedBuildJob(library);
let root,state,review;
const at=rel=>path.join(root,rel),read=async rel=>JSON.parse(await readFile(at(rel),'utf8')),put=(rel,v)=>writeFile(at(rel),JSON.stringify(v,null,2)+'\n');
const check=(s=state)=>audit(root,s,roots),gate=async(id,s)=>(await check(s)).gates.find(g=>g.id===id);
let passed=0;async function test(n,fn){root=await copyJob(library,template);state=await read(L.workflow);review=await read(L.review);await fn();passed++;console.log('PASS '+n);}
await test('A reviewed synthetic tiered job passes every gate',async()=>{const r=await check();assert.equal(r.ready,true,JSON.stringify(r.gates.filter(g=>g.status!=='pass')));});
await test('A missing contact mesh fails the model gate',async()=>{
 await writeFile(at(L.glb),rewriteGlb(await readFile(at(L.glb)),g=>{const pin=g.nodes.find(n=>n.extras?.interfaceId==='JHDR1'&&n.extras?.featureType==='contact');delete pin.extras.featureType;}));
 assert.equal((await gate('model')).status,'fail');
});
await test('Model changes invalidate previous review',async()=>{review.modelSha256='old';await put(L.review,review);assert.equal((await gate('review')).status,'fail');});
await test('Knowledge changes invalidate previous review',async()=>{const k=await read(L.knowledge);k.facts.push({...k.facts[0],id:'jhdr1-pins-2'});await put(L.knowledge,k);assert.match((await gate('review')).issues.join('; '),/Inventory\/knowledge review missing or stale/);});
await test('Changed source bytes fail provenance',async()=>{await writeFile(at(state.sources[0].file),'changed');assert.equal((await gate('references')).status,'unknown');});
await test('Artifact paths cannot escape a job directory',async()=>{const m=await read(L.model);await put(L.model,{...m,glb:'../outside.glb'});assert.equal((await gate('model')).status,'fail');});
await test('Revision exhaustion requests review instead of indefinite regeneration',async()=>{
 review.appearance.features.referenceLikeness={status:'fail',reason:'SYNTHETIC generic boxes lose source detail',reviewer:AGENT_REVIEWER};await put(L.review,review);
 assert.equal((await check()).status,'needs_work');
 assert.equal((await check({...state,revisions:[...state.revisions,{},{}]})).status,'needs_review');
});
await test('An unrecorded GLB fails the model gate',async()=>{
 assert.ok((await gate('model',{...state,revisions:[]})).issues.some(i=>/not a recorded model revision; run part_build/.test(i)));
});
await test('Instance review renders must be images',async()=>{
 const file=closeupFile('JHDR1','oblique'),bytes=Buffer.from('not an image');
 await writeFile(at(file),bytes);review.renderSha256[file]=sha(bytes);await put(L.review,review);
 assert.ok((await gate('review')).issues.some(i=>/Review render is not a PNG or JPEG image/.test(i)));
});

// The appearance gate: layer ownership, the whole-part comparisons, the details and their freshness.
await test('Missing layer ownership blocks appearance approval',async()=>{const m=await read(L.model);delete m.layers;await put(L.model,m);assert.equal((await gate('appearance')).status,'fail');});
await test('Blockout appearance fails even with correct contact count',async()=>{review.appearance.features.referenceLikeness={status:'fail',reason:'Generic boxes lose source detail',reviewer:AGENT_REVIEWER};await put(L.review,review);const r=await check();assert.equal(r.gates.find(g=>g.id==='model').status,'pass');assert.equal(r.gates.find(g=>g.id==='appearance').status,'fail');});
await test('Shared layer ownership is rejected',async()=>{const m=await read(L.model);m.layers.appearance=m.layers.interfaces;await put(L.model,m);assert.equal((await gate('appearance')).status,'fail');});
await test('A texture/beauty view cannot replace geometry-only review',async()=>{review.appearance.comparisons=review.appearance.comparisons.filter(c=>c.mode!=='geometry_only');await put(L.review,review);assert.equal((await gate('appearance')).status,'fail');});
await test('Unimplemented detail inventory cannot pass',async()=>{review.appearance.details[0].nodeName='not-in-glb';await put(L.review,review);assert.equal((await gate('appearance')).status,'fail');});
await test('Stale appearance render bytes invalidate fidelity review',async()=>{await writeFile(at(review.appearance.comparisons[0].renderFile),'changed image');assert.equal((await gate('appearance')).status,'fail');});
await test('Changed model hash invalidates appearance approval',async()=>{review.appearance.modelSha256='old';await put(L.review,review);assert.equal((await gate('appearance')).status,'fail');});
await test('An unstamped appearance verdict fails the appearance gate',async()=>{const {reviewer,...unstamped}=review.appearance.features.silhouette;review.appearance.features.silhouette=unstamped;await put(L.review,review);assert.match((await gate('appearance')).issues.join('; '),/appearance\/silhouette/);});
await test('Image headers report format and pixel size',async()=>{
 assert.deepEqual(imageInfo(syntheticPng(3,2,'header test')),{format:'png',width:3,height:2});
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x04,0x00,0x00,0xff,0xc0,0x00,0x11,0x08,0x01,0xe0,0x02,0x80,0x03,0,0,0,0,0,0,0,0,0,0,0,0,0,0]);
 assert.deepEqual(imageInfo(jpeg),{format:'jpeg',width:640,height:480});
 assert.equal(imageInfo(Buffer.from('SYNTHETIC not an image')),null);
});
await test('Non-image bytes cannot stand in for a fidelity render',async()=>{
 const c=review.appearance.comparisons[0],bytes=Buffer.from('not an image');
 await writeFile(at(c.renderFile),bytes);c.renderSha256=sha(bytes);await put(L.review,review);
 assert.ok((await gate('appearance')).issues.some(i=>/not a PNG or JPEG/.test(i)));
});
await test('Fidelity render size must match the declared viewport',async()=>{
 const c=review.appearance.comparisons[0],bytes=syntheticPng(256,256,'wrong size');
 await writeFile(at(c.renderFile),bytes);c.renderSha256=sha(bytes);await put(L.review,review);
 assert.ok((await gate('appearance')).issues.some(i=>/declares viewport 512x512/.test(i)));
});

// The job layout (paths.mjs): workflow.json at the root, everything else in one of the six folders, and jobPaths
// gives each path under the job directory.
const FOLDERS=['resources','spec','evidence','work','output','scripts'];
await test('The job layout puts every file in its folder, and jobPaths places it under the job',async()=>{
 const dir=await tempRoot('pc-part-layout-test-');
 assert.deepEqual(FOLDERS.map(f=>L[f]),FOLDERS);
 for(const [key,relative] of Object.entries(L))assert.ok(relative===L.workflow||FOLDERS.some(f=>relative===f||relative.startsWith(f+'/')),key+' '+relative);
 assert.deepEqual(['part','knowledge','components'].map(k=>L[k].split('/')[0]),['spec','spec','spec']);
 assert.deepEqual(['ledger','review','renders','observations','registrations','placements','dimensions','format','build','release','cropIndex','cropLock'].map(k=>L[k].split('/')[0]),Array(12).fill('evidence'));
 assert.deepEqual(['crops','closeups','views','overlays'].map(k=>L[k].split('/')[0]),Array(4).fill('work'));
 assert.deepEqual(['glb','model','asset','inventory','manifest'].map(k=>L[k].split('/')[0]),Array(5).fill('output'));
 // The release record is committed with the evidence; output/ holds only what part_build regenerates.
 assert.equal(L.release,'evidence/release.json');
 assert.deepEqual(Object.values(L).filter(p=>p.startsWith('output/')).sort(),[...BUILD_OUTPUTS].sort());
 const paths=jobPaths(dir+'/');
 assert.equal(paths.asset,path.join(dir,L.asset));
 assert.equal(paths.registrationFile('front-top'),path.join(dir,L.registrations,'front-top.json'));
 assert.equal(paths.closeupFile('J1','oblique'),path.join(dir,L.closeups,'J1-oblique.png'));
});

// The static check: no module but paths.mjs names a job file. It reads the tools, gates, fixtures, generators,
// shapes/, the viewer and the hook (the check-*.mjs suites assert the layout and the messages, and docs are exempt) and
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
 const modules=[...await modulesOf(skill+'/scripts',false),...await modulesOf(skill+'/generators',true),...await modulesOf(skill+'/shapes',false),...await modulesOf('viewer',false),...await modulesOf('.claude/hooks',false)]
  .filter(f=>!/\/check-[^/]*\.mjs$/.test(f)&&!f.endsWith('/paths.mjs'));
 assert.ok([skill+'/scripts/workflow.mjs',skill+'/generators/motherboard/generate.mjs',skill+'/shapes/profile.mjs','viewer/app.js','.claude/hooks/protect-evidence.mjs'].every(f=>modules.includes(f)));
 const offenders=[];
 for(const file of modules)for(const literal of stringLiterals(await readFile(path.join(repo,file),'utf8'))){const name=namesJobFile(literal);if(name)offenders.push(file+": '"+literal+"' names "+name);}
 assert.deepEqual(offenders,[],'Take these paths from paths.mjs:\n'+offenders.join('\n'));
 // The check itself: each kind of name is caught, prose and library files are not.
 for(const literal of ['output/asset.json','asset.json','x/evidence-ledger.jsonl','model.glb','spec/part.json','registrations/','evidence/measurements','work/crops/','evidence/review.json','evidence/release.json'])assert.ok(namesJobFile(literal),literal);
 for(const literal of ['part.json is missing','review.json','release.json','renders/renders.json','sources/index.json','dimensions','registrations','skills/pc-part-reconstruction/scripts','asset.json.bak'])assert.equal(namesJobFile(literal),null,literal);
 assert.deepEqual(stringLiterals("const a='x'; // 'asset.json'\nconst r=/model\\.glb'/; const t=`a${'b'}c`; x=a/2/'d';"),['x','a','b','c','d']);
});
console.log(passed+' workflow tests passed; all fixtures synthetic, no real fit approval.');

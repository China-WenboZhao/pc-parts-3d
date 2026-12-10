import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,unlink,access,symlink,mkdir,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {executeTool,toolDefinitions} from './agent-tools.mjs';
import {photoObserve} from './observations.mjs';
import {audit,runWorkflow} from './workflow.mjs';
import {prepareFidelity,syntheticPng,drawnPng} from './test-fidelity-fixture.mjs';
import {validateAsset} from './asset-contract.mjs';
import {hash} from './job-files.mjs';
import {findings,readLedger,recordVerification,appendLocked} from './evidence-ledger.mjs';
import {createLibrary,releaseStandards,reviewStandard,rubricAnswers,createBuildJob,syntheticPart,registerFixturePhoto,syntheticMeasurementRecord,syntheticTopPhoto,writeJobModels,SYNTHETIC_RECEIPTS,SYNTHETIC_TOP,FIXTURE_AUTHOR,FIXTURE_OBSERVER,FIXTURE_MODELS,FIXTURE_STANDARDS,LANDMARK_MODELS,LANDMARK_STANDARDS,STANDARD_AUTHOR,AGENT_REVIEWER,scratchDirsInRepository} from './test-library-fixture.mjs';
import {resolveRoots} from './roots.mjs';
import {restrictiveLicense,receiptLicense,MAX_SOURCE_BYTES,librarySources} from './sources.mjs';
import {STAGES} from './procedure.mjs';
import {ATX,INCH_MM,atxHoleCentres} from '../generators/motherboard/kind-rules.mjs';
import {LAYOUT,STANDARD_LAYOUT,closeupFile,componentFile,jobPaths,libraryPaths,resourceFile,workFile} from './paths.mjs';
const L=LAYOUT,SOURCE=resourceFile('cad','.step'),RENDER=workFile('render.png'),SECTION=workFile('section.csv');
const cli=fileURLToPath(new URL('./agent-tools.mjs',import.meta.url)),oldCli=fileURLToPath(new URL('./workflow.mjs',import.meta.url));
// Writes a job file, creating its folder first.
const save=async(job,rel,bytes)=>{await mkdir(path.dirname(path.join(job,rel)),{recursive:true});await writeFile(path.join(job,rel),bytes);};
async function fixture(){
 const job=await mkdtemp(path.join(tmpdir(),'pc-agent-tools-test-')),put=async(n,v)=>save(job,n,JSON.stringify(v)),field=value=>({value,status:'verified',sourceIds:['cad']});
 await executeTool('part_init',{job,kind:'fan',manufacturer:'Synthetic',name:'SYNTHETIC test header'});
 const source=Buffer.from('SYNTHETIC CAD FIXTURE — NOT REAL HARDWARE'),render=syntheticPng(64,64,'review render');await save(job,SOURCE,source);await save(job,RENDER,render);await save(job,SECTION,'SYNTHETIC measurement,10');
 await executeTool('source_attach',{job,id:'cad',kind:'manufacturer_cad',file:SOURCE,locator:'Synthetic drawing for software tests'});
 const asset={schemaVersion:'1.0',assetId:'synthetic',identity:{manufacturer:'Synthetic',model:'SYNTHETIC test header'},coordinateFrame:{units:'mm',handedness:'right'},sources:[{id:'cad',kind:'manufacturer_cad',file:SOURCE,locator:'SYNTHETIC fixture'}],interfaces:[{id:'fan',nodeName:'interface:fan',label:'Synthetic male header',family:'pc-fan',key:'test',matingRole:'board_header',identityStatus:'verified',sourceIds:['cad'],contacts:{gender:field('male_pin'),positions:field(4),populated:field(4),layout:{rows:1,columns:4,status:'verified',sourceIds:['cad']},modeledCount:4,pin1:{status:'verified',sourceIds:['cad']},pinout:{status:'verified',view:'synthetic mating face',sourceIds:['cad'],pins:[1,2,3,4].map(position=>({position,function:'test',direction:'input',sourceIds:['cad']}))}},polarization:{code:'test',status:'verified',sourceIds:['cad']},electrical:{},geometry:{status:'verified',sourceIds:['cad'],complete:true,criticalDimensions:[{name:'width',value:10,unit:'mm',status:'verified',toleranceMm:.1,sourceIds:['cad'],raw:{value:1,unit:'cm',locator:'Synthetic test fixture'}}]},frame:{positionMm:[0,0,0],quaternion:[0,0,0,1],status:'verified',sourceIds:['cad']},insertion:{outwardNormal:[0,0,1],status:'verified',sourceIds:['cad']},keepOut:{status:'verified',sourceIds:['cad'],volumes:[{}]},checks:[]}],claims:{mechanicalFit:'unknown',assemblyReady:false}};
 const inventory={complete:true,interfaces:[{id:'fan',sourceIds:['cad']}]},knowledge={assetId:'synthetic',facts:[{id:'f',subject:'fan',predicate:'pin_count',value:4,status:'verified',sourceIds:['cad'],conditions:['Synthetic test only']}]};
 const g={asset:{version:'2.0'},nodes:[{name:'interface:fan'},...[1,2,3,4].map(position=>({mesh:0,extras:{interfaceId:'fan',featureType:'contact',contactPosition:position}}))],meshes:[{}]};let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);const glb=Buffer.concat([h,j]);await save(job,L.glb,glb);
 await put(L.asset,asset);await put(L.inventory,inventory);await put(L.knowledge,knowledge);await put(L.model,{glb:L.glb,units:'metres',formatReport:L.format});await put(L.format,{tool:'Khronos glTF Validator',errors:0,warnings:0,modelSha256:hash(glb),note:'MOCK validator report; not actual Khronos validation'});
 const review={modelSha256:hash(glb),assetSha256:hash(await readFile(path.join(job,L.asset))),inventorySha256:hash(await readFile(path.join(job,L.inventory))),knowledgeSha256:hash(await readFile(path.join(job,L.knowledge))),renderSha256:{[RENDER]:hash(render)},sockets:[{interfaceId:'fan',features:Object.fromEntries(['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation'].map(k=>[k,{status:'pass',reason:'SYNTHETIC REVIEW ASSERTION'}])),referenceSourceIds:['cad'],renderFiles:[RENDER]}],dimensions:[{interfaceId:'fan',name:'width',modelValueMm:10,method:'Synthetic software fixture',sourceIds:['cad']}]};await put(L.review,review);
 const initial=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));Object.assign(review,await prepareFidelity(job,initial));
 await executeTool('model_revision',{job,reason:'Synthetic fixture model'});
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));return {job,put,asset,review,state};
}
async function writeGlb(file,g){let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);const bytes=Buffer.concat([h,j]);await writeFile(file,bytes);return bytes;}
const defect=job=>({job,interfaceId:'fan',feature:'pinCount',verdict:'defect',note:'Synthetic mismatch between documented and rendered pins',sourceIds:['cad'],artifactFiles:[RENDER]});
const resolve=(job,id)=>({job,findingId:id,note:'Synthetic correction checked in the section artifact',sourceIds:['cad'],artifactFiles:[SECTION]});
let passed=0;async function test(name,fn){const f=await fixture();await fn(f);passed++;console.log('PASS '+name);}
// The library-component tools the standards replaced; none is in the catalog, and executeTool refuses each.
const REMOVED_TOOLS=['component_render','component_review','component_release','component_deprecate','library_impact'];
await test('Tool catalog exposes JSON schemas with no release override',async()=>{
 assert.equal(toolDefinitions.length,34);
 assert.equal(toolDefinitions.find(t=>t.name==='part_release').inputSchema.additionalProperties,false);
 assert.equal(new Set(toolDefinitions.map(t=>t.name)).size,34);
 assert.deepEqual(toolDefinitions.map(t=>t.name).filter(name=>name.startsWith('standard_')),['standard_render','standard_review','standard_release','standard_deprecate']);
 assert.deepEqual(toolDefinitions.map(t=>t.name).filter(name=>REMOVED_TOOLS.includes(name)||name.startsWith('component_')),[]);
 for(const name of REMOVED_TOOLS)await assert.rejects(executeTool(name,{component:'pin-header@1.0.0'}),{message:'Unknown tool: '+name});
});
await test('A silent revision-budget increase fails integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.maxModelRevisions=5;
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 const gate=(await audit(job,current)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues[0],/exceeds the logged budget 3/);
 assert.match(gate.issues[0],/restore maxModelRevisions to 3, then call budget_extend with a reason/);
});
await test('Removing recorded model revisions fails integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.revisions=[];
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 const gate=(await audit(job,current)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues.join(' '),/revisions were removed/);
});
await test('A logged budget extension raises the budget without failing integrity',async({job})=>{
 await executeTool('part_verify',{job});
 const r=await executeTool('budget_extend',{job,additional:2,reason:'Synthetic reviewer approved two more attempts'});
 assert.deepEqual([r.from,r.to],[3,5]);
 const current=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));
 assert.equal(current.maxModelRevisions,5);
 assert.equal((await audit(job,current)).gates.find(g=>g.id==='findings').status,'pass');
});
await test('A newly initialized job resumes before an asset exists',async()=>{const job=await mkdtemp(path.join(tmpdir(),'pc-new-job-'));await executeTool('part_init',{job,kind:'gpu',manufacturer:'Synthetic',name:'Unknown dimensions'});const r=await executeTool('part_next',{job});assert.equal(r.ready,false);assert.equal(r.status,'needs_evidence');});
await test('Existing state and unknown arguments cannot be overwritten',async({job})=>{await assert.rejects(executeTool('part_init',{job,kind:'fan',manufacturer:'S',name:'Overwrite'}),/Job exists/);await assert.rejects(executeTool('part_release',{job,approved:true}),/Unknown argument/);});
await test('Interface inspection reads actual tagged meshes and contact role',async({job})=>{const r=await executeTool('interface_inspect',{job,interfaceId:'fan'});assert.equal(r.modeledContacts.count,4);assert.equal(r.interface.contacts.gender.value,'male_pin');assert.equal(r.obligations.length,8);});
await test('Knowledge query retains conditions and evidence',async({job})=>{const r=await executeTool('knowledge_query',{job,query:'pin_count'});assert.equal(r.facts[0].value,4);assert.deepEqual(r.facts[0].sourceIds,['cad']);assert.ok(r.facts[0].conditions.length);});
await test('Supported synthetic inputs can pass checks, without a fit claim',async({job})=>{const r=await executeTool('part_verify',{job});assert.equal(r.ready,true);assert.ok(r.ledgerHead);assert.equal((await readLedger(job))[0].type,'verification');});
await test('Saved defects block both shared tools and the original CLI',async({job})=>{await executeTool('observation_record',defect(job));const r=await executeTool('part_release',{job});assert.equal(r.released,false);assert.equal((await runWorkflow('release',job)).released,false);for(const args of [[cli,'call','part_release','--job',job],[oldCli,'release',job]]){let status;try{execFileSync(process.execPath,args,{windowsHide:true,stdio:'pipe'});}catch(e){status=e.status;}assert.equal(status,2);}await assert.rejects(access(path.join(job,L.release)));});
await test('A supporting note cannot close a saved defect',async({job})=>{await executeTool('observation_record',defect(job));await executeTool('observation_record',{...defect(job),verdict:'supported',note:'Looks good is not a resolution'});assert.equal((await executeTool('part_next',{job})).openFindings.length,1);});
await test('Unknown observations stay open across processes',async({job})=>{await executeTool('observation_record',{...defect(job),verdict:'unknown',note:'Need exact key dimensions'});const r=JSON.parse(execFileSync(process.execPath,[cli,'call','part_next','--job',job],{windowsHide:true,encoding:'utf8'}));assert.equal(r.result.openFindings[0].id,'finding-1');});
await test('Empty proof cannot close a finding',async({job})=>{const e=await executeTool('observation_record',defect(job));await assert.rejects(executeTool('observation_resolve',{...resolve(job,e.payload.id),sourceIds:[],artifactFiles:[]}),/Supporting evidence/);});
await test('Unknown sources and escaping artifacts are rejected',async({job})=>{await assert.rejects(executeTool('observation_record',{...defect(job),sourceIds:['invented']}),/Unknown source/);await assert.rejects(executeTool('observation_record',{...defect(job),artifactFiles:['../outside.png']}),/escapes job/);});
await test('Cited current correction evidence closes an open finding',async({job})=>{const e=await executeTool('observation_record',defect(job));await executeTool('observation_resolve',resolve(job,e.payload.id));assert.equal((await findings(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')))).items[0].resolved,true);const released=await executeTool('part_release',{job});assert.equal(released.released,true);assert.ok(released.inputSha256);assert.ok(released.evidenceLedgerHead);assert.ok(released.inputs[RENDER]);});
await test('Changing the GLB reopens a prior resolution',async({job})=>{const e=await executeTool('observation_record',defect(job));await executeTool('observation_resolve',resolve(job,e.payload.id));await writeFile(path.join(job,L.glb),Buffer.from('changed'));const r=await executeTool('part_next',{job});assert.equal(r.openFindings[0].resolutionStale,true);assert.equal(r.ready,false);});
await test('Changing supplemental proof reopens a resolution',async({job})=>{const e=await executeTool('observation_record',defect(job));await executeTool('observation_resolve',resolve(job,e.payload.id));await writeFile(path.join(job,SECTION),'changed');assert.equal((await executeTool('part_next',{job})).openFindings.length,1);});
await test('Changed source bytes cannot support a resolution',async({job})=>{const e=await executeTool('observation_record',defect(job));await writeFile(path.join(job,SOURCE),'changed');await assert.rejects(executeTool('observation_resolve',resolve(job,e.payload.id)),/Source bytes changed/);});
await test('Hash-chain damage blocks release rather than resetting history',async({job,state})=>{await executeTool('observation_record',defect(job));const file=path.join(job,L.ledger),text=await readFile(file,'utf8');await writeFile(file,text.replace('Synthetic mismatch','Tampered mismatch'));const r=await audit(job,state);assert.equal(r.gates.find(g=>g.id==='findings').status,'fail');assert.equal((await runWorkflow('release',job)).released,false);});
await test('An active ledger writer is respected',async({job})=>{await writeFile(path.join(job,L.ledgerLock),'test writer');await assert.rejects(executeTool('observation_record',defect(job)),/locked/);await unlink(path.join(job,L.ledgerLock));assert.equal((await readLedger(job)).length,0);});
await test('Verification history does not make unchanged evidence stale',async({job})=>{const e=await executeTool('observation_record',defect(job));await executeTool('observation_resolve',resolve(job,e.payload.id));await executeTool('part_verify',{job});await executeTool('part_verify',{job});assert.equal((await executeTool('part_next',{job})).openFindings.length,0);});
await test('Handoff export preserves hashes and unresolved findings',async({job})=>{await executeTool('observation_record',defect(job));const r=await executeTool('handoff_export',{job});assert.equal(r.findings[0].blocking,true);assert.ok(r.artifacts.files[L.glb]);assert.equal(r.sourceReceipts[0].id,'cad');});
await test('Render replacement invalidates the socket review',async({job})=>{await writeFile(path.join(job,RENDER),'replaced');const r=await executeTool('part_verify',{job});assert.ok(r.gates.find(g=>g.id==='review').issues.some(s=>s.includes('render hash')));assert.equal(r.ready,false);});
await test('Review citations cannot reference an invented source',async({job,put,review})=>{review.sockets[0].referenceSourceIds=['invented'];await put(L.review,review);assert.equal((await executeTool('part_verify',{job})).ready,false);});
await test('Revision budget prevents more speculative model attempts',async({job,put,state,review})=>{review.sockets[0].features.keying.status='fail';await put(L.review,review);state.revisions=[{},{},{}];await put('workflow.json',state);assert.equal((await executeTool('part_next',{job})).stopModelGeneration,true);await assert.rejects(executeTool('model_revision',{job,reason:'one more guess'}),/budget exhausted/);});
await test('Malformed contracts become failed gates',async({job,put})=>{await put(L.asset,{schemaVersion:'1.0'});const r=await executeTool('part_verify',{job});assert.equal(r.ready,false);assert.equal(r.gates[0].id,'semantics');});
await test('Pair assessment retains an incompatible gender result',async({job})=>{const r=await executeTool('mating_assess',{job,interfaceId:'fan',otherJob:job,otherInterfaceId:'fan'});assert.equal(r.status,'incompatible');});

await test('A different manufacturer cannot pass exact-part identity',async({job,put,asset})=>{asset.identity.manufacturer='Other manufacturer';await put(L.asset,asset);assert.equal((await executeTool('part_verify',{job})).gates.find(g=>g.id==='identity').status,'fail');});
await test('A known revision must match the reconstructed part',async({job,put,state,asset})=>{state.part.revision='2';asset.identity.revision='1';await put('workflow.json',state);await put(L.asset,asset);assert.equal((await executeTool('part_verify',{job})).gates.find(g=>g.id==='identity').status,'fail');});
await test('A verified pinout must cover every populated contact',async({asset})=>{asset.interfaces[0].contacts.pinout.pins.pop();assert.equal(validateAsset(asset).valid,false);});
await test('Missing positions cannot be duplicated or populated',async({asset})=>{asset.interfaces[0].contacts.layout.missingPositions=[4,4];assert.equal(validateAsset(asset).valid,false);});
await test('Tagged contact numbers must be valid documented positions',async({job})=>{const file=path.join(job,L.glb),bytes=await readFile(file),g=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));g.nodes[4].extras.contactPosition=99;await writeGlb(file,g);const r=await executeTool('part_verify',{job});assert.equal(r.gates.find(g=>g.id==='model').status,'fail');});
await test('Critical connector review cannot be waived as not applicable',async({job,put,review})=>{review.sockets[0].features.contactGender={status:'not_applicable',reason:'Skipped inspection'};await put(L.review,review);assert.equal((await executeTool('part_verify',{job})).gates.find(g=>g.id==='review').status,'fail');});
await test('Inventory citations must identify actual sources',async({job,put})=>{await put(L.inventory,{complete:true,interfaces:[{id:'fan',sourceIds:['invented']}]});assert.equal((await executeTool('part_verify',{job})).gates.find(g=>g.id==='inventory').status,'fail');});
await test('Dimensional reviews cannot use invented source IDs',async({job,put,review})=>{review.dimensions[0].sourceIds=['invented'];await put(L.review,review);assert.equal((await executeTool('part_verify',{job})).gates.find(g=>g.id==='review').status,'fail');});
await test('Verified facts require a current local source receipt',async({job,put,asset})=>{asset.sources.push({id:'external',kind:'manufacturer_manual',url:'https://example.invalid/manual.pdf',locator:'Synthetic external source'});await put(L.asset,asset);await put(L.knowledge,{assetId:asset.assetId,facts:[{id:'f',subject:'fan',predicate:'pin_count',value:4,status:'verified',sourceIds:['external']}]});assert.notEqual((await executeTool('part_verify',{job})).gates.find(g=>g.id==='references').status,'pass');});
await test('Invalid quality targets cannot produce a ready job',async({job,put,state})=>{state.target='perfect';await put('workflow.json',state);assert.equal((await executeTool('part_verify',{job})).ready,false);});
await test('Damaged history still produces a useful safe resume response',async({job})=>{await executeTool('observation_record',defect(job));const file=path.join(job,L.ledger),text=await readFile(file,'utf8');await writeFile(file,text.replace('Synthetic mismatch','Tampered mismatch'));const r=await executeTool('part_next',{job});assert.equal(r.ready,false);assert.equal(r.stopModelGeneration,true);assert.match(r.historyError,/ledger chain/);});
await test('Inspection distinguishes contract evidence from modeled coverage',async({job})=>{const r=await executeTool('interface_inspect',{job,interfaceId:'fan'});assert.equal(r.obligations.find(c=>c.id.endsWith('/pinCount')).evidenceStatus,'verified');assert.equal(r.obligations.find(c=>c.id.endsWith('/pinCount')).status,undefined);assert.equal(r.modeledContacts.annotationCoverage,'pass');});
await test('Contactless mounts do not require electrical pin evidence',async({job,put,asset,review})=>{
 const i=asset.interfaces[0];i.matingRole='mount';i.family='mount';i.contacts={gender:{value:'unknown',status:'unknown',sourceIds:[]},positions:{value:0,status:'verified',sourceIds:['cad']},populated:{value:0,status:'verified',sourceIds:['cad']},layout:{rows:0,columns:0,status:'unknown',sourceIds:[]},modeledCount:0,pin1:{status:'unknown',sourceIds:[]},pinout:{status:'unknown',sourceIds:[],pins:[]}};i.polarization={code:null,status:'unknown',sourceIds:[]};await put(L.asset,asset);
 const g={asset:{version:'2.0'},nodes:[{name:'interface:fan',mesh:0}],meshes:[{}]};const glb=await writeGlb(path.join(job,L.glb),g);await put(L.format,{tool:'Khronos glTF Validator',errors:0,warnings:0,modelSha256:hash(glb),note:'MOCK'});review.assetSha256=hash(await readFile(path.join(job,L.asset)));review.modelSha256=hash(glb);for(const f of ['contactGender','pinCount','pinLayout','keying'])review.sockets[0].features[f]={status:'not_applicable',reason:'Contactless mechanical mount'};await put(L.review,review);await prepareFidelity(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')));await executeTool('model_revision',{job,reason:'Synthetic contactless mount model'});const r=await executeTool('part_verify',{job});assert.equal(r.ready,true,JSON.stringify(r.gates.filter(g=>g.status!=='pass')));
});

await test('Sidecar source paths must stay inside the declared job',async({job,put,asset})=>{asset.sources[0].file='../outside.step';await put(L.asset,asset);assert.notEqual((await executeTool('part_verify',{job})).gates.find(g=>g.id==='references').status,'pass');});
await test('Deleting the evidence ledger cannot clear saved findings',async({job})=>{
 await executeTool('observation_record',defect(job));
 await unlink(path.join(job,L.ledger));
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));
 const gate=(await audit(job,state)).gates.find(g=>g.id==='findings');
 assert.equal(gate.status,'fail');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues[0],/deleted or truncated/);
 assert.match(gate.action,/never edit or remove the workflow.json ledger anchor; a lost ledger must be restored by the user/);
 assert.equal((await executeTool('part_release',{job})).released,false);
});
await test('Truncating the evidence ledger is detected',async({job})=>{
 await executeTool('observation_record',defect(job));
 await executeTool('observation_record',{...defect(job),note:'Second synthetic defect'});
 const file=path.join(job,L.ledger),[first]=(await readFile(file,'utf8')).split('\n');
 await writeFile(file,first+'\n');
 const r=await executeTool('part_next',{job});
 assert.match(r.historyError??'',/deleted or truncated/);
 assert.equal(r.stopModelGeneration,true);
});
await test('New evidence cannot be appended onto a deleted ledger',async({job})=>{
 await executeTool('observation_record',defect(job));
 await unlink(path.join(job,L.ledger));
 await assert.rejects(executeTool('observation_record',defect(job)),/refusing to append/);
});
await test('Jobs without a ledger anchor keep working and gain one on the next entry',async({job})=>{
 await executeTool('observation_record',defect(job));
 const file=path.join(job,'workflow.json'),state=JSON.parse(await readFile(file,'utf8'));
 delete state.ledger;
 await writeFile(file,JSON.stringify(state,null,2)+'\n');
 assert.equal((await executeTool('part_next',{job})).totalOpenFindings,1);
 await executeTool('part_verify',{job});
 assert.equal(JSON.parse(await readFile(file,'utf8')).ledger?.entries,2);
});
await test('An anchor that lags behind the ledger is tolerated',async({job})=>{
 const first=await executeTool('observation_record',defect(job));
 await executeTool('observation_record',{...defect(job),note:'Second synthetic defect'});
 const file=path.join(job,'workflow.json'),state=JSON.parse(await readFile(file,'utf8'));
 state.ledger={entries:1,head:first.entryHash};
 await writeFile(file,JSON.stringify(state,null,2)+'\n');
 const r=await executeTool('part_next',{job});
 assert.equal(r.historyError,null);
 assert.equal(r.totalOpenFindings,2);
});
await test('Release verification reports no release before one exists',async({job})=>{
 assert.equal((await executeTool('release_verify',{job})).present,false);
});
await test('Release verification confirms an unchanged release',async({job})=>{
 assert.equal((await executeTool('part_release',{job})).released,true);
 const r=await executeTool('release_verify',{job});
 assert.equal(r.current,true);
 assert.deepEqual(r.changedFiles,[]);
});
await test('Later verification does not make a release stale',async({job})=>{
 await executeTool('part_release',{job});
 await executeTool('part_verify',{job});
 assert.equal((await executeTool('release_verify',{job})).current,true);
});
await test('Changed inputs after release are reported as stale',async({job})=>{
 await executeTool('part_release',{job});
 await writeFile(path.join(job,RENDER),'changed render');
 const r=await executeTool('release_verify',{job});
 assert.equal(r.current,false);
 assert.ok(r.changedFiles.includes(RENDER));
 assert.equal((await executeTool('part_next',{job})).release.current,false);
});
await test('CLIs still run through a symlinked directory',async()=>{
 const linked=path.join(await mkdtemp(path.join(tmpdir(),'pc-cli-link-')),'scripts');
 await symlink(path.dirname(cli),linked,'dir');
 const run=(file,...args)=>{try{return {status:0,out:execFileSync(process.execPath,[path.join(linked,file),...args],{encoding:'utf8',stdio:'pipe'})};}catch(e){return {status:e.status,out:e.stdout+e.stderr};}};
 assert.equal(JSON.parse(run('agent-tools.mjs','list').out).tools.length,toolDefinitions.length);
 assert.match(run('workflow.mjs').out,/Commands:/);
 const contract=run('asset-contract.mjs');
 assert.equal(contract.status,2);
 assert.match(contract.out,/Usage/);
});
const lockLedger=job=>writeFile(path.join(job,L.ledgerLock),'test writer');
await test('A held ledger lock stops model_revision without changing workflow.json',async({job})=>{
 const file=path.join(job,L.glb),bytes=await readFile(file),g=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 g.asset.generator='Synthetic second revision';
 await writeGlb(file,g);
 const before=await readFile(path.join(job,'workflow.json'),'utf8');
 await lockLedger(job);
 await assert.rejects(executeTool('model_revision',{job,reason:'Synthetic repair'}),/locked/);
 assert.equal(await readFile(path.join(job,'workflow.json'),'utf8'),before);
});
await test('A held ledger lock stops source_attach without changing workflow.json',async({job})=>{
 await writeFile(path.join(job,'manual.pdf'),'%PDF SYNTHETIC manual');
 const before=await readFile(path.join(job,'workflow.json'),'utf8');
 await lockLedger(job);
 await assert.rejects(executeTool('source_attach',{job,id:'manual',kind:'manufacturer_manual',file:'manual.pdf',locator:'Synthetic page 1'}),/locked/);
 assert.equal(await readFile(path.join(job,'workflow.json'),'utf8'),before);
});
await test('Verification logs the on-disk budget and revision count, not a stale caller state',async({job,state})=>{
 const stale={...state,maxModelRevisions:9,revisions:[...state.revisions,{modelSha256:'stale'}]};
 await recordVerification(job,stale,await audit(job,state));
 const logged=(await readLedger(job)).at(-1).payload;
 assert.equal(logged.revisionCount,1);
 assert.equal(logged.maxModelRevisions,3);
});
await test('budget_extend saves the new budget and a matching anchor together',async({job})=>{
 await executeTool('part_verify',{job});
 await executeTool('budget_extend',{job,additional:1,reason:'Synthetic reviewer approved one more attempt'});
 const current=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')),last=(await readLedger(job)).at(-1);
 assert.equal(last.type,'budget');
 assert.equal(current.maxModelRevisions,4);
 assert.deepEqual(current.ledger,{entries:last.sequence,head:last.entryHash});
});
await test('budget_extend refuses a budget that is not a positive integer',async({job})=>{
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.maxModelRevisions='3';
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 await assert.rejects(executeTool('budget_extend',{job,additional:1,reason:'Synthetic reviewer approved one more attempt'}),/positive integer/);
 assert.equal((await readLedger(job)).length,0);
});
await test('A malformed ledger anchor fails integrity',async({job})=>{
 await executeTool('observation_record',defect(job));
 const file=path.join(job,'workflow.json'),current=JSON.parse(await readFile(file,'utf8'));
 current.ledger={entries:0,head:5};
 await writeFile(file,JSON.stringify(current,null,2)+'\n');
 const gate=(await audit(job,current)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues.join(' '),/malformed/);
});
await test('A same-length replacement ledger does not match its anchor',async({job})=>{
 await executeTool('observation_record',defect(job));
 const other=await fixture();
 await executeTool('observation_record',{...defect(other.job),note:'A different synthetic defect in another job'});
 await writeFile(path.join(job,L.ledger),await readFile(path.join(other.job,L.ledger)));
 assert.equal((await readLedger(job)).length,1);
 const state=JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8'));
 const gate=(await audit(job,state)).gates.find(g=>g.id==='findings');
 assert.equal(gate.integrityError,true);
 assert.match(gate.issues.join(' '),/does not match its anchor/);
});
await test('Standard tools render, review, release and deprecate a fixture standard with agent verdicts only', async () => {
  const roots = await createLibrary();
  const standard = 'fan-4pin@1', call = (tool, input) => executeTool(tool, input, {roots});
  const rendered = await call('standard_render', {standard});
  assert.deepEqual(rendered.renders.map(r => r.file), ['mating_face', 'oblique', 'geometry_only'].map(mode => STANDARD_LAYOUT.renders + '/combo-0-' + mode + '.png'));
  const verdicts = await reviewStandard(roots.libraryRoot, standard, {record: input => call('standard_review', input)});
  assert.deepEqual(verdicts.map(v => v.judgment), ['dimension:pitch', 'dimension:pinLength', 'dimension:pinWidth', 'dimension:housingHeight', 'dimension:housingDepth', 'dimension:rampDepth', 'contactLayout', 'polarization']);
  assert.deepEqual(verdicts.at(-1).pending, []);
  const released = await call('standard_release', {standard});
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  assert.deepEqual(released.gates.map(g => [g.id, g.status]), [['schema', 'pass'], ['selfTest', 'pass'], ['renders', 'pass'], ['review', 'pass'], ['sources', 'pass']]);
  assert.equal((await call('standard_deprecate', {standard, reason: 'SYNTHETIC superseded'})).deprecated, true);
});

await test('A refused standard release returns released false, and the CLI reports tool errors with exit 1', async ({job}) => {
  const roots = await createLibrary();
  await executeTool('standard_render', {standard: 'pin-header@1'}, {roots});
  const refused = await executeTool('standard_release', {standard: 'pin-header@1'}, {roots});
  assert.equal(refused.released, false);
  assert.deepEqual(refused.gates.find(g => g.id === 'review'), {id: 'review', status: 'fail', issues: [STANDARD_LAYOUT.review + ' is missing; a separate reviewer records a verdict for every judgment with standard_review']});
  await assert.rejects(access(path.join(libraryPaths(roots.libraryRoot).standardDir('pin-header', '1'), STANDARD_LAYOUT.release)));
  const call = (tool, input) => {
    try {
      return {status: 0, out: JSON.parse(execFileSync(process.execPath, [cli, 'call', tool, '--input', '-'], {input: JSON.stringify(input), encoding: 'utf8', stdio: 'pipe'}))};
    } catch (e) {
      return {status: e.status, out: JSON.parse(e.stdout)};
    }
  };
  const malformed = call('standard_render', {standard: 'pin-header'});
  assert.deepEqual(malformed, {status: 1, out: {ok: false, error: 'A standard reference must look like id@1, such as sata-7pin@1: pin-header'}});
  const unknown = call('standard_release', {standard: 'synthetic-missing@1'});
  assert.deepEqual(unknown, {status: 1, out: {ok: false, error: 'Unknown standard synthetic-missing@1'}});
  const removed = call('component_render', {component: 'pin-header@1.0.0'});
  assert.deepEqual(removed, {status: 1, out: {ok: false, error: 'Unknown tool: component_render'}});
  // A successful call exits 0 with {ok, tool, result}.
  const resumed = call('part_next', {job});
  assert.deepEqual([resumed.status, Object.keys(resumed.out), resumed.out.ok, resumed.out.tool, resumed.out.result.jobDirectory], [0, ['ok', 'tool', 'result'], true, 'part_next', path.resolve(job)]);
});

await test('Library tools take no job or root arguments', async () => {
  await assert.rejects(executeTool('standard_release', {standard: 'pin-header@1', job: '/tmp'}), /Unknown argument: job/);
  await assert.rejects(executeTool('standard_render', {standard: 'pin-header@1', libraryRoot: '/tmp'}), /Unknown argument: libraryRoot/);
  await assert.rejects(executeTool('standard_deprecate', {standard: 'pin-header@1'}), /Missing required argument: reason/);
  await assert.rejects(executeTool('standard_review', {standard: 'pin-header@1', judgment: 'contactLayout', status: 'pass', reason: 'SYNTHETIC', reviewer: 'synthetic-reviewer', session: 'synthetic-session-1', job: '/tmp'}), /Unknown argument: job/);
});

const importDir = async () => mkdtemp(path.join(tmpdir(), 'pc-import-test-'));
const stateOf = async job => JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));

await test('source_import copies the bytes to resources/<id>.<ext>, records a receipt naming that file, and the references gate checks it', async ({job}) => {
  const roots = await createLibrary();
  const photo = syntheticPng(32, 32, 'SYNTHETIC imported photo'), file = path.join(await importDir(), 'photo.png');
  await writeFile(file, photo);
  const receipt = await executeTool('source_import', {job, id: 'old-photo', kind: 'manufacturer_photo', path: file, locator: 'SYNTHETIC photo from an old commit', title: 'SYNTHETIC old photo', view: 'front', sha256: hash(photo), origin: 'SYNTHETIC git abc1234 photo.png'}, {roots});
  assert.deepEqual([receipt.file, 'store' in receipt, receipt.title, receipt.sha256, receipt.license, receipt.origin, receipt.view], [resourceFile('old-photo', '.png'), false, 'SYNTHETIC old photo', hash(photo), 'restricted', 'SYNTHETIC git abc1234 photo.png', 'front']);
  assert.deepEqual(await readFile(path.join(job, receipt.file)), photo);
  assert.deepEqual((await stateOf(job)).sources.at(-1), receipt);
  const references = async () => (await audit(job, await stateOf(job), resolveRoots(roots))).gates.find(g => g.id === 'references');
  assert.equal((await references()).status, 'pass', (await references()).issues.join('; '));
  // An observation citing the receipt binds its file and hash.
  const entry = await executeTool('observation_record', {job, interfaceId: 'fan', feature: 'position', verdict: 'unknown', note: 'SYNTHETIC position needs the imported photo', sourceIds: ['old-photo'], artifactFiles: [RENDER]}, {roots});
  assert.deepEqual(entry.payload.evidence.sources, [{id: 'old-photo', file: resourceFile('old-photo', '.png'), sha256: hash(photo)}]);
  assert.equal((await findings(job, await stateOf(job))).items[0].current, true);
  await writeFile(path.join(job, receipt.file), 'SYNTHETIC changed bytes');
  assert.match((await references()).issues.join('; '), /Source old-photo bytes changed since its receipt: resources\/old-photo\.png does not match its sha256/);
  assert.equal((await findings(job, await stateOf(job))).items[0].current, false);
  await unlink(path.join(job, receipt.file));
  assert.match((await references()).issues.join('; '), /Source old-photo has no bytes at resources\/old-photo\.png/);
  // A receipt that names another file is refused, even when its bytes match.
  const moved = await stateOf(job);
  await writeFile(path.join(job, L.work, 'moved.png'), photo);
  moved.sources.find(s => s.id === 'old-photo').file = workFile('moved.png');
  assert.match((await audit(job, moved, resolveRoots(roots))).gates.find(g => g.id === 'references').issues.join('; '), /Source old-photo must name its bytes at resources\/old-photo\.<ext>, not work\/moved\.png/);
  // Refused: changed bytes, a reused ID, and a photo that is not an image.
  await assert.rejects(executeTool('source_import', {job, id: 'old-photo-2', kind: 'manufacturer_photo', path: file, locator: 'x', sha256: '0'.repeat(64)}, {roots}), /Imported bytes hash [0-9a-f]{64}, not the expected 0{64}/);
  await assert.rejects(executeTool('source_import', {job, id: 'old-photo', kind: 'manufacturer_photo', path: file, locator: 'x'}, {roots}), /Source ID already exists/);
  await writeFile(file, 'SYNTHETIC text, not an image');
  await assert.rejects(executeTool('source_import', {job, id: 'old-text', kind: 'manufacturer_photo', path: file, locator: 'x'}, {roots}), /Photo sources must be PNG or JPEG bytes/);
});

await test('A release records the most restrictive input license, and receipts carry the license they were given', async ({job}) => {
  const roots = await createLibrary();
  const file = path.join(await importDir(), 'notes.txt');
  await writeFile(file, 'SYNTHETIC imported notes');
  await executeTool('source_import', {job, id: 'notes', kind: 'manufacturer_manual', path: file, locator: 'SYNTHETIC notes p.1', license: 'redistributable'}, {roots});
  const attached = await executeTool('source_attach', {job, id: 'section', kind: 'physical_measurement', file: SECTION, locator: 'SYNTHETIC section', license: 'redistributable'});
  assert.equal(attached.license, 'redistributable');
  await assert.rejects(executeTool('source_attach', {job, id: 'section-2', kind: 'physical_measurement', file: SECTION, locator: 'x', license: 'open'}), /license must be restricted or redistributable/);
  const released = await executeTool('part_release', {job}, {roots});
  assert.equal(released.released, true, released.next);
  // The fixture's CAD receipt was attached without a license, so it counts as restricted.
  assert.equal(released.license, 'restricted');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {license: 'redistributable'}]), 'redistributable');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {}]), 'restricted');
  assert.equal(restrictiveLicense([{license: 'redistributable'}, {license: 'public domain'}]), 'restricted');
});

await test('library_source_import copies the bytes to library/sources/<id>.<ext> and adds a permanent library source naming the file', async () => {
  const roots = await createLibrary();
  const file = path.join(await importDir(), 'drawing.pdf'), bytes = Buffer.from('SYNTHETIC drawing bytes');
  await writeFile(file, bytes);
  const input = {id: 'synthetic-imported-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC imported drawing', locator: 'SYNTHETIC sheet 2', license: 'restricted', path: file, url: 'https://example.invalid/drawing.pdf'};
  const entry = await executeTool('library_source_import', input, {roots});
  assert.equal(entry.id, 'lib:synthetic-imported-drawing');
  const library = libraryPaths(roots.libraryRoot), index = JSON.parse(await readFile(library.sourceIndex, 'utf8'));
  assert.deepEqual(index.sources.map(s => s.id), ['synthetic-header-drawing', 'synthetic-imported-drawing']);
  assert.deepEqual([index.sources[1].sha256, index.sources[1].license, index.sources[1].url, index.sources[1].bytes, index.sources[1].file], [hash(bytes), 'restricted', 'https://example.invalid/drawing.pdf', 23, 'synthetic-imported-drawing.pdf']);
  assert.deepEqual(await readFile(library.sourceFile('synthetic-imported-drawing.pdf')), bytes);
  assert.deepEqual((await librarySources(resolveRoots(roots), ['lib:synthetic-imported-drawing'])).issues, []);
  await assert.rejects(executeTool('library_source_import', input, {roots}), /Library source lib:synthetic-imported-drawing already exists; library sources are permanent/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'lib:synthetic-x'}, {roots}), /without the lib: prefix/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'synthetic-y', license: 'public'}, {roots}), /license must be restricted or redistributable/);
  await assert.rejects(executeTool('library_source_import', {...input, id: 'synthetic-z', job: '/tmp'}, {roots}), /Unknown argument: job/);
});

await test('release_verify and evidence currency detect a deleted or changed source file in resources/', async ({job}) => {
  const roots = await createLibrary();
  const photo = syntheticPng(32, 32, 'SYNTHETIC imported photo');
  const tmpFile = path.join(await importDir(), 'imported.png');
  await writeFile(tmpFile, photo);
  const receipt = await executeTool('source_import', {job, id: 'imported', kind: 'manufacturer_photo', path: tmpFile, locator: 'SYNTHETIC imported photo', view: 'side'}, {roots});
  // Release with the source file present; the release binds it.
  const released = await executeTool('part_release', {job}, {roots});
  assert.equal(released.released, true, released.next);
  assert.equal(released.inputs[receipt.file], hash(photo));
  assert.equal((await executeTool('release_verify', {job}, {roots})).current, true);
  const obs = await executeTool('observation_record', {job, interfaceId: 'fan', feature: 'position', verdict: 'unknown', note: 'SYNTHETIC imported evidence', sourceIds: ['imported'], artifactFiles: [RENDER]}, {roots});
  const current = async () => (await findings(job, await stateOf(job))).items.find(f => f.id === obs.payload.id).current;
  assert.equal(await current(), true);
  // A deleted source file: the release no longer describes the inputs, and the observation is stale.
  await unlink(path.join(job, receipt.file));
  const stale = await executeTool('release_verify', {job}, {roots});
  assert.equal(stale.current, false);
  assert.ok(stale.changedFiles.includes(receipt.file), JSON.stringify(stale.changedFiles));
  assert.equal(await current(), false);
  // Changed bytes at the same path: the same.
  await writeFile(path.join(job, receipt.file), Buffer.from('SYNTHETIC corrupt'));
  const corrupt = await executeTool('release_verify', {job}, {roots});
  assert.equal(corrupt.current, false);
  assert.ok(corrupt.changedFiles.includes(receipt.file), JSON.stringify(corrupt.changedFiles));
  assert.equal(await current(), false);
});

await test('License loosening on re-import is refused; same license under a new ID succeeds', async ({job}) => {
  const roots = await createLibrary();
  const bytes = Buffer.from('SYNTHETIC identical bytes for license loosening test');
  const f = path.join(await importDir(), 'shared.pdf');
  await writeFile(f, bytes);
  // Library: import as restricted, then re-import as redistributable → refused
  await executeTool('library_source_import', {id: 'shared-restr', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'p.1', license: 'restricted', path: f}, {roots});
  await assert.rejects(executeTool('library_source_import', {id: 'shared-redist', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'p.1', license: 'redistributable', path: f}, {roots}), /already recorded as restricted/);
  // Library: same license under new ID → succeeds
  await executeTool('library_source_import', {id: 'shared-restr-2', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'p.1', license: 'restricted', path: f}, {roots});
  // Job: import as restricted, then re-import as redistributable → refused (sibling receipt)
  await executeTool('source_import', {job, id: 'src-restr', kind: 'manufacturer_manual', path: f, locator: 'p.1', license: 'restricted'}, {roots});
  await assert.rejects(executeTool('source_import', {job, id: 'src-redist', kind: 'manufacturer_manual', path: f, locator: 'p.1', license: 'redistributable'}, {roots}), /already recorded as restricted/);
  // Job: same bytes as restricted in library → refused (against library index)
  const roots2 = await createLibrary();
  const f2 = path.join(await importDir(), 'lib-only.pdf');
  await writeFile(f2, bytes);
  await executeTool('library_source_import', {id: 'lib-restr', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'p.1', license: 'restricted', path: f2}, {roots: roots2});
  const job2 = await mkdtemp(path.join(tmpdir(), 'pc-lib-restr-test-'));
  await executeTool('part_init', {job: job2, kind: 'fan', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC lib license test'}, {roots: roots2});
  await assert.rejects(executeTool('source_import', {job: job2, id: 'redist-attempt', kind: 'manufacturer_manual', path: f2, locator: 'p.1', license: 'redistributable'}, {roots: roots2}), /already recorded as restricted/);
});

await test('A release with only redistributable sources records license redistributable', async ({job}) => {
  const file = path.join(job, 'workflow.json');
  const state = JSON.parse(await readFile(file, 'utf8'));
  state.sources.find(s => s.id === 'cad').license = 'redistributable';
  await writeFile(file, JSON.stringify(state, null, 2) + '\n');
  const released = await executeTool('part_release', {job});
  assert.equal(released.released, true, released.next);
  assert.equal(released.license, 'redistributable');
});

await test('standard_review records agent verdicts through the tool, and standard_release accepts them', async () => {
  const roots = await createLibrary();
  const standard = 'mount-pad@1';
  await executeTool('standard_render', {standard}, {roots});
  // A contactless mount: its dimensions pass against their source, and its contact layout and polarization do not apply.
  for (const judgment of ['dimension:padDiameter', 'dimension:padThickness', 'contactLayout', 'polarization']) {
    const status = judgment.startsWith('dimension:') ? 'pass' : 'not_applicable', feature = judgment.startsWith('dimension:') ? 'dimension' : judgment;
    await executeTool('standard_review', {standard, judgment, status, reason: 'SYNTHETIC verdict for ' + judgment, reviewer: 'synthetic-reviewer', session: 'synthetic-session-3', sourceIds: ['lib:synthetic-header-drawing'], rubric: await rubricAnswers('standard', feature, false)}, {roots});
  }
  const released = await executeTool('standard_release', {standard}, {roots});
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  await assert.rejects(executeTool('standard_review', {standard, judgment: 'dimension:padDiameter', status: 'pass', reason: 'x', reviewer: 'r', session: 's'}, {roots}), {message: 'mount-pad@1 is released; released versions never change, so create a new version'});
  await assert.rejects(executeTool('standard_review', {standard, judgment: 'dimension:padDiameter', status: 'pass', reason: 'x', reviewer: 'r'}, {roots}), /Missing required argument: session/);
  // A connector's contact layout always applies.
  await executeTool('standard_render', {standard: 'pin-header@1'}, {roots});
  await assert.rejects(executeTool('standard_review', {standard: 'pin-header@1', judgment: 'contactLayout', status: 'not_applicable', reason: 'SYNTHETIC', reviewer: 'synthetic-reviewer', session: 'synthetic-session-3', rubric: await rubricAnswers('standard', 'contactLayout', false)}, {roots}), {message: 'contactLayout cannot be not_applicable for pin-header@1'});
});
await test('acceptance_record keeps a script report by hash as a verification entry, and refuses a report without a status', async ({job}) => {
  await writeFile(path.join(job, 'check.mjs'), '// SYNTHETIC acceptance script for software tests\n');
  await writeFile(path.join(job, 'acceptance.json'), JSON.stringify({status: 'pass', summary: 'SYNTHETIC 4 of 4 contacts within 0.05 mm'}));
  const entry = await executeTool('acceptance_record', {job, id: 'synthetic-regression', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']});
  assert.equal(entry.type, 'verification');
  assert.deepEqual(entry.payload.acceptance, {id: 'synthetic-regression', status: 'pass', summary: 'SYNTHETIC 4 of 4 contacts within 0.05 mm', script: 'check.mjs', report: 'acceptance.json'});
  assert.deepEqual(entry.payload.evidence.artifacts.map(a => a.file), ['check.mjs', 'acceptance.json']);
  assert.equal(entry.payload.evidence.artifacts[1].sha256, hash(await readFile(path.join(job, 'acceptance.json'))));
  assert.equal((await readLedger(job)).at(-1).entryHash, entry.entryHash);
  // An acceptance entry is evidence, not a release: part_release still verifies afresh, and succeeds.
  assert.equal((await executeTool('part_release', {job})).released, true);
  await writeFile(path.join(job, 'acceptance.json'), JSON.stringify({summary: 'SYNTHETIC report without a status'}));
  await assert.rejects(executeTool('acceptance_record', {job, id: 'synthetic-regression-2', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']}), /The acceptance report needs status pass or fail and a summary/);
  await assert.rejects(executeTool('acceptance_record', {job, id: 'Synthetic Regression', scriptFile: 'check.mjs', reportFile: 'acceptance.json', sourceIds: ['cad']}), /Acceptance id must be lowercase letters, digits and hyphens/);
  await assert.rejects(executeTool('acceptance_record', {job, id: 'synthetic-regression-3', scriptFile: 'check.mjs', reportFile: 'missing.json', sourceIds: ['cad']}), /Acceptance report missing\.json is missing or not JSON/);
});
await test('A receipt stated redistributable whose bytes are a restricted library source releases as restricted', async ({job}) => {
  const roots = await createLibrary();
  const file = path.join(await importDir(), 'shared-drawing.pdf');
  await writeFile(file, 'SYNTHETIC drawing bytes shared by a job receipt and a library source');
  await executeTool('source_import', {job, id: 'drawing', kind: 'manufacturer_drawing', path: file, locator: 'SYNTHETIC sheet 1', license: 'redistributable'}, {roots});
  await executeTool('library_source_import', {id: 'synthetic-shared-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC shared drawing', locator: 'SYNTHETIC sheet 1', license: 'restricted', path: file}, {roots});
  // Every receipt says redistributable; tests write workflow.json directly, outside the hook.
  const workflowFile = path.join(job, 'workflow.json');
  const state = JSON.parse(await readFile(workflowFile, 'utf8'));
  state.sources.find(s => s.id === 'cad').license = 'redistributable';
  await writeFile(workflowFile, JSON.stringify(state, null, 2) + '\n');
  const released = await executeTool('part_release', {job}, {roots});
  assert.equal(released.released, true, released.next);
  assert.equal(released.license, 'restricted');
  const drawing = state.sources.find(s => s.id === 'drawing');
  assert.equal(receiptLicense(drawing, [{sha256: drawing.sha256, license: 'restricted'}]), 'restricted');
  assert.equal(receiptLicense(drawing, [{sha256: '0'.repeat(64), license: 'restricted'}]), 'redistributable');
  assert.equal(receiptLicense(drawing, [{sha256: drawing.sha256, license: 'redistributable'}]), 'redistributable');
  assert.equal(receiptLicense({...drawing, license: undefined}, []), 'restricted');
});
await test('source_import reads only regular files up to 100 MiB, never from a hidden file or directory', async ({job}) => {
  const roots = await createLibrary();
  const dir = await importDir();
  const importPath = (id, file) => executeTool('source_import', {job, id, kind: 'manufacturer_manual', path: file, locator: 'SYNTHETIC p.1'}, {roots});
  await assert.rejects(importPath('a-directory', dir), /is not a regular file/);
  // SYNTHETIC stand-ins for credentials: a file in a dot-directory, a dotfile, and an ordinary name linking to one.
  await mkdir(path.join(dir, '.aws'));
  await writeFile(path.join(dir, '.aws', 'credentials'), 'SYNTHETIC not a credential');
  await writeFile(path.join(dir, '.env'), 'SYNTHETIC not a secret');
  await symlink(path.join(dir, '.aws', 'credentials'), path.join(dir, 'notes.txt'));
  await assert.rejects(importPath('in-dot-dir', path.join(dir, '.aws', 'credentials')), /Refusing to import .*\.aws.*hidden file or directory/);
  await assert.rejects(importPath('dotfile', path.join(dir, '.env')), /Refusing to import .*\.env.*hidden file or directory/);
  await assert.rejects(importPath('linked', path.join(dir, 'notes.txt')), /Refusing to import .*\.aws.*hidden file or directory/);
  // A sparse file one byte over the limit is refused before it is read.
  const big = path.join(dir, 'oversized.pdf'), handle = await open(big, 'w');
  await handle.truncate(MAX_SOURCE_BYTES + 1);
  await handle.close();
  await assert.rejects(importPath('oversized', big), /Source exceeds 100 MiB limit/);
  assert.equal(MAX_SOURCE_BYTES, 100 * 1024 * 1024);
  const state = JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));
  assert.deepEqual(state.sources.map(s => s.id), ['cad']);
});

await test('Imports ignore the hidden directories in the repository root\'s own path, and check every name below it', async ({job}) => {
  // A SYNTHETIC repository checked out under a dot-directory, as a worktree under .claude/worktrees or .worktrees is.
  const repoRoot = path.join(await importDir(), '.worktrees', 'synthetic-repo');
  await mkdir(path.join(repoRoot, 'inputs'), {recursive: true});
  const bytes = Buffer.from('SYNTHETIC manual bytes inside a worktree');
  await writeFile(path.join(repoRoot, 'inputs', 'x.pdf'), bytes);
  await writeFile(path.join(repoRoot, '.env'), 'SYNTHETIC not a secret');
  const outside = path.join(await importDir(), '.aws');
  await mkdir(outside);
  await writeFile(path.join(outside, 'credentials'), 'SYNTHETIC not a credential');
  const roots = {...(await createLibrary()), repoRoot};
  const importPath = (id, file) => executeTool('source_import', {job, id, kind: 'manufacturer_manual', path: file, locator: 'SYNTHETIC p.1'}, {roots});
  const receipt = await importPath('worktree-manual', path.join(repoRoot, 'inputs', 'x.pdf'));
  assert.deepEqual([receipt.file, receipt.sha256], [resourceFile('worktree-manual', '.pdf'), hash(bytes)]);
  await assert.rejects(importPath('worktree-dotfile', path.join(repoRoot, '.env')), /Refusing to import .*\.env.*hidden file or directory/);
  await assert.rejects(importPath('outside-dot-dir', path.join(outside, 'credentials')), /Refusing to import .*\.aws.*hidden file or directory/);
  // library_source_import reads files the same way.
  const entry = await executeTool('library_source_import', {id: 'synthetic-worktree-manual', kind: 'manufacturer_manual', title: 'SYNTHETIC worktree manual', locator: 'SYNTHETIC p.1', license: 'restricted', path: path.join(repoRoot, 'inputs', 'x.pdf')}, {roots});
  assert.equal(entry.id, 'lib:synthetic-worktree-manual');
  await assert.rejects(executeTool('library_source_import', {id: 'synthetic-worktree-env', kind: 'manufacturer_manual', title: 'SYNTHETIC', locator: 'SYNTHETIC', license: 'restricted', path: path.join(repoRoot, '.env')}, {roots}), /Refusing to import .*\.env/);
});
await test('photo_crop writes the same gridded crop of a PNG photo every time, and refuses JPEGs, boxes off the photo and too little enlargement', async ({job}) => {
  // A SYNTHETIC photo: a dark 2 x 5 header housing with light pins, and no pin at the top right.
  const rects = [{box: [40, 30, 100, 54], color: [30, 30, 34]}];
  for (let col = 0; col < 5; col++) for (let row = 0; row < 2; row++) if (!(col === 4 && row === 0)) rects.push({box: [46 + col * 12, 35 + row * 12, 50 + col * 12, 39 + row * 12], color: [220, 210, 160]});
  await writeFile(path.join(job, 'photo.png'), drawnPng(160, 90, rects));
  await executeTool('source_attach', {job, id: 'photo', kind: 'manufacturer_photo', file: 'photo.png', locator: 'SYNTHETIC top photo', view: 'front'});
  const crop = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  assert.deepEqual([crop.file, crop.gridStepPx, crop.scale, crop.widthPx, crop.heightPx], ['work/crops/photo-30-20-110-64.png', 5, 6, 528, 280]);
  const bytes = await readFile(path.join(job, crop.file));
  assert.equal(hash(bytes), crop.sha256);
  const photoSha256 = hash(await readFile(path.join(job, 'photo.png')));
  assert.deepEqual(JSON.parse(await readFile(path.join(job, L.cropIndex), 'utf8')).crops.map(c => [c.file, c.sourceSha256 === photoSha256]), [['work/crops/photo-30-20-110-64.png', true]]);
  const again = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  assert.equal(again.sha256, crop.sha256);
  await writeFile(path.join(job, 'photo.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 16, 0, 16, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  await executeTool('source_attach', {job, id: 'photo-jpeg', kind: 'manufacturer_photo', file: 'photo.jpg', locator: 'SYNTHETIC JPEG photo', view: 'side'});
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo-jpeg', boxPx: [0, 0, 16, 16]}), /photo_crop reads PNG photos only/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'cad', boxPx: [0, 0, 16, 16]}), /cad is a manufacturer_cad receipt, not a manufacturer_photo/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [100, 20, 170, 64]}), /boxPx must be four integers \[x0, y0, x1, y1\] with 0 <= x0 < x1 <= 160 and 0 <= y0 < y1 <= 90/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64], scale: 2}), /scale 2 enlarges the box to 160 px; use at least 6 for 480 px on the longer side/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110.5, 64]}), /boxPx\[2\] must be an integer/);
  await assert.rejects(executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110]}), /boxPx must have 4 items/);
});
await test('photo_observe records blind observations read off photo_crop crops, bound to the photo, and refuses foreign crops, points outside the crop and an observer who is an author', async ({job}) => {
  // A SYNTHETIC photo: a dark 2 x 5 header housing with light pins, and no pin at the top right.
  const rects = [{box: [40, 30, 100, 54], color: [30, 30, 34]}];
  for (let col = 0; col < 5; col++) for (let row = 0; row < 2; row++) if (!(col === 4 && row === 0)) rects.push({box: [46 + col * 12, 35 + row * 12, 50 + col * 12, 39 + row * 12], color: [220, 210, 160]});
  await writeFile(path.join(job, 'photo.png'), drawnPng(160, 90, rects));
  await executeTool('source_attach', {job, id: 'photo', kind: 'manufacturer_photo', file: 'photo.png', locator: 'SYNTHETIC top photo', view: 'front'});
  const photoSha256 = hash(await readFile(path.join(job, 'photo.png')));
  const crop = await executeTool('photo_crop', {job, sourceId: 'photo', boxPx: [30, 20, 110, 64]});
  const observer = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
  const gap = await executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 missing_contact:9', imagePx: [96, 37], crop: crop.file, ...observer});
  assert.deepEqual(gap, {id: 'obs-1', sourceId: 'photo', sourceSha256: photoSha256, subject: 'JHDR1 missing_contact:9', imagePx: [96, 37], crop: 'work/crops/photo-30-20-110-64.png', cropSha256: crop.sha256, observer: {type: 'agent', id: 'synthetic-observer', session: 'synthetic-observe-1', role: 'observer'}});
  const hidden = await executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 key', hidden: 'the key wall faces away from the camera', crop: crop.file, ...observer});
  assert.deepEqual([hidden.id, hidden.hidden, 'imagePx' in hidden], ['obs-2', 'the key wall faces away from the camera', false]);
  const stored = () => readFile(path.join(job, L.observations), 'utf8').then(text => JSON.parse(text).observations.map(o => o.id));
  assert.deepEqual(await stored(), ['obs-1', 'obs-2']);
  const observe = extra => executeTool('photo_observe', {job, sourceId: 'photo', subject: 'JHDR1 missing_contact:9', crop: crop.file, ...observer, ...extra});
  await assert.rejects(observe({imagePx: [96, 37], hidden: 'both'}), /Give imagePx or hidden with a reason, not both/);
  await assert.rejects(observe({}), /Give imagePx, or hidden with a reason/);
  await assert.rejects(observe({imagePx: [120, 37]}), /imagePx \[120, 37\] lies outside crop work\/crops\/photo-30-20-110-64\.png box \[30, 20, 110, 64\]/);
  await assert.rejects(observe({imagePx: [96, 37], subject: 'JHDR1 missing contact 9'}), /subject must be "<interface ID> <landmark id>" or one set name such as mounting-hole/);
  await assert.rejects(observe({imagePx: [96, 37], crop: 'work/crops/made-by-hand.png'}), /work\/crops\/made-by-hand\.png is not a photo_crop crop of photo; crop the photo with photo_crop first/);
  // A crop of another photo does not count for this one.
  await writeFile(path.join(job, 'photo-2.png'), drawnPng(160, 90, []));
  await executeTool('source_attach', {job, id: 'photo-2', kind: 'manufacturer_photo', file: 'photo-2.png', locator: 'SYNTHETIC blank photo', view: 'side'});
  await assert.rejects(observe({imagePx: [96, 37], sourceId: 'photo-2'}), /work\/crops\/photo-30-20-110-64\.png is not a photo_crop crop of photo-2/);
  // A crop changed after photo_crop wrote it is refused until it is cut again.
  const cropBytes = await readFile(path.join(job, crop.file));
  await writeFile(path.join(job, crop.file), drawnPng(4, 4, []));
  await assert.rejects(observe({imagePx: [96, 37]}), /no longer matches its photo_crop record; crop it again/);
  await writeFile(path.join(job, crop.file), cropBytes);
  // Independence: an author of this job's registrations may not observe, by agent ID or by session.
  await mkdir(path.join(job, L.registrations), {recursive: true});
  await writeFile(path.join(job, L.registrations, 'front-top.json'), JSON.stringify({id: 'front-top', author: {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'}}));
  await assert.rejects(observe({imagePx: [96, 37], observer: 'synthetic-author'}), /The observer shares id synthetic-author with the author stamp in evidence\/registrations\/front-top\.json; an observer must be a separate agent with its own session/);
  await assert.rejects(observe({imagePx: [96, 37], session: 'synthetic-author-1'}), /The observer shares session synthetic-author-1 with the author stamp/);
  await assert.rejects(observe({imagePx: [96, 37, 1]}), /imagePx must have 2 items/);
  // Direct calls that bypass executeTool's schema validation must also be refused.
  const roots = resolveRoots({});
  await assert.rejects(photoObserve(job, {sourceId: 'photo', subject: 'JHDR1 missing_contact:9', imagePx: [96, 37, 1], crop: crop.file, ...observer}, roots), /imagePx must be \[x, y\] in full-image pixels/);
  await assert.rejects(photoObserve(job, {sourceId: 'photo', subject: 'JHDR1 missing_contact:9', imagePx: [96, Number.NaN], crop: crop.file, ...observer}, roots), /imagePx must be \[x, y\] in full-image pixels/);
  assert.deepEqual(await stored(), ['obs-1', 'obs-2']);
});
await test('photo_register fits the board corners, accepts the registration only when an independent observer\'s holes land on it, and refuses reconstructions, crossed points and perspective', async ({job}) => {
  // A SYNTHETIC 80 x 60 mm board photographed at 0.5 mm per px, with four light holes.
  const holes = [[40, 35], [160, 35], [40, 115], [160, 115]];
  await writeFile(path.join(job, 'board.png'), drawnPng(200, 150, [{box: [20, 15, 180, 135], color: [40, 90, 60]}, ...holes.map(([x, y]) => ({box: [x - 2, y - 2, x + 2, y + 2], color: [200, 200, 190]}))]));
  await executeTool('source_attach', {job, id: 'board', kind: 'manufacturer_photo', file: 'board.png', locator: 'SYNTHETIC board photo', view: 'front'});
  const crop = await executeTool('photo_crop', {job, sourceId: 'board', boxPx: [0, 0, 200, 150]});
  const observer = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
  for (const imagePx of holes) await executeTool('photo_observe', {job, sourceId: 'board', subject: 'mounting-hole', imagePx, crop: crop.file, ...observer});
  const corner = (name, boardMm, imagePx) => ({name, imagePx, boardMm, sourceId: 'cad', locator: 'SYNTHETIC drawing sheet 1: board outline'});
  const points = [corner('A', [0, 0], [20, 15]), corner('B', [80, 0], [180, 15]), corner('C', [80, 60], [180, 135]), corner('D', [0, 60], [20, 135])];
  const hole = (name, boardMm) => ({name, boardMm, sourceId: 'cad', locator: 'SYNTHETIC drawing sheet 1: hole table'});
  const checkPoints = [hole('H1', [10, 10]), hole('H2', [70, 10]), hole('H3', [10, 50]), hole('H4', [70, 50])];
  const author = {author: 'synthetic-author', session: 'synthetic-register-1'};
  const register = extra => executeTool('photo_register', {job, id: 'top-board', sourceId: 'board', target: 'top', points, checkPoints, ...author, ...extra});
  await assert.rejects(register({author: 'synthetic-observer'}), /The author shares id synthetic-observer with the observer stamp in evidence\/observations\.json; an author must be a separate agent with its own session/);
  await assert.rejects(register({checkPoints: [...checkPoints.slice(0, 3), hole('H4', [70, 45])]}), /Registration top-board misses its check points: RMS 5\.0 px, max 10\.0 px at H4 \(limit 2\.0 px\)/);
  await writeFile(path.join(job, 'old-model.json'), '{"SYNTHETIC": "an earlier model"}');
  await executeTool('source_attach', {job, id: 'old-model', kind: 'reconstruction', file: 'old-model.json', locator: 'SYNTHETIC earlier model'});
  await assert.rejects(register({points: [{...points[0], sourceId: 'old-model'}, ...points.slice(1)]}), /Registration top-board cites old-model, a reconstruction; no earlier model counts as evidence/);
  await assert.rejects(register({points: [{...points[0], sourceId: 'nowhere'}, ...points.slice(1)]}), /Unknown source receipt nowhere/);
  await assert.rejects(register({points: [{...points[0], locator: ' '}, ...points.slice(1)]}), /points\[0\]: boardMm needs a sourceId and a locator for where the source gives it/);
  await assert.rejects(register({points: [points[0], points[1], {...points[2], imagePx: points[3].imagePx}, {...points[3], imagePx: points[2].imagePx}]}), /registration points are crossed or mirrored/);
  await assert.rejects(register({points: [points[0], points[1], {...points[2], imagePx: [190, 145]}, points[3]]}), /Registration top-board needs perspective: linear interpolation across its points is off by 7\.3 px \(limit 1 px\); register a rectified or orthographic photo/);
  await assert.rejects(register({points: points.slice(0, 3)}), /Registration top-board needs at least four points/);
  await assert.rejects(register({checkSubject: 'shield-corner'}), /Registration top-board has no shield-corner observations of board; an observer marks them with photo_observe first/);
  await assert.rejects(register({checkPoints: [hole('H1', [10, 10]), hole('H1b', [10.5, 10])]}), /Registration top-board matches obs-1 to both H1 and H1b; each check point needs its own observation/);
  const registration = await register({});
  assert.deepEqual([registration.status, registration.mmPerPx, registration.interpolationErrorPx, registration.crossCheck.rmsPx, registration.crossCheck.maxPx, registration.crossCheck.limitPx], ['accepted', 0.5, 0, 0, 0, 2]);
  assert.deepEqual(registration.crossCheck.points.map(p => [p.name, p.observationId]), [['H1', 'obs-1'], ['H2', 'obs-2'], ['H3', 'obs-3'], ['H4', 'obs-4']]);
  assert.deepEqual(registration.crossCheck.observers, [{type: 'agent', id: 'synthetic-observer', session: 'synthetic-observe-1', role: 'observer'}]);
  assert.deepEqual(registration.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-register-1', role: 'author'});
  assert.equal(registration.sourceSha256, hash(await readFile(path.join(job, 'board.png'))));
  assert.deepEqual(JSON.parse(await readFile(path.join(job, L.registrations, 'top-board.json'), 'utf8')), registration);
  await assert.rejects(register({}), /Registration top-board already exists; registrations never change, so register under a new id/);
  // Once the job has an author, that agent can no longer observe.
  await assert.rejects(executeTool('photo_observe', {job, sourceId: 'board', subject: 'mounting-hole', imagePx: [40, 35], crop: crop.file, observer: 'synthetic-author', session: 'synthetic-observe-2'}), /The observer shares id synthetic-author with the author stamp in evidence\/registrations\/top-board\.json/);
});
await test('placement_measure maps housing corners through the registration to a centre, a long axis, a size and an uncertainty', async ({job}) => {
  await writeFile(path.join(job, 'manual.txt'), 'SYNTHETIC board drawing for software tests');
  await executeTool('source_attach', {job, id: 'manual', kind: 'manufacturer_manual', file: 'manual.txt', locator: 'SYNTHETIC board drawing'});
  await registerFixturePhoto(job);
  const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const measure = extra => executeTool('placement_measure', {job, interfaceId: 'JHDR1', registrationId: 'top-board', cornersPx: corners(SYNTHETIC_TOP.boxes.JHDR1), ...FIXTURE_AUTHOR, ...extra});
  const header = await measure({heightMm: 8.5});
  assert.deepEqual([header.id, header.cornersMm, header.centreMm, header.axisDeg, header.lengthMm, header.widthMm, header.mmPerPx, header.uncertaintyMm, header.axisUncertaintyDeg, header.heightMm, header.target], ['pm-1', [[17.5, 8.5], [22.5, 8.5], [22.5, 21.5], [17.5, 21.5]], [20, 15], 90, 13, 5, 0.5, 0.5, 4.3987, 8.5, 'top']);
  assert.equal(header.registrationSha256, hash(await readFile(path.join(job, L.registrations, 'top-board.json'))));
  assert.deepEqual(header.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'});
  const fan = await measure({interfaceId: 'FAN1', cornersPx: corners(SYNTHETIC_TOP.boxes.FAN1)});
  assert.deepEqual([fan.id, fan.centreMm, fan.axisDeg, fan.lengthMm, fan.widthMm], ['pm-2', [60, 20], 0, 10, 6]);
  // A round hole has no long axis, and a housing turned 45° has its axis at 135°: (cos 135°, -sin 135°) runs along +x +z.
  const hole = await measure({interfaceId: 'MH1', cornersPx: corners(SYNTHETIC_TOP.boxes.MH1)});
  assert.deepEqual([hole.centreMm, hole.axisDeg, hole.axisUncertaintyDeg, hole.lengthMm], [[5, 5], null, null, 3]);
  const tilted = await measure({interfaceId: 'TILT1', cornersPx: [[100, 100], [110, 90], [130, 110], [120, 120]]});
  assert.deepEqual([tilted.centreMm, tilted.axisDeg], [[52.5, 47.5], 135]);
  await assert.rejects(measure({cornersPx: [[45, 27], [55, 53], [55, 27], [45, 53]]}), /cornersPx must be the four housing corners in order around the housing, with no three on one line/);
  await assert.rejects(measure({cornersPx: [[-1, 27], [55, 27], [55, 53], [45, 53]]}), /cornersPx \[-1, 27\] lies outside the 260 x 220 px photo/);
  await assert.rejects(measure({cornersPx: corners(SYNTHETIC_TOP.boxes.JHDR1).slice(0, 3)}), /cornersPx must have 4 items/);
  await assert.rejects(measure({registrationId: 'elsewhere'}), /Registration elsewhere is not in evidence\/registrations\//);
  await assert.rejects(measure({author: FIXTURE_OBSERVER.observer}), /The author shares id synthetic-observer with the observer stamp in evidence\/observations\.json/);
  assert.deepEqual(JSON.parse(await readFile(path.join(job, L.placements), 'utf8')).placements.map(p => [p.id, p.interfaceId]), [['pm-1', 'JHDR1'], ['pm-2', 'FAN1'], ['pm-3', 'MH1'], ['pm-4', 'TILT1']]);
});
await test('photo_measure measures one distance on a registered photo once, and a standard dimension cites it through library_source_import', async ({job}) => {
  await writeFile(path.join(job, 'manual.txt'), 'SYNTHETIC board drawing for software tests');
  await executeTool('source_attach', {job, id: 'manual', kind: 'manufacturer_manual', file: 'manual.txt', locator: 'SYNTHETIC board drawing'});
  await registerFixturePhoto(job);
  // The long side of the drawn JHDR1 housing, 26 px at 0.5 mm per px.
  const measure = extra => executeTool('photo_measure', {job, registrationId: 'top-board', aPx: [45, 27], bPx: [45, 53], name: 'jhdr1-housing-length', note: 'SYNTHETIC JHDR1 housing length between its short ends', ...FIXTURE_AUTHOR, ...extra});
  const record = await measure({});
  assert.deepEqual([record.file, record.aMm, record.bMm, record.distanceMm, record.mmPerPx, record.uncertaintyMm, record.target, record.sourceId], [L.dimensions + '/jhdr1-housing-length.json', [17.5, 8.5], [17.5, 21.5], 13, 0.5, 0.7071, 'top', 'top']);
  assert.equal(record.registrationSha256, hash(await readFile(path.join(job, L.registrations, 'top-board.json'))));
  assert.deepEqual(record.author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'});
  const {file, ...written} = record;
  assert.deepEqual(JSON.parse(await readFile(path.join(job, file), 'utf8')), written);
  await assert.rejects(measure({}), /evidence\/measurements\/dimensions\/jhdr1-housing-length\.json already exists; a measurement never changes, so measure again under a new name/);
  await assert.rejects(measure({name: 'JHDR1 length'}), /name must be lowercase letters, digits and dashes/);
  await assert.rejects(measure({name: 'same-point', bPx: [45, 27]}), /aPx and bPx are the same point; mark the two ends of the distance/);
  await assert.rejects(measure({name: 'outside', bPx: [45, 400]}), /bPx \[45, 400\] lies outside the 260 x 220 px photo/);
  await assert.rejects(measure({name: 'unregistered', registrationId: 'elsewhere'}), /Registration elsewhere is not in evidence\/registrations\//);
  await assert.rejects(measure({name: 'observed', author: FIXTURE_OBSERVER.observer}), /The author shares id synthetic-observer with the observer stamp in evidence\/observations\.json/);
  // A standard dimension cites the record as a library source of kind physical_measurement.
  const roots = resolveRoots(await createLibrary());
  const entry = await executeTool('library_source_import', {id: 'synthetic-jhdr1-housing-length', kind: 'physical_measurement', title: 'SYNTHETIC JHDR1 housing length measured on top-board', locator: 'distanceMm', license: 'redistributable', path: path.join(job, file)}, {roots});
  assert.deepEqual([entry.id, entry.kind, entry.sha256], ['lib:synthetic-jhdr1-housing-length', 'physical_measurement', hash(await readFile(path.join(job, file)))]);
});
await test('library_source_import fetches an HTTPS URL when no path is given, within the 100 MiB cap, and the license defaults to restricted', async () => {
  const roots = await createLibrary();
  const bytes = Buffer.from('%PDF SYNTHETIC drawing fetched for software tests; not real hardware');
  const requested = [];
  // A stand-in for the network: no test opens a connection.
  const serve = body => async url => {
    requested.push(String(url));
    return new Response(body, {status: 200});
  };
  const input = {id: 'synthetic-fetched-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC fetched drawing', locator: 'SYNTHETIC sheet 1', url: 'https://example.invalid/drawing.pdf'};
  const entry = await executeTool('library_source_import', input, {roots, fetch: serve(bytes)});
  assert.deepEqual([entry.id, entry.license, entry.sha256, entry.bytes, entry.url], ['lib:synthetic-fetched-drawing', 'restricted', hash(bytes), bytes.length, 'https://example.invalid/drawing.pdf']);
  assert.deepEqual(requested, ['https://example.invalid/drawing.pdf']);
  // The URL's file name gives the extension.
  assert.equal(entry.file, 'synthetic-fetched-drawing.pdf');
  assert.deepEqual(await readFile(libraryPaths(roots.libraryRoot).sourceFile(entry.file)), bytes);
  // A redirect to another HTTPS URL is followed, and the entry records the URL that was given.
  const bytes2 = Buffer.from('%PDF SYNTHETIC drawing behind a redirect, for software tests; not real hardware');
  const hops = [];
  const redirecting = async url => {
    hops.push(String(url));
    if (String(url) === 'https://example.invalid/drawing.pdf') return new Response(null, {status: 302, headers: {location: 'https://example.invalid/final.pdf'}});
    return new Response(bytes2, {status: 200});
  };
  const moved = await executeTool('library_source_import', {...input, id: 'synthetic-redirected-drawing'}, {roots, fetch: redirecting});
  assert.deepEqual([moved.sha256, moved.url], [hash(bytes2), 'https://example.invalid/drawing.pdf']);
  assert.deepEqual(hops, ['https://example.invalid/drawing.pdf', 'https://example.invalid/final.pdf']);
  const fetchFrom = (extra, fetch = serve(bytes)) => executeTool('library_source_import', {...input, id: 'synthetic-refused', ...extra}, {roots, fetch});
  await assert.rejects(fetchFrom({url: 'http://example.invalid/drawing.pdf'}), /url http:\/\/example\.invalid\/drawing\.pdf is not HTTPS; library_source_import fetches only HTTPS URLs/);
  await assert.rejects(fetchFrom({url: 'drawing.pdf'}), /url must be an absolute HTTPS URL: drawing\.pdf/);
  await assert.rejects(fetchFrom({}, async () => new Response('SYNTHETIC not found', {status: 404})), /Download HTTP 404 for https:\/\/example\.invalid\/drawing\.pdf/);
  await assert.rejects(fetchFrom({}, async () => new Response(null, {status: 302, headers: {location: 'http://example.invalid/drawing.pdf'}})), /redirected to http:\/\/example\.invalid\/drawing\.pdf, which is not HTTPS/);
  // An endless body stops at the cap; the same 8 MiB chunk is sent again and again.
  const chunk = new Uint8Array(8 * 1024 * 1024);
  await assert.rejects(fetchFrom({}, async () => new Response(new ReadableStream({pull: controller => controller.enqueue(chunk)}), {status: 200})), /Source exceeds 100 MiB limit/);
  await assert.rejects(fetchFrom({}, async () => new Response(new Uint8Array(0), {status: 200})), /Empty source/);
  await assert.rejects(fetchFrom({sha256: '0'.repeat(64)}), new RegExp('Fetched bytes hash ' + hash(bytes) + ', not the expected 0{64}'));
  await assert.rejects(executeTool('library_source_import', {id: 'synthetic-nothing', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'SYNTHETIC'}, {roots}), /Give path, a local file to import, or url, an HTTPS URL to fetch/);
  // A refused import adds nothing.
  const index = JSON.parse(await readFile(path.join(roots.libraryRoot, 'sources', 'index.json'), 'utf8'));
  assert.deepEqual(index.sources.map(s => s.id), ['synthetic-header-drawing', 'synthetic-fetched-drawing', 'synthetic-redirected-drawing']);
});
await test('escape_record keeps a defect found after the workflow passed it, with its root cause and a linked defect on each interface it covers, and an open escape blocks release',async({job,put,asset})=>{
 const escape={job,interfaceId:'fan',feature:'pinLayout',foundBy:{type:'human',id:'synthetic-user'},description:'SYNTHETIC the real header has its key on the other side',rootCause:{step:'landmark',explanation:'SYNTHETIC no landmark compared the key with the photo'},sourceIds:['cad'],artifactFiles:[RENDER]};
 const recorded=await executeTool('escape_record',escape);
 assert.deepEqual([recorded.escape.action,recorded.escape.id,recorded.escape.interfaceId,recorded.escape.interfaceIds,recorded.findings,recorded.sequence],['record','escape-1','fan',['fan'],['finding-2'],1]);
 assert.deepEqual(recorded.escape.rootCause,{step:'landmark',explanation:'SYNTHETIC no landmark compared the key with the photo'});
 const entries=await readLedger(job);
 assert.deepEqual(entries.map(e=>e.type),['escape','observation']);
 assert.deepEqual([entries[1].payload.id,entries[1].payload.verdict,entries[1].payload.escapeId,entries[1].payload.note],['finding-2','defect','escape-1','escape-1: SYNTHETIC the real header has its key on the other side']);
 const gates=async()=>{const report=await audit(job,JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')));return Object.fromEntries(report.gates.map(g=>[g.id,g]));};
 let gate=await gates();
 assert.deepEqual(Object.keys(gate).slice(Object.keys(gate).indexOf('findings')),['findings','escapes']);
 assert.deepEqual(gate.escapes.issues,['escape-1: fan/pinLayout found by human synthetic-user — SYNTHETIC the real header has its key on the other side']);
 assert.deepEqual(gate.findings.issues,['finding-2: fan/pinLayout defect — escape-1: SYNTHETIC the real header has its key on the other side']);
 assert.equal((await executeTool('part_release',{job})).released,false);
 // Resolving the linked finding records the repair; the escape stays open until its prevention is recorded.
 await executeTool('observation_resolve',resolve(job,'finding-2'));
 gate=await gates();
 assert.deepEqual([gate.findings.status,gate.escapes.status],['pass','fail']);
 assert.equal((await executeTool('part_release',{job})).released,false);
 assert.deepEqual((await executeTool('part_next',{job})).escapes,{open:1,closed:0});
 assert.deepEqual((await executeTool('handoff_export',{job})).escapes,{open:1,closed:0});
 // Each refusal writes nothing.
 const before=(await readLedger(job)).length;
 const {interfaceId,...unplaced}=escape;
 const refused=(input,message)=>assert.rejects(executeTool('escape_record',input),{message});
 await refused({...escape,componentRef:'synthetic-header'},'Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
 await refused(unplaced,'Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
 await refused({...escape,interfaceId:'synthetic-missing'},'Unknown interface ID: synthetic-missing');
 await refused({...unplaced,componentRef:'synthetic-header'},'No interface of this job uses synthetic-header');
 await refused({...escape,feature:'shape'},'Choose a socket feature: type, contactGender, pinCount, pinLayout, keying, opening, position, orientation, pinout, dimensions, electrical, clearance, retention');
 await refused({...escape,foundBy:{type:'user',id:'synthetic-user'}},'foundBy must be {type: human|agent|gate, id}');
 await refused({...escape,foundBy:'synthetic-user'},'foundBy must be a JSON object');
 await refused({...escape,rootCause:{step:'luck',explanation:'SYNTHETIC'}},'rootCause must be {step, explanation}, with step one of registration, placement, landmark, component-shape, component-dimensions, inventory, knowledge, review, other');
 await refused({...escape,sourceIds:['invented']},'Unknown source ID: invented');
 assert.equal((await readLedger(job)).length,before);
 // componentRef covers every interface whose contract places that job model.
 await put(L.asset,{...asset,interfaces:asset.interfaces.map(i=>({...i,component:'synthetic-header'}))});
 const byComponent=await executeTool('escape_record',{...unplaced,componentRef:'synthetic-header',feature:'keying'});
 assert.deepEqual([byComponent.escape.id,byComponent.escape.componentRef,byComponent.escape.interfaceIds,byComponent.findings],['escape-2','synthetic-header',['fan'],['finding-'+(before+2)]]);
 assert.deepEqual((await gates()).escapes.issues.at(-1),'escape-2: synthetic-header/keying found by human synthetic-user — SYNTHETIC the real header has its key on the other side');
 // A chain-valid escape entry without foundBy makes the gate fail rather than throwing.
 await appendLocked(job,()=>({type:'escape',data:{action:'record',id:'escape-malformed',interfaceIds:['fan'],feature:'type'}}));
 gate=await gates();
 assert.equal(gate.escapes.status,'fail');
 assert.ok(gate.escapes.issues[0].startsWith('The escapes cannot be read:'));
});
await test('escape_close records the gate, test or rubric item that would have caught an escape, confirmed by a reviewer who did not find it, and then release can pass',async({job})=>{
 const record=feature=>executeTool('escape_record',{job,interfaceId:'fan',feature,foundBy:{type:'agent',id:'synthetic-checker'},description:'SYNTHETIC the render shows three pins and the drawing four',rootCause:{step:'review',explanation:'SYNTHETIC the reviewer did not count the pins'}});
 const first=await record('pinCount');
 await executeTool('observation_resolve',resolve(job,first.findings[0]));
 const close={job,escapeId:'escape-1',prevention:{kind:'test',ref:'Saved defects block both shared tools and the original CLI'},demonstration:{note:'SYNTHETIC the test saves a pinCount defect, and part_release refuses',artifactFiles:[SECTION]},reviewer:'synthetic-closer',session:'synthetic-session-close'};
 const refused=(input,message)=>assert.rejects(executeTool('escape_close',input),{message});
 const {prevention,...unprevented}=close;
 await refused(unprevented,'Missing required argument: prevention');
 await refused({...close,prevention:{kind:'luck',ref:'SYNTHETIC'}},'prevention must be {kind: gate|test|rubric, ref}: the gate, test or rubric item that would have caught the defect');
 await refused({...close,prevention:{kind:'test',ref:'SYNTHETIC missing test'}},'prevention test "SYNTHETIC missing test" is not a test in any check-*.mjs file; write the test first');
 await refused({...close,prevention:{kind:'gate',ref:'synthetic-gate'}},'prevention gate synthetic-gate is not a gate the audit runs on this job; it runs identity, references, inventory, semantics, format, model, measurements, review, knowledge, appearance, socket_geometry, findings, escapes');
 await refused({...close,prevention:{kind:'gate',ref:'escapes'}},'prevention gate escapes only reports defects already recorded; name a gate that checks the model, a test or a rubric item');
 await refused({...close,prevention:{kind:'rubric',ref:'R-SYNTHETIC-1'}},'prevention rubric item R-SYNTHETIC-1 is not in references/review-rubric.json');
 await refused({...close,demonstration:{artifactFiles:[SECTION]}},'demonstration needs a note on how the prevention catches the original defect');
 await refused({...close,escapeId:'escape-9'},'Unknown escape escape-9; escape_record names them escape-<n>');
 await refused({...close,reviewer:'synthetic-checker'},'The reviewer who closes escape-1 must not be synthetic-checker, who found it');
 assert.equal((await executeTool('part_release',{job})).released,false);
 const closed=await executeTool('escape_close',close);
 assert.deepEqual([closed.action,closed.escapeId,closed.prevention],['close','escape-1',{kind:'test',ref:'Saved defects block both shared tools and the original CLI',file:'skills/pc-part-reconstruction/scripts/check-agent-tools.mjs'}]);
 assert.deepEqual([closed.demonstration.evidence.artifacts.map(a=>a.file),closed.reviewer],[[SECTION],{type:'agent',id:'synthetic-closer',session:'synthetic-session-close'}]);
 await refused(close,'escape-1 is already closed; an escape closes once');
 // A gate the audit runs and a rubric item close escapes too.
 for(const [n,feature,kind,ref] of [[2,'pinLayout','gate','model'],[3,'orientation','rubric','R-ORIENT-1']]){
  const escape=await record(feature);
  await executeTool('observation_resolve',resolve(job,escape.findings[0]));
  assert.deepEqual((await executeTool('escape_close',{...close,escapeId:'escape-'+n,prevention:{kind,ref}})).prevention,{kind,ref});
 }
 assert.deepEqual((await executeTool('part_next',{job})).escapes,{open:0,closed:3});
 const released=await executeTool('part_release',{job});
 assert.equal(released.released,true,released.next);
});
await test('A release is not current once an open escape or an open blocking defect is recorded after it',async({job})=>{
 assert.equal((await executeTool('part_release',{job})).released,true);
 const verify=()=>executeTool('release_verify',{job});
 await executeTool('observation_record',defect(job));
 let r=await verify();
 assert.deepEqual([r.current,r.changedFiles,r.problems],[false,[],['Finding finding-2 was recorded after the release and is an open blocking defect']]);
 // A resolved finding no longer blocks, so the release is current again.
 await executeTool('observation_resolve',resolve(job,'finding-2'));
 assert.equal((await verify()).current,true);
 const escape=await executeTool('escape_record',{job,interfaceId:'fan',feature:'keying',foundBy:{type:'human',id:'synthetic-user'},description:'SYNTHETIC the released header has its key on the other side',rootCause:{step:'review',explanation:'SYNTHETIC the reviewer did not compare the key with the drawing'}});
 const escapeOpen='Escape escape-1 was recorded after the release and is open; an open escape blocks release';
 r=await verify();
 assert.deepEqual([r.current,r.problems],[false,[escapeOpen,'Finding '+escape.findings[0]+' was recorded after the release and is an open blocking defect']]);
 assert.equal((await executeTool('part_next',{job})).release.current,false);
 let status;try{execFileSync(process.execPath,[cli,'call','release_verify','--job',job],{windowsHide:true,stdio:'pipe'});}catch(e){status=e.status;}
 assert.equal(status,2);
 // The repair resolves the linked finding; the escape stays open until its prevention is recorded.
 await executeTool('observation_resolve',resolve(job,escape.findings[0]));
 assert.deepEqual((await verify()).problems,[escapeOpen]);
 await executeTool('escape_close',{job,escapeId:'escape-1',prevention:{kind:'gate',ref:'model'},demonstration:{note:'SYNTHETIC the model gate compares the key with the contract'},reviewer:'synthetic-closer',session:'synthetic-session-close'});
 assert.equal((await verify()).current,true);
});
await test('library_source_import gives kind physical_measurement only to a photo_measure record, and a photo_measure record no other kind',async()=>{
 const roots=await createLibrary(),dir=await mkdtemp(path.join(tmpdir(),'pc-measurement-import-'));
 const write=async(name,value)=>{const file=path.join(dir,name);await writeFile(file,typeof value==='string'?value:JSON.stringify(value)+'\n');return file;};
 const importAs=(id,kind,file)=>executeTool('library_source_import',{id,kind,title:'SYNTHETIC '+id,locator:'distanceMm',license:'redistributable',path:file},{roots});
 const record=await write('pitch.json',syntheticMeasurementRecord('synthetic-pitch',2.54));
 for(const kind of ['manufacturer_cad','manufacturer_drawing','standard'])await assert.rejects(importAs('synthetic-pitch-as-'+kind.replace('_','-'),kind,record),{message:'These bytes are a photo_measure record; import them as kind physical_measurement, which gives T1, not as '+kind});
 const notMeasured='A physical_measurement library source must be a photo_measure record, '+L.dimensions+'/<name>.json as photo_measure writes it';
 await assert.rejects(importAs('synthetic-notes','physical_measurement',await write('notes.txt','SYNTHETIC pitch 2.54 mm read off a ruler; not real hardware')),{message:notMeasured});
 const {uncertaintyMm,...partial}=syntheticMeasurementRecord('synthetic-partial',2.54),partialFile=await write('partial.json',partial);
 await assert.rejects(importAs('synthetic-partial','physical_measurement',partialFile),{message:notMeasured+': uncertaintyMm must be a positive number of millimetres'});
 await assert.rejects(importAs('synthetic-partial-cad','manufacturer_cad',partialFile),/^Error: These bytes are a photo_measure record/);
 assert.equal((await importAs('synthetic-pitch','physical_measurement',record)).kind,'physical_measurement');
 // A refused import adds nothing.
 const index=JSON.parse(await readFile(path.join(roots.libraryRoot,'sources','index.json'),'utf8'));
 assert.deepEqual(index.sources.map(s=>s.id),['synthetic-header-drawing','synthetic-pitch']);
});
await test('source_fetch follows at most five redirects, checking HTTPS on every hop, and refuses the sixth',async({job})=>{
 // No test opens a connection: the global fetch is replaced while this test runs, and the tool gets a stand-in.
 const realFetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('SYNTHETIC: no test opens a connection');};
 try{
  const requested=[];
  const redirects=count=>async url=>{requested.push(String(url));if(requested.length<=count)return new Response(null,{status:302,headers:{location:'https://example.invalid/hop-'+requested.length+'.pdf'}});return new Response('%PDF SYNTHETIC drawing fetched for software tests; not real hardware',{status:200});};
  const input={job,kind:'manufacturer_drawing',url:'https://example.invalid/drawing.pdf',locator:'SYNTHETIC sheet 1'};
  const receipt=await executeTool('source_fetch',{...input,id:'fetched'},{fetch:redirects(5)});
  assert.deepEqual([receipt.file,receipt.url,requested],[resourceFile('fetched','.pdf'),'https://example.invalid/drawing.pdf',['https://example.invalid/drawing.pdf',...[1,2,3,4,5].map(n=>'https://example.invalid/hop-'+n+'.pdf')]]);
  requested.length=0;
  await assert.rejects(executeTool('source_fetch',{...input,id:'too-far'},{fetch:redirects(6)}),{message:'url https://example.invalid/drawing.pdf redirects too often or without a Location; give the final HTTPS URL'});
  assert.equal(requested.length,6);
  await assert.rejects(executeTool('source_fetch',{...input,id:'downgraded'},{fetch:async()=>new Response(null,{status:301,headers:{location:'http://example.invalid/drawing.pdf'}})}),{message:'url https://example.invalid/drawing.pdf redirected to http://example.invalid/drawing.pdf, which is not HTTPS'});
  // The existing refusals keep their messages.
  await assert.rejects(executeTool('source_fetch',{...input,id:'plain',url:'http://example.invalid/drawing.pdf'},{fetch:redirects(0)}),{message:'Fetch requires HTTPS'});
  await assert.rejects(executeTool('source_fetch',{...input,id:'missing'},{fetch:async()=>new Response('SYNTHETIC not found',{status:404})}),{message:'Download HTTP 404'});
  assert.deepEqual(JSON.parse(await readFile(path.join(job,'workflow.json'),'utf8')).sources.map(s=>s.id),['cad','fetched']);
 }finally{
  globalThis.fetch=realFetch;
 }
});
await test('source_fetch names its file resources/<id>.<ext> from the URL\'s file name, else the content type, else .bin, and source_attach copies a job file there',async({job})=>{
 const realFetch=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('SYNTHETIC: no test opens a connection');};
 try{
  const photo=syntheticPng(16,16,'SYNTHETIC gallery photo');
  const serve=(body,type)=>async()=>new Response(body,{status:200,headers:{'content-type':type}});
  const fetched=await executeTool('source_fetch',{job,id:'gallery-front',kind:'manufacturer_photo',url:'https://example.invalid/gallery/w2000',locator:'SYNTHETIC gallery image',title:'SYNTHETIC gallery front',view:'front'},{fetch:serve(photo,'image/png')});
  assert.deepEqual([fetched.file,fetched.title,fetched.sha256],[resourceFile('gallery-front','.png'),'SYNTHETIC gallery front',hash(photo)]);
  assert.deepEqual(await readFile(path.join(job,fetched.file)),photo);
  const page=await executeTool('source_fetch',{job,id:'press',kind:'press_release',url:'https://example.invalid/news/detail/1069/synthetic',locator:'SYNTHETIC paragraph'},{fetch:serve('<!DOCTYPE html><p>SYNTHETIC</p>','text/html; charset=utf-8')});
  assert.equal(page.file,resourceFile('press','.html'));
  const blob=await executeTool('source_fetch',{job,id:'blob',kind:'manufacturer_cad',url:'https://example.invalid/download',locator:'SYNTHETIC'},{fetch:serve(new Uint8Array([1,2,3]),'application/octet-stream')});
  assert.equal(blob.file,resourceFile('blob','.bin'));
 }finally{
  globalThis.fetch=realFetch;
 }
 // source_attach copies a job file into resources/, the extension from its name; the original stays where it was.
 const rendered=syntheticPng(16,16,'SYNTHETIC rendered page');
 await save(job,workFile('page-15.png'),rendered);
 const attached=await executeTool('source_attach',{job,id:'layout',kind:'manufacturer_manual',file:workFile('page-15.png'),locator:'SYNTHETIC page 15 rendered'});
 assert.equal(attached.file,resourceFile('layout','.png'));
 assert.deepEqual([await readFile(path.join(job,attached.file)),await readFile(path.join(job,workFile('page-15.png')))],[rendered,rendered]);
 // Other bytes already at resources/<id>.<ext> are never overwritten, and no receipt is recorded.
 await save(job,resourceFile('squatter','.png'),'SYNTHETIC other bytes');
 await assert.rejects(executeTool('source_attach',{job,id:'squatter',kind:'manufacturer_manual',file:workFile('page-15.png'),locator:'SYNTHETIC'}),{message:'resources/squatter.png already exists with other bytes; source files are never overwritten'});
 assert.deepEqual((await stateOf(job)).sources.map(s=>s.id),['cad','gallery-front','press','blob','layout']);
});
await test('A refused placement_measure or photo_measure leaves no measurements directory',async({job})=>{
 await writeFile(path.join(job,'manual.txt'),'SYNTHETIC board drawing for software tests');
 await executeTool('source_attach',{job,id:'manual',kind:'manufacturer_manual',file:'manual.txt',locator:'SYNTHETIC board drawing'});
 await registerFixturePhoto(job);
 const observerAsAuthor={author:FIXTURE_OBSERVER.observer,session:'synthetic-measure-1'};
 await assert.rejects(executeTool('placement_measure',{job,interfaceId:'JHDR1',registrationId:'top-board',cornersPx:[[45,27],[55,27],[55,53],[45,53]],...observerAsAuthor}),/The author shares id synthetic-observer with the observer stamp/);
 await assert.rejects(executeTool('photo_measure',{job,registrationId:'top-board',aPx:[45,27],bPx:[45,53],name:'jhdr1-housing-length',note:'SYNTHETIC JHDR1 housing length',...observerAsAuthor}),/The author shares id synthetic-observer with the observer stamp/);
 await assert.rejects(access(path.join(job,L.measurements)),{code:'ENOENT'});
});

// ---- Library standards, job models and their reviews ----

// A file's bytes, or null when it does not exist: a refusal must leave them as they were.
const bytesOrNull=file=>readFile(file).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const CLOSEUPS=['mating_face','oblique','geometry_only'];
const closeupsOf=(...ids)=>ids.flatMap(id=>CLOSEUPS.map(mode=>closeupFile(id,mode))).sort();

// A built and rendered SYNTHETIC tiered job, ready for part_review: the fixture standards released by a separate
// reviewer, the job models and part.json written, part_build and part_render run, and knowledge.json written. It lives
// under createLibrary's jobsRoot in the OS temp folder; the resolve hook resolves its job models' '#kernel/1/...'.
async function builtJob({part,models,standards}={}){
 const roots=await createLibrary();
 await releaseStandards(roots,standards);
 const job=await createBuildJob(roots,{part,models}),paths=jobPaths(job);
 const call=(tool,input)=>executeTool(tool,{job,...input},{roots});
 const built=await call('part_build',{reason:'SYNTHETIC first build',...FIXTURE_AUTHOR});
 assert.deepEqual([built.standardIssues,built.conformanceIssues],[[],[]]);
 await call('part_render',{});
 const asset=JSON.parse(await readFile(paths.asset,'utf8'));
 await writeFile(paths.knowledge,JSON.stringify({assetId:asset.assetId,facts:[]},null,2)+'\n');
 return {roots,job,paths,call};
}

await test('standard_render, standard_review and standard_release release the SYNTHETIC 2 x 5 header with a missing contact through the tools, reviewed by an agent that is not its author',async()=>{
 const roots=await createLibrary(),standard='gap-header@1',call=(tool,input)=>executeTool(tool,input,{roots});
 const dir=libraryPaths(roots.libraryRoot).standardDir('gap-header','1');
 const rendered=await call('standard_render',{standard});
 const renders=CLOSEUPS.map(mode=>STANDARD_LAYOUT.renders+'/combo-0-'+mode+'.png');
 assert.deepEqual([rendered.standard,rendered.file,rendered.renders.map(r=>r.file)],[standard,STANDARD_LAYOUT.renderIndex,renders]);
 for(const r of rendered.renders)assert.equal(hash(await readFile(path.join(dir,r.file))),r.sha256);
 const review=async extra=>call('standard_review',{standard,judgment:'dimension:pitch',status:'pass',reason:'SYNTHETIC 2.54 mm pitch read off sheet 1',reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session,rubric:await rubricAnswers('standard','dimension',true),...extra});
 const refused=async(extra,message)=>assert.rejects(review(extra),{message});
 // The author may not review its own standard, by agent ID or by session.
 const separate='; a standard is reviewed by a separate agent with its own session';
 await refused({reviewer:STANDARD_AUTHOR.id},'The reviewer shares id '+STANDARD_AUTHOR.id+' with the author of gap-header@1'+separate);
 await refused({session:STANDARD_AUTHOR.session},'The reviewer shares session '+STANDARD_AUTHOR.session+' with the author of gap-header@1'+separate);
 await refused({judgment:'contactLayout',reviewer:STANDARD_AUTHOR.id,rubric:await rubricAnswers('standard','contactLayout',true)},'The reviewer shares id '+STANDARD_AUTHOR.id+' with the author of gap-header@1'+separate);
 // A dimension is read from the source it cites, never from a render.
 await refused({renderFiles:[renders[0]]},'A dimension verdict is read from its source; it cites no renders');
 await refused({sourceIds:['lib:synthetic-other-drawing']},'A dimension:pitch verdict cites lib:synthetic-header-drawing, the source the dimension gives, at SYNTHETIC sheet 1, pitch');
 // The keyed header's polarization applies, and every verdict answers the rubric.
 await refused({judgment:'polarization',status:'not_applicable'},'polarization cannot be not_applicable for gap-header@1');
 await assert.rejects(review({rubric:{}}),/^Error: Answer rubric item R-DIM-1: /);
 await assert.rejects(access(path.join(dir,STANDARD_LAYOUT.review)),{code:'ENOENT'});
 // Unreviewed, the release stops at the review gate.
 const early=await call('standard_release',{standard});
 assert.deepEqual([early.released,early.gates.filter(g=>g.status==='fail').map(g=>g.id)],[false,['review']]);
 // A separate agent records every judgment: each dimension from its source, the contact layout and polarization on the renders.
 const first=await review({});
 assert.deepEqual([first.verdict.status,first.verdict.reviewer,first.verdict.sourceIds,'renderFiles' in first.verdict],['pass',AGENT_REVIEWER,['lib:synthetic-header-drawing'],false]);
 const verdicts=await reviewStandard(roots.libraryRoot,standard,{record:input=>call('standard_review',input)});
 assert.deepEqual(verdicts.map(v=>[v.judgment,v.verdict.status]),[...['pitch','pinLength','pinWidth','housingHeight','keyHeight'].map(name=>['dimension:'+name,'pass']),['contactLayout','pass'],['polarization','pass']]);
 assert.deepEqual([verdicts.at(-1).verdict.renderFiles,verdicts.at(-1).pending],[[...renders].sort(),[]]);
 const released=await call('standard_release',{standard});
 assert.equal(released.released,true,(released.issues??[]).join('; '));
 assert.deepEqual(released.gates.map(g=>[g.id,g.status]),[['schema','pass'],['selfTest','pass'],['renders','pass'],['review','pass'],['sources','pass']]);
 assert.deepEqual(JSON.parse(await readFile(path.join(dir,STANDARD_LAYOUT.release),'utf8')),released.release);
 // The release pins every file of the version outside evidence/, the review, the kernel, three.js and the library source.
 const record=released.release;
 assert.deepEqual(Object.keys(record.files).sort(),[STANDARD_LAYOUT.core,STANDARD_LAYOUT.note,STANDARD_LAYOUT.standard,STANDARD_LAYOUT.renderIndex,...renders].sort());
 assert.equal(record.reviewSha256,hash(await readFile(path.join(dir,STANDARD_LAYOUT.review))));
 assert.ok(Object.keys(record.kernel).length&&Object.keys(record.kernel).every(file=>file.startsWith('1/')),JSON.stringify(record.kernel));
 assert.ok(record.three.version&&record.three.integrity,JSON.stringify(record.three));
 assert.deepEqual([record.tier,record.sources.map(s=>[s.id,s.license]),record.combos.map(c=>c.landmarks)],['T2',[['lib:synthetic-header-drawing','redistributable']],[['key','missing_contact:10']]]);
 // A released version never changes.
 const frozen='gap-header@1 is released; released versions never change, so create a new version';
 await refused({},frozen);
 await assert.rejects(call('standard_render',{standard}),{message:frozen});
 await assert.rejects(call('standard_release',{standard}),{message:frozen});
});

await test('standard_deprecate refuses an unreleased version and deprecates a released one, after which a job model implementing it fails the standards gate',async()=>{
 const roots=await createLibrary(),call=(tool,input)=>executeTool(tool,input,{roots});
 await assert.rejects(call('standard_deprecate',{standard:'pin-header@1',reason:'SYNTHETIC pitch found wrong'}),{message:'Only a released version can be deprecated; pin-header@1 is not released'});
 await releaseStandards(roots);
 const job=await createBuildJob(roots),built=await call('part_build',{job,reason:'SYNTHETIC first build',...FIXTURE_AUTHOR});
 assert.deepEqual([built.standardIssues,built.conformanceIssues],[[],[]]);
 const standardsGate=async()=>(await call('part_verify',{job})).gates.find(g=>g.id==='standards');
 assert.deepEqual([(await standardsGate()).status,(await standardsGate()).issues],['pass',[]]);
 assert.deepEqual(await call('standard_deprecate',{standard:'pin-header@1',reason:'SYNTHETIC pitch found wrong'}),{deprecated:true,standard:'pin-header@1',reason:'SYNTHETIC pitch found wrong'});
 await assert.rejects(call('standard_deprecate',{standard:'pin-header@1',reason:'SYNTHETIC again'}),{message:'pin-header@1 is already deprecated'});
 // pin-header-2x5 implements pin-header@1; the other job models' standards stay usable.
 const blocked=['pin-header-2x5: pin-header@1 is deprecated: SYNTHETIC pitch found wrong; implement a newer version'];
 const gate=await standardsGate();
 assert.deepEqual([gate.status,gate.issues],['fail',blocked]);
 // part_build still builds the model for inspection and says why release stays blocked; part_release refuses.
 const rebuilt=await call('part_build',{job,reason:'SYNTHETIC rebuild after the deprecation',...FIXTURE_AUTHOR});
 assert.deepEqual([rebuilt.built,rebuilt.revision,rebuilt.standardIssues],[true,null,blocked]);
 assert.equal((await call('part_release',{job})).released,false);
});

// A housing verdict on fan-4pin, the fixture's fan header with a polarizing ramp, by the fixture's separate reviewer.
const FAN_FEATURES=[{name:'housing block',seenIn:['front'],modelledAs:'mating-face'},{name:'polarizing ramp',seenIn:['front'],modelledAs:'polarizing-ramp'}];
const housingVerdict=async(extra={})=>({target:'model',component:'fan-4pin',feature:'housing',status:'pass',reason:'SYNTHETIC the housing block and the ramp match the front photo',reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session,referenceSourceIds:['front'],features:structuredClone(FAN_FEATURES),rubric:await rubricAnswers('model','housing',true),...extra});
// A part_review refusal names its cause and leaves review.json as it was.
const refusesReview=async({paths,call},input,message)=>{
 const before=await bytesOrNull(paths.review);
 await assert.rejects(call('part_review',input),{message});
 assert.deepEqual(await bytesOrNull(paths.review),before);
};

await test('part_review target model stores a passing housing verdict, with every feature seen modelled, in review.json models',async()=>{
 const built=await builtJob(),{paths,call}=built;
 assert.deepEqual(FIXTURE_MODELS['fan-4pin'].component.housingProfile.features,FAN_FEATURES);
 const recorded=await call('part_review',await housingVerdict());
 assert.deepEqual([recorded.target,recorded.feature,recorded.verdict.status,recorded.verdict.reviewer,recorded.replacedStaleReview],['model','housing','pass',AGENT_REVIEWER,false]);
 assert.deepEqual(recorded.pending.models,['mount-pad/housing','pin-header-2x5/housing']);
 const manifest=JSON.parse(await readFile(paths.manifest,'utf8')),pinned=name=>manifest.components.find(c=>c.name===name);
 let review=JSON.parse(await readFile(paths.review,'utf8'));
 assert.deepEqual(review.models,[{component:'fan-4pin',componentSha256:pinned('fan-4pin').componentSha256,modelSha256:pinned('fan-4pin').modelSha256,features:{housing:[{...recorded.verdict,features:FAN_FEATURES}]},renderFiles:closeupsOf('FAN1'),referenceSourceIds:['front']}]);
 for(const file of closeupsOf('FAN1'))assert.equal(review.renderSha256[file],hash(await readFile(paths.file(file))));
 // A model placed twice cites the close-ups of both placements; renderFiles applies only to a model placed once.
 const pad={component:'mount-pad',reason:'SYNTHETIC the plated pad matches the front photo',features:[{name:'plated pad',seenIn:['front'],modelledAs:'mating-face'}]};
 await refusesReview(built,await housingVerdict({...pad,renderFiles:[closeupFile('MH1','oblique')]}),'renderFiles applies to a model placed once; leave it out to cite the close-ups of every instance of mount-pad');
 assert.deepEqual((await call('part_review',await housingVerdict(pad))).pending.models,['pin-header-2x5/housing']);
 review=JSON.parse(await readFile(paths.review,'utf8'));
 assert.deepEqual(review.models.map(m=>[m.component,m.renderFiles,m.features.housing.map(v=>v.features)]),[['fan-4pin',closeupsOf('FAN1'),[FAN_FEATURES]],['mount-pad',closeupsOf('MH1','MH2'),[pad.features]]]);
});

await test('part_review target model refuses a missing or malformed features list',async()=>{
 const built=await builtJob(),[block,ramp]=FAN_FEATURES;
 const {features,...withoutFeatures}=await housingVerdict();
 const needed='A housing verdict needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the photos';
 const malformed=n=>'housing feature '+n+' needs name, seenIn [job source receipt IDs] and modelledAs, a node of the model or null';
 const missing=name=>'housing feature '+name+', which component.json lists, is missing from features';
 await refusesReview(built,withoutFeatures,needed);
 await refusesReview(built,await housingVerdict({features:[]}),needed);
 await refusesReview(built,await housingVerdict({features:{housing:FAN_FEATURES}}),'features must be an array');
 await refusesReview(built,await housingVerdict({features:['housing block','polarizing ramp']}),'features[0] must be a JSON object');
 await refusesReview(built,await housingVerdict({features:[{name:block.name,seenIn:block.seenIn},ramp]}),malformed(1)+'; '+missing('housing block'));
 await refusesReview(built,await housingVerdict({features:[block,{...ramp,seenIn:[]}]}),malformed(2)+'; '+missing('polarizing ramp'));
 await refusesReview(built,await housingVerdict({features:[block,{...ramp,seenIn:['synthetic-unknown-photo']}]}),malformed(2)+'; '+missing('polarizing ramp'));
 await refusesReview(built,await housingVerdict({features:[{...block,name:' '},ramp]}),malformed(1)+'; '+missing('housing block'));
 await refusesReview(built,await housingVerdict({features:[block,block,ramp]}),'housing feature housing block is listed twice');
 await assert.rejects(access(built.paths.review),{code:'ENOENT'});
});

await test('part_review target model refuses a pass with a housing feature unmodelled, and records the fail',async()=>{
 const built=await builtJob(),{paths,call}=built,[block,ramp]=FAN_FEATURES;
 const unmodelled=name=>'housing cannot pass: '+name+' is not modelled (modelledAs null); record fail, or model it and run part_build again';
 await refusesReview(built,await housingVerdict({features:[block,{...ramp,modelledAs:null}]}),unmodelled('polarizing ramp'));
 // A feature the reviewer sees that component.json does not list counts too.
 const latch={name:'latch',seenIn:['front','side'],modelledAs:null};
 await refusesReview(built,await housingVerdict({features:[...FAN_FEATURES,latch]}),unmodelled('latch'));
 const failed=await call('part_review',await housingVerdict({status:'fail',reason:'SYNTHETIC the front photo shows a latch the model does not draw',features:[...FAN_FEATURES,latch]}));
 assert.equal(failed.verdict.status,'fail');
 assert.ok(failed.pending.models.includes('fan-4pin/housing'),failed.pending.models.join(', '));
 const [model]=JSON.parse(await readFile(paths.review,'utf8')).models;
 assert.deepEqual([model.component,model.features.housing.map(v=>[v.status,v.features])],['fan-4pin',[['fail',[...FAN_FEATURES,latch]]]]);
});

await test('part_review target model refuses a modelledAs node that model.glb lacks under an instance of the model',async()=>{
 const built=await builtJob(),[block,ramp]=FAN_FEATURES;
 const absent=(feature,node,id)=>'housing feature '+feature+' names node '+node+', which model.glb does not contain under '+id;
 await refusesReview(built,await housingVerdict({features:[block,{...ramp,modelledAs:'latch-left'}]}),absent('polarizing ramp','latch-left','FAN1'));
 // A node of another model does not count: FAN1/polarizing-ramp is in model.glb, JHDR1/polarizing-ramp is not.
 await refusesReview(built,await housingVerdict({component:'pin-header-2x5',features:[{name:'housing block',seenIn:['front'],modelledAs:'polarizing-ramp'}]}),absent('housing block','polarizing-ramp','JHDR1'));
 // Every placement of the model must contain the node.
 await refusesReview(built,await housingVerdict({component:'mount-pad',features:[{name:'plated pad',seenIn:['front'],modelledAs:'pad-rim'}]}),absent('plated pad','pad-rim','MH1')+'; '+absent('plated pad','pad-rim','MH2'));
 await assert.rejects(access(built.paths.review),{code:'ENOENT'});
});

await test('part_review target model refuses a verdict that leaves out a housing feature component.json lists',async()=>{
 const built=await builtJob(),[block]=FAN_FEATURES;
 const missing='housing feature polarizing ramp, which component.json lists, is missing from features';
 await refusesReview(built,await housingVerdict({features:[block]}),missing);
 await refusesReview(built,await housingVerdict({status:'fail',reason:'SYNTHETIC',features:[block]}),missing);
 await refusesReview(built,await housingVerdict({features:[block,{name:'ramp',seenIn:['front'],modelledAs:'polarizing-ramp'}]}),missing);
 await assert.rejects(access(built.paths.review),{code:'ENOENT'});
});

await test('part_review refuses features on any target but model, a model part.json does not place, and a model verdict without rubric answers',async()=>{
 const built=await builtJob();
 const onlyModel='features belong to a model housing verdict only';
 const {component,rubric,...other}=await housingVerdict();
 await refusesReview(built,{...other,target:'instance',feature:'type',interfaceIds:['FAN1'],rubric:await rubricAnswers('instance','type',true)},onlyModel);
 await refusesReview(built,{...other,target:'appearance',feature:'silhouette',referenceSourceIds:['front','side','rear']},onlyModel);
 await refusesReview(built,{...other,target:'detail',feature:'markings',implementedBy:'body'},onlyModel);
 const unplaced=name=>'component must name a job model that part.json instances place; '+name+' is not one';
 await refusesReview(built,await housingVerdict({component:'gap-header'}),unplaced('gap-header'));
 await refusesReview(built,await housingVerdict({component:'fan-4pin@1'}),unplaced('fan-4pin@1'));
 const {component:unnamed,...noComponent}=await housingVerdict();
 await refusesReview(built,noComponent,unplaced('none given'));
 await refusesReview(built,await housingVerdict({feature:'type'}),'A model feature is one of housing');
 await refusesReview(built,await housingVerdict({renderFiles:[closeupFile('JHDR1','oblique')]}),closeupFile('JHDR1','oblique')+' is a close-up of JHDR1, not FAN1');
 await assert.rejects(built.call('part_review',await housingVerdict({rubric:{}})),/^Error: Answer rubric item R-HOUSING-1: .*; Answer rubric item R-VARIANT-1: /);
 await assert.rejects(access(built.paths.review),{code:'ENOENT'});
});

await test('An instance verdict judges a part with a keying or landmarks alone, reading the landmarks from its job model\'s standard',async()=>{
 // The SYNTHETIC board with a keyed 2 x 5 header added at an invented position.
 const part=syntheticPart();
 part.instances.push({id:'TPM1',component:'gap-header',placement:{positionMm:[90,0,60],rotationDeg:0,side:'top'},evidence:structuredClone(part.instances[0].evidence)});
 const built=await builtJob({part,models:{...FIXTURE_MODELS,...LANDMARK_MODELS},standards:[...Object.keys(FIXTURE_STANDARDS),...Object.keys(LANDMARK_STANDARDS)]});
 const verdict=async(interfaceIds,keyed)=>({target:'instance',feature:'type',status:'pass',reason:'SYNTHETIC type matches the front photo',reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session,referenceSourceIds:['front'],interfaceIds,rubric:await rubricAnswers('instance','type',keyed)});
 const alone=what=>'One part per verdict: '+what+'. Judge each of them in a part_review verdict of its own; only symmetric parts may share one';
 await refusesReview(built,await verdict(['JHDR1','TPM1'],true),alone('TPM1 has landmarks key, missing_contact:10'));
 await refusesReview(built,await verdict(['JHDR1','FAN1'],true),alone('FAN1 has keying "synthetic-ramp"'));
 // The two placements of one symmetric job model share a verdict; the keyed header is judged alone.
 const typePending=result=>result.pending.instances.filter(p=>p.endsWith('/type'));
 assert.deepEqual(typePending(await built.call('part_review',await verdict(['MH1','MH2'],false))),['JHDR1/type','FAN1/type','TPM1/type']);
 assert.deepEqual(typePending(await built.call('part_review',await verdict(['TPM1'],true))),['JHDR1/type','FAN1/type']);
});

await test('escape_record with componentRef naming a job model covers every interface that places it',async()=>{
 const {job,call}=await builtJob();
 const escape={feature:'opening',foundBy:{type:'human',id:'synthetic-user'},description:'SYNTHETIC the photo shows a plated ring the pad model lacks',rootCause:{step:'component-shape',explanation:'SYNTHETIC the housing review did not compare the pad with the photo'},sourceIds:['front']};
 const before=(await readLedger(job)).length;
 const recorded=await call('escape_record',{...escape,componentRef:'mount-pad'});
 const findingIds=['finding-'+(before+2),'finding-'+(before+3)];
 assert.deepEqual([recorded.escape.id,recorded.escape.componentRef,recorded.escape.interfaceIds,'interfaceId' in recorded.escape,recorded.findings],['escape-1','mount-pad',['MH1','MH2'],false,findingIds]);
 assert.deepEqual((await readLedger(job)).slice(before).map(e=>[e.type,e.payload.interfaceId??null,e.payload.escapeId??null]),[['escape',null,null],['observation','MH1','escape-1'],['observation','MH2','escape-1']]);
 const gates=Object.fromEntries((await call('part_verify',{})).gates.map(g=>[g.id,g]));
 assert.deepEqual(gates.escapes.issues,['escape-1: mount-pad/opening found by human synthetic-user — '+escape.description]);
 assert.deepEqual(gates.findings.issues,findingIds.map((id,k)=>id+': '+['MH1','MH2'][k]+'/opening defect — escape-1: '+escape.description));
 // A model placed once covers its one interface; a model the job does not place, or a standard reference, is refused and writes nothing.
 const fan=await call('escape_record',{...escape,componentRef:'fan-4pin',feature:'keying'});
 assert.deepEqual([fan.escape.id,fan.escape.interfaceIds,fan.findings.length],['escape-2',['FAN1'],1]);
 const count=(await readLedger(job)).length;
 await assert.rejects(call('escape_record',{...escape,componentRef:'gap-header'}),{message:'No interface of this job uses gap-header'});
 await assert.rejects(call('escape_record',{...escape,componentRef:'mount-pad@1'}),{message:'No interface of this job uses mount-pad@1'});
 assert.equal((await readLedger(job)).length,count);
 assert.deepEqual((await call('part_next',{})).escapes,{open:2,closed:0});
 assert.equal((await call('part_release',{})).released,false);
});

// ---- The nine-step procedure: part_next's step, role and tools, and role_brief ----

const GAP_MODELS={...FIXTURE_MODELS,...LANDMARK_MODELS};
// syntheticPart() with GAP1, the keyed gap-header model, at an empty spot of the SYNTHETIC top photo, as in check-build.
const gapPart=()=>{const part=syntheticPart();part.instances.push({id:'GAP1',component:'gap-header',placement:{positionMm:[85.08,0,71.27],rotationDeg:0,side:'top'},evidence:structuredClone(part.instances[0].evidence)});return part;};
const receiptBytes=r=>r.kind==='manufacturer_photo'?syntheticPng(32,32,r.id):Buffer.from('SYNTHETIC '+r.id+' for software tests; not real hardware');

await test('part_next walks a tiered job through the nine steps, naming the role and the tools of each, and role_brief drives the observer and the reviewer',async()=>{
 const roots=await createLibrary();
 // The fixture standards are released; gap-header@1 stays a draft, so step 6 renders, reviews and releases it.
 await releaseStandards(roots);
 await mkdir(path.join(roots.jobsRoot,'motherboard'),{recursive:true});
 const job=await mkdtemp(path.join(roots.jobsRoot,'motherboard','synthetic-board-')),paths=jobPaths(job);
 const call=(tool,input={})=>executeTool(tool,{job,...input},{roots}),lib=(tool,input)=>executeTool(tool,input,{roots});
 const next=async()=>{const r=await call('part_next');return {at:[r.stage,r.stageName,r.role,r.tools],reason:r.reason,done:r.done};};
 const attach=(r,bytes)=>{const staged=workFile('staged-'+r.id+path.posix.extname(r.file));return save(job,staged,bytes).then(()=>call('source_attach',{id:r.id,kind:r.kind,file:staged,locator:r.locator,...(r.view?{view:r.view}:{})}));};
 // 1. Request: no workflow.json.
 assert.deepEqual((await next()).at,[1,'request','author',['part_init']]);
 await call('part_init',{kind:'motherboard',manufacturer:'SYNTHETIC',name:'SYNTHETIC test board',target:'tiered',generator:'motherboard'});
 // 2. Resources: the exact-part document, a photo of every whole-part view, and a PNG photo for the observer.
 let step=await next();
 assert.deepEqual(step.at,[2,'resources','author',['source_fetch','source_import','source_attach','library_source_import']]);
 assert.match(step.reason,/^Fetch the sources: no manufacturer manual, drawing or CAD of the exact part; no manufacturer_photo with view front; /);
 const [manual,...photos]=SYNTHETIC_RECEIPTS;
 await attach(manual,receiptBytes(manual));
 assert.doesNotMatch((await next()).reason,/manual/);
 for(const r of photos)await attach(r,receiptBytes(r));
 await attach({id:'top',kind:'manufacturer_photo',file:'top.png',view:'front',locator:'SYNTHETIC top photo, 0.5 mm per px'},syntheticTopPhoto());
 // 3. Facts and inventory: knowledge.json, and part.json naming each interface and its job model, with no positions.
 step=await next();
 assert.deepEqual(step.at,[3,'facts and inventory','author',[]]);
 assert.ok(step.reason.includes(L.knowledge+' is missing; '+L.part+' is missing'),step.reason);
 await save(job,L.knowledge,JSON.stringify({assetId:'synthetic-synthetic-test-board',facts:[{id:'gap1-pins',subject:'GAP1',predicate:'pin_count',value:9,status:'verified',sourceIds:['manual'],conditions:['SYNTHETIC test only']}]}));
 const part=gapPart(),unplaced=structuredClone(part);
 for(const i of unplaced.instances){delete i.placement;delete i.evidence.position;}
 await save(job,L.part,JSON.stringify({...unplaced,inventory:{complete:false,sources:['manual']}}));
 for(const [name,{component}] of Object.entries(GAP_MODELS))await save(job,componentFile(name,'component'),JSON.stringify(component));
 assert.match((await next()).reason,/inventory\.complete is not true/);
 await save(job,L.part,JSON.stringify(unplaced));
 // 4. Observe: the check points and every landmark, blind, before anything is placed.
 step=await next();
 assert.deepEqual(step.at,[4,'observe','observer',['role_brief','photo_crop','photo_observe']]);
 assert.match(step.reason,/^Mark these blind before any model is placed: mounting-hole \(all 2, one per mount in the part inventory, each marked or recorded hidden on one front photo; 0 so far\); GAP1 key; GAP1 missing_contact:10\. /);
 const observer=await call('role_brief',{role:'observer'});
 assert.deepEqual(observer.tasks.photos.map(p=>[p.sourceId,p.widthPx,p.heightPx]),[['front',32,32],['top',SYNTHETIC_TOP.width,SYNTHETIC_TOP.height]]);
 assert.deepEqual(observer.tasks.checkPoints,[{subject:'mounting-hole',photoView:'front',what:'the centre of a plated mounting hole of the board',count:2,bound:'one per mount in the part inventory',accounted:0,pending:true}]);
 assert.deepEqual(observer.tasks.interfaces,[{interfaceId:'GAP1',ready:true,standard:'gap-header@1',title:'SYNTHETIC gap-header (test fixture, not real hardware)',landmarks:[{subject:'GAP1 key',kind:'key',photoView:'front',pending:true},{subject:'GAP1 missing_contact:10',kind:'missing_contact',photoView:'front',pending:true}]}]);
 const crop=await call('photo_crop',{sourceId:'top',boxPx:[0,0,SYNTHETIC_TOP.width,SYNTHETIC_TOP.height]});
 const observe=(subject,imagePx)=>call('photo_observe',{sourceId:'top',subject,imagePx,crop:crop.file,...FIXTURE_OBSERVER});
 await observe('mounting-hole',[20,20]);
 assert.match((await next()).reason,/mounting-hole \(all 2, .*; 1 so far\)/);
 await observe('mounting-hole',[240,200]);
 await observe('GAP1 missing_contact:10',[190,155]);
 step=await next();
 assert.deepEqual([step.at[0],step.reason.split('. ')[0]],[4,'Mark these blind before any model is placed: GAP1 key']);
 await observe('GAP1 key',[170,150]);
 assert.deepEqual((await call('role_brief',{role:'observer'})).tasks.interfaces[0].landmarks.map(l=>l.pending),[false,false]);
 // 5. Register and place: the board corners, checked against the observer's holes, then each housing measured.
 step=await next();
 assert.deepEqual(step.at,[5,'register and place','author',['photo_crop','photo_register','placement_measure']]);
 assert.match(step.reason,/no accepted top registration: register the front photo the observer marked with photo_register, .*checked against the mounting-hole marks/);
 const drawing=(name,boardMm,what)=>({name,boardMm,sourceId:'manual',locator:'SYNTHETIC board drawing p.2: '+what});
 const corner=(name,boardMm,imagePx)=>({...drawing(name,boardMm,'board outline'),imagePx});
 const registration=await call('photo_register',{id:'top-board',sourceId:'top',target:'top',...FIXTURE_AUTHOR,points:[corner('A',[0,0],[10,10]),corner('B',[120,0],[250,10]),corner('C',[120,100],[250,210]),corner('D',[0,100],[10,210])],checkPoints:[drawing('MH1',[5,5],'mounting holes'),drawing('MH2',[115,95],'mounting holes')]});
 assert.equal(registration.status,'accepted');
 assert.match((await next()).reason,/^Register the photos and place the parts: JHDR1 has no placement/);
 // A housing drawn in the photo is measured on its box; GAP1, which is not, on a 4 x 4 mm square at 0.5 mm per px.
 for(const instance of part.instances){
  const [x,,z]=instance.placement.positionMm,c=[10+2*x,10+2*z],box=SYNTHETIC_TOP.boxes[instance.id]??[c[0]-4,c[1]-4,c[0]+4,c[1]+4];
  const measured=await call('placement_measure',{interfaceId:instance.id,registrationId:registration.id,cornersPx:[[box[0],box[1]],[box[2],box[1]],[box[2],box[3]],[box[0],box[3]]],...FIXTURE_AUTHOR});
  instance.evidence.position={tier:'T0',sources:['top'],locator:'SYNTHETIC top photo, placement_measure '+measured.id,measurementId:measured.id};
 }
 await save(job,L.part,JSON.stringify(part));
 // 6. Model: the author renders the draft standard and writes the job models; a separate reviewer judges the standard; the author releases it.
 step=await next();
 assert.deepEqual(step.at,[6,'model','author',['standard_render','photo_measure']]);
 assert.match(step.reason,/^Model the parts: gap-header@1: .*; write spec\/components\/pin-header-2x5\/model\.mjs, /);
 await lib('standard_render',{standard:'gap-header@1'});
 assert.deepEqual((await next()).at,[6,'model','author',['photo_measure']]);
 await writeJobModels(job,GAP_MODELS);
 step=await next();
 assert.deepEqual(step.at,[6,'model','reviewer',['role_brief','standard_review']]);
 assert.match(step.reason,/^Model the parts: gap-header@1 needs verdicts on dimension:pitch, .*polarization\. Dispatch a separate reviewer/);
 const standardBrief=await call('role_brief',{role:'reviewer'});
 assert.deepEqual([standardBrief.tasks.built,standardBrief.tasks.standards.map(s=>[s.standard,s.ready,s.judgments.length,s.mount])],[false,[['gap-header@1',true,7,false]]]);
 assert.match(standardBrief.text,/^# Reviewer brief: SYNTHETIC test board\n[^]*\nRubric, standard dimension:\n  Answer each rubric item in rubric: \{<itemId>: <answer>\}:\n  - R-DIM-1: /);
 await reviewStandard(roots.libraryRoot,'gap-header@1',{record:input=>lib('standard_review',input)});
 assert.deepEqual((await next()).at,[6,'model','author',['standard_release']]);
 assert.equal((await lib('standard_release',{standard:'gap-header@1'})).released,true);
 // 7. Build: part_build, stamped by the author, runs the gates and the Khronos glTF Validator from node_modules, and
 // records the validator's report, so the format gate passes with no step of its own.
 assert.deepEqual((await next()).at,[7,'build','author',['part_build']]);
 const built=await call('part_build',{reason:'SYNTHETIC first build',...FIXTURE_AUTHOR});
 assert.deepEqual([built.standardIssues,built.conformanceIssues,built.formatIssue,built.format.errors,built.format.warnings],[[],[],null,0,0]);
 assert.equal(JSON.parse(await readFile(paths.format,'utf8')).modelSha256,hash(await readFile(paths.glb)));
 // 8. Review: the author renders close-ups, views and overlays; then the reviewer judges from role_brief.
 step=await next();
 assert.deepEqual(step.at,[8,'review','author',['part_render']]);
 assert.match(step.reason,/^Render for the reviewer: close-ups of JHDR1; FAN1; MH1; MH2; GAP1 \(part_render\); the whole-part views front, side, rear_io/);
 await call('part_render');
 await call('part_render',{views:['front','side','rear_io']});
 assert.deepEqual([(await next()).reason],['Render for the reviewer: overlays on the registered photos (part_render with mode overlay)']);
 await call('part_render',{mode:'overlay'});
 step=await next();
 assert.deepEqual(step.at,[8,'review','reviewer',['role_brief','part_review']]);
 const brief=await call('role_brief',{role:'reviewer'});
 assert.deepEqual([brief.tasks.built,brief.tasks.instances.map(i=>[i.interfaceId,i.keyed,i.features.join()])],[true,[['JHDR1',false,'type,position,orientation'],['FAN1',true,'type,position,orientation'],['MH1',false,'type,position,orientation'],['MH2',false,'type,position,orientation'],['GAP1',true,'type,position,orientation']]]);
 assert.deepEqual(brief.tasks.instances.find(i=>i.interfaceId==='GAP1').renders,[...CLOSEUPS.map(mode=>closeupFile('GAP1',mode)),L.overlays+'/GAP1-top-board.png']);
 assert.deepEqual(brief.tasks.models.map(m=>[m.component,m.placedBy.join()]),[['fan-4pin','FAN1'],['gap-header','GAP1'],['mount-pad','MH1,MH2'],['pin-header-2x5','JHDR1']]);
 assert.deepEqual([brief.tasks.appearance.features.length,brief.tasks.appearance.details.length,brief.tasks.appearance.views.length],[5,4,6]);
 const review=input=>call('part_review',{status:'pass',reason:'SYNTHETIC '+input.feature+' compared with the photo',reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session,...input});
 const instanceVerdict=async(i,feature,extra={})=>review({target:'instance',feature,interfaceIds:[i.interfaceId],referenceSourceIds:['top'],renderFiles:i.renders,rubric:await rubricAnswers('instance',feature,i.keyed),...extra});
 // A failed verdict sends the job back to the author.
 const gap=brief.tasks.instances.find(i=>i.interfaceId==='GAP1');
 await instanceVerdict(gap,'orientation',{status:'fail',reason:'SYNTHETIC the key sits at the other end'});
 step=await next();
 assert.deepEqual(step.at,[8,'review','author',['part_build','observation_resolve']]);
 assert.match(step.reason,/the reviewer failed GAP1\/orientation \(SYNTHETIC the key sits at the other end\)/);
 // The reviewer judges again, one part per verdict, from the brief's renders.
 for(const i of brief.tasks.instances)for(const feature of i.features)await instanceVerdict(i,feature);
 for(const m of brief.tasks.models)await review({target:'model',feature:'housing',component:m.component,features:GAP_MODELS[m.component].component.housingProfile.features,referenceSourceIds:['front'],rubric:await rubricAnswers('model','housing',true)});
 const byView=brief.tasks.photos;
 for(const feature of brief.tasks.appearance.features)await review({target:'appearance',feature,referenceSourceIds:[byView.front[0],byView.side[0],byView.rear_io[0]],rubric:await rubricAnswers('appearance',feature,false)});
 for(const feature of brief.tasks.appearance.details)await review({target:'detail',feature,referenceSourceIds:['front'],implementedBy:'body',rubric:await rubricAnswers('detail',feature,false)});
 const judged=await call('role_brief',{role:'reviewer'});
 assert.deepEqual([judged.tasks.instances,judged.tasks.models,judged.tasks.appearance.features,judged.tasks.appearance.details],[[],[],[],[]]);
 // 9. Release.
 step=await next();
 assert.deepEqual([...step.at,step.done],[9,'release','author',['part_release'],undefined]);
 const released=await call('part_release');
 assert.equal(released.released,true,released.next);
 step=await next();
 assert.deepEqual([...step.at,step.done],[9,'release','author',['release_verify'],true]);
 // A defect the user reports becomes an escape: the author fixes and resolves it, then a reviewer closes it.
 const escape=await call('escape_record',{interfaceId:'GAP1',feature:'pinLayout',foundBy:{type:'human',id:'synthetic-user'},description:'SYNTHETIC the real header has its gap in the other row',rootCause:{step:'landmark',explanation:'SYNTHETIC no landmark compared the row of the gap'},sourceIds:['top']});
 step=await next();
 assert.deepEqual(step.at,[8,'review','author',['part_build','observation_resolve']]);
 assert.ok(step.reason.includes(escape.findings[0]+' GAP1/pinLayout: escape-1: SYNTHETIC the real header has its gap in the other row'),step.reason);
 await save(job,SECTION,'SYNTHETIC gap row checked against the top photo');
 await call('observation_resolve',{findingId:escape.findings[0],note:'SYNTHETIC the gap row checked against the top photo',sourceIds:['top'],artifactFiles:[SECTION]});
 step=await next();
 assert.deepEqual(step.at,[8,'review','reviewer',['role_brief','escape_close']]);
 const closing=await call('role_brief',{role:'reviewer'});
 assert.deepEqual(closing.tasks.escapes.map(e=>[e.escapeId,e.closable]),[['escape-1',true]]);
 assert.match(closing.text,/`escape-1` \(GAP1\/pinLayout, found by human synthetic-user\): SYNTHETIC the real header has its gap in the other row\. Close it with escape_close/);
 await call('escape_close',{escapeId:'escape-1',prevention:{kind:'rubric',ref:'R-ORIENT-1'},demonstration:{note:'SYNTHETIC R-ORIENT-1 counts the contacts per row in the photo and the render, which shows the gap row'},reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session});
 // Nothing was rebuilt, so the release describes the current files again once the escape is closed.
 step=await next();
 assert.deepEqual([...step.at,step.done],[9,'release','author',['release_verify'],true]);
 // A fresh clone: work/ and output/ are git-ignored, so they are gone. part_next sends the job to part_regenerate,
 // which rebuilds them byte for byte from the committed files and writes nothing under evidence/.
 const evidenceHashes=async()=>Object.fromEntries(await Promise.all((await readdir(paths.evidence,{recursive:true,withFileTypes:true})).filter(d=>d.isFile()).map(async d=>{const file=path.join(d.parentPath??d.path,d.name);return [path.relative(job,file),hash(await readFile(file))];})));
 const committed=await evidenceHashes();
 await rm(paths.work,{recursive:true,force:true});
 await rm(paths.output,{recursive:true,force:true});
 step=await next();
 assert.deepEqual(step.at,[7,'build','author',['part_regenerate']]);
 assert.match(step.reason,/^Regenerate what the evidence records: output\/model\.glb; output\/asset\.json; /);
 const regenerated=await call('part_regenerate');
 assert.deepEqual([regenerated.files.filter(f=>!f.matches),regenerated.references.filter(r=>!r.matches)],[[],[]]);
 // The section the author saved in work/ to resolve the escape's finding is written by no tool, so the clone lacks it:
 // part_regenerate says so, and the release is not current until its bytes are back.
 assert.equal(regenerated.current,false);
 assert.deepEqual(regenerated.unregenerable.map(u=>[u.file,u.record]),[[SECTION,L.ledger+' resolution '+escape.findings[0]]]);
 assert.deepEqual(regenerated.issues,[SECTION+', which '+L.ledger+' resolution '+escape.findings[0]+' cites, lies in git-ignored work/ and no tool regenerates it; restore its bytes, or cite a committed file instead']);
 assert.equal(regenerated.release.current,false);
 await save(job,SECTION,'SYNTHETIC gap row checked against the top photo');
 const restored=await call('part_regenerate');
 assert.deepEqual([restored.current,restored.issues,restored.written],[true,[],[]],restored.next);
 // Every kind of file came back: the build outputs, the observer's crop, and the close-ups, views and overlays.
 const byRecord={};
 for(const f of regenerated.files)(byRecord[f.record.split(' ')[0]]??=[]).push(f);
 assert.deepEqual(Object.keys(byRecord).sort(),[L.build,L.cropIndex,L.renders].sort());
 assert.deepEqual([byRecord[L.build].length,byRecord[L.cropIndex].map(f=>f.file)],[5,[crop.file]]);
 assert.deepEqual(new Set(byRecord[L.renders].map(f=>f.file.split('/')[1])),new Set(['closeups','views','overlays']));
 assert.deepEqual(regenerated.written,regenerated.files.map(f=>f.file));
 for(const f of regenerated.files)assert.equal(hash(await readFile(path.join(job,f.file))),f.expected,f.file);
 assert.ok(regenerated.references.some(r=>r.record.startsWith(L.observations))&&regenerated.references.some(r=>r.record===L.review),'the observations and the review cite regenerated files');
 assert.deepEqual(await evidenceHashes(),committed);
 assert.deepEqual([restored.release.current,(await call('release_verify')).current],[true,true]);
 step=await next();
 assert.deepEqual([...step.at,step.done],[9,'release','author',['release_verify'],true]);
 // A crop that no longer matches its record is reported and not written, and the observations citing it with it.
 const crops=await readFile(paths.cropIndex);
 await writeFile(paths.cropIndex,crops.toString('utf8').replace(crop.sha256,'0'.repeat(64)));
 await rm(path.join(job,crop.file));
 const stale=await call('part_regenerate');
 assert.equal(stale.current,false);
 assert.deepEqual(stale.files.filter(f=>!f.matches).map(f=>[f.file,f.sha256,f.expected,f.written]),[[crop.file,crop.sha256,'0'.repeat(64),false]]);
 assert.ok(stale.references.filter(r=>!r.matches).every(r=>r.record.startsWith(L.observations)&&r.file===crop.file));
 assert.match(stale.next,/^Regeneration does not reproduce the evidence; no mismatching file was written/);
 await assert.rejects(access(path.join(job,crop.file)));
 await writeFile(paths.cropIndex,crops);
});

// An ATX board: the outline of ATX 3.1, a mounting pad on every ATX hole location, the parts of gapPart().
function atxBoard(){
 const part=gapPart(),depth=INCH_MM*ATX.boardIn.depth,width=INCH_MM*ATX.boardIn.width,centres=atxHoleCentres({rearEdgeMm:0,slotEdgeMm:depth});
 part.identity.formFactor='ATX';
 part.body.outlineMm={...part.body.outlineMm,width,depth};
 part.instances=part.instances.filter(i=>!['MH1','MH2'].includes(i.id));
 for(const [letter,[x,z]] of Object.entries(centres))part.instances.push({id:'MH_'+letter,component:'mount-pad',placement:{positionMm:[x,0,z],rotationDeg:0,side:'top'},evidence:structuredClone(part.instances[0].evidence)});
 return {part,depth,width,centres};
}

await test('The observer brief names an ATX board\'s nine mounting holes and every landmark subject, and holds no number of a placement or of the ATX hole coordinates',async()=>{
 const roots=await createLibrary();
 const {part,depth,width,centres}=atxBoard();
 const job=await createBuildJob(roots,{part,models:GAP_MODELS,measure:false});
 const brief=await executeTool('role_brief',{job,role:'observer'},{roots});
 assert.ok(brief.text.includes('`mounting-hole` on the front photo: the centre of a plated mounting hole of the board. Account for all 9 (one per ATX hole location): mark each one you can see and record each one you cannot as hidden, 9 records in all; 0 so far.'),brief.text);
 assert.ok(brief.text.includes('`GAP1 key` (key), `GAP1 missing_contact:10` (gap)'),brief.text);
 assert.deepEqual(brief.tasks.checkPoints.map(s=>[s.subject,s.count]),[['mounting-hole',Object.keys(ATX.holesIn).length]]);
 // No number of a placement, the outline or the ATX rule's hole table, datum and centres, in the text or the task list.
 const forbidden=new Set([
  ...part.instances.flatMap(i=>[...i.placement.positionMm,i.placement.rotationDeg]),width,depth,
  ...Object.values(ATX.holesIn).flat(),...Object.values(ATX.datumIn),...Object.values(ATX.boardIn),
  ...Object.values(centres).flat().flatMap(v=>[v,Number(v.toFixed(1)),Number(v.toFixed(2))])
 ].map(Math.abs).filter(v=>v!==0));
 const numbers=text=>(text.split(job).join('').match(/\d+(?:\.\d+)?/g)??[]).map(Number);
 assert.ok(numbers(JSON.stringify(part.instances)).some(v=>forbidden.has(v)),'the check finds the placements in part.json');
 for(const text of [brief.text,JSON.stringify(brief.tasks)])assert.deepEqual(numbers(text).filter(v=>forbidden.has(v)),[]);
 assert.doesNotMatch(JSON.stringify(brief.tasks),/positionMm|rotationDeg|localMm|boardMm|imagePx|render|overlay/);
});

await test('Step 4 is done only when every check point the kind rule defines is marked or recorded hidden, and every landmark subject too; photo_observe takes no record beyond the count',async()=>{
 const roots=await createLibrary();
 const job=await createBuildJob(roots,{part:atxBoard().part,models:GAP_MODELS,measure:false});
 const call=(tool,input)=>executeTool(tool,{job,...input},{roots});
 await save(job,workFile('synthetic-top.png'),syntheticTopPhoto());
 await call('source_attach',{id:'top',kind:'manufacturer_photo',file:workFile('synthetic-top.png'),locator:'SYNTHETIC top photo',view:'front'});
 const crop=await call('photo_crop',{sourceId:'top',boxPx:[0,0,SYNTHETIC_TOP.width,SYNTHETIC_TOP.height]});
 const observe=(subject,extra)=>call('photo_observe',{sourceId:'top',subject,crop:crop.file,...FIXTURE_OBSERVER,...extra});
 const brief=()=>call('role_brief',{role:'observer'});
 const holes=async()=>{const s=(await brief()).tasks.checkPoints[0];return [s.count,s.accounted,s.pending];};
 // Two marks, the most photo_register needs, leave seven of the nine ATX holes unaccounted for.
 for(const imagePx of [[20,20],[240,200]])await observe('mounting-hole',{imagePx});
 assert.deepEqual(await holes(),[9,2,true]);
 for(const x of [40,60,80,100,120])await observe('mounting-hole',{imagePx:[x,20]});
 await observe('mounting-hole',{hidden:'SYNTHETIC covered by the heatsink'});
 assert.deepEqual(await holes(),[9,8,true]);
 // A hole recorded hidden counts as accounted for: nine records, seven marks and two hidden, finish the set.
 await observe('mounting-hole',{hidden:'SYNTHETIC out of frame'});
 assert.deepEqual(await holes(),[9,9,false]);
 assert.ok((await brief()).text.includes('9 records in all; all are accounted for.'));
 await assert.rejects(observe('mounting-hole',{imagePx:[140,20]}),{message:'top already holds 9 records of mounting-hole, marked or hidden: all 9 the kind rule expects (one per ATX hole location); no more are taken'});
 assert.equal(JSON.parse(await readFile(jobPaths(job).observations,'utf8')).observations.length,9);
 // Every landmark subject of the brief, each marked or recorded hidden.
 const landmarks=async()=>(await brief()).tasks.interfaces.find(i=>i.interfaceId==='GAP1').landmarks.map(l=>[l.subject,l.pending]);
 assert.deepEqual(await landmarks(),[['GAP1 key',true],['GAP1 missing_contact:10',true]]);
 await observe('GAP1 key',{hidden:'SYNTHETIC the key is under a cable'});
 assert.deepEqual(await landmarks(),[['GAP1 key',false],['GAP1 missing_contact:10',true]]);
 await observe('GAP1 missing_contact:10',{imagePx:[190,155]});
 assert.deepEqual(await landmarks(),[['GAP1 key',false],['GAP1 missing_contact:10',false]]);
 // A board with no kind-rule count takes one record per mount of its inventory: syntheticPart() has two.
 const plain=await createBuildJob(roots,{measure:false});
 const plainBrief=await executeTool('role_brief',{job:plain,role:'observer'},{roots});
 assert.deepEqual(plainBrief.tasks.checkPoints.map(s=>[s.count,s.bound]),[[2,'one per mount in the part inventory']]);
});

await test('part_review refuses a reviewer who shares the id or the session of an author stamp',async()=>{
 const built=await builtJob();
 const verdict=async extra=>({target:'instance',feature:'type',status:'pass',reason:'SYNTHETIC type matches the front photo',reviewer:AGENT_REVIEWER.id,session:AGENT_REVIEWER.session,referenceSourceIds:['front'],interfaceIds:['JHDR1'],rubric:await rubricAnswers('instance','type',false),...extra});
 const before=await bytesOrNull(built.paths.review);
 const separate=' with the author stamp in '+L.registrations+'/top-board.json; a reviewer must be a separate agent with its own session';
 await assert.rejects(built.call('part_review',await verdict({reviewer:FIXTURE_AUTHOR.author})),{message:'The reviewer shares id '+FIXTURE_AUTHOR.author+separate});
 await assert.rejects(built.call('part_review',await verdict({session:FIXTURE_AUTHOR.session})),{message:'The reviewer shares session '+FIXTURE_AUTHOR.session+separate});
 assert.deepEqual(await bytesOrNull(built.paths.review),before);
 assert.equal((await built.call('part_review',await verdict())).verdict.status,'pass');
});

await test('part_build records its author stamp in evidence/build.json; part_review refuses that author and the author of a standard a job model implements; part_build refuses a stampless author, an observer or a reviewer',async()=>{
 const built=await builtJob();
 const authorStamp=({author,session})=>({type:'agent',id:author,session,role:'author'});
 const glb=hash(await readFile(built.paths.glb));
 assert.deepEqual(JSON.parse(await readFile(built.paths.build,'utf8')).builds.map(b=>[b.id,b.author,b.revision,b.modelSha256,b.outputs[L.glb]]),[['build-1',authorStamp(FIXTURE_AUTHOR),1,glb,glb]]);
 // Another author rebuilds the same files: no new revision, and a second build record with that author's stamp.
 const builder={author:'synthetic-builder',session:'synthetic-build-1'};
 const rebuilt=await built.call('part_build',{reason:'SYNTHETIC identical rebuild',...builder});
 assert.deepEqual([rebuilt.buildId,rebuilt.revision,rebuilt.written],['build-2',null,[]]);
 assert.deepEqual(JSON.parse(await readFile(built.paths.build,'utf8')).builds.map(b=>b.author),[authorStamp(FIXTURE_AUTHOR),authorStamp(builder)]);
 const verdict=async extra=>({target:'instance',feature:'type',status:'pass',reason:'SYNTHETIC type matches the front photo',reviewer:'synthetic-other-reviewer',session:'synthetic-other-review-1',referenceSourceIds:['front'],interfaceIds:['JHDR1'],rubric:await rubricAnswers('instance','type',false),...extra});
 const separate=file=>' with the author stamp in '+file+'; a reviewer must be a separate agent with its own session';
 const standardFile='fan-4pin@1 '+STANDARD_LAYOUT.standard;
 await assert.rejects(built.call('part_review',await verdict({reviewer:builder.author})),{message:'The reviewer shares id '+builder.author+separate(L.build)});
 await assert.rejects(built.call('part_review',await verdict({session:builder.session})),{message:'The reviewer shares session '+builder.session+separate(L.build)});
 await assert.rejects(built.call('part_review',await verdict({reviewer:STANDARD_AUTHOR.id})),{message:'The reviewer shares id '+STANDARD_AUTHOR.id+separate(standardFile)});
 await assert.rejects(built.call('part_review',await verdict({session:STANDARD_AUTHOR.session})),{message:'The reviewer shares session '+STANDARD_AUTHOR.session+separate(standardFile)});
 assert.equal((await built.call('part_review',await verdict())).verdict.status,'pass');
 // part_build needs a stamp, and its author is neither an observer nor a reviewer of the job.
 await assert.rejects(built.call('part_build',{reason:'SYNTHETIC'}),{message:/author/});
 await assert.rejects(built.call('part_build',{reason:'SYNTHETIC',author:' ',session:'synthetic-build-2'}),{message:'author must be a nonempty string'});
 await assert.rejects(built.call('part_build',{reason:'SYNTHETIC',author:FIXTURE_OBSERVER.observer,session:'synthetic-build-3'}),{message:/The author shares id synthetic-observer with the observer stamp in evidence\/observations\.json; an author must be a separate agent/});
 await assert.rejects(built.call('part_build',{reason:'SYNTHETIC',author:'synthetic-other-reviewer',session:'synthetic-build-4'}),{message:'The author shares id synthetic-other-reviewer with a reviewer in '+L.review+'; the agent that builds a job is never its reviewer'});
 assert.equal(JSON.parse(await readFile(built.paths.build,'utf8')).builds.length,2);
});

await test('gltf-validator is an exact-pinned devDependency; part_build records its report, and the format gate validates the current GLB itself when no current report exists',async()=>{
 const repo=fileURLToPath(new URL('../../../',import.meta.url));
 const pkg=JSON.parse(await readFile(path.join(repo,'package.json'),'utf8')),lock=JSON.parse(await readFile(path.join(repo,'package-lock.json'),'utf8'));
 const pinned=pkg.devDependencies?.['gltf-validator'];
 assert.match(pinned,/^\d+\.\d+\.\d+(-[\w.]+)?$/,'gltf-validator must be pinned to an exact version');
 assert.equal(lock.packages['node_modules/gltf-validator']?.version,pinned);
 const built=await builtJob();
 const gate=async()=>(await audit(built.job,JSON.parse(await readFile(built.paths.workflow,'utf8')),resolveRoots(built.roots))).gates.find(g=>g.id==='format');
 const report=JSON.parse(await readFile(built.paths.format,'utf8'));
 assert.deepEqual([report.tool,report.validatorVersion,report.errors,report.warnings,report.modelSha256],['Khronos glTF Validator',pinned,0,0,hash(await readFile(built.paths.glb))]);
 assert.equal((await gate()).status,'pass');
 // With no report on file, the gate runs the validator on the current GLB itself.
 await unlink(built.paths.format);
 assert.deepEqual([(await gate()).status,(await gate()).issues],['pass',[]]);
 // A GLB the validator faults fails the gate, with no report on file and no MOCK report.
 await writeGlb(built.paths.glb,{asset:{version:'2.0'},nodes:[{name:'interface:fan',mesh:0}],meshes:[{}]});
 const faulted=await gate();
 assert.equal(faulted.status,'unknown');
 assert.match(faulted.issues.join('; '),/^GLB format validator has errors\/warnings or wrong tool: [1-9]\d* errors, \d+ warnings \(/);
});

await test('role_brief briefs only an observer or a reviewer of a tiered job, and part_next gives a hand-built target no step',async({job})=>{
 await assert.rejects(executeTool('role_brief',{job,role:'author'}),{message:'role must be observer or reviewer; the author works from SKILL.md and part_next'});
 await assert.rejects(executeTool('role_brief',{job,role:'observer'}),{message:'role_brief runs only for target tiered'});
 const next=await executeTool('part_next',{job});
 assert.deepEqual([next.stage,next.stageName,next.role,next.tools],[null,null,'author',[]]);
 assert.ok(Array.isArray(next.repairQueue));
});

await test('SKILL.md lists the nine steps of part_next with every tool of each',async()=>{
 const skill=await readFile(fileURLToPath(new URL('../SKILL.md',import.meta.url)),'utf8');
 assert.deepEqual(STAGES.map(s=>s.stage),[1,2,3,4,5,6,7,8,9]);
 for(const s of STAGES){
  const row=skill.split('\n').find(line=>line.startsWith('| '+s.stage+' |'));
  assert.ok(row,'SKILL.md has no row for step '+s.stage);
  assert.ok(row.toLowerCase().includes(s.name),'step '+s.stage+' is not named '+s.name+': '+row);
  for(const tool of s.tools)assert.match(row,new RegExp('\\b'+tool+'\\b'),'step '+s.stage+' does not name '+tool);
 }
});

// Last, so a stale instruction file is reported after every code test has run.
await test('Every agent tool is named in references/agent-loop.md, and no instruction file names a removed ASUS job or a removed library-component tool', async () => {
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  const read = file => readFile(path.join(repo, file), 'utf8');
  const loop = await read('skills/pc-part-reconstruction/references/agent-loop.md');
  assert.deepEqual(toolDefinitions.map(t => t.name).filter(name => !new RegExp('\\b' + name + '\\b').test(loop)), []);
  const referenceDir = 'skills/pc-part-reconstruction/references';
  const references = (await readdir(path.join(repo, referenceDir))).filter(name => name.endsWith('.md')).sort().map(name => referenceDir + '/' + name);
  const stale = [];
  for (const file of ['AGENTS.md', 'CLAUDE.md', 'PC_ASSET_WORKFLOW.md', 'skills/pc-part-reconstruction/SKILL.md', ...references]) {
    const text = await read(file);
    // The poc job, and the jobs/ job and its hand-built predecessor (e48523c), both removed with the job layout.
    for (const name of ['poc/ASUS_B650E_Max_Gaming_Wifi_W', 'asus-b650e-max-gaming-wifi-w', 'e48523c']) if (text.includes(name)) stale.push(file + ': ' + name);
    // The library-component tools, removed with library/components/ when the standards replaced them.
    for (const name of REMOVED_TOOLS) if (new RegExp('\\b' + name + '\\b').test(text)) stale.push(file + ': ' + name);
  }
  assert.deepEqual(stale, []);
});
// Last of all: every test root lives in the OS temp folder, and no tool writes scratch into the repository.
await test('No test or tool created tmp/ or demo/ under the repository root, and no file names the removed demo script', async () => {
  assert.deepEqual(await scratchDirsInRepository(), []);
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  const tracked = execFileSync('git', ['ls-files'], {cwd: repo, encoding: 'utf8'}).split('\n').filter(f => /\.(mjs|js|md|json|yaml)$/.test(f) && !f.startsWith('docs/superpowers/'));
  const naming = [];
  for (const file of tracked) if (await readFile(path.join(repo, file), 'utf8').then(text => /demo-library-job/.test(text), () => false)) naming.push(file);
  assert.deepEqual(naming.filter(f => !f.endsWith('check-agent-tools.mjs')), []);
});
console.log(passed+' agent-tool and persistence tests passed; all hardware/proof fixtures are synthetic.');

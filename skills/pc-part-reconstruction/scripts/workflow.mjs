#!/usr/bin/env node
// Agent-driven workflow coordinator. It verifies artifacts/evidence; it does not call an AI service.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {confined,hash,json,save,isMain} from './job-files.mjs';
import {findings,openFindings,findingsGate,snapshot,readLedger,updateWorkflow,isStoreReceipt} from './evidence-ledger.mjs';
import path from 'node:path';
import {validateAsset} from './asset-contract.mjs';
import {parseGlb,contactEvidence} from './model-evidence.mjs';
import {fidelityGates} from './fidelity-gates.mjs';
import {imageInfo} from './image-info.mjs';
import {resolveRoots} from './roots.mjs';
import {openStore} from './store.mjs';
import {licenseIssue,restrictiveLicense,receiptLicense,librarySourceEntries,MAX_SOURCE_BYTES,SOURCE_ID,assertNewSource,fetchFollowingHttps} from './sources.mjs';
import {tieredConfigurationIssues,tieredInit,libraryReceiptIds,tieredReviewGate,tieredAppearanceGate,blocksRelease,tieredGates,tieredUnbuilt} from './tiered-gates.mjs';
import {escapesGate,escapeState} from './escapes.mjs';
const kinds=new Set(['motherboard','memory','gpu','fan','cooler','psu','case','cable']);
function configurationIssues(state) {
 const issues=[];
 if(state?.schemaVersion!=='1.0')issues.push('workflow schemaVersion must be 1.0');
 if(!kinds.has(state?.part?.kind)||typeof state?.part?.model!=='string'||!state.part.model.trim())issues.push('Exact part kind and model required');
 if(!['dimensioned','visual_reference','tiered'].includes(state?.target))issues.push('Unsupported quality target');
 else if(state.target==='tiered')issues.push(...tieredConfigurationIssues(state));
 else if(state.build!==undefined)issues.push('build is only for target tiered; a generated job cannot change its target');
 if(!Number.isInteger(state?.maxModelRevisions)||state.maxModelRevisions<1)issues.push('Positive integer revision budget required');
 if(!Array.isArray(state?.sources)||!Array.isArray(state?.revisions))issues.push('Source receipts and revisions must be arrays');
 for(const key of ['asset','inventory','model','review','knowledge'])if(typeof state?.files?.[key]!=='string'||!state.files[key])issues.push('Missing artifact path: '+key);
 return issues;
}
function verifiedSourceIds(value, ids=new Set()) {
 if(!value||typeof value!=='object')return ids;
 if(value.status==='verified'||value.identityStatus==='verified')for(const id of value.sourceIds??[])ids.add(id);
 for(const child of Object.values(value))if(child&&typeof child==='object')verifiedSourceIds(child,ids);
 return ids;
}
export async function audit(root,state,roots=resolveRoots()){
 const config=configurationIssues(state);if(config.length)return {ready:false,status:'needs_work',gates:[{id:'configuration',status:'fail',issues:config,action:'Correct workflow.json before continuing'}],next:'Correct workflow.json before continuing',independentWork:[]};
 const tiered=state.target==='tiered';
 const gates=[],add=(id,status,issues=[],action='')=>gates.push({id,status,issues,action});
 const read=async key=>{try{const p=await confined(root,state.files[key]);const bytes=await readFile(p);return {value:JSON.parse(bytes.toString('utf8')),sha:hash(bytes)};}catch{return null;}};
 const asset=await read('asset'),inventory=await read('inventory'),model=await read('model'),review=await read('review'),knowledge=await read('knowledge');
 if(!asset&&tiered)return tieredUnbuilt(root);
 if(!asset){add('identity','unknown',['Asset contract is missing'],'Identify exact model/revision and write asset.json using the contract');return {ready:false,status:'needs_evidence',gates,next:gates[0].action,independentWork:['Gather manufacturer manual/datasheet, front/rear/side references and exact connector drawings']};}
 const a=asset.value,contract=validateAsset(a);
 if(!Array.isArray(a?.interfaces)||!Array.isArray(a?.sources))return {ready:false,status:'needs_work',gates:[{id:'semantics',status:'fail',issues:contract.errors,action:'Repair the malformed asset contract'}],next:'Repair the malformed asset contract',independentWork:[]};
 const identityIssues=[];for(const key of ['manufacturer','model','revision'])if(state.part[key]!=null&&a.identity?.[key]!==state.part[key])identityIssues.push('Requested '+key+' and asset identity disagree');
 add('identity',identityIssues.length?'fail':'pass',identityIssues,'Resolve exact manufacturer/model/variant/revision before reusing geometry');
 const receiptIds=new Set(),referenceIssues=[];
 for(const r of state.sources??[]){
  if(isStoreReceipt(r)){
   try{await openStore(roots.storeRoot).get(r.sha256);receiptIds.add(r.id);}
   catch(e){referenceIssues.push('Store object for source '+r.id+' is missing or corrupt: '+e.message);}
   continue;
  }
  try{const b=await readFile(await confined(root,r.file));if(hash(b)!==r.sha256)referenceIssues.push('Changed source bytes: '+r.id);else receiptIds.add(r.id);}catch{referenceIssues.push('Missing source bytes: '+r.id);}}
 const library=tiered?await libraryReceiptIds(roots,a):{ids:new Set(),issues:[]};referenceIssues.push(...library.issues);
 for(const id of new Set([...verifiedSourceIds(a),...verifiedSourceIds(knowledge?.value)]))if(!receiptIds.has(id)&&!library.ids.has(id))referenceIssues.push('Verified claim lacks a current local source receipt: '+id);
 if(new Set((state.sources??[]).map(s=>s.id)).size!==state.sources.length)referenceIssues.push('Duplicate source receipt IDs');
 for(const source of a.sources)if(source.file){try{await confined(root,source.file,false);const receipt=state.sources.find(r=>r.id===source.id);if(receipt&&path.normalize(source.file)!==path.normalize(receipt.file))referenceIssues.push('Source path differs from receipt: '+source.id);}catch(e){referenceIssues.push('Invalid source path '+source.id+': '+e.message);}}
 const seenImageHashes=new Map();for(const s of state.sources??[]){if(s.kind==='manufacturer_photo'&&s.view){if(seenImageHashes.has(s.sha256)&&seenImageHashes.get(s.sha256)!==s.view)referenceIssues.push('Same image bytes cannot establish distinct views: '+s.id);seenImageHashes.set(s.sha256,s.view);}}
 const exactDocs=a.sources.filter(s=>['manufacturer_manual','manufacturer_drawing','manufacturer_cad'].includes(s.kind)&&s.scope!=='generic_candidate'&&receiptIds.has(s.id));
 const views=new Set((state.sources??[]).filter(s=>s.kind==='manufacturer_photo'&&receiptIds.has(s.id)).map(s=>s.view).filter(Boolean));
 if(!exactDocs.length)referenceIssues.push('No locally hashed exact-part manufacturer document');
 if(!a.sources.some(s=>s.kind==='manufacturer_cad'&&s.scope!=='generic_candidate'&&receiptIds.has(s.id))){if(!views.has('front'))referenceIssues.push('Missing front view');if(state.part.kind==='motherboard'&&!views.has('rear_io'))referenceIssues.push('Missing rear I/O view');if(!views.has('side'))referenceIssues.push('Missing depth/side reference');}
 add('references',referenceIssues.length?'unknown':'pass',referenceIssues,'Fetch exact-part manual/datasheet/CAD and missing views; record revision and source locators');
 const inventoryIds=new Set((inventory?.value.interfaces??[]).map(i=>i.id)),assetIds=new Set(a.interfaces.map(i=>i.id)),invIssues=[];
 if(inventory?.value.complete!==true)invIssues.push('Connector inventory not reviewed as complete');
 for(const id of inventoryIds)if(!assetIds.has(id))invIssues.push('Missing contract interface: '+id);
 for(const id of assetIds)if(!inventoryIds.has(id))invIssues.push('Missing inventory record: '+id);
 for(const i of inventory?.value.interfaces??[])if(!i.sourceIds?.length||i.sourceIds.some(id=>!a.sources.some(s=>s.id===id)||!receiptIds.has(id)))invIssues.push('Unsourced/unknown inventory reference: '+i.id);
 if(inventoryIds.size!==(inventory?.value.interfaces??[]).length)invIssues.push('Duplicate inventory interface IDs');
 add('inventory',invIssues.length?'fail':'pass',invIssues,'Reconcile every header, receptacle, cable end, card edge and mount against manual/images; distinguish housing/contact gender');
 add('semantics',contract.valid?'pass':'fail',contract.errors,'Correct per-interface contact gender, positions/populated count, rows/columns, missing/keyed positions, pin-1 view, pin functions and electrical ratings');
 let gltf=null,glbHash=null;const modelIssues=[];
 try{if(!model?.value.glb)throw Error('Model descriptor/GLB missing');const b=await readFile(await confined(root,model.value.glb));glbHash=hash(b);gltf=parseGlb(b);
 if(!(state.revisions??[]).some(r=>r.modelSha256===glbHash))modelIssues.push('Current GLB is not a recorded model revision; call model_revision with the specific repair');
 const names=new Set((gltf.nodes??[]).map(n=>n.name));
 for(const i of a.interfaces)if(!names.has(i.nodeName))modelIssues.push('Missing annotated mating node: '+i.id);
 if(model.value.units!=='metres')modelIssues.push('GLB metre scale has not been recorded/checked');
 for(const i of a.interfaces){
  for(const issue of contactEvidence(gltf,i).issues)modelIssues.push(issue+': '+i.id);
 }
 }catch(e){modelIssues.push(e.message);}
 let formatIssues=[];try{const f=await json(await confined(root,model.value.formatReport));if(f.modelSha256!==glbHash)formatIssues.push('GLB validator report is stale');if(f.tool!=='Khronos glTF Validator'||f.errors!==0||f.warnings!==0)formatIssues.push('GLB format validator has errors/warnings or wrong tool');}catch{formatIssues.push('Matching Khronos glTF validation report required');}
 add('format',formatIssues.length?'unknown':'pass',formatIssues,'Run scripts/validate-glb.mjs against the current GLB; attach the report to model.json');
 add('model',modelIssues.length?'fail':'pass',modelIssues,'Generate/revise only failing interfaces; tag actual contact meshes with interfaceId, featureType=contact and contactPosition; preserve mating nodes');
 gates.at(-1).scope='annotation_coverage_only';
 const dimensionIssues=[];
 for(const i of a.interfaces){if(i.matingRole==='unknown')dimensionIssues.push('Unknown mating role: '+i.id);if(i.geometry?.status!=='verified'||!i.geometry.complete)dimensionIssues.push('Unverified critical geometry: '+i.id);if(i.frame?.status!=='verified')dimensionIssues.push('Unverified mating datum: '+i.id);if(i.matingRole!=='mount'&&(i.contacts?.positions?.status!=='verified'||i.contacts?.populated?.status!=='verified'))dimensionIssues.push('Unverified contact count: '+i.id);if(i.matingRole!=='mount'&&i.contacts?.layout?.status!=='verified')dimensionIssues.push('Unverified contact layout: '+i.id);if(i.matingRole!=='mount'&&i.polarization?.status!=='verified')dimensionIssues.push('Unverified keying: '+i.id);if(i.matingRole!=='mount'&&i.contacts?.pinout?.status!=='verified')dimensionIssues.push('Unverified pinout functions: '+i.id);if(i.matingRole!=='mount'&&i.contacts?.gender?.value==='unknown')dimensionIssues.push('Unknown contact gender: '+i.id);if(i.matingRole!=='mount'&&i.contacts?.pin1?.status!=='verified')dimensionIssues.push('Pin-1 orientation not mapped into model: '+i.id);}
 const targetVisual=state.target!=='dimensioned';
 if(!tiered)add('measurements',targetVisual?'pass':dimensionIssues.length?'unknown':'pass',dimensionIssues,'Acquire exact-part connector CAD/drawings or calibrated measurements with tolerances; do not substitute a generic supplier part');
 const q=review?.value,reviewIssues=[];
 if(tiered)gates.push(await tieredReviewGate({root,asset:a,assetSha:asset.sha,review:q,receiptIds,glbHash,inventorySha:inventory?.sha,knowledgeSha:knowledge?.sha}));else{
 if(q?.knowledgeSha256!==knowledge?.sha||q?.inventorySha256!==inventory?.sha)reviewIssues.push('Inventory/knowledge review missing or stale');
 if(!q||q.modelSha256!==glbHash||q.assetSha256!==asset.sha)reviewIssues.push('Review missing or stale after model/contract changes');
 const checkIds=new Set((q?.sockets??[]).map(s=>s.interfaceId));
 for(const i of a.interfaces){if(!checkIds.has(i.id))reviewIssues.push('No socket review: '+i.id);else{const s=q.sockets.find(s=>s.interfaceId===i.id);for(const feature of ['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation']){const f=s.features?.[feature];const required=['type','position','orientation'].includes(feature)||(i.matingRole!=='mount'&&['contactGender','pinCount','pinLayout','keying'].includes(feature));if(f?.status!=='pass'&&!(f?.status==='not_applicable'&&!required&&f.reason))reviewIssues.push(i.id+': '+feature+' not passed');}if(!s.renderFiles?.length||!s.referenceSourceIds?.length)reviewIssues.push('Missing visual evidence: '+i.id);}}
 for(const s of q?.sockets??[]){for(const id of s.referenceSourceIds??[])if(!receiptIds.has(id)||!a.sources.some(x=>x.id===id))reviewIssues.push('Unknown/changed socket review source: '+id);for(const f of s.renderFiles??[])try{const bytes=await readFile(await confined(root,f));if(q.renderSha256?.[f]!==hash(bytes))reviewIssues.push('Review render hash missing or stale: '+f);if(!imageInfo(bytes))reviewIssues.push('Review render is not a PNG or JPEG image: '+f);}catch{reviewIssues.push('Missing review render: '+f);}}
 if(!targetVisual){const observed=new Map((q?.dimensions??[]).map(d=>[d.interfaceId+'/'+d.name,d]));
 for(const i of a.interfaces)for(const d of i.geometry?.criticalDimensions??[]){const measured=observed.get(i.id+'/'+d.name);if(d.status!=='verified'||!measured||!Number.isFinite(measured.modelValueMm)||!Number.isFinite(d.toleranceMm)||Math.abs(measured.modelValueMm-d.value)>d.toleranceMm||!measured.method||!measured.sourceIds?.length||measured.sourceIds.some(id=>!receiptIds.has(id)||!a.sources.some(s=>s.id===id))||!measured.sourceIds.some(id=>d.sourceIds?.includes(id)))reviewIssues.push('Dimensional check absent/out of tolerance: '+i.id+'/'+d.name);}}
 add('review',reviewIssues.length?'fail':'pass',reviewIssues,'Render mating face and oblique/geometry-only views; compare to cited sources, count actual pins and check keyed/polarized shapes and dimensions; record hashes and specific defects');
 }
 const facts=knowledge?.value.facts??[],knowledgeIssues=[];
 if(!facts.length)knowledgeIssues.push('Knowledge base is empty');
 for(const f of facts){if(!f.id||!f.subject||!f.predicate||!('value' in f)||!f.sourceIds?.length||f.sourceIds.some(id=>!a.sources.some(s=>s.id===id)))knowledgeIssues.push('Unsourced/malformed fact: '+(f.id??'?'));if(f.predicate==='fits'&&f.status==='verified'&&!f.assessmentId)knowledgeIssues.push('Positive fit fact lacks pair assessment: '+f.id);}
 if(knowledge?.value.assetId!==a.assetId)knowledgeIssues.push('Knowledge base belongs to a different asset');
 add('knowledge',knowledgeIssues.length?'fail':'pass',knowledgeIssues,'Extract source-backed facts such as DDR generation, lane sharing and limits; preserve conditions and unknowns; do not turn labels into fit guarantees');
 const fidelity=await fidelityGates(root,a,model?.value,review?.value,gltf,receiptIds,glbHash,state.part.kind);
 gates.push(...(tiered?fidelity.filter(g=>g.id==='appearance').map(g=>tieredAppearanceGate(g,q)):fidelity));
 const memory=await openFindings(root,state,roots);gates.push(findingsGate(memory,tiered?blocksRelease:null));
 // An escape stays open until escape_close records its prevention, even after its linked findings are resolved.
 gates.push(await escapesGate(root));
 const tiering=tiered?await tieredGates({root,state,roots,asset:a,review:q,gltf,glbHash,assetSha:asset.sha,inventorySha:inventory?.sha,knowledgeSha:knowledge?.sha,gates,open:memory.open}):null;if(tiering)gates.push(...tiering.gates);
 // A stale tiered review needs a re-review, not another model, so it does not exhaust the revision loop.
 const attempts=(state.revisions??[]).length,ready=gates.every(g=>g.status==='pass'),missingPrecision=!targetVisual&&dimensionIssues.length>0,modelGates=tiered?['model','appearance','socket_geometry','measured']:['model','review','appearance','socket_geometry','measured'],loopExhausted=attempts>=state.maxModelRevisions&&gates.some(g=>modelGates.includes(g.id)&&g.status!=='pass'),integrityGate=gates.find(g=>g.integrityError);
 const nextGate=gates.find(g=>g.status!=='pass');
 return {ready,status:ready?'ready':integrityGate?'needs_review':loopExhausted?'needs_review':missingPrecision?'needs_evidence':'needs_work',target:state.target,gates,modelSha256:glbHash,assetSha256:asset.sha,modelRevisions:attempts,maxModelRevisions:state.maxModelRevisions,...(tiering?{tiers:tiering.tiers}:{}),next:integrityGate?integrityGate.action:loopExhausted?'Revision budget reached: request review or new evidence; do not keep regenerating':nextGate?.action??'Package verified artifacts',independentWork:missingPrecision?['Build or improve provisional visual geometry with estimated labels','Extract supported knowledge facts','Resolve connector genders, counts and pinout tables without inventing dimensions']:[]};
}
// The ledger entries after a release that block it (spec §8: an open escape blocks release): each escape recorded
// after the release head that is still open, and each observation defect recorded after it that still blocks, as
// the findings gate counts it. When the head is not in the ledger, every entry counts as later.
async function laterBlockers(root,state,roots,entries,head){
 const released=entries.find(e=>e.entryHash===head)?.sequence??0,later=entries.filter(e=>e.sequence>released),problems=[];
 const open=new Set(escapeState(entries).open.map(e=>e.id));
 for(const e of later)if(e.type==='escape'&&e.payload?.action==='record'&&open.has(e.payload.id))problems.push('Escape '+e.payload.id+' was recorded after the release and is open; an open escape blocks release');
 const observed=new Set(later.filter(e=>e.type==='observation').map(e=>e.payload?.id));
 if(!observed.size)return problems;
 let memory;
 try{memory=await findings(root,state,roots);}catch(e){return [...problems,'The findings recorded after the release cannot be read: '+e.message];}
 const blocks=state.target==='tiered'?blocksRelease:()=>true;
 for(const i of memory.items)if(observed.has(i.id)&&i.verdict==='defect'&&i.blocking&&blocks(i))problems.push('Finding '+i.id+' was recorded after the release and is an open blocking defect');
 return problems;
}
// Re-hash the current inputs against release.json. A release describes only the bytes it recorded, and stops being
// current once an open escape or an open blocking defect is recorded after it.
export async function releaseStatus(root,state,roots=resolveRoots()){
 let receipt;
 try{receipt=await json(await confined(root,'release.json'));}
 catch(e){if(e.code==='ENOENT')return {present:false};return {present:true,current:false,changedFiles:[],problems:['release.json is unreadable: '+e.message]};}
 const binding=await snapshot(root,state),problems=[];
 const names=new Set([...Object.keys(receipt.inputs??{}),...Object.keys(binding.files)]);
 const changedFiles=[...names].filter(f=>receipt.inputs?.[f]!==binding.files[f]).sort();
 if(binding.sha256!==receipt.inputSha256)problems.push('Inputs changed since release');
 let entries=[];
 try{entries=await readLedger(root);}catch(e){problems.push(e.message);}
 if(receipt.evidenceLedgerHead&&!entries.some(e=>e.entryHash===receipt.evidenceLedgerHead))problems.push('Evidence ledger no longer contains the release head');
 problems.push(...await laterBlockers(root,state,roots,entries,receipt.evidenceLedgerHead));
 for(const r of state.sources??[]){if(isStoreReceipt(r)){try{await openStore(roots.storeRoot).get(r.sha256);}catch(e){problems.push('Source '+r.id+' store object '+r.sha256+' is missing or corrupt: '+e.message);}}}
 return {present:true,current:problems.length===0,releasedAt:receipt.releasedAt,qualityTarget:receipt.qualityTarget,changedFiles,problems};
}
// A model revision must fit the budget and change the GLB.
function assertNewRevision(state,modelSha256){
 if(state.revisions.length>=state.maxModelRevisions)throw Error('Revision budget exhausted; acquire evidence or request review');
 if(!modelSha256)throw Error('No model to record');
 if(state.revisions.some(r=>r.modelSha256===modelSha256))throw Error('Same model hash is not a new revision');
}
// fetchImpl replaces the global fetch of the fetch command for tests; the CLI always uses the network.
export async function runWorkflow(command,jobArg,opts={},roots=resolveRoots(),{fetchImpl=fetch}={}){
 if(!command||!jobArg)throw Error('Command and job path required');
 const root=path.resolve(jobArg),statePath=path.join(root,'workflow.json');
 if(command==='init'){
  if(!kinds.has(opts.kind))throw Error('Choose --kind motherboard|memory|gpu|fan|cooler|psu|case|cable');
  if(!opts.name)throw Error('--name exact model required');
  await mkdir(root,{recursive:true});try{await stat(statePath);throw Error('Job exists; preserve its state');}catch(e){if(e.code!=='ENOENT')throw e;}
  const state={schemaVersion:'1.0',part:{kind:opts.kind,manufacturer:opts.manufacturer??null,model:opts.name,revision:opts.revision??null},target:opts.target??'dimensioned',maxModelRevisions:3,files:{asset:opts.asset??'asset.json',inventory:opts.inventory??'inventory.json',model:opts.model??'model.json',review:opts.review??'review.json',knowledge:opts.knowledge??'knowledge.json'},sources:[],revisions:[]};
  if(!['dimensioned','visual_reference','tiered'].includes(state.target))throw Error('Target must be dimensioned, visual_reference or tiered; no automatic downgrade');
  if(state.target==='tiered')await tieredInit(state,opts,roots);else if(opts.generator)throw Error('--generator is only for target tiered');
  await save(await confined(root,'workflow.json',false),state);return {created:statePath,jobDirectory:root,files:state.files,next:'Collect exact-part documents/images/measurements; create asset contract and interface inventory'};
 }
 if(command==='batch'){const jobs=await json(path.resolve(jobArg));const results=[];for(const j of jobs){try{const r=path.resolve(path.dirname(path.resolve(jobArg)),j),s=await json(path.join(r,'workflow.json')),a=await audit(r,s,roots);results.push({job:j,status:a.status,ready:a.ready,next:a.next});}catch(e){results.push({job:j,status:'invalid',error:e.message});}}return results;}
 const state=await json(await confined(root,'workflow.json'));
 if(command==='record-revision'&&state.build)throw Error('This job is generated; part_build records its model revisions');
 if(command==='fetch'||command==='attach-source'){
  if(!opts.id||!SOURCE_ID.test(opts.id)||!opts.kind||!opts.locator)throw Error('--id, --kind and --locator required');
  assertNewSource(state,opts.id);
  const licenseProblem=licenseIssue(opts.license);
  if(licenseProblem)throw Error(licenseProblem);
  let file,bytes,url=opts.url??null;
  if(command==='fetch'){const u=new URL(url);if(u.protocol!=='https:')throw Error('Fetch requires HTTPS');const response=await fetchFollowingHttps(u,url,fetchImpl);if(!response.ok)throw Error('Download HTTP '+response.status);const chunks=[];let total=0;for await(const chunk of response.body){total+=chunk.length;if(total>MAX_SOURCE_BYTES)throw Error('Source exceeds 100 MiB limit');chunks.push(chunk);}bytes=Buffer.concat(chunks);if(!bytes.length)throw Error('Empty source');await mkdir(path.join(root,'references'),{recursive:true});let ext=path.extname(u.pathname);if(!/^\.[a-z0-9]{1,7}$/i.test(ext))ext=bytes.subarray(0,4).toString()==='%PDF'?'.pdf':bytes.subarray(0,4).toString('hex')==='89504e47'?'.png':'.bin';if(ext.toLowerCase()==='.pdf'&&bytes.subarray(0,4).toString()!=='%PDF')throw Error('PDF URL returned non-PDF bytes');if(opts.kind==='manufacturer_photo'&&!(bytes.subarray(0,4).toString('hex')==='89504e47'||bytes.subarray(0,2).toString('hex')==='ffd8'||bytes.subarray(8,12).toString()==='WEBP'))throw Error('Photo source did not return PNG/JPEG/WebP bytes');file='references/'+opts.id+ext;}
  else{file=opts.file;bytes=await readFile(await confined(root,file));}
  const receipt={id:opts.id,kind:opts.kind,file,url,locator:opts.locator,view:opts.view??null,sha256:hash(bytes),bytes:bytes.length,retrievedAt:new Date().toISOString(),...(opts.license?{license:opts.license}:{})};
  // The download or read ran unlocked; re-check the ID against the on-disk state before saving the receipt.
  await updateWorkflow(root,async current=>{
   assertNewSource(current,opts.id);
   if(command==='fetch')await writeFile(await confined(root,file,false),bytes,{flag:'wx'});
   current.sources.push(receipt);
  });
  return receipt;
 }
 let beforeRelease=null;if(command==='release'){try{beforeRelease={binding:await snapshot(root,state),head:(await readLedger(root)).at(-1)?.entryHash??null};}catch(e){return {released:false,status:'needs_review',next:e.message};}}
 const report=await audit(root,state,roots);
 if(command==='check'||command==='next'){await save(await confined(root,'workflow-report.json',false),report);return command==='next'?{status:report.status,next:report.next,independentWork:report.independentWork,gates:report.gates.map(g=>({id:g.id,status:g.status,issueCount:g.issues.length,examples:g.issues.slice(0,3)}))}:report;}
 if(command==='record-revision'){
  assertNewRevision(state,report.modelSha256);
  const revision={modelSha256:report.modelSha256,assetSha256:report.assetSha256,reason:opts.reason??'Model generation/revision',recordedAt:new Date().toISOString()};
  // The audit ran unlocked on an earlier read; re-check the budget and hash against the on-disk state.
  const count=await updateWorkflow(root,current=>{
   assertNewRevision(current,revision.modelSha256);
   current.revisions.push(revision);
   return current.revisions.length;
  });
  return {recorded:true,revision:count,modelSha256:report.modelSha256};
 }
 if(command==='release'){if(!report.ready)return {released:false,status:report.status,next:report.next};const binding=await snapshot(root,state),ledgerHead=(await readLedger(root)).at(-1)?.entryHash??null;if(binding.sha256!==beforeRelease.binding.sha256||ledgerHead!==beforeRelease.head)return {released:false,status:'needs_review',next:'Job inputs changed during release verification; retry against stable artifacts'};const releasedAsset=await json(await confined(root,state.files.asset)),libraryEntries=await librarySourceEntries(roots.libraryRoot),license=restrictiveLicense([...state.sources.map(s=>({license:receiptLicense(s,libraryEntries)})),...(releasedAsset.sources??[]).filter(s=>String(s.id).startsWith('lib:'))]);const receipt={releasedAt:new Date().toISOString(),qualityTarget:state.target,license,inputSha256:binding.sha256,inputs:binding.files,evidenceLedgerHead:ledgerHead,modelSha256:report.modelSha256,assetSha256:report.assetSha256,files:state.files,...(report.tiers?{tiers:report.tiers.tiers,tierGap:report.tiers.tierGap,requiredTiers:report.tiers.requiredTiers}:{}),note:state.target==='dimensioned'?'Declared evidence and review gates passed; no universal fit claim':state.target==='tiered'?'Achieved tiers per interface; generic component geometry is nominal, not exact-part; no fit claim below T3':'Visual reference only; estimated geometry is not assembly-ready'};await save(await confined(root,'release.json',false),receipt);return {released:true,...receipt};}
 throw Error('Unknown command');
}
if(isMain(import.meta.url)){
 const argv=process.argv.slice(2),command=argv.shift(),job=argv.shift(),opts={};
 if(!command||!job)console.log('Commands: init, fetch, attach-source, check, next, record-revision, release, batch. See references/workflow.md.');
 else {try{for(let n=0;n<argv.length;n+=2){if(!argv[n].startsWith('--')||argv[n+1]===undefined)throw Error('Options require --key value');opts[argv[n].slice(2)]=argv[n+1];}const result=await runWorkflow(command,job,opts);console.log(JSON.stringify(result,null,2));if(result?.released===false)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}}
}

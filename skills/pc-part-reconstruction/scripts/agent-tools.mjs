#!/usr/bin/env node
// Domain tools for Claude Code / Codex. The coding agent owns the reasoning loop.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {audit,runWorkflow,releaseStatus} from './workflow.mjs';
import {confined,json,save,isMain} from './job-files.mjs';
import {findings,recordObservation,resolveObservation,recordVerification,recordAcceptance,snapshot,extendBudget,OBSERVATION_FEATURES} from './evidence-ledger.mjs';
import {escapeRecord,escapeClose,escapeCounts,ESCAPE_STEPS} from './escapes.mjs';
import {assessMating,validateAsset} from './asset-contract.mjs';
import {parseGlb,contactEvidence} from './model-evidence.mjs';
import {renderStandard,recordStandardVerdict,releaseStandard,deprecateStandard} from './standards.mjs';
import {resolveRoots} from './roots.mjs';
import {partBuild,partRender} from './build-job.mjs';
import {partRegenerate} from './regenerate.mjs';
import {importJobSource,importLibrarySource} from './sources.mjs';
import {recordPartVerdict} from './job-review.mjs';
import {photoCrop} from './photo.mjs';
import {photoObserve} from './observations.mjs';
import {photoRegister} from './registration.mjs';
import {photoMeasure,placementMeasure} from './placements.mjs';
import {checkPointLimit,procedureStep,requestStep} from './procedure.mjs';
import {roleBrief} from './role-brief.mjs';
import {LAYOUT} from './paths.mjs';
const str=description=>({type:'string',description,minLength:1});
const strings=description=>({type:'array',description,items:{type:'string'}});
const job=str('Directory containing '+LAYOUT.workflow+'; one exact SKU/revision per job');
const standard=str('Library standard reference id@version, such as sata-7pin@1');
const license=str('restricted|redistributable; a source without a license counts as restricted');
const localPath=str('Local file to import: absolute, or relative to the current directory');
const integers=(description,minItems,maxItems)=>({type:'array',description,items:{type:'integer'},minItems,maxItems});
const numbers=(description,minItems,maxItems)=>({type:'array',description,items:{type:'number'},minItems,maxItems});
const objects=description=>({type:'array',description,items:{type:'object'}});
const object=description=>({type:'object',description});
const definitions=[
 ['part_init','Initialize a part job; refuses overwriting existing state',{job,kind:str('motherboard|memory|gpu|fan|cooler|psu|case|cable'),manufacturer:str('Manufacturer'),name:str('Exact model including variant'),revision:str('Exact revision if known'),target:str('dimensioned, visual_reference or tiered; default dimensioned'),generator:str('For target tiered: generator directory under skills/pc-part-reconstruction/generators/, such as motherboard')},['job','kind','manufacturer','name']],
 ['source_fetch','Download an HTTPS source into '+LAYOUT.resources+'/<id>.<ext>, the extension from the URL\'s file name, else the content type, else the bytes, else .bin, and record a content-hashed receipt in '+LAYOUT.workflow,{job,id:str('Stable source ID'),kind:str('manufacturer_manual|manufacturer_drawing|manufacturer_cad|manufacturer_photo|physical_measurement'),url:str('HTTPS URL'),locator:str('Page, figure or drawing revision'),title:str('Document title'),view:str('For photos: front|rear_io|side'),license},['job','id','kind','url','locator']],
 ['source_attach','Copy a file already inside this job, such as a page rendered into '+LAYOUT.work+'/, into '+LAYOUT.resources+'/<id>.<ext>, the extension from its name, else the bytes, else .bin, and record a content-hashed receipt; a file that is already '+LAYOUT.resources+'/<id>.<ext> is hashed in place',{job,id:str('Source ID'),kind:str('Source category'),file:str('Job-relative existing file'),locator:str('Page, figure or drawing revision'),title:str('Document title'),url:str('Original source URL if available'),view:str('Photo view'),license},['job','id','kind','file','locator']],
 ['source_import','Copy a local file into '+LAYOUT.resources+'/<id>.<ext>, the extension from its name, else the bytes, else .bin, and record a content-hashed receipt; with sha256, changed bytes are refused',{job,id:str('Stable source ID'),kind:str('Source category'),path:localPath,locator:str('Page, figure or drawing revision'),title:str('Document title'),sha256:str('Expected sha256 of the file'),url:str('Original source URL if known'),view:str('For photos: front|rear_io|side'),license,origin:str('Where the bytes came from, such as a git commit and path')},['job','id','kind','path','locator']],
 ['part_next','Resume from files and investigation memory: the procedure step (stage 1-9), the role that acts next (author, observer or reviewer), the reason and the tools to run, derived from the job\'s files and gates, with the bounded repair/evidence queue as the detail; a directory with no workflow.json is at stage 1',{job,limit:{type:'integer',minimum:1,maximum:50}},['job']],
 ['role_brief','The brief for a separate observer or reviewer agent, generated from the job\'s state into agents/<role>.md: for the observer, the photos, the check points and every landmark subject, with no position, model, placement or render; for the reviewer, the pending standard and job verdicts, their rubric items, the renders and overlays, the parts judged alone and the escapes to close',{job,role:str('observer|reviewer')},['job','role']],
 ['interface_inspect','Inspect one socket, its evidence obligations, actual tagged contact nodes and saved findings',{job,interfaceId:str('Stable interface ID')},['job','interfaceId']],
 ['knowledge_query','Query source-backed facts; returns conditions and uncertainty, never infers fit from names',{job,query:str('Case-insensitive text to search'),limit:{type:'integer',minimum:1,maximum:50}},['job','query']],
 ['mating_assess','Run the deterministic mechanical/electrical/firmware/clearance pair assessor',{job,interfaceId:str('First interface ID'),otherJob:str('Second job directory'),otherInterfaceId:str('Second interface ID')},['job','interfaceId','otherJob','otherInterfaceId']],
 ['observation_record','Save a defect, unknown or supported observation; a note never grants release',{job,interfaceId:str('Interface ID'),feature:str('type|contactGender|pinCount|pinLayout|keying|opening|position|orientation|pinout|dimensions|electrical|clearance|retention'),verdict:str('defect|unknown|supported'),note:str('Concrete defect, evidence observation or missing input'),sourceIds:strings('Source receipt IDs'),artifactFiles:strings('Job-relative render/model/measurement evidence files')},['job','interfaceId','feature','verdict','note']],
 ['observation_resolve','Close a saved defect/unknown with cited current evidence; input changes reopen it',{job,findingId:str('finding-N'),note:str('Correction and how evidence addresses the finding'),sourceIds:strings('Source receipt IDs'),artifactFiles:strings('Job-relative supporting artifacts')},['job','findingId','note','sourceIds','artifactFiles']],
 ['escape_record','Record an escape, a defect found after the workflow passed it, by the user, an agent or a gate: an escape entry in the evidence ledger with its root cause, and a linked observation defect on each interface it covers, which blocks release and caps the tier like any finding; record the user\'s observations with foundBy type human',{job,interfaceId:str('The interface with the defect'),componentRef:str('Instead of interfaceId: the job model whose interfaces in this job all have the defect'),feature:str(OBSERVATION_FEATURES.join('|')),foundBy:object('{type: human|agent|gate, id}: who found the defect'),description:str('The defect as it was found'),rootCause:object('{step, explanation}: step '+ESCAPE_STEPS.join('|')+', the workflow step that let the defect through, and how'),sourceIds:strings('Source receipt IDs that show the defect'),artifactFiles:strings('Job-relative files that show the defect')},['job','feature','foundBy','description','rootCause']],
 ['escape_close','Close an escape with its prevention, a gate the audit runs, a test in a check-*.mjs file or a review rubric item that would have caught the defect, and a note demonstrating it; called by a separate reviewer agent, never the one who found it. An open escape fails the escapes gate; fixing the model is separate: resolve the linked findings with observation_resolve',{job,escapeId:str('escape-N'),prevention:object('{kind: gate|test|rubric, ref}: a gate ID, a test name or a rubric item ID'),demonstration:object('{note, artifactFiles}: how the prevention catches the original defect, and the job-relative files that show it'),reviewer:str('Reviewer agent ID'),session:str('Review session ID')},['job','escapeId','prevention','demonstration','reviewer','session']],
 ['part_verify','Run coded gates and append a hash-bound verification record to the evidence ledger',{job},['job']],
 ['model_revision','Record a distinct GLB revision, enforcing the model repair budget',{job,reason:str('Specific defects changed; no model change means no new revision')},['job','reason']],
 ['part_build','Generate a build job from '+LAYOUT.part+' and its job models in '+LAYOUT.components+'/, each implementing a library standard and checked against it by the conformance gate; writes the outputs into '+LAYOUT.output+'/, records a model revision when the GLB changes, within the budget, validates the GLB with the Khronos glTF Validator into '+LAYOUT.format+', and records the build with its author stamp in '+LAYOUT.build+'; no reviewer or observer may share the author\'s id or session',{job,reason:str('What changed in '+LAYOUT.part+', the job models or the library, and why'),author:str('Author agent ID: the agent that wrote '+LAYOUT.part+' and the job models'),session:str('Build session ID')},['job','reason','author','session']],
 ['part_render','Render mating_face, oblique and geometry_only close-ups of interfaces in the current '+LAYOUT.glb+' into '+LAYOUT.closeups+'/, and whole-part beauty and geometry_only views into '+LAYOUT.views+'/; mode overlay instead draws each instance\'s outline, contacts and landmarks on every registered photo into '+LAYOUT.overlays+'/, for reviewers and never for observers; lists every capture in '+LAYOUT.renders,{job,interfaces:strings('Interface IDs; default every interface, or none when views are given'),views:strings('Whole-part views: front|side|rear_io (motherboard) or front|side'),mode:str('overlay, or leave out for close-ups and views')},['job']],
 ['part_regenerate','Rebuild a generated job\'s git-ignored '+LAYOUT.output+'/ and '+LAYOUT.work+'/ from the committed files, as after a fresh clone: the outputs of the last build in '+LAYOUT.build+', every crop in '+LAYOUT.cropIndex+' and every render in '+LAYOUT.renders+'. Reports each regenerated file\'s sha256 against its record and the records that cite it (observations, review, format report, release); writes a file only when it matches, writes nothing to '+LAYOUT.evidence+'/ and records no revision; current is false, exit 2, on any mismatch',{job},['job']],
 ['part_review','Record one stamped agent verdict in a tiered job\'s '+LAYOUT.review+': an instance feature for one or more interfaces, the housing of one job model, a whole-part appearance feature, or an appearance detail; instance and model verdicts answer the review rubric items of their feature, an interface with landmarks or a stated keying is judged in a verdict of its own, and a housing verdict lists every housing feature seen and the node that draws it; called by a separate reviewer agent, never the author of part.json',{job,target:str('instance|model|appearance|detail'),feature:str('instance: type|position|orientation; model: housing; appearance: silhouette|componentPlacement|surfaceDetail|materials|referenceLikeness; detail: markings|surfacePattern|smallComponents|materialFinish'),status:str('pass|fail'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),referenceSourceIds:strings('Source receipt IDs the renders were compared with; appearance needs one photo receipt per whole-part view'),interfaceIds:strings('instance: the interfaces judged'),component:str('model: the job model judged, a directory under '+LAYOUT.components+'/'),features:objects('model: [{name, seenIn: [job source receipt IDs], modelledAs: model node name or null}], one for every housing feature seen in the photos; a pass needs every one modelled'),renderFiles:strings('instance, one interface, or model, placed once: the close-ups cited; default the three part_render close-ups of each interface'),implementedBy:str('detail: the model.glb node or material that carries the detail'),rubric:object('instance and model: {<itemId>: <answer>}, an answer in words to every review-rubric.json item of this feature that applies; print them with node skills/pc-part-reconstruction/scripts/rubric.mjs <target> <feature>')},['job','target','feature','status','reason','reviewer','session','referenceSourceIds']],
 ['acceptance_record','Record a job-specific acceptance script\'s JSON report (status pass|fail, summary) with the script and cited sources by hash, as a verification entry in the evidence ledger',{job,id:str('Acceptance ID, such as regression-check'),scriptFile:str('Job-relative script that produced the report'),reportFile:str('Job-relative JSON report'),sourceIds:strings('Source receipt IDs the script compared against')},['job','id','scriptFile','reportFile','sourceIds']],
 ['budget_extend','Record a reasoned revision-budget extension in the evidence ledger; editing maxModelRevisions directly fails integrity',{job,additional:{type:'integer',minimum:1,maximum:10},reason:str('Why more model revisions are justified, such as a reviewer decision or new evidence')},['job','additional','reason']],
 ['part_release','Fresh verification and saved-finding gates; no caller-supplied pass flag',{job},['job']],
 ['release_verify','Re-hash current inputs against '+LAYOUT.release+' and report whether the release still describes these files',{job},['job']],
 ['handoff_export','Return a portable evidence index and investigation state; hashes are not proof of truth',{job},['job']],
 ['standard_render','Render mating_face, oblique and geometry_only PNGs of the interface (contacts, mating face, envelope and landmarks) for every parameter combination of an unreleased library standard version, into its renders/',{standard},['standard']],
 ['standard_review','Record one stamped agent verdict for one judgment of an unreleased library standard version: dimension:<name>, read from the dimension\'s cited source, or contactLayout or polarization, on its current renders; every verdict answers the review rubric items of its judgment; called by a separate reviewer agent, never the standard\'s author',{standard,judgment:str('dimension:<name>|contactLayout|polarization'),status:str('pass|fail|not_applicable'),reason:str('What the reviewer compared and what it saw'),reviewer:str('Reviewer agent ID'),session:str('Review session ID'),renderFiles:strings('contactLayout and polarization: the renders the verdict was made from; default every current render'),sourceIds:strings('lib: source IDs compared; a dimension verdict cites the dimension\'s source'),rubric:object('{<itemId>: <answer>}, an answer in words to every review-rubric.json item of this judgment; print them with node skills/pc-part-reconstruction/scripts/rubric.mjs standard <dimension|contactLayout|polarization>')},['standard','judgment','status','reason','reviewer','session']],
 ['standard_release','Run the standard gates (schema, selfTest, renders, review, sources); only when all pass, write evidence/release.json, which pins every file of the version, the review, the shapes/ files, three.js and the library sources',{standard},['standard']],
 ['standard_deprecate','Mark a released standard version deprecated; every job model implementing it then fails its standards gate',{standard,reason:str('Why this version must no longer be used')},['standard','reason']],
 ['photo_crop','Write a gridded crop of a PNG photo receipt to '+LAYOUT.crops+'/: enlarged to at least 480 px, with grid lines every 5, 10, 20 or 50 full-image px and their coordinates along the top and left edges; needs only a pixel box',{job,sourceId:str('PNG manufacturer_photo receipt ID'),boxPx:integers('[x0, y0, x1, y1] in full-image pixels',4,4),scale:{type:'integer',description:'Enlargement factor; default the least that gives 480 px',minimum:1,maximum:64}},['job','sourceId','boxPx']],
 ['photo_observe','Record one blind observation of a PNG photo receipt in '+LAYOUT.observations+': the full-image pixel of a subject read off a photo_crop crop, or hidden with a reason; called by an observer agent given crops only, never part.json, renders or overlays',{job,sourceId:str('PNG manufacturer_photo receipt ID'),subject:str('What was marked: "<interface ID> <landmark id>", such as "TPM missing_contact:14", or one point of a set such as mounting-hole'),imagePx:numbers('[x, y] in continuous full-image pixels',2,2),hidden:str('Instead of imagePx: why the subject cannot be seen'),crop:str('The '+LAYOUT.crops+'/ file it was read from'),observer:str('Observer agent ID'),session:str('Observation session ID')},['job','sourceId','subject','crop','observer','session']],
 ['photo_register','Fit a photo registration and write it to '+LAYOUT.registrations+'/<id>.json: at least four points read off photo_crop crops, each with the board position a cited non-reconstruction source gives; accepted only if an independent observer\'s photo_observe check points land within max(2 px, 0.25 mm); called by the author, never the observer',{job,id:str('Registration ID, such as front-top'),sourceId:str('PNG manufacturer_photo receipt ID'),target:str('top|rear'),points:objects('At least four {name, imagePx: [x, y], boardMm: [x, z], sourceId, locator}; the first four, in order around the board, carry the photo texture'),checkPoints:objects('At least two {name, boardMm: [x, z], sourceId, locator}: where the cited source puts the points the observer marked'),checkSubject:str('The photo_observe subject of the check points; default mounting-hole'),author:str('Author agent ID'),session:str('Registration session ID')},['job','id','sourceId','target','points','checkPoints','author','session']],
 ['placement_measure','Measure one housing on a registered photo and append it to '+LAYOUT.placements+': its four corners read off a photo_crop crop, mapped to board mm, give the centre, the long-axis angle modulo 180, the size and the uncertainty; part.json cites it as evidence.position.measurementId; called by the author',{job,interfaceId:str('Instance ID in part.json'),registrationId:str('Accepted photo_register registration'),cornersPx:{type:'array',description:'The four housing corners [x, y] in full-image px, in order around the housing',items:{type:'array',items:{type:'number'},minItems:2,maxItems:2},minItems:4,maxItems:4},heightMm:{type:'number',description:'Optional housing height from the component drawing'},author:str('Author agent ID'),session:str('Measurement session ID')},['job','interfaceId','registrationId','cornersPx','author','session']],
 ['photo_measure','Measure one distance between two points of a registered photo, read off a photo_crop crop, and write it once to '+LAYOUT.dimensions+'/<name>.json with its uncertainty and method; a job model\'s look dimension cites it as measurement <name>, and a standard dimension after library_source_import as kind physical_measurement, both at T1; called by the author',{job,registrationId:str('Accepted photo_register registration'),aPx:numbers('First end [x, y] in full-image px',2,2),bPx:numbers('Second end [x, y] in full-image px',2,2),name:str('Measurement name: lowercase letters, digits and dashes, such as sata-housing-length'),note:str('What was measured, between which edges'),author:str('Author agent ID'),session:str('Measurement session ID')},['job','registrationId','aPx','bPx','name','note','author','session']],
 ['library_source_import','Copy a local file, or fetch an HTTPS URL when path is absent, into library/sources/<id>.<ext>, the extension from the file name, else the content type, else the bytes, else .bin, and add it to library/sources/index.json, which names the file, as a new, permanent library source; the license defaults to restricted',{id:str('Library source ID without the lib: prefix'),kind:str('Source category'),title:str('Document title'),locator:str('Edition, page or figure'),license:str('restricted|redistributable; default restricted'),path:localPath,sha256:str('Expected sha256 of the bytes'),url:str('HTTPS URL: fetched, up to 100 MiB, when path is absent; else recorded as the original source')},['id','kind','title','locator']]
];
export const toolDefinitions=definitions.map(([name,description,properties,required])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}}));
// One argument against its schema: string, integer, number, boolean, object, or an array of any of these.
function checkValue(key,value,p){
 if(p.type==='string'&&(typeof value!=='string'||!value.trim()))throw Error(key+' must be a nonempty string');
 if(p.type==='integer'&&(!Number.isInteger(value)||(p.minimum!==undefined&&value<p.minimum)||(p.maximum!==undefined&&value>p.maximum)))throw Error(key+' must be an integer'+(p.minimum!==undefined?' from '+p.minimum+' to '+p.maximum:''));
 if(p.type==='number'&&!Number.isFinite(value))throw Error(key+' must be a finite number');
 if(p.type==='boolean'&&typeof value!=='boolean')throw Error(key+' must be true or false');
 if(p.type==='object'&&(!value||typeof value!=='object'||Array.isArray(value)))throw Error(key+' must be a JSON object');
 if(p.type==='array'){
  if(p.items.type==='string'&&(!Array.isArray(value)||value.some(v=>typeof v!=='string'||!v.trim())))throw Error(key+' must be an array of nonempty strings');
  if(!Array.isArray(value))throw Error(key+' must be an array');
  if((p.minItems!==undefined&&value.length<p.minItems)||(p.maxItems!==undefined&&value.length>p.maxItems))throw Error(key+' must have '+(p.minItems===p.maxItems?p.minItems:p.minItems+' to '+(p.maxItems??'any number of'))+' items');
  value.forEach((v,i)=>checkValue(key+'['+i+']',v,p.items));
 }
}
function validateInput(tool,input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Tool input must be a JSON object');
 const schema=tool.inputSchema;
 for(const key of schema.required)if(input[key]===undefined)throw Error('Missing required argument: '+key);
 for(const [key,value] of Object.entries(input)){
  const p=schema.properties[key];if(!p)throw Error('Unknown argument: '+key);
  checkValue(key,value,p);
 }
}
const compact=report=>({...report,gates:report.gates.map(g=>({...g,issueCount:g.issues.length,issues:g.issues.slice(0,5)}))});
function obligations(i) {
 const c=i.contacts??{};
 const combine=(...states)=>['unknown','estimated','nominal','verified'].find(state=>states.some(s=>(s??'unknown')===state))??'unknown';
 const rows=[
  {id:i.id+'/contactGender',evidenceStatus:combine(c.gender?.status),value:c.gender?.value??null,sourceIds:c.gender?.sourceIds??[],needed:'Contact gender, separate from housing and electrical direction'},
  {id:i.id+'/pinCount',evidenceStatus:combine(c.positions?.status,c.populated?.status),value:{positions:c.positions?.value??null,populated:c.populated?.value??null},sourceIds:[...new Set([...(c.positions?.sourceIds??[]),...(c.populated?.sourceIds??[])])],needed:'Positions, populated contacts and absent positions'},
  {id:i.id+'/pinLayout',evidenceStatus:combine(c.layout?.status),value:c.layout??null,sourceIds:c.layout?.sourceIds??[],needed:'Layout and mating-face numbering'},
  {id:i.id+'/pinout',evidenceStatus:combine(c.pinout?.status),sourceIds:c.pinout?.sourceIds??[],needed:'Every populated pin function/direction and diagram view'},
  {id:i.id+'/pin1',evidenceStatus:combine(c.pin1?.status),sourceIds:c.pin1?.sourceIds??[],needed:'Physical pin 1 mapped into the mating frame'},
  {id:i.id+'/keying',evidenceStatus:combine(i.polarization?.status),sourceIds:i.polarization?.sourceIds??[],needed:'Keys, latch, polarization and family'},
  {id:i.id+'/dimensions',evidenceStatus:i.geometry?.status==='verified'&&!i.geometry?.complete?'unknown':combine(i.geometry?.status),sourceIds:i.geometry?.sourceIds??[],needed:'Exact-part dimensions, units, datums and tolerances'},
  {id:i.id+'/frame',evidenceStatus:combine(i.frame?.status),sourceIds:i.frame?.sourceIds??[],needed:'Mounting offset and mating orientation'}
 ];
 if(i.matingRole==='mount'&&c.positions?.value===0&&c.populated?.value===0)for(const row of rows.slice(0,6))row.evidenceStatus='not_applicable';
 return rows;
}
async function contacts(root,state,iface) {
 try {
  const model=await json(await confined(root,LAYOUT.model));
  const gltf=parseGlb(await readFile(await confined(root,model.glb)));
  return contactEvidence(gltf,iface);
 } catch(e) {return {count:null,annotationCoverage:'unknown',error:e.message};}
}
async function memoryForResume(root,state) {
 try {return await findings(root,state);}
 catch(e) {return {entries:null,head:null,binding:await snapshot(root,state),items:[],error:e.message};}
}
async function verified(root,state,roots){const before=await snapshot(root,state);const report=await audit(root,state,roots);if((await snapshot(root,state)).sha256!==before.sha256)throw Error('Job inputs changed during verification; retry against stable artifacts');await save(await confined(root,LAYOUT.report,false),report);const record=await recordVerification(root,state,report);return {...report,verificationId:record.sequence,ledgerHead:record.entryHash};}
// Library tools act on a standard version or a library source, not on a job directory.
const libraryTools = {
  standard_render: (input, roots) => renderStandard(roots, input.standard),
  standard_review: (input, roots) => recordStandardVerdict(roots, input),
  standard_release: (input, roots) => releaseStandard(roots, input.standard),
  standard_deprecate: (input, roots) => deprecateStandard(roots, input.standard, input.reason),
  library_source_import: (input, roots, context) => importLibrarySource({...roots, fetchImpl: context.fetch}, input)
};
// context.roots replaces the repository's library, jobs and generators directories, and context.fetch the
// global fetch for source_fetch and library_source_import's URL imports. Only in-process callers, the tests, pass them;
// the CLI always uses the repository directories and the network.
export async function executeTool(name,input,context={}){
 const tool=toolDefinitions.find(t=>t.name===name);if(!tool)throw Error('Unknown tool: '+name);validateInput(tool,input);
 const roots=resolveRoots(context.roots);
 if(libraryTools[name])return libraryTools[name](input,roots,context);
 const {job:jobArg,...args}=input,root=path.resolve(jobArg);
 if(name==='part_init')return runWorkflow('init',root,args,roots);
 let state;
 try{state=await json(await confined(root,LAYOUT.workflow));}
 catch(e){if(name==='part_next'&&e.code==='ENOENT'){const step=requestStep(root);return {jobDirectory:root,artifactPaths:LAYOUT,...step,status:'needs_evidence',ready:false,next:step.reason};}throw e;}
 if(name==='role_brief')return roleBrief(root,state,args.role,roots);
 if(name==='source_fetch')return runWorkflow('fetch',root,args,roots,{fetchImpl:context.fetch});
 if(name==='source_attach')return runWorkflow('attach-source',root,args);
 if(name==='source_import')return importJobSource(root,args,roots);
 if(name==='photo_crop')return photoCrop(root,args);
 if(name==='photo_observe')return photoObserve(root,args,{limit:await checkPointLimit(root,state,roots,args.subject)});
 if(name==='photo_register')return photoRegister(root,args,roots);
 if(name==='placement_measure')return placementMeasure(root,args);
 if(name==='photo_measure')return photoMeasure(root,args);
 if(name==='model_revision')return runWorkflow('record-revision',root,args);
 if(name==='part_build')return partBuild(root,roots,args);
 if(name==='part_render')return partRender(root,args,roots);
 if(name==='part_regenerate')return partRegenerate(root,roots);
 if(name==='part_review')return recordPartVerdict(root,args,roots);
 if(name==='acceptance_record')return recordAcceptance(root,state,args);
 if(name==='budget_extend')return extendBudget(root,args);
 if(name==='observation_record')return recordObservation(root,state,args);
 if(name==='observation_resolve')return resolveObservation(root,state,args);
 if(name==='escape_record')return escapeRecord(root,args);
 if(name==='escape_close')return escapeClose(root,args,{gateIds:async()=>(await audit(root,state,roots)).gates.map(g=>g.id),repoRoot:roots.repoRoot});
 if(name==='part_verify')return verified(root,state,roots);
 if(name==='part_release'){try{const report=await verified(root,state,roots);if(!report.ready)return {released:false,status:report.status,next:report.next,verificationId:report.verificationId};return runWorkflow('release',root,{},roots);}catch(e){return {released:false,status:'needs_review',next:e.message};}}
 if(name==='release_verify')return releaseStatus(root,state);
 let asset;try{asset=await json(await confined(root,LAYOUT.asset));}catch(e){if(!['part_next','handoff_export'].includes(name))throw e;asset={interfaces:[]};}if(['part_next','handoff_export'].includes(name)&&!Array.isArray(asset?.interfaces))asset={interfaces:[]};
 if(name==='interface_inspect'){
  const i=asset.interfaces.find(i=>i.id===args.interfaceId);if(!i)throw Error('Unknown interface ID: '+args.interfaceId);
  const memory=await memoryForResume(root,state),claims=obligations(i);return {interface:i,obligations:claims,sourceReceipts:(state.sources??[]).filter(s=>new Set([...(i.sourceIds??[]),...claims.flatMap(c=>c.sourceIds)]).has(s.id)),modeledContacts:await contacts(root,state,i),contractValidation:validateAsset(asset),historyError:memory.error??null,findings:memory.items.filter(f=>f.interfaceId===i.id),note:'Evidence states describe source-backed contract claims; modeledContacts checks annotation coverage. Neither establishes physical accuracy by itself'};
 }
 if(name==='knowledge_query'){const knowledge=await json(await confined(root,LAYOUT.knowledge)),needle=args.query.toLowerCase(),matching=(knowledge.facts??[]).filter(f=>JSON.stringify(f).toLowerCase().includes(needle));return {assetId:asset.assetId,total:matching.length,facts:matching.slice(0,args.limit??20),note:'Preserve fact sources, conditions and uncertainty; use mating_assess for pair claims'};}
 if(name==='mating_assess'){const otherRoot=path.resolve(args.otherJob);await confined(otherRoot,LAYOUT.workflow);const other=await json(await confined(otherRoot,LAYOUT.asset));return assessMating(asset,args.interfaceId,other,args.otherInterfaceId);}
 const report=await audit(root,state,roots),memory=await memoryForResume(root,state);
 if(name==='handoff_export')return {schemaVersion:'1.0',jobDirectory:root,suggestedFile:LAYOUT.handoff,part:state.part,target:state.target,artifacts:memory.binding,sourceReceipts:state.sources,report:compact(report),findings:memory.items,escapes:await escapeCounts(root),history:{entries:memory.entries,head:memory.head,error:memory.error??null},resume:'Read SKILL.md, call part_next, inspect a failing interface, perform one bounded action, then part_verify. Recheck all hashes locally; this index does not authorize claims.'};
 const limit=args.limit??3;
 const queue=report.gates.filter(g=>g.status!=='pass').map(g=>({gate:g.id,status:g.status,issueCount:g.issues.length,examples:g.issues.slice(0,limit),action:g.action}));
 const open=memory.items.filter(f=>f.blocking),unverified=asset.interfaces.flatMap(obligations).filter(c=>!['verified','not_applicable'].includes(c.evidenceStatus));
 // The procedure step first; the gates and the repair queue below are the detail within it.
 const step=await procedureStep({root,state,roots,report,memory});
 return {
  jobDirectory:root,artifactPaths:LAYOUT,...step,part:state.part,target:state.target,status:report.status,ready:report.ready,next:report.next,
  stopModelGeneration:(report.status==='needs_review'&&report.gates.find(g=>g.integrityError)?.id!=='rebuild')||!!memory.error,historyError:memory.error??null,
  independentWork:report.independentWork,repairQueue:queue,totalOpenFindings:open.length,
  openFindings:open.slice(0,limit).map(f=>({id:f.id,interfaceId:f.interfaceId,feature:f.feature,note:f.note,resolutionStale:!!f.resolution})),
  escapes:await escapeCounts(root),
  contractEvidence:{total:asset.interfaces.length*8,unverified:unverified.length,examples:unverified.slice(0,limit).map(c=>({id:c.id,evidenceStatus:c.evidenceStatus,needed:c.needed}))},
  release:await releaseStatus(root,state)
 };

}
if(isMain(import.meta.url)){
 try{
  const [command,name,...argv]=process.argv.slice(2);
  if(command==='list')console.log(JSON.stringify({tools:toolDefinitions},null,2));
  else if(command==='call'){
   let input;if(argv[0]==='--job'&&argv.length===2)input={job:argv[1]};
   else if(argv[0]==='--input'&&argv.length===2){let raw;if(argv[1]==='-'){raw='';for await(const chunk of process.stdin)raw+=chunk;}else raw=await readFile(argv[1],'utf8');input=JSON.parse(raw);}
   else throw Error('Use call TOOL --job JOB or call TOOL --input REQUEST.json (or - for stdin JSON)');
   const result=await executeTool(name,input);console.log(JSON.stringify({ok:true,tool:name,result},null,2));if(result?.released===false||result?.current===false)process.exitCode=2;
  }else throw Error('Use list or call TOOL --job JOB / --input REQUEST.json');
 }catch(e){console.log(JSON.stringify({ok:false,error:e.message}));process.exitCode=1;}
}

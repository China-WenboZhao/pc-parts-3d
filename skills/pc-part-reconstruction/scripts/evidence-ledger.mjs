// Persistent investigation memory. Hashes detect stale evidence; they do not authenticate a reviewer.
import {readFile,appendFile,open,unlink,mkdir} from 'node:fs/promises';
import {confined,hash,json,save} from './job-files.mjs';
import {LAYOUT,componentFile} from './paths.mjs';
export const OBSERVATION_FEATURES=['type','contactGender','pinCount','pinLayout','keying','opening','position','orientation','pinout','dimensions','electrical','clearance','retention'];
const features=new Set(OBSERVATION_FEATURES);
// The files every snapshot binds, besides workflow.json, the source receipts and the files model.json and review.json name.
const BOUND_FILES=[LAYOUT.asset,LAYOUT.inventory,LAYOUT.model,LAYOUT.review,LAYOUT.knowledge];

// workflow.json carries a tool-maintained anchor ({entries, head}) of the ledger.
// The anchor is excluded from snapshot hashes, so appending evidence never makes other evidence stale.
export function workflowDigest(bytes){
 let state;
 try{state=JSON.parse(bytes.toString('utf8'));}catch{return hash(bytes);}
 if(!state||typeof state!=='object'||!Object.hasOwn(state,'ledger'))return hash(bytes);
 const {ledger,...rest}=state;
 return hash(JSON.stringify(rest,null,2)+'\n');
}

// A ledger may run ahead of its anchor (crash between append and anchor write) but never behind it.
export function anchorIssues(entries,state){
 const anchor=state?.ledger;
 if(anchor==null)return [];
 if(!Number.isInteger(anchor.entries)||anchor.entries<1||typeof anchor.head!=='string')return ['Evidence ledger anchor in workflow.json is malformed'];
 if(entries.length<anchor.entries)return ['Evidence ledger has '+entries.length+' entries but its anchor records '+anchor.entries+'; history was deleted or truncated'];
 if(entries[anchor.entries-1].entryHash!==anchor.head)return ['Evidence ledger entry '+anchor.entries+' does not match its anchor; history was replaced'];
 return [];
}

// Raise the revision budget only through a logged budget entry, and never remove recorded revisions.
export function budgetIssues(entries,state){
 const issues=[];
 const budgets=entries.filter(e=>e.type==='budget');
 const baseline=entries.find(e=>e.type==='verification'&&Number.isInteger(e.payload?.maxModelRevisions));
 const allowed=budgets.length?budgets.at(-1).payload.to:baseline?.payload.maxModelRevisions;
 if(Number.isInteger(allowed)&&state?.maxModelRevisions>allowed)issues.push('Revision budget '+state.maxModelRevisions+' exceeds the logged budget '+allowed+'; restore maxModelRevisions to '+allowed+', then call budget_extend with a reason');
 const logged=entries.map(e=>e.payload?.revisionCount).filter(Number.isInteger);
 const recorded=logged.length?Math.max(...logged):0,current=(state?.revisions??[]).length;
 if(current<recorded)issues.push('Recorded model revisions were removed ('+current+' now, '+recorded+' logged)');
 return issues;
}
export async function readLedger(root){
 let text;try{text=await readFile(await confined(root,LAYOUT.ledger),'utf8');}catch(e){if(e.code==='ENOENT')return [];throw e;}
 const entries=[];let previousHash=null;
 for(const line of text.split('\n').filter(Boolean)){
  const entry=JSON.parse(line),{entryHash,...body}=entry;
  if(entry.sequence!==entries.length+1||entry.previousHash!==previousHash||entryHash!==hash(JSON.stringify(body)))throw Error('Evidence ledger chain is invalid; preserve it and investigate before release');
  if(!['observation','resolution','verification','budget','escape'].includes(entry.type))throw Error('Unknown evidence ledger entry type');
  entries.push(entry);previousHash=entryHash;
 }
 return entries;
}
async function optionalBytes(root,file){try{return await readFile(await confined(root,file));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export async function snapshot(root,state){
 const inputs={};
 const add=async file=>{if(file in inputs)return;const bytes=await optionalBytes(root,file);inputs[file]=bytes?(file===LAYOUT.workflow?workflowDigest(bytes):hash(bytes)):null;return bytes;};
 await add(LAYOUT.workflow);
 for(const file of BOUND_FILES)await add(file);
 // Every receipt's file, resources/<id>.<ext>; the references gate checks it against the receipt's sha256.
 for(const source of state.sources??[])if(typeof source?.file==='string')await add(source.file);
 // A build job also binds part.json, the build manifest and the files of every job model the manifest names.
 if(state.build){
  await add(LAYOUT.part);const manifest=await add(LAYOUT.manifest);let names=[];
  try{names=JSON.parse(manifest).components.map(c=>c.name).filter(n=>typeof n==='string'&&/^[a-z0-9][a-z0-9-]*$/.test(n));}catch{}
  for(const name of names)for(const file of ['component','model'])await add(componentFile(name,file));
 }
 let model,review;try{model=await json(await confined(root,LAYOUT.model));}catch{}try{review=await json(await confined(root,LAYOUT.review));}catch{}
 if(model?.glb)await add(model.glb);if(model?.formatReport)await add(model.formatReport);
 for(const entry of [...(review?.sockets??[]),...(Array.isArray(review?.models)?review.models:[])])for(const file of entry?.renderFiles??[])await add(file);
 for(const c of [...(review?.appearance?.comparisons??[]),...(review?.socketGeometry??[]).flatMap(s=>s.captures??[])])if(c.renderFile)await add(c.renderFile);
 const sorted=Object.fromEntries(Object.entries(inputs).sort(([a],[b])=>a.localeCompare(b)));
 return {sha256:hash(JSON.stringify(sorted)),files:sorted};
}
export async function evidenceFiles(root,state,sourceIds=[],artifactFiles=[],required=false){
 if(!Array.isArray(sourceIds)||!Array.isArray(artifactFiles))throw Error('sourceIds and artifactFiles must be arrays');
 if(required&&(!sourceIds.length||!artifactFiles.length))throw Error('Supporting evidence requires cited source IDs and a concrete render/model/measurement artifact');
 const sources=[];for(const id of sourceIds){const source=state.sources.find(s=>s.id===id);if(!source)throw Error('Unknown source ID: '+id);const bytes=await readFile(await confined(root,source.file));if(hash(bytes)!==source.sha256)throw Error('Source bytes changed: '+id);sources.push({id,file:source.file,sha256:source.sha256});}
 const artifacts=[];for(const file of artifactFiles){const bytes=await readFile(await confined(root,file));artifacts.push({file,sha256:hash(bytes)});}
 return {sources,artifacts};
}
// One lock guards both the ledger and workflow.json, so tool writers never overwrite each other's updates.
// A held lock fails fast: a concurrent caller gets an error instead of silently losing data.
export async function withLedgerLock(root,fn){
 await mkdir(await confined(root,LAYOUT.evidence,false),{recursive:true});
 const lockFile=await confined(root,LAYOUT.ledgerLock,false);let lock;
 try{lock=await open(lockFile,'wx');}catch(e){if(e.code==='EEXIST')throw Error('Evidence ledger is locked; finish the other writer or investigate the interrupted writer');throw e;}
 try{return await fn();}
 finally{await lock.close();await unlink(lockFile);}
}

// Under the lock, read workflow.json fresh from disk, let mutate change it, and save it.
// mutate may throw to refuse the change; its return value is passed back to the caller.
export async function updateWorkflow(root,mutate){
 return withLedgerLock(root,async()=>{
  const stateFile=await confined(root,LAYOUT.workflow),state=await json(stateFile);
  const result=await mutate(state);
  await save(stateFile,state);
  return result;
 });
}

// build(entries, state) receives the on-disk ledger and workflow.json and returns {type, data, mutate?}, or a list of
// them, chained in order and appended in one write. The optional mutate(state) is saved together with the new
// anchor, in one write. Returns the entry, or the list of entries for a list.
export async function appendLocked(root,build){
 return withLedgerLock(root,async()=>{
  const entries=await readLedger(root),stateFile=await confined(root,LAYOUT.workflow),state=await json(stateFile);
  const integrity=anchorIssues(entries,state);
  if(integrity.length)throw Error(integrity.join('; ')+'; refusing to append');
  const built=await build(entries,state),payloads=Array.isArray(built)?built:[built];
  if(!payloads.length)throw Error('Nothing to append to the evidence ledger');
  const written=[];
  for(const payload of payloads){
   const body={sequence:entries.length+written.length+1,previousHash:(written.at(-1)??entries.at(-1))?.entryHash??null,type:payload.type,createdAt:new Date().toISOString(),payload:payload.data};
   written.push({...body,entryHash:hash(JSON.stringify(body))});
  }
  const file=await confined(root,LAYOUT.ledger,false);await appendFile(file,written.map(entry=>JSON.stringify(entry)+'\n').join(''));
  for(const payload of payloads)payload.mutate?.(state);
  state.ledger={entries:written.at(-1).sequence,head:written.at(-1).entryHash};await save(stateFile,state);
  return Array.isArray(built)?written:written[0];
 });
}
export async function recordObservation(root,state,input){
 if(!features.has(input.feature))throw Error('Choose a socket feature: '+[...features].join(', '));
 if(!['defect','unknown','supported'].includes(input.verdict))throw Error('Observation verdict must be defect, unknown or supported; observations cannot approve release');
 if(typeof input.note!=='string'||!input.note.trim())throw Error('Describe the concrete finding or missing evidence');
 const asset=await json(await confined(root,LAYOUT.asset));if(!asset.interfaces.some(i=>i.id===input.interfaceId))throw Error('Unknown interface ID');
 const evidence=await evidenceFiles(root,state,input.sourceIds,input.artifactFiles,input.verdict==='supported');
 const binding=await snapshot(root,state);
 return appendLocked(root,entries=>({type:'observation',data:{id:'finding-'+(entries.length+1),interfaceId:input.interfaceId,feature:input.feature,verdict:input.verdict,note:input.note,evidence,binding}}));
}
export async function resolveObservation(root,state,input){
 if(typeof input.note!=='string'||!input.note.trim())throw Error('Explain the correction and how its evidence addresses the finding');
 const evidence=await evidenceFiles(root,state,input.sourceIds,input.artifactFiles,true),binding=await snapshot(root,state);
 return appendLocked(root,entries=>{
  const finding=entries.find(e=>e.type==='observation'&&e.payload.id===input.findingId);
  if(!finding||finding.payload.verdict==='supported')throw Error('Open defect/unknown finding ID required');
  return {type:'resolution',data:{findingId:input.findingId,note:input.note,evidence,binding}};
 });
}
// Cited sources and artifacts are current while their job files still hold the hashed bytes.
async function evidenceCurrent(root,evidence){for(const e of [...(evidence?.sources??[]),...(evidence?.artifacts??[])]){if(typeof e?.file!=='string')return false;const bytes=await optionalBytes(root,e.file);if(!bytes||hash(bytes)!==e.sha256)return false;}return true;}
export async function findings(root,state){
 const entries=await readLedger(root);
 const integrity=[...anchorIssues(entries,state),...budgetIssues(entries,state)];if(integrity.length)throw Error(integrity.join('; '));
 const binding=await snapshot(root,state),items=[];
 for(const e of entries.filter(e=>e.type==='observation')){
  const observation=e.payload,resolution=entries.findLast(r=>r.type==='resolution'&&r.payload.findingId===observation.id)?.payload;
  const current=e.payload.binding?.sha256===binding.sha256&&await evidenceCurrent(root,observation.evidence);
  const resolved=!!resolution&&resolution.binding?.sha256===binding.sha256&&await evidenceCurrent(root,resolution.evidence);
  items.push({...observation,current,resolved,blocking:observation.verdict!=='supported'&&!resolved,resolution:resolution??null});
 }
 return {entries:entries.length,head:entries.at(-1)?.entryHash??null,binding,items};
}
export async function openFindings(root, state) {
 try { const memory = await findings(root, state); return {open: memory.items.filter(i => i.blocking)}; }
 catch (e) { return {open: [], error: e.message}; }
}
export function findingsGate(memory, blocks = null) {
 if (memory.error) return {id: 'findings', status: 'fail', integrityError: true, issues: [memory.error], action: 'Repair invalid/missing evidence or ledger integrity; do not discard investigation history to force release; never edit or remove the workflow.json ledger anchor; a lost ledger must be restored by the user'};
 const open = memory.open;
 const failing = blocks ? open.filter(blocks) : open;
 const result = {id: 'findings', status: failing.length ? 'fail' : 'pass', issues: failing.map(i => i.id + ': ' + i.interfaceId + '/' + i.feature + ' ' + i.verdict + ' — ' + i.note + (i.resolution ? ' (resolution stale)' : '')), action: 'Correct or gather evidence for each saved finding, then resolve it with cited sources and current artifacts; re-run verification'};
 if (blocks) result.capping = open.filter(i => !failing.includes(i)).map(i => i.id + ': ' + i.interfaceId + '/' + i.feature + ' caps the tier');
 return result;
}
export async function ledgerGate(root, state, blocks = null) {
 return findingsGate(await openFindings(root, state), blocks);
}
// The logged budget and revision count come from the on-disk state, which a caller's copy may lag behind.
export async function recordVerification(root,state,report){
 const binding=await snapshot(root,state);
 return appendLocked(root,(entries,current)=>({type:'verification',data:{binding,status:report.status,ready:report.ready,maxModelRevisions:current.maxModelRevisions,revisionCount:(current.revisions??[]).length,gates:report.gates.map(g=>({id:g.id,status:g.status,issues:g.issues})),note:'Software checks and recorded reviews only; no physical certification or universal fit guarantee'}}));
}

// acceptance_record: the result of a job-specific acceptance script, such as a regression check against an earlier
// model. The script writes a JSON report with status pass|fail and a summary; the ledger keeps the report, the
// script and the cited sources by hash, in a verification entry with an acceptance payload. Anyone can re-run the
// script against the same inputs and compare. It never changes a gate: release still needs part_verify.
export async function recordAcceptance(root, state, input) {
 if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Acceptance id must be lowercase letters, digits and hyphens');
 let report;
 try {
  report = await json(await confined(root, input.reportFile));
 } catch (e) {
  throw Error('Acceptance report ' + input.reportFile + ' is missing or not JSON: ' + e.message);
 }
 if (!['pass', 'fail'].includes(report?.status) || typeof report.summary !== 'string' || !report.summary.trim()) throw Error('The acceptance report needs status pass or fail and a summary');
 const evidence = await evidenceFiles(root, state, input.sourceIds, [input.scriptFile, input.reportFile], true);
 const binding = await snapshot(root, state);
 return appendLocked(root, (entries, current) => ({
  type: 'verification',
  data: {
   acceptance: {id: input.id, status: report.status, summary: report.summary, script: input.scriptFile, report: input.reportFile},
   evidence, binding, maxModelRevisions: current.maxModelRevisions, revisionCount: (current.revisions ?? []).length,
   note: 'A job-specific acceptance script; software checks only, no physical certification'
  }
 }));
}
export async function extendBudget(root,input){
 if(!Number.isInteger(input.additional)||input.additional<1||input.additional>10)throw Error('additional must be an integer from 1 to 10');
 if(typeof input.reason!=='string'||!input.reason.trim())throw Error('Explain why more model revisions are justified');
 const entry=await appendLocked(root,(entries,current)=>{
  const from=current.maxModelRevisions;
  if(!Number.isInteger(from)||from<1)throw Error('maxModelRevisions in workflow.json must be a positive integer before it can be extended');
  const issues=budgetIssues(entries,current);
  if(issues.length)throw Error(issues.join('; ')+'; repair the budget before extending it');
  const to=from+input.additional;
  return {type:'budget',data:{from,to,reason:input.reason,revisionCount:(current.revisions??[]).length},mutate:state=>{state.maxModelRevisions=to;}};
 });
 return {extended:true,from:entry.payload.from,to:entry.payload.to,sequence:entry.sequence,note:'Changing workflow.json reopens existing resolutions; resolve findings after extending'};
}

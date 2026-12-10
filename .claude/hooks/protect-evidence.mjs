#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence and source files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync,realpathSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// The job layout comes from paths.mjs. When it cannot be loaded the hook cannot classify job paths, so it fails
// closed (failClosed): every write under a jobs/ folder is blocked until paths.mjs loads again.
let layout;
try{
 layout=await import('../../skills/pc-part-reconstruction/scripts/paths.mjs');
}catch(e){
 layout={error:e};
}
const LAYOUT=layout.LAYOUT??{},within=layout.within??(()=>false);

const escapeRegExp=text=>String(text).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const EDIT_TOOLS=['Edit','Write','MultiEdit','NotebookEdit'];
const protectedPaths=[
 /(^|[\/\\])release\.json$/i,
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/i,
 /(^|[\/\\])registry[\/\\](calibration\.jsonl|review-policy\.json)$/i
];
// Library files that one PC-part tool writes: everything under library/sources/, the library source files and their
// index (library_source_import). A standard version's evidence/ folder has its own rule (standardsDecision).
// [pattern, tool, what the file is].
const librarySourcePath=/(^|[\/\\])library[\/\\]sources([\/\\]|$)/i;
const toolWrittenLibraryFiles=[
 [/(^|[\/\\])library[\/\\]sources[\/\\]index\.json$/i,'library_source_import',file=>path.basename(file)+' in the library'],
 [librarySourcePath,'library_source_import',file=>path.basename(file)+' is in library/sources/, which holds the library source files and their index, and']
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json|library[\/\\]sources[\/\\]index\.json(?=$|[\s'"<>|;&()])/i;
const workflowName=new RegExp(escapeRegExp(LAYOUT.workflow),'i');
const workflowFile=new RegExp('(^|[\\/\\\\])'+escapeRegExp(LAYOUT.workflow)+'$','i');
// Shell text that contains '>' without writing a file: fd duplication (2>&1), redirects to /dev/null, and => / >= operators.
const harmlessRedirects=/\d*>&\d+|\d*>>?\s*\/dev\/null|=>|>=/g;
// The target word of a > / >> / >| / >& redirect: quoted and bare segments joined together, e.g. "$JOB"/release.json.
const redirectTarget=/>[>|&]?\s*((?:"[^"]*"|'[^']*'|[^\s;&|<>()"'])+)/g;
// A target built by command substitution, $(...) or `...`, cannot be read from its text.
const substitutedTarget=/>[>|&]?\s*(\$\(|`)/;
const writeTokens=/\brm\b|\bmv\b|\bcp\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;
// Like writeTokens, without cp, for checks that look at a cp command's destination instead: copying a file away
// only reads it, and copying a released version is how a new version starts.
const versionWriteTokens=/\brm\b|\bmv\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;
// The destination, the last word, of each cp command in shell text.
const cpDestinations=text=>text.split(/&&|\|\||[;|]/).map(segment=>segment.trim().split(/\s+/)).filter(words=>words[0]==='cp').map(words=>words.at(-1));

// The source receipt fields that carry provenance and license. release.json takes its license from the receipts, so
// a receipt changed by hand could release restricted bytes as redistributable.
const RECEIPT_FIELDS=['license','sha256','file'];
const receiptKey=new RegExp('(^|\\W)('+RECEIPT_FIELDS.join('|')+')"');
const receiptReason='Source receipts in '+LAYOUT.workflow+' (license, sha256, file) are written only by source_fetch, source_attach and source_import. Do not change them by hand; ask the user to.';
const receiptValues=state=>JSON.stringify((Array.isArray(state?.sources)?state.sources:[]).map(s=>RECEIPT_FIELDS.map(f=>s?.[f]??null)));

// A tiered job's target decides which gates the audit runs: switching it away from tiered by hand, even for a
// moment, would skip the build, tier and stamped-review gates.
const tieredConfigReason='The target of a tiered job\'s '+LAYOUT.workflow+' is fixed: it decides which gates the audit runs. Do not change it by hand; ask the user to.';
const tieredConfig=state=>JSON.stringify(state?.target??null);
const parsed=text=>{try{return JSON.parse(text);}catch{return null;}};
// The target of the workflow.json at file, or null when it cannot be read.
const workflowTarget=file=>{try{return parsed(readFileSync(file,'utf8'))?.target??null;}catch{return null;}};

// Apply an Edit or MultiEdit to workflow.json as it is on disk: {before, after} parsed, each null when it does not
// parse, and changed. null when the file cannot be read, which leaves the edit to the key checks.
function editedStates(file,cwd,input){
 let text;
 try{
  text=readFileSync(path.resolve(cwd,file),'utf8');
 }catch{
  return null;
 }
 let after=text;
 for(const e of Array.isArray(input.edits)?input.edits:[input]){
  if(typeof e?.old_string!=='string'||typeof e?.new_string!=='string'||!e.old_string)continue;
  after=e.replace_all?after.split(e.old_string).join(e.new_string):after.replace(e.old_string,()=>e.new_string);
 }
 return {before:parsed(text),after:parsed(after),changed:after!==text};
}

function workflowDecision(tool,input,file,cwd){
 if(tool==='Write')return {block:true,reason:LAYOUT.workflow+' is tool-managed; do not rewrite it whole. Use the PC-part tools, or Edit for targeted fixes to other fields.'};
 const texts=[input.old_string,input.new_string,...(Array.isArray(input.edits)?input.edits:[]).flatMap(e=>[e?.old_string,e?.new_string])];
 if(texts.some(t=>typeof t==='string'&&t.includes('ledger"')))return {block:true,reason:'The ledger anchor in '+LAYOUT.workflow+' is written only by the PC-part tools. Never edit or remove it; a lost ledger must be restored by the user.'};
 if(texts.some(t=>typeof t==='string'&&receiptKey.test(t)))return {block:true,reason:receiptReason};
 const states=editedStates(file,cwd,input);
 if(!states?.before)return {block:false};
 // An edit that breaks the JSON hides what it changes, and a later edit could finish the change unseen.
 if(states.changed&&!states.after)return {block:true,reason:'This edit leaves '+LAYOUT.workflow+' invalid JSON, so the hook cannot tell which fields it changes. Make an edit that keeps the file valid JSON.'};
 if(receiptValues(states.before)!==receiptValues(states.after))return {block:true,reason:receiptReason};
 if(states.before.target==='tiered'&&tieredConfig(states.before)!==tieredConfig(states.after))return {block:true,reason:tieredConfigReason};
 return {block:false};
}

// The path-like words of shell text, split at whitespace, quotes and shell punctuation, resolved against cwd so that
// a//b, a/./b and a/x/../b name the same file as a/b. cd and $VAR are not followed.
const pathWords=(text,cwd)=>(String(text).match(/[^\s'"`<>|;&()=,]+/g)??[]).map(word=>path.resolve(cwd,word));

// A shell command that writes a tiered job's workflow.json and mentions its target.
const tieredConfigWords=/\b(target|tiered)\b/i;
function shellWritesTieredConfig(command,cwd){
 if(!workflowName.test(command)||!tieredConfigWords.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 const tiered=value=>pathWords(value,cwd).some(file=>workflowFile.test(file)&&workflowTarget(file)==='tiered');
 return [...text.matchAll(redirectTarget)].some(m=>tiered(m[1]))||cpDestinations(text).some(tiered)||((versionWriteTokens.test(text)||substitutedTarget.test(text))&&tiered(text));
}

// A shell command that writes workflow.json and mentions a receipt field or a license value.
const receiptWords=/\b(license|sha256|file)\b|redistributable|restricted/i;
function shellWritesReceipts(command){
 if(!workflowName.test(command)||!receiptWords.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 const names=value=>workflowFile.test(String(value).replace(/["']/g,''));
 return substitutedTarget.test(text)||[...text.matchAll(redirectTarget)].some(m=>names(m[1]))||cpDestinations(text).some(names)||versionWriteTokens.test(text);
}

// A redirect writes a protected file only when its target token names one; other write commands block whenever a protected name appears.
function shellWritesEvidence(command){
 if(!protectedNames.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 return substitutedTarget.test(text)||[...text.matchAll(redirectTarget)].some(m=>protectedNames.test(m[1]))||writeTokens.test(text);
}

// A standard version, library/standards/<id>/<version>/ (paths.mjs STANDARD_LAYOUT). Its evidence/ folder is
// tool-written whether or not the version is released: standard_review writes the review and its lock,
// standard_release the release record, standard_deprecate the deprecation. Once the release record exists no file of
// the version changes, new files included: a fix becomes a new version directory. These rules need no job layout, so
// they also hold in fail-closed mode; without STANDARD_LAYOUT the hook knows the evidence folder and its release.json
// by name, and a refusal names the standard tools together.
const STANDARD=layout.STANDARD_LAYOUT??{};
const standardEvidence=STANDARD.evidence??'evidence';
const standardRelease=STANDARD.release??standardEvidence+'/release.json';
const STANDARD_TOOLS='the standard tools (standard_review, standard_release, standard_deprecate)';
const STANDARD_OWNERS=[[STANDARD.review,'standard_review'],[STANDARD.reviewLock,'standard_review'],[STANDARD.release,'standard_release'],[STANDARD.deprecation,'standard_deprecate']];
const standardOwner=relative=>STANDARD_OWNERS.find(([file])=>typeof file==='string'&&file.toLowerCase()===relative.toLowerCase())?.[1]??STANDARD_TOOLS;
const inStandardEvidence=hit=>(hit.relative+'/').toLowerCase().startsWith(standardEvidence.toLowerCase()+'/');
const isLibraryStandards=dir=>path.basename(dir).toLowerCase()==='standards'&&path.basename(path.dirname(dir)).toLowerCase()==='library';

// The standard versions a path lies in, the version directory itself included: {dir, ref (id@version), relative}
// for every ancestor library/standards/<id>/<version>/, with a relative path resolved against cwd first.
function standardVersions(file,cwd){
 const resolved=path.resolve(cwd,String(file).replace(/["']/g,''));
 const found=[];
 for(let dir=resolved;path.dirname(dir)!==dir;dir=path.dirname(dir)){
  if(isLibraryStandards(path.dirname(path.dirname(dir))))found.push({dir,ref:path.basename(path.dirname(dir))+'@'+path.basename(dir),relative:path.relative(dir,resolved).split(path.sep).join('/')});
 }
 return found;
}

// The standard version paths a shell command writes: through a redirect, a cp destination, or a write command or a
// command substitution in a command that names the path. Paths are normalised first (pathWords). cp counts only
// at its destination, so copying a version away, or a released version to a new version directory, stays allowed.
function shellWritesStandards(command,cwd){
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).flatMap(file=>standardVersions(file,cwd));
 const hits=[];
 for(const m of text.matchAll(redirectTarget))hits.push(...named(m[1]));
 for(const destination of cpDestinations(text))hits.push(...named(destination));
 if(versionWriteTokens.test(text)||substitutedTarget.test(text))hits.push(...named(text));
 return hits;
}

// The refusal for the standard version paths a call writes: the evidence/ folder first, naming the tool that owns
// each file, then released versions. shell picks the wording of a Bash refusal.
function standardsDecision(hits,shell){
 const evidence=hits.filter(inStandardEvidence);
 if(evidence.length&&!shell)return {block:true,reason:evidence[0].relative+' in the standard version '+evidence[0].ref+' is written only by '+standardOwner(evidence[0].relative)+'. Use the tool, or ask the user to change it by hand.'};
 if(evidence.length){
  const refs=[...new Set(evidence.map(hit=>hit.ref))].sort(),owners=[...new Set(evidence.map(hit=>standardOwner(hit.relative)))].sort();
  return {block:true,reason:'This command appears to modify the '+standardEvidence+'/ folder of the standard version '+refs.join(', ')+', which only the standard tools write. Use '+owners.join(' or ')+' instead, or ask the user to run it.'};
 }
 const released=[...new Set(hits.filter(hit=>existsSync(path.join(hit.dir,standardRelease))).map(hit=>hit.ref))];
 if(released.length)return {block:true,reason:released.join(', ')+(released.length>1?' are':' is')+' released; released standard versions never change. Copy the version to a new version directory, change that, and release it with standard_release.'};
 return {block:false};
}

// A job's tool-written files (paths.mjs): everything under its evidence/ folder, release.json among them, and its
// source files in resources/. A directory is a job when it holds workflow.json. Each file has one owner, [file or
// folder, tool, note], named in the refusal; a folder as a whole, and any file in it without a listed owner, belongs
// to the PC-part tools.
const LEDGER_TOOLS='observation_record, observation_resolve, escape_record, escape_close, acceptance_record, part_verify, part_release and budget_extend';
const EVIDENCE_OWNERS=[
 [LAYOUT.resources,'source_fetch, source_attach or source_import','a source file never changes'],
 [LAYOUT.ledger,LEDGER_TOOLS],[LAYOUT.ledgerLock,LEDGER_TOOLS],
 [LAYOUT.review,'part_review'],[LAYOUT.reviewLock,'part_review'],
 [LAYOUT.renders,'part_render'],
 [LAYOUT.observations,'photo_observe'],[LAYOUT.observationsLock,'photo_observe'],
 [LAYOUT.registrations,'photo_register','a registration never changes'],
 [LAYOUT.placements,'placement_measure'],[LAYOUT.placementsLock,'placement_measure'],
 [LAYOUT.dimensionsLock,'photo_measure'],[LAYOUT.dimensions,'photo_measure','a measurement never changes'],
 [LAYOUT.format,'part_build or scripts/validate-glb.mjs'],
 [LAYOUT.build,'part_build'],
 [LAYOUT.cropIndex,'photo_crop'],[LAYOUT.cropLock,'photo_crop'],
 [LAYOUT.release,'part_release']
];
const ownerOf=relative=>{const entry=EVIDENCE_OWNERS.find(([file])=>within(file,relative));return {tool:entry?.[1]??'the PC-part tools',note:entry?.[2]??null};};

// The job file a path names when it is tool-written: {job, relative, tool, note}, or null. Every ancestor directory
// that holds workflow.json counts as a job, so the check also holds for a job inside another job's folder.
function jobEvidence(file,cwd){
 const resolved=path.resolve(cwd,String(file).replace(/["']/g,''));
 for(let dir=path.dirname(resolved);;dir=path.dirname(dir)){
  const relative=path.relative(dir,resolved).split(path.sep).join('/');
  if((within(LAYOUT.evidence,relative)||within(LAYOUT.resources,relative))&&existsSync(path.join(dir,LAYOUT.workflow)))return {job:dir,relative,folder:relative.split('/')[0],...ownerOf(relative)};
  if(path.dirname(dir)===dir)return null;
 }
}
const evidenceReason=hit=>hit.relative+' is in a job\'s '+hit.folder+'/ folder and is written only by '+hit.tool+(hit.note?'; '+hit.note:'')+'. Use the tool, or ask the user to change it by hand.';

// The tool-written job files a shell command writes: through a redirect, a cp destination, or a write command or a
// command substitution in a command that names the file. Paths are normalised first (pathWords).
function shellWritesJobEvidence(command,cwd){
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).map(file=>jobEvidence(file,cwd)).filter(Boolean);
 const hits=[];
 for(const m of text.matchAll(redirectTarget))hits.push(...named(m[1]));
 for(const destination of cpDestinations(text))hits.push(...named(destination));
 if(versionWriteTokens.test(text)||substitutedTarget.test(text))hits.push(...named(text));
 return hits;
}
const jobEvidenceReason=hits=>{
 const folders=[...new Set(hits.map(hit=>hit.folder+'/'))].sort(),owners=[...new Set(hits.map(hit=>hit.tool))].sort();
 return 'This command appears to modify a file in a job\'s '+folders.join(' or ')+' folder, which only the PC-part tools write. Use '+owners.join(' or ')+' instead, or ask the user to run it.';
};

// A shell command that writes under library/sources/: through a redirect, a cp destination, or a write command or a
// command substitution in a command that names a path there. Reading and copying a file away stay allowed.
function shellWritesLibrarySources(command,cwd){
 if(!/library[\/\\]+sources/i.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).some(file=>librarySourcePath.test(file));
 return [...text.matchAll(redirectTarget)].some(m=>named(m[1]))||cpDestinations(text).some(named)||((versionWriteTokens.test(text)||substitutedTarget.test(text))&&named(text));
}
const librarySourcesReason='This command appears to modify library/sources/, which holds the library source files and their index and is written only by library_source_import. Use the tool, or ask the user to run it.';

const eventParts=event=>({tool:event?.tool_name,input:event?.tool_input??{},cwd:typeof event?.cwd==='string'?event.cwd:process.cwd()});
const editedFile=input=>String(input.file_path??input.notebook_path??'');

// The rules that need no job layout: standard versions (their evidence/ folders and released versions), names
// protected anywhere, and library/sources/. The standards rules come first so that a standard's evidence/release.json
// is refused with the standard tool's name.
function fixedDecision(tool,input,cwd){
 if(EDIT_TOOLS.includes(tool)){
  const file=editedFile(input);
  const standard=standardsDecision(standardVersions(file,cwd),false);if(standard.block)return standard;
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
  const resolved=path.resolve(cwd,file);
  const libraryFile=toolWrittenLibraryFiles.find(([pattern])=>pattern.test(resolved));
  if(libraryFile)return {block:true,reason:libraryFile[2](file)+' is written only by '+libraryFile[1]+'. Use the tool, or ask the user to change it by hand.'};
 }
 if(tool==='Bash'){
  const command=String(input.command??'');
  const standard=standardsDecision(shellWritesStandards(command,cwd),true);if(standard.block)return standard;
  if(shellWritesEvidence(command))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy, or library/sources/index.json). Use the PC-part tools instead, or ask the user to run it.'};
  if(shellWritesLibrarySources(command,cwd))return {block:true,reason:librarySourcesReason};
 }
 return {block:false};
}

function classify(event){
 const {tool,input,cwd}=eventParts(event);
 if(EDIT_TOOLS.includes(tool)){
  const fixed=fixedDecision(tool,input,cwd);if(fixed.block)return fixed;
  const file=editedFile(input);
  const evidence=jobEvidence(file,cwd);
  if(evidence)return {block:true,reason:evidenceReason(evidence)};
  if(workflowFile.test(path.resolve(cwd,file)))return workflowDecision(tool,input,file,cwd);
 }
 if(tool==='Bash'){
  const command=String(input.command??'');
  if(shellWritesReceipts(command))return {block:true,reason:receiptReason};
  if(shellWritesTieredConfig(command,cwd))return {block:true,reason:tieredConfigReason};
  const fixed=fixedDecision(tool,input,cwd);if(fixed.block)return fixed;
  const hits=shellWritesJobEvidence(command,cwd);
  if(hits.length)return {block:true,reason:jobEvidenceReason(hits)};
 }
 return {block:false};
}

// Fail closed. When paths.mjs cannot be loaded, or classifying the call throws, the hook cannot tell a job's
// tool-written files from the rest: it keeps the rules that need no layout and blocks every write under a folder
// named jobs. A shell command writes when it has a write command, a redirect or a command substitution.
const underJobs=file=>String(file).split(/[\/\\]+/).some(segment=>segment.toLowerCase()==='jobs');
const shellWrites=command=>{const text=command.replace(harmlessRedirects,' ');return writeTokens.test(text)||substitutedTarget.test(text)||[...text.matchAll(redirectTarget)].length>0;};
function failClosed(event,error){
 const {tool,input,cwd}=eventParts(event);
 try{
  const fixed=fixedDecision(tool,input,cwd);if(fixed.block)return fixed;
 }catch{}
 const reason='The evidence hook cannot classify job files ('+(layout.error?'paths.mjs failed to load: ':'')+(error?.message??error)+'), so it blocks every write under jobs/ until that is fixed. Fix skills/pc-part-reconstruction/scripts/paths.mjs or the hook, or ask the user to make the change.';
 try{
  if(EDIT_TOOLS.includes(tool))return {block:underJobs(path.resolve(cwd,editedFile(input))),reason};
  if(tool==='Bash'){const command=String(input.command??'');return {block:shellWrites(command)&&pathWords(command,cwd).some(underJobs),reason};}
 }catch{
  return {block:true,reason};
 }
 return {block:false};
}

export function decide(event){
 if(layout.error)return failClosed(event,layout.error);
 try{
  return classify(event);
 }catch(e){
  return failClosed(event,e);
 }
}

// Compare real paths: node resolves symlinks in import.meta.url but not in argv[1].
function isMain(){
 if(!process.argv[1])return false;
 try{return realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}
}

if(isMain()){
 let text='',event;
 try{
  text=readFileSync(0,'utf8');
  event=JSON.parse(text);
 }catch{
  // Input that is not JSON cannot be classified: it is blocked when it names a path under jobs/.
  if(/(^|[^\w.-])jobs[\/\\]/i.test(text)){process.stderr.write('The evidence hook could not parse this tool call, which names a path under jobs/, so it is blocked.\n');process.exit(2);}
  process.exit(0);
 }
 let result;
 try{
  result=decide(event);
 }catch(e){
  result={block:true,reason:'The evidence hook failed ('+e.message+'), so it blocks this call.'};
 }
 if(result.block){process.stderr.write(result.reason+'\n');process.exit(2);}
 process.exit(0);
}

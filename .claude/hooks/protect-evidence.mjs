#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync,realpathSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const protectedPaths=[
 /(^|[\/\\])release\.json$/i,
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/i,
 /(^|[\/\\])registry[\/\\](calibration\.jsonl|review-policy\.json)$/i
];
// Library files that one PC-part tool writes: component verdicts (component_review) and the sources index
// (library_source_import). A job's own review.json is not one of them.
const toolWrittenLibraryFiles=[
 [/(^|[\/\\])library[\/\\]components[\/\\][^\/\\]+[\/\\][^\/\\]+[\/\\]review\.json$/i,'component_review'],
 [/(^|[\/\\])library[\/\\]sources[\/\\]index\.json$/i,'library_source_import']
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json|library[\/\\]components[\/\\][^\s'"<>|;&()]+[\/\\]review\.json(?=$|[\s'"<>|;&()])|library[\/\\]sources[\/\\]index\.json(?=$|[\s'"<>|;&()])/i;
const workflowFile=/(^|[\/\\])workflow\.json$/i;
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
const RECEIPT_FIELDS=['license','sha256','store','file'];
const receiptKey=new RegExp('(^|\\W)('+RECEIPT_FIELDS.join('|')+')"');
const receiptReason='Source receipts in workflow.json (license, sha256, store, file) are written only by source_fetch, source_attach and source_import. Do not change them by hand; ask the user to.';
const receiptValues=state=>JSON.stringify((Array.isArray(state?.sources)?state.sources:[]).map(s=>RECEIPT_FIELDS.map(f=>s?.[f]??null)));

// A tiered job's verdict files are protected by name, through its target and files. Changing either by hand, even
// for a moment, would leave review.json or the file the audit reads as verdicts writable.
const tieredConfigReason='The target and files of a tiered job\'s workflow.json are fixed: they decide which verdict files only part_review and part_render may write. Do not change them by hand; ask the user to.';
const tieredConfig=state=>JSON.stringify([state?.target??null,state?.files??null]);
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
 if(tool==='Write')return {block:true,reason:'workflow.json is tool-managed; do not rewrite it whole. Use the PC-part tools, or Edit for targeted fixes to other fields.'};
 const texts=[input.old_string,input.new_string,...(Array.isArray(input.edits)?input.edits:[]).flatMap(e=>[e?.old_string,e?.new_string])];
 if(texts.some(t=>typeof t==='string'&&t.includes('ledger"')))return {block:true,reason:'The ledger anchor in workflow.json is written only by the PC-part tools. Never edit or remove it; a lost ledger must be restored by the user.'};
 if(texts.some(t=>typeof t==='string'&&receiptKey.test(t)))return {block:true,reason:receiptReason};
 const states=editedStates(file,cwd,input);
 if(!states?.before)return {block:false};
 // An edit that breaks the JSON hides what it changes, and a later edit could finish the change unseen.
 if(states.changed&&!states.after)return {block:true,reason:'This edit leaves workflow.json invalid JSON, so the hook cannot tell which fields it changes. Make an edit that keeps the file valid JSON.'};
 if(receiptValues(states.before)!==receiptValues(states.after))return {block:true,reason:receiptReason};
 if(states.before.target==='tiered'&&tieredConfig(states.before)!==tieredConfig(states.after))return {block:true,reason:tieredConfigReason};
 return {block:false};
}

// The path-like words of shell text, split at whitespace, quotes and shell punctuation, resolved against cwd so that
// a//b, a/./b and a/x/../b name the same file as a/b. cd and $VAR are not followed.
const pathWords=(text,cwd)=>(String(text).match(/[^\s'"`<>|;&()=,]+/g)??[]).map(word=>path.resolve(cwd,word));

// A shell command that writes a tiered job's workflow.json and mentions its target or files.
const tieredConfigWords=/\b(target|tiered|files|asset|inventory|model|review|knowledge)\b/i;
function shellWritesTieredConfig(command,cwd){
 if(!/workflow\.json/i.test(command)||!tieredConfigWords.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 const tiered=value=>pathWords(value,cwd).some(file=>workflowFile.test(file)&&workflowTarget(file)==='tiered');
 return [...text.matchAll(redirectTarget)].some(m=>tiered(m[1]))||cpDestinations(text).some(tiered)||((versionWriteTokens.test(text)||substitutedTarget.test(text))&&tiered(text));
}

// A shell command that writes workflow.json and mentions a receipt field or a license value.
const receiptWords=/\b(license|sha256|store|file)\b|redistributable|restricted/i;
function shellWritesReceipts(command){
 if(!/workflow\.json/i.test(command)||!receiptWords.test(command))return false;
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

// A released component version, library/components/<id>/<version>/ holding release.json, never changes:
// fixes go into a new version directory. release.json in the library already matches protectedPaths.
const versionDirectory=/((?:[^\s'"<>|;&()]*[\/\\])?library[\/\\]components[\/\\][^\/\\\s'"<>|;&()]+[\/\\][^\/\\\s'"<>|;&()]+)/g;

// Released versions (id@version) named in text, with relative paths resolved against cwd.
function releasedVersions(text,cwd){
 const found=new Set();
 for(const m of String(text).matchAll(versionDirectory)){
  const dir=path.resolve(cwd,m[1].replace(/["']/g,''));
  if(existsSync(path.join(dir,'release.json')))found.add(path.basename(path.dirname(dir))+'@'+path.basename(dir));
 }
 return [...found];
}

function shellWritesReleased(command,cwd){
 if(!/library[\/\\]components[\/\\]/.test(command))return [];
 const text=command.replace(harmlessRedirects,' ');
 const hits=new Set();
 for(const m of text.matchAll(redirectTarget))for(const ref of releasedVersions(m[1],cwd))hits.add(ref);
 for(const segment of text.split(/&&|\|\||[;|]/)){
  const words=segment.trim().split(/\s+/);
  if(words[0]==='cp')for(const ref of releasedVersions(words.at(-1),cwd))hits.add(ref);
 }
 if(versionWriteTokens.test(text))for(const ref of releasedVersions(text,cwd))hits.add(ref);
 return [...hits];
}

const releasedReason=refs=>refs.join(', ')+(refs.length>1?' are':' is')+' released; released component versions never change. Copy the version to a new version directory, change that, and release it with component_release.';

// A tiered job's tool-written files, by their path inside the job, and the one tool that writes each: part_review
// writes review.json, part_render review/renders.json, photo_observe review/observations.json, photo_register
// registrations/<id>.json, placement_measure measurements/placements.json and photo_measure
// measurements/dimensions/<name>.json. The job is tiered when the
// workflow.json of the directory holding that path says target "tiered"; that target and files.review, which the
// audit requires to be review.json, cannot be changed by hand (workflowDecision). The files of other jobs stay
// hand-editable. A person can still change these files outside Claude Code.
const tieredToolFiles=[
 [/^review\.json$/i,'part_review','review.json in a tiered job is written only by part_review. Record the verdict with part_review, or ask the user to change it by hand.'],
 [/^review\/renders\.json$/i,'part_render','review/renders.json in a tiered job is written only by part_render. Run part_render, or ask the user to change it by hand.'],
 [/^review\/observations\.json$/i,'photo_observe','review/observations.json in a tiered job is written only by photo_observe. Record the observation with photo_observe, or ask the user to change it by hand.'],
 [/^registrations\/[^/]+\.json$/i,'photo_register','A registration in a tiered job is written only by photo_register, and never changes. Register the photo again under a new id with photo_register, or ask the user to change it by hand.'],
 [/^measurements\/placements\.json$/i,'placement_measure','measurements/placements.json in a tiered job is written only by placement_measure. Measure the housing again with placement_measure, or ask the user to change it by hand.'],
 [/^measurements\/dimensions\/[^/]+\.json$/i,'photo_measure','A dimension measurement in a tiered job is written only by photo_measure, and never changes. Measure again under a new name with photo_measure, or ask the user to change it by hand.'],
];
function tieredVerdictTool(file,cwd){
 const parts=path.resolve(cwd,String(file).replace(/["']/g,'')).split(/[\/\\]/);
 for(let depth=1;depth<=3&&depth<parts.length;depth++){
  const match=tieredToolFiles.find(([pattern])=>pattern.test(parts.slice(-depth).join('/')));
  if(match&&workflowTarget(path.join(path.sep,...parts.slice(0,-depth),'workflow.json'))==='tiered')return match[1];
 }
 return null;
}
const verdictReason=tool=>tieredToolFiles.find(([,owner])=>owner===tool)[2];

// The tools owning the tiered verdict files that a shell command writes: through a redirect, a cp destination, or a
// write command or a command substitution in a command that names the file. Paths are normalised first (pathWords).
function shellWritesVerdicts(command,cwd){
 if(!/review|registrations|measurements/i.test(command))return [];
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).map(file=>tieredVerdictTool(file,cwd)).filter(Boolean);
 const tools=new Set();
 for(const m of text.matchAll(redirectTarget))for(const tool of named(m[1]))tools.add(tool);
 for(const destination of cpDestinations(text))for(const tool of named(destination))tools.add(tool);
 if(versionWriteTokens.test(text)||substitutedTarget.test(text))for(const tool of named(text))tools.add(tool);
 return [...tools].sort();
}

export function decide(event){
 const tool=event?.tool_name,input=event?.tool_input??{},cwd=typeof event?.cwd==='string'?event.cwd:process.cwd();
 if(['Edit','Write','MultiEdit','NotebookEdit'].includes(tool)){
  const file=String(input.file_path??input.notebook_path??'');
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
  const releasedFile=releasedVersions(file,cwd);if(releasedFile.length)return {block:true,reason:releasedReason(releasedFile)};
  const resolved=path.resolve(cwd,file);
  const libraryFile=toolWrittenLibraryFiles.find(([pattern])=>pattern.test(resolved));
  if(libraryFile)return {block:true,reason:path.basename(file)+' in the library is written only by '+libraryFile[1]+'. Use the tool, or ask the user to change it by hand.'};
  const verdictTool=tieredVerdictTool(file,cwd);
  if(verdictTool)return {block:true,reason:verdictReason(verdictTool)};
  if(workflowFile.test(resolved))return workflowDecision(tool,input,file,cwd);
 }
 if(tool==='Bash'&&shellWritesReceipts(String(input.command??'')))return {block:true,reason:receiptReason};
 if(tool==='Bash'&&shellWritesTieredConfig(String(input.command??''),cwd))return {block:true,reason:tieredConfigReason};
 if(tool==='Bash'&&shellWritesEvidence(String(input.command??'')))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy, a library component review.json or library/sources/index.json). Use the PC-part tools instead, or ask the user to run it.'};
 if(tool==='Bash'){const refs=shellWritesReleased(String(input.command??''),cwd);if(refs.length)return {block:true,reason:releasedReason(refs)};}
 if(tool==='Bash'){
  const tools=shellWritesVerdicts(String(input.command??''),cwd);
  if(tools.length)return {block:true,reason:'This command appears to modify a tiered job\'s file that only a PC-part tool writes. Use '+tools.join(' or ')+' instead, or ask the user to run it.'};
 }
 return {block:false};
}

// Compare real paths: node resolves symlinks in import.meta.url but not in argv[1].
function isMain(){
 if(!process.argv[1])return false;
 try{return realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{return false;}
}

if(isMain()){
 let event;
 try{event=JSON.parse(readFileSync(0,'utf8'));}catch{process.exit(0);}
 const result=decide(event);
 if(result.block){process.stderr.write(result.reason+'\n');process.exit(2);}
 process.exit(0);
}

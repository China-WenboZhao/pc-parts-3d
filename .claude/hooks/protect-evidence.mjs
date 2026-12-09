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

// The source receipt fields that carry provenance and license. release.json takes its license from the receipts, so
// a receipt changed by hand could release restricted bytes as redistributable.
const RECEIPT_FIELDS=['license','sha256','store','file'];
const receiptKey=new RegExp('(^|\\W)('+RECEIPT_FIELDS.join('|')+')"');
const receiptReason='Source receipts in workflow.json (license, sha256, store, file) are written only by source_fetch, source_attach and source_import. Do not change them by hand; ask the user to.';
const receiptValues=state=>JSON.stringify((Array.isArray(state?.sources)?state.sources:[]).map(s=>RECEIPT_FIELDS.map(f=>s?.[f]??null)));

// Apply an Edit or MultiEdit to workflow.json as it is on disk and report whether any receipt field changes. A file
// that cannot be read or parsed, before or after, is left to the key check.
function editChangesReceipts(file,cwd,input){
 let before;
 try{
  before=readFileSync(path.resolve(cwd,file),'utf8');
 }catch{
  return false;
 }
 let after=before;
 for(const e of Array.isArray(input.edits)?input.edits:[input]){
  if(typeof e?.old_string!=='string'||typeof e?.new_string!=='string'||!e.old_string)continue;
  after=e.replace_all?after.split(e.old_string).join(e.new_string):after.replace(e.old_string,()=>e.new_string);
 }
 try{
  return receiptValues(JSON.parse(before))!==receiptValues(JSON.parse(after));
 }catch{
  return false;
 }
}

function workflowDecision(tool,input,file,cwd){
 if(tool==='Write')return {block:true,reason:'workflow.json is tool-managed; do not rewrite it whole. Use the PC-part tools, or Edit for targeted fixes to other fields.'};
 const texts=[input.old_string,input.new_string,...(Array.isArray(input.edits)?input.edits:[]).flatMap(e=>[e?.old_string,e?.new_string])];
 if(texts.some(t=>typeof t==='string'&&t.includes('ledger"')))return {block:true,reason:'The ledger anchor in workflow.json is written only by the PC-part tools. Never edit or remove it; a lost ledger must be restored by the user.'};
 if(texts.some(t=>typeof t==='string'&&receiptKey.test(t))||editChangesReceipts(file,cwd,input))return {block:true,reason:receiptReason};
 return {block:false};
}

// A shell command that writes workflow.json and mentions a receipt field or a license value.
const receiptWords=/\b(license|sha256|store|file)\b|redistributable|restricted/i;
function shellWritesReceipts(command){
 if(!/workflow\.json/i.test(command)||!receiptWords.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 return substitutedTarget.test(text)||[...text.matchAll(redirectTarget)].some(m=>workflowFile.test(m[1].replace(/["']/g,'')))||writeTokens.test(text);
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
// Like writeTokens, without cp: copying a released version is how a new version starts, so cp blocks only
// when its destination is inside a released version.
const versionWriteTokens=/\brm\b|\bmv\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;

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

// A tiered job's verdict files: part_review alone writes review.json and part_render alone writes review/renders.json.
// The job is tiered when the workflow.json beside review.json (or beside review/) says target "tiered". The verdicts
// of other jobs stay hand-editable. A person can still change these files outside Claude Code.
const verdictToken=/(?<![\w.-])((?:[^\s'"<>|;&()]*[\/\\])?review(?:[\/\\]renders)?\.json)(?=$|[\s'"<>|;&()])/gi;
function tieredVerdictTool(file,cwd){
 const resolved=path.resolve(cwd,String(file).replace(/["']/g,''));
 const renders=/[\/\\]review[\/\\]renders\.json$/i.test(resolved);
 if(!renders&&path.basename(resolved).toLowerCase()!=='review.json')return null;
 const job=renders?path.dirname(path.dirname(resolved)):path.dirname(resolved);
 let state;
 try{
  state=JSON.parse(readFileSync(path.join(job,'workflow.json'),'utf8'));
 }catch{
  return null;
 }
 return state?.target==='tiered'?(renders?'part_render':'part_review'):null;
}
const verdictReason=tool=>tool==='part_render'
 ?'review/renders.json in a tiered job is written only by part_render. Run part_render, or ask the user to change it by hand.'
 :'review.json in a tiered job is written only by part_review. Record the verdict with part_review, or ask the user to change it by hand.';

// The tools owning the tiered verdict files that a shell command writes: through a redirect, or through a write
// command or a command substitution in a command that names the file.
function shellWritesVerdicts(command,cwd){
 if(!/review/i.test(command))return [];
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>[...String(value).matchAll(verdictToken)].map(m=>tieredVerdictTool(m[1],cwd)).filter(Boolean);
 const tools=new Set();
 for(const m of text.matchAll(redirectTarget))for(const tool of named(m[1]))tools.add(tool);
 if(writeTokens.test(text)||substitutedTarget.test(text))for(const tool of named(text))tools.add(tool);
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
  if(workflowFile.test(file))return workflowDecision(tool,input,file,cwd);
 }
 if(tool==='Bash'&&shellWritesReceipts(String(input.command??'')))return {block:true,reason:receiptReason};
 if(tool==='Bash'&&shellWritesEvidence(String(input.command??'')))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy, a library component review.json or library/sources/index.json). Use the PC-part tools instead, or ask the user to run it.'};
 if(tool==='Bash'){const refs=shellWritesReleased(String(input.command??''),cwd);if(refs.length)return {block:true,reason:releasedReason(refs)};}
 if(tool==='Bash'){
  const tools=shellWritesVerdicts(String(input.command??''),cwd);
  if(tools.length)return {block:true,reason:'This command appears to modify a tiered job\'s verdict file (review.json or review/renders.json). Use '+tools.join(' or ')+' instead, or ask the user to run it.'};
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

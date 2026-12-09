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

function workflowDecision(tool,input){
 if(tool==='Write')return {block:true,reason:'workflow.json is tool-managed; do not rewrite it whole. Use the PC-part tools, or Edit for targeted fixes to other fields.'};
 const texts=[input.old_string,input.new_string,...(Array.isArray(input.edits)?input.edits:[]).flatMap(e=>[e?.old_string,e?.new_string])];
 if(texts.some(t=>typeof t==='string'&&t.includes('ledger"')))return {block:true,reason:'The ledger anchor in workflow.json is written only by the PC-part tools. Never edit or remove it; a lost ledger must be restored by the user.'};
 return {block:false};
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

export function decide(event){
 const tool=event?.tool_name,input=event?.tool_input??{},cwd=typeof event?.cwd==='string'?event.cwd:process.cwd();
 if(['Edit','Write','MultiEdit','NotebookEdit'].includes(tool)){
  const file=String(input.file_path??input.notebook_path??'');
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
  const releasedFile=releasedVersions(file,cwd);if(releasedFile.length)return {block:true,reason:releasedReason(releasedFile)};
  const resolved=path.resolve(cwd,file);
  const libraryFile=toolWrittenLibraryFiles.find(([pattern])=>pattern.test(resolved));
  if(libraryFile)return {block:true,reason:path.basename(file)+' in the library is written only by '+libraryFile[1]+'. Use the tool, or ask the user to change it by hand.'};
  if(workflowFile.test(file))return workflowDecision(tool,input);
 }
 if(tool==='Bash'&&shellWritesEvidence(String(input.command??'')))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy, a library component review.json or library/sources/index.json). Use the PC-part tools instead, or ask the user to run it.'};
 if(tool==='Bash'){const refs=shellWritesReleased(String(input.command??''),cwd);if(refs.length)return {block:true,reason:releasedReason(refs)};}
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

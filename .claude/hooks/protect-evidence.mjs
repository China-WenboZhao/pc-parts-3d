#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync,realpathSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const protectedPaths=[
 /(^|[\/\\])release\.json$/i,
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/i,
 /(^|[\/\\])registry[\/\\](calibration\.jsonl|review-policy\.json)$/i
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json/i;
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

export function decide(event){
 const tool=event?.tool_name,input=event?.tool_input??{};
 if(['Edit','Write','MultiEdit','NotebookEdit'].includes(tool)){
  const file=String(input.file_path??input.notebook_path??'');
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
  if(workflowFile.test(file))return workflowDecision(tool,input);
 }
 if(tool==='Bash'&&shellWritesEvidence(String(input.command??'')))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy). Use the PC-part tools instead, or ask the user to run it.'};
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

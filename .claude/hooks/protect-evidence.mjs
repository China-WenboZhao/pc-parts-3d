#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const protectedPaths=[
 /(^|[\/\\])release\.json$/,
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/,
 /(^|[\/\\])registry[\/\\](calibration\.jsonl|review-policy\.json)$/
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|calibration\.jsonl|review-policy\.json/;
const writeTokens=/>|\brm\b|\bmv\b|\bcp\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;

export function decide(event){
 const tool=event?.tool_name,input=event?.tool_input??{};
 if(['Edit','Write','MultiEdit','NotebookEdit'].includes(tool)){
  const file=String(input.file_path??input.notebook_path??'');
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, part_verify, budget_extend). Use the tool, or ask the user to change it by hand.'};
 }
 if(tool==='Bash'){
  const command=String(input.command??'');
  if(protectedNames.test(command)&&writeTokens.test(command))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl, registry calibration or review policy). Use the PC-part tools instead, or ask the user to run it.'};
 }
 return {block:false};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 let event;
 try{event=JSON.parse(readFileSync(0,'utf8'));}catch{process.exit(0);}
 const result=decide(event);
 if(result.block){process.stderr.write(result.reason+'\n');process.exit(2);}
 process.exit(0);
}

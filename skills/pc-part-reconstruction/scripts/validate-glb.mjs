import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {LAYOUT} from './paths.mjs';
const [file,out,packagePath]=process.argv.slice(2);
if(!out){console.error('Usage: node validate-glb.mjs JOB/'+LAYOUT.glb+' JOB/'+LAYOUT.format+' [gltf-validator-package-path]');process.exitCode=2;}
else{try{const require=createRequire(import.meta.url),validator=require(packagePath||'gltf-validator'),bytes=await readFile(file),report=await validator.validateBytes(new Uint8Array(bytes),{uri:file.split(/[\/\\]/).pop(),maxIssues:0});const receipt={tool:'Khronos glTF Validator',validatorVersion:report.validatorVersion,modelSha256:createHash('sha256').update(bytes).digest('hex'),errors:report.issues.numErrors,warnings:report.issues.numWarnings,infos:report.issues.numInfos,issueCounts:Object.fromEntries([...new Set(report.issues.messages.map(m=>m.code))].map(code=>[code,report.issues.messages.filter(m=>m.code===code).length])),severeMessages:report.issues.messages.filter(m=>m.severity<2)};await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({errors:receipt.errors,warnings:receipt.warnings,modelSha256:receipt.modelSha256}));if(receipt.errors||receipt.warnings)process.exitCode=1;}catch(e){console.error(e.message);process.exitCode=1;}}

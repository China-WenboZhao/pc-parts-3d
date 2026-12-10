import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,symlinkSync,mkdirSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {decide} from './protect-evidence.mjs';
import {LAYOUT} from '../../skills/pc-part-reconstruction/scripts/paths.mjs';
const hook=fileURLToPath(new URL('./protect-evidence.mjs',import.meta.url));
// A temporary folder in the OS temp folder, removed when the process exits.
const scratchRoots=[];
process.once('exit',()=>{for(const dir of scratchRoots)rmSync(dir,{recursive:true,force:true});});
const scratch=prefix=>{const dir=mkdtempSync(path.join(tmpdir(),prefix));scratchRoots.push(dir);return dir;};
let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const exitCode=(input,script=hook)=>{try{execFileSync(process.execPath,[script],{input,stdio:['pipe','pipe','pipe']});return 0;}catch(e){return e.status;}};
const bash=command=>decide({tool_name:'Bash',tool_input:{command}}).block;
test('Writing release.json is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/jobs/a/release.json'}}).block,true));
test('Editing the evidence ledger is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/a/evidence/evidence-ledger.jsonl'}}).block,true));
test('Editing ordinary job artifacts is allowed',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/a/spec/part.json'}}).block,false));
test('Shell deletion of the ledger is blocked',()=>assert.equal(bash('rm jobs/a/evidence/evidence-ledger.jsonl'),true));
test('Shell redirection into release.json is blocked',()=>assert.equal(bash('echo {} > jobs/a/release.json'),true));
test('git restore of the ledger is blocked',()=>assert.equal(bash('git restore jobs/a/evidence/evidence-ledger.jsonl'),true));
test('Reading evidence files is allowed',()=>assert.equal(bash('cat jobs/a/evidence/release.json && wc -l jobs/a/evidence/evidence-ledger.jsonl'),false));
test('Running the PC-part tools is allowed',()=>assert.equal(bash('node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_release --job jobs/a 2>&1'),false));
test('Hook process exits 2 when blocking',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'rm release.json'}})),2));
test('Hook process exits 0 when allowing',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'ls'}})),0));
test('Malformed hook input does not block unless it names a path under jobs/',()=>{
 assert.equal(exitCode('not json'),0);
 assert.equal(exitCode('{"tool_name":"Write","tool_input":{"file_path":"jobs/fan/a/evidence/review.json"'),2);
});
test('Hook run through a symlinked directory still blocks',()=>{
 const dir=scratch('pc-hook-link-'),linked=path.join(dir,'hooks');
 symlinkSync(path.dirname(hook),linked,'dir');
 const event=JSON.stringify({tool_name:'Bash',tool_input:{command:'rm release.json'}});
 assert.equal(exitCode(event,path.join(linked,'protect-evidence.mjs')),2);
});
test('Editing the workflow.json ledger anchor is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/a/workflow.json',old_string:'"ledger": {"entries": 3}',new_string:''}}).block,true));
test('MultiEdit of the workflow.json ledger anchor is blocked',()=>assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:'/repo/jobs/a/workflow.json',edits:[{old_string:'"target": "synthetic-old"',new_string:'"target": "synthetic-other"'},{old_string:'"ledger": {',new_string:'"x": {'}]}}).block,true));
test('Editing an unrelated workflow.json field is allowed',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/a/workflow.json',old_string:'"notes": "SYNTHETIC"',new_string:'"notes": "SYNTHETIC, edited"'}}).block,false));
test('Writing workflow.json is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/tmp/job/workflow.json',content:'{}'}}).block,true));
test('Protected names match case-insensitively',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/jobs/a/Release.json'}}).block,true));
test('Reading with stderr sent to /dev/null is allowed',()=>assert.equal(bash('cat jobs/a/evidence/release.json 2>/dev/null'),false));
test('Reading with stderr merged into stdout is allowed',()=>assert.equal(bash('jq . jobs/a/evidence/release.json 2>&1'),false));
test('An arrow function in a read-only one-liner is allowed',()=>assert.equal(bash('node -e "const f=x=>x" jobs/a/evidence/release.json'),false));
test('Appending to an unrelated file that mentions a protected name is allowed',()=>assert.equal(bash('echo note >> notes.md # about release.json'),false));
test('Appending to the ledger is blocked',()=>assert.equal(bash('printf x >> jobs/a/evidence/evidence-ledger.jsonl'),true));
test('Redirects to a partly quoted protected path are blocked',()=>{
 assert.equal(bash('echo {} > "$JOB"/release.json'),true);
 assert.equal(bash("printf x >> 'jobs/a/evidence/'evidence-ledger.jsonl"),true);
 assert.equal(bash('echo {} > "${D}"/RELEASE.json'),true);
});
test('Redirects into a command substitution naming a protected file are blocked',()=>assert.equal(bash('echo {} > $(echo jobs/a/evidence/release.json)'),true));
test('Renaming the workflow.json ledger key is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/jobs/a/workflow.json',old_string:'ledger": {',new_string:'xledger": {'}}).block,true));
// A temporary repository with one released and one unreleased SYNTHETIC standard version. A version is released
// once its evidence/release.json exists.
const repo=scratch('pc-hook-library-');
const released=path.join(repo,'library','standards','synthetic-header','1');
const draft=path.join(repo,'library','standards','synthetic-header','2');
mkdirSync(path.join(released,'evidence'),{recursive:true});
mkdirSync(path.join(draft,'evidence'),{recursive:true});
writeFileSync(path.join(released,'evidence','release.json'),'{}');
const inRepo=(tool,tool_input)=>decide({tool_name:tool,cwd:repo,tool_input}).block;
const bashInRepo=command=>inRepo('Bash',{command});
const RELEASED_REASON=/synthetic-header@1 is released; released standard versions never change\. Start a new version: copy standard\.json, core\.mjs, standard\.md one by one into library\/standards\/<id>\/<n\+1>\/, without evidence\/, change them there, and release it with standard_release\./;

test('Edits and new files inside a released standard version are blocked',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(released,'core.mjs'),old_string:'a',new_string:'b'}),true);
 assert.equal(inRepo('Write',{file_path:'library/standards/synthetic-header/1/standard.json',content:'{}'}),true);
 assert.equal(inRepo('Write',{file_path:path.join(released,'renders','x.png'),content:'x'}),true);
 assert.equal(inRepo('Write',{file_path:path.join(released,'notes.txt'),content:'x'}),true);
 assert.equal(inRepo('MultiEdit',{file_path:path.join(released,'standard.md'),edits:[{old_string:'a',new_string:'b'}]}),true);
 assert.equal(inRepo('NotebookEdit',{notebook_path:path.join(released,'renders','n.ipynb'),new_source:'x'}),true);
 for(const file of ['standard.json','core.mjs','renders/x.png','notes.txt'])
  assert.match(decide({tool_name:'Write',cwd:repo,tool_input:{file_path:'library/standards/synthetic-header/1/'+file,content:'x'}}).reason,RELEASED_REASON,file);
});
test('Editing an unreleased standard version is allowed',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(draft,'core.mjs'),old_string:'a',new_string:'b'}),false);
 assert.equal(inRepo('Edit',{file_path:'library/standards/synthetic-header/2/standard.json',old_string:'a',new_string:'b'}),false);
 assert.equal(inRepo('Write',{file_path:'library/standards/synthetic-header/2/standard.md',content:'x'}),false);
 assert.equal(inRepo('Write',{file_path:path.join(draft,'renders','oblique.png'),content:'x'}),false);
 assert.equal(inRepo('Write',{file_path:'library/standards/synthetic-header/3/standard.json',content:'{}'}),false);
});
test('Shell writes into a released standard version are blocked',()=>{
 assert.equal(bashInRepo('sed -i "" s/2.54/2.50/ library/standards/synthetic-header/1/core.mjs'),true);
 assert.equal(bashInRepo('echo x > library/standards/synthetic-header/1/notes.txt'),true);
 assert.equal(bashInRepo('rm -r '+released),true);
 assert.equal(bashInRepo('cp /tmp/x.png library/standards/synthetic-header/1/renders/'),true);
 assert.equal(bashInRepo('mv library/standards/synthetic-header/1/core.mjs /tmp/core.mjs'),true);
 assert.equal(bashInRepo('git checkout -- library/standards/synthetic-header/1/standard.json'),true);
 assert.match(decide({tool_name:'Bash',cwd:repo,tool_input:{command:'echo x > library/standards/synthetic-header/1/notes.txt'}}).reason,RELEASED_REASON);
});
test('Reading a released version and copying its files one by one to a new version are allowed',()=>{
 assert.equal(bashInRepo('cat library/standards/synthetic-header/1/core.mjs'),false);
 assert.equal(bashInRepo('ls -R library/standards/synthetic-header/1 2>&1'),false);
 assert.equal(bashInRepo('cp library/standards/synthetic-header/1/core.mjs /tmp/core.mjs'),false);
 assert.equal(bashInRepo('mkdir -p library/standards/synthetic-header/3 && cp library/standards/synthetic-header/1/standard.json library/standards/synthetic-header/3/'),false);
 assert.equal(bashInRepo('cp library/standards/synthetic-header/1/core.mjs library/standards/synthetic-header/1/standard.md library/standards/synthetic-header/3/'),false);
 assert.equal(bashInRepo('sed -i "" s/a/b/ library/standards/synthetic-header/2/core.mjs'),false);
});
test('A recursive copy of a released version into library/standards/ is blocked, naming the files to copy one by one without evidence/',()=>{
 const standards=path.join(repo,'library','standards');
 for(const [command,cwd] of [
  ['cp -R library/standards/synthetic-header/1 library/standards/synthetic-header/3',repo],
  ['cp -r library/standards/synthetic-header/1/ library/standards/synthetic-header/3',repo],
  ['cp -a library/standards/synthetic-header/1/. library/standards/synthetic-header/3/',repo],
  ['cp -Rp library/standards/synthetic-header/1/* library/standards/synthetic-header/3/',repo],
  ['cp --recursive library/standards/synthetic-header/1/evidence library/standards/synthetic-header/3/',repo],
  ['cp -R library/standards/synthetic-header library/standards/synthetic-header-copy',repo],
  ['mkdir -p library/standards/synthetic-header/3 && rsync -a library/standards/synthetic-header/1/ library/standards/synthetic-header/3/',repo],
  ['rsync -av --exclude renders '+released+'/ '+path.join(standards,'synthetic-header','3'),'/'],
  ['cp -R synthetic-header/1 synthetic-header/3',standards]
 ]){
  const r=decide({tool_name:'Bash',cwd,tool_input:{command}});
  assert.equal(r.block,true,command);
  assert.equal(r.reason,'This command copies the released standard version synthetic-header@1 with its evidence/ folder into library/standards/, so the new version would start with the old release record. Start a new version from its files alone: mkdir library/standards/synthetic-header/<n+1>/, copy standard.json, core.mjs, standard.md into it one by one (cp library/standards/synthetic-header/1/standard.json library/standards/synthetic-header/<n+1>/), without evidence/ or renders/, set version in standard.json to <n+1>, change what needs changing, and run standard_render, standard_review and standard_release.',command);
 }
 // A copy elsewhere, a copy of an unreleased version, and a copy of a folder of a released version other than
 // evidence/ stay allowed.
 for(const command of ['cp -R library/standards/synthetic-header/1 /tmp/synthetic-header-1','cp -R library/standards/synthetic-header/2 library/standards/synthetic-header/3','cp -R library/standards/synthetic-header/1/renders library/standards/synthetic-header/3/','cp -R library/standards/synthetic-header/1/{standard.json,core.mjs} library/standards/synthetic-header/3/'])
  assert.equal(bashInRepo(command),false,command);
});
test('A released version is recognised from the hook process with the event cwd',()=>{
 assert.equal(exitCode(JSON.stringify({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/standards/synthetic-header/1/core.mjs'}})),2);
 assert.equal(exitCode(JSON.stringify({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/standards/synthetic-header/2/core.mjs'}})),0);
});
test('cwd-relative paths to a standard version\'s evidence and to library/sources/index.json are blocked',()=>{
 assert.equal(decide({tool_name:'Edit',cwd:draft,tool_input:{file_path:'evidence/review.json',old_string:'a',new_string:'b'}}).block,true);
 assert.equal(decide({tool_name:'Write',cwd:path.join(draft,'renders'),tool_input:{file_path:'../evidence/review.lock',content:'x'}}).block,true);
 assert.equal(decide({tool_name:'Bash',cwd:draft,tool_input:{command:'echo {} > evidence/review.json'}}).block,true);
 assert.equal(decide({tool_name:'Write',cwd:path.join(repo,'library'),tool_input:{file_path:'standards/synthetic-header/2/evidence/deprecation.json',content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',cwd:path.join(repo,'library'),tool_input:{file_path:'sources/index.json',content:'{}'}}).block,true);
});
test('Absolute paths with /. or .. that resolve to protected library files are blocked; review.json.bak beside a draft is not',()=>{
 const dot=path.join(repo,'library')+'/./sources/index.json';
 const dotdot=path.join(repo,'library','standards','synthetic-new','1')+'/../1/evidence/review.json';
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:dot,content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:dotdot,content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:draft+'/./evidence/review.json',content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(draft,'renders')+'/../evidence/review.json',content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:released+'/renders/../core.mjs',content:'x'}}).block,true);
 assert.equal(bashInRepo('echo {} > library/standards/synthetic-header/2/review.json.bak'),false);
});
// Each file of a standard version's evidence/ folder and the tool its refusal names.
const STANDARD_EVIDENCE=[
 ['evidence/review.json','standard_review'],
 ['evidence/review.lock','standard_review'],
 ['evidence/release.json','standard_release'],
 ['evidence/deprecation.json','standard_deprecate'],
 ['evidence/other.json','the standard tools (standard_review, standard_release, standard_deprecate)']
];
test('Every file in a standard version\'s evidence/ folder is blocked for every write path, released or not, naming its tool; reads are allowed',()=>{
 for(const version of [draft,released])for(const [file,owner] of STANDARD_EVIDENCE){
  const target=path.join(version,file),rel=path.relative(repo,target),ref='synthetic-header@'+path.basename(version);
  const edit=decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}});
  assert.equal(edit.block,true,'Edit '+rel);
  assert.ok(edit.reason.includes(file+' in the standard version '+ref+' is written only by '+owner+'.'),'Edit '+rel+': '+edit.reason);
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).block,true,'Write '+rel);
  assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:target,edits:[{old_string:'a',new_string:'b'}]}}).block,true,'MultiEdit '+rel);
  assert.equal(decide({tool_name:'NotebookEdit',tool_input:{notebook_path:target,new_source:'x'}}).block,true,'NotebookEdit '+rel);
  assert.equal(inRepo('Write',{file_path:rel,content:'{}'}),true,'cwd-relative Write '+rel);
  assert.equal(decide({tool_name:'Write',cwd:version,tool_input:{file_path:file,content:'{}'}}).block,true,'Write from the version '+rel);
  for(const command of ['echo {} > '+rel,'printf x >> '+rel,'rm '+rel,'mv /tmp/x '+rel,'cp /tmp/x '+rel,'sed -i "" s/a/b/ '+rel,'tee '+rel+' < /tmp/x','node -e "require(\'fs\').writeFileSync(\''+rel+'\',\'{}\')"','git checkout -- '+rel,'git restore '+rel,'echo {} > $(echo '+rel+')','echo {} > library//standards/./synthetic-header/'+path.basename(version)+'/'+file]){
   const shell=decide({tool_name:'Bash',cwd:repo,tool_input:{command}});
   assert.equal(shell.block,true,command);
   assert.ok(shell.reason.includes('Use '+owner+' instead'),command+': '+shell.reason);
  }
  // Reading stays allowed, and so does copying a file away that is not name-protected anywhere.
  assert.equal(bashInRepo('cat '+rel),false,'cat '+rel);
  assert.equal(bashInRepo('jq . '+rel+' 2>&1'),false,'jq '+rel);
  if(!file.endsWith('release.json'))assert.equal(bashInRepo('cp '+rel+' /tmp/standard-evidence-backup'),false,'cp from '+rel);
 }
 // Removing the evidence folder is a write to every file in it.
 assert.equal(bashInRepo('rm -r library/standards/synthetic-header/2/evidence'),true);
 assert.equal(bashInRepo('git rm -r -q library/standards/synthetic-header/2/evidence'),true);
 assert.equal(bashInRepo('cp -R /tmp/evidence library/standards/synthetic-header/2/evidence'),true);
});
test('A shell refusal names the standard tools that write the evidence it touches',()=>{
 const reason=command=>decide({tool_name:'Bash',cwd:repo,tool_input:{command}}).reason;
 assert.match(reason('rm library/standards/synthetic-header/2/evidence/review.json library/standards/synthetic-header/2/evidence/deprecation.json'),/This command appears to modify the evidence\/ folder of the standard version synthetic-header@2, which only the standard tools write\. Use standard_deprecate or standard_review instead/);
 // A released version's evidence is refused with the tool that owns it, not with the released message.
 assert.match(reason('echo {} > library/standards/synthetic-header/1/evidence/release.json'),/standard version synthetic-header@1, which only the standard tools write\. Use standard_release instead/);
 assert.match(reason('rm -r library/standards/synthetic-header/2/evidence'),/Use the standard tools \(standard_review, standard_release, standard_deprecate\) instead/);
 assert.match(decide({tool_name:'Edit',tool_input:{file_path:path.join(released,'evidence','deprecation.json'),old_string:'a',new_string:'b'}}).reason,/evidence\/deprecation\.json in the standard version synthetic-header@1 is written only by standard_deprecate\./);
});
test('Files merely named like a standard\'s evidence, outside its evidence/ folder, stay writable',()=>{
 for(const file of ['library/standards/synthetic-header/2/review.json.bak','library/standards/synthetic-header/2/evidence.md','library/standards/synthetic-header/2/renders/evidence-notes.md','library/standards/synthetic-header/2/renders/review.lock','docs/standards/synthetic-header/2/evidence/review.json']){
  assert.equal(inRepo('Write',{file_path:file,content:'x'}),false,'Write '+file);
  assert.equal(bashInRepo('echo x > '+file),false,'redirect '+file);
  assert.equal(bashInRepo('rm '+file),false,'rm '+file);
 }
});
test('Writing the library sources index is blocked',()=>{
 assert.match(decide({tool_name:'Write',tool_input:{file_path:'/repo/library/sources/index.json',content:'{}'}}).reason,/index\.json in the library is written only by library_source_import/);
});
test('Every file under library/sources/, the library source bytes as well as the index, is blocked for every write path; reads are allowed',()=>{
 for(const file of ['library/sources/atx-specification-2-2.pdf','library/sources/notes.md','library/sources/index.json.bak','library/sources/new/page.html']){
  for(const tool of ['Edit','Write','MultiEdit'])assert.equal(inRepo(tool,{file_path:file,content:'x',old_string:'a',new_string:'b',edits:[{old_string:'a',new_string:'b'}]}),true,tool+' '+file);
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(repo,file),content:'x'}}).block,true,'absolute Write '+file);
  assert.equal(decide({tool_name:'Write',cwd:path.join(repo,'library','standards'),tool_input:{file_path:'../sources/'+path.basename(file),content:'x'}}).block,true,'Write from standards/ '+file);
  for(const command of ['echo {} > '+file,'printf x >> '+file,'rm '+file,'mv /tmp/x '+file,'cp /tmp/x '+file,'sed -i "" s/a/b/ '+file,'tee '+file+' < /tmp/x','node -e "require(\'fs\').writeFileSync(\''+file+'\',\'x\')"','git checkout -- '+file,'echo {} > $(echo '+file+')','echo {} > library//sources/./'+file.slice('library/sources/'.length)])
   assert.equal(bashInRepo(command),true,command);
  assert.equal(bashInRepo('cat '+file),false,'cat '+file);
  assert.equal(bashInRepo('shasum -a 256 '+file+' 2>&1'),false,'shasum '+file);
 }
 assert.match(decide({tool_name:'Write',cwd:repo,tool_input:{file_path:'library/sources/notes.md',content:'x'}}).reason,/notes\.md is in library\/sources\/, which holds the library source files and their index, and is written only by library_source_import\./);
 assert.match(decide({tool_name:'Bash',cwd:repo,tool_input:{command:'rm library/sources/atx-specification-2-2.pdf'}}).reason,/library\/sources\/.*written only by library_source_import/);
 assert.equal(bashInRepo('git rm -r -q library/sources'),true);
 assert.equal(bashInRepo('cp /tmp/x.pdf library/sources/'),true);
 // Copying a source away, staging it, and files merely named like the folder stay allowed.
 assert.equal(bashInRepo('cp library/sources/atx-specification-2-2.pdf /tmp/atx.pdf'),false);
 assert.equal(bashInRepo('git add library/sources'),false);
 assert.equal(bashInRepo('echo x > library/sources-notes.md'),false);
 assert.equal(inRepo('Write',{file_path:'library/standards/sources.mjs',content:'x'}),false);
});
test('Shell writes to a standard version\'s evidence or the sources index are blocked from the process cwd, reads are allowed',()=>{
 assert.equal(bash('echo {} > library/standards/synthetic-header/2/evidence/review.json'),true);
 assert.equal(bash('rm library/sources/index.json'),true);
 assert.equal(bash('cat library/standards/synthetic-header/2/evidence/review.json'),false);
 assert.equal(bash('jq .sources library/sources/index.json 2>&1'),false);
});
// SYNTHETIC jobs in the paths.mjs layout: one tiered and one with an unsupported target. Everything under a job's evidence/ and
// resources/ folders, evidence/release.json among them, is tool-written for every target; a directory is a job when
// it holds workflow.json.
const tieredJob=path.join(repo,'jobs','motherboard','synthetic-tiered');
const legacyJob=path.join(repo,'jobs','fan','synthetic-legacy');
for(const job of [tieredJob,legacyJob])mkdirSync(path.join(job,'evidence'),{recursive:true});
writeFileSync(path.join(tieredJob,'workflow.json'),JSON.stringify({schemaVersion:'1.0',target:'tiered'}));
writeFileSync(path.join(legacyJob,'workflow.json'),JSON.stringify({schemaVersion:'1.0',target:'synthetic-old'}));
// Each tool-written job file, the tool its refusal names, and whether the file name alone is protected anywhere
// (the ledger and release.json are, so their shell refusals give the name-based message).
const JOB_EVIDENCE=[
 ['evidence/evidence-ledger.jsonl',/observation_record/,true],
 ['evidence/evidence-ledger.lock',/observation_record/,true],
 ['evidence/review.json',/written only by part_review\./,false],
 ['evidence/review.lock',/written only by part_review\./,false],
 ['evidence/renders.json',/written only by part_render\./,false],
 ['evidence/observations.json',/written only by photo_observe\./,false],
 ['evidence/registrations/front-top.json',/written only by photo_register; a registration never changes/,false],
 ['evidence/measurements/placements.json',/written only by placement_measure\./,false],
 ['evidence/measurements/dimensions/sata-housing-length.json',/written only by photo_measure; a measurement never changes/,false],
 ['evidence/format.json',/written only by part_build\./,false],
 ['evidence/build.json',/written only by part_build\./,false],
 ['evidence/crops.json',/written only by photo_crop\./,false],
 ['evidence/crops.lock',/written only by photo_crop\./,false],
 ['evidence/notes.md',/written only by the PC-part tools\./,false],
 ['evidence/registrations/notes.md',/written only by photo_register/,false],
 ['resources/manual.pdf',/resources\/ folder and is written only by source_fetch, source_attach or source_import; a source file never changes\./,false],
 ['resources/front.png',/written only by source_fetch, source_attach or source_import/,false],
 ['resources/notes.md',/written only by source_fetch, source_attach or source_import/,false],
 ['evidence/release.json',/part_release/,true]
];
test('Every file under a job\'s evidence/ and resources/ folders, evidence/release.json among them, is blocked for every target and every write path, naming its tool',()=>{
 assert.equal(LAYOUT.release,'evidence/release.json');
 for(const job of [tieredJob,legacyJob])for(const [file,owner,named] of JOB_EVIDENCE){
  const target=path.join(job,file),rel=path.relative(repo,target);
  const edit=decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}});
  assert.equal(edit.block,true,'Edit '+rel);
  assert.match(edit.reason,owner,'Edit '+rel);
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).block,true,'Write '+rel);
  assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:target,edits:[{old_string:'a',new_string:'b'}]}}).block,true,'MultiEdit '+rel);
  assert.equal(inRepo('Write',{file_path:rel,content:'{}'}),true,'cwd-relative Write '+rel);
  assert.equal(decide({tool_name:'Write',cwd:path.join(job,'spec'),tool_input:{file_path:'../'+file,content:'{}'}}).block,true,'Write from spec/ '+rel);
  for(const command of ['echo {} > '+rel,'printf x >> '+rel,'rm '+rel,'mv /tmp/x '+rel,'cp /tmp/x '+rel,'sed -i "" s/a/b/ '+rel,'tee '+rel+' < /tmp/x','node -e "require(\'fs\').writeFileSync(\''+rel+'\',\'{}\')"','git checkout -- '+rel,'echo {} > $(echo '+rel+')'])
   assert.equal(bashInRepo(command),true,command);
  // Reading stays allowed, and so does copying a file that is not name-protected away.
  assert.equal(bashInRepo('cat '+rel),false,'cat '+rel);
  assert.equal(bashInRepo('jq . '+rel+' 2>&1'),false,'jq '+rel);
  if(!named)assert.equal(bashInRepo('cp '+rel+' /tmp/evidence-backup'),false,'cp from '+rel);
 }
 // Removing the evidence or resources folder, or a folder in it, is a write too.
 assert.equal(bashInRepo('rm -r jobs/fan/synthetic-legacy/evidence'),true);
 assert.equal(bashInRepo('rm -rf jobs/motherboard/synthetic-tiered/evidence/registrations'),true);
 assert.equal(bashInRepo('rm -r jobs/fan/synthetic-legacy/resources'),true);
 assert.equal(bashInRepo('git rm -r jobs/motherboard/synthetic-tiered/resources'),true);
});
test('A shell refusal names the tools that write the job evidence it touches',()=>{
 const reason=command=>decide({tool_name:'Bash',cwd:repo,tool_input:{command}}).reason;
 assert.match(reason('echo {} > jobs/motherboard/synthetic-tiered/evidence/observations.json'),/job's evidence\/ folder, which only the PC-part tools write\. Use photo_observe instead/);
 assert.match(reason('rm jobs/fan/synthetic-legacy/evidence/registrations/front-top.json'),/Use photo_register instead/);
 assert.match(reason('cp /tmp/x jobs/fan/synthetic-legacy/evidence/measurements/placements.json'),/Use placement_measure instead/);
 assert.match(reason('sed -i "" s/a/b/ jobs/fan/synthetic-legacy/evidence/review.json jobs/fan/synthetic-legacy/evidence/renders.json'),/Use part_render or part_review instead/);
 assert.match(reason('cp /tmp/x.pdf jobs/fan/synthetic-legacy/resources/manual.pdf'),/job's resources\/ folder, which only the PC-part tools write\. Use source_fetch, source_attach or source_import instead/);
 assert.match(reason('rm jobs/fan/synthetic-legacy/resources/manual.pdf jobs/fan/synthetic-legacy/evidence/review.json'),/job's evidence\/ or resources\/ folder, which only the PC-part tools write\. Use part_review or source_fetch, source_attach or source_import instead/);
});
test('Paths to job evidence are normalised before matching',()=>{
 for(const file of ['evidence//review.json','evidence/./review.json','./evidence/review.json','../synthetic-tiered/evidence/review.json','spec/../evidence/renders.json','evidence/registrations//front-top.json']){
  assert.equal(bashInRepo('echo {} > jobs/motherboard/synthetic-tiered/'+file),true,'redirect '+file);
  assert.equal(bashInRepo('node -e "require(\'fs\').writeFileSync(\'jobs/motherboard/synthetic-tiered/'+file+'\',\'{}\')"'),true,'node -e '+file);
  assert.equal(decide({tool_name:'Edit',tool_input:{file_path:path.join(tieredJob)+'/'+file,old_string:'a',new_string:'b'}}).block,true,'Edit '+file);
  assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/'+file),false,'cat '+file);
 }
 assert.equal(bashInRepo('cp /tmp/review-backup.json jobs/motherboard/synthetic-tiered/evidence//renders.json'),true);
 // The hook process reads cwd from the event.
 assert.equal(exitCode(JSON.stringify({tool_name:'Write',cwd:repo,tool_input:{file_path:'jobs/fan/synthetic-legacy/evidence/review.json',content:'{}'}})),2);
});
test('A job\'s spec/, work/, scripts/ and generated outputs stay editable, and so do evidence/ and resources/ folders outside a job',()=>{
 for(const job of [tieredJob,legacyJob])for(const file of ['spec/part.json','spec/knowledge.json','spec/components/local-fan/component.json','spec/components/local-fan/model.mjs','work/closeups/J1-oblique.png','work/crops/top-0-0-260-220.png','work/staged-manual.pdf','scripts/check-fit.mjs','output/model.glb','output/model.json']){
  const target=path.join(job,file),rel=path.relative(repo,target);
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).block,false,'Write '+rel);
  assert.equal(bashInRepo('echo {} > '+rel),false,'redirect '+rel);
 }
 const outside=path.join(repo,'docs','evidence','review.json');
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:outside,content:'{}'}}).block,false);
 assert.equal(bashInRepo('echo {} > docs/evidence/review.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(repo,'docs','resources','manual.pdf'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'work','resources','manual.pdf'),content:'x'}}).block,false);
 // output/ holds no tool-written record: release.json lives in evidence/, and a file that only resembles it is editable.
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'output','release.json.bak'),content:'{}'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'output','asset.json'),content:'{}'}}).block,false);
});
test('Edits and shell writes that change a workflow.json receipt license, sha256 or file are blocked',()=>{
 const job=path.join(repo,'jobs','motherboard','synthetic-receipts'),file=path.join(job,'workflow.json');
 mkdirSync(job,{recursive:true});
 const receipt={id:'manual',kind:'manufacturer_manual',file:'resources/manual.pdf',sha256:'1'.repeat(64),license:'restricted'};
 writeFileSync(file,JSON.stringify({schemaVersion:'1.0',target:'tiered',sources:[receipt]},null,2)+'\n');
 const edit=(old_string,new_string)=>decide({tool_name:'Edit',tool_input:{file_path:file,old_string,new_string}});
 assert.equal(edit('"license": "restricted"','"license": "redistributable"').block,true);
 assert.match(edit('"license": "restricted"','"license": "redistributable"').reason,/source receipts in workflow\.json \(kind, license, sha256, file\)/i);
 // The value alone, without its key, still changes the receipt on disk.
 assert.equal(edit('"restricted"','"redistributable"').block,true);
 assert.equal(edit('"file": "resources/manual.pdf"','"file": "resources/manual.png"').block,true);
 assert.equal(edit('"resources/manual.pdf"','"resources/other.pdf"').block,true);
 // Part of the value, compared on disk before and after the edit.
 assert.equal(edit('manual.pdf','other.pdf').block,true);
 assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:file,edits:[{old_string:'"tiered"',new_string:'"tiered"'},{old_string:'111',new_string:'222'}]}}).block,true);
 assert.equal(bashInRepo('sed -i "" s/restricted/redistributable/ jobs/motherboard/synthetic-receipts/workflow.json'),true);
 assert.equal(bashInRepo('node -e "const fs=require(\'fs\'),f=\'jobs/motherboard/synthetic-receipts/workflow.json\',s=JSON.parse(fs.readFileSync(f));s.sources[0].license=\'redistributable\';fs.writeFileSync(f,JSON.stringify(s))"'),true);
 // Other fields stay editable, and reading the receipts is allowed.
 assert.equal(edit('"schemaVersion": "1.0"','"schemaVersion": "1.0", "notes": "SYNTHETIC"').block,false);
 assert.equal(bashInRepo('jq .sources jobs/motherboard/synthetic-receipts/workflow.json'),false);
 assert.equal(bashInRepo('cp jobs/motherboard/synthetic-receipts/workflow.json /tmp/file-backup.json'),false);
 assert.equal(bashInRepo('cp /tmp/file-backup.json jobs/motherboard/synthetic-receipts/workflow.json'),true);
});
test('Edits and shell writes that change a workflow.json receipt kind are blocked; other fields stay editable',()=>{
 const job=path.join(repo,'jobs','motherboard','synthetic-kind'),file=path.join(job,'workflow.json');
 mkdirSync(job,{recursive:true});
 const receipt={id:'top',kind:'manufacturer_photo',file:'resources/top.png',sha256:'2'.repeat(64),license:'restricted'};
 writeFileSync(file,JSON.stringify({schemaVersion:'1.0',target:'tiered',notes:'SYNTHETIC',sources:[receipt]},null,2)+'\n');
 const edit=(old_string,new_string)=>decide({tool_name:'Edit',tool_input:{file_path:file,old_string,new_string}});
 // A photo restated as a drawing would give the dimensions citing it T2.
 const refused=edit('"kind": "manufacturer_photo"','"kind": "manufacturer_drawing"');
 assert.equal(refused.block,true);
 assert.match(refused.reason,/source receipts in workflow\.json \(kind, license, sha256, file\) are written only by source_fetch, source_attach and source_import/i);
 // The value alone, without its key, still changes the receipt on disk.
 assert.equal(edit('"manufacturer_photo"','"manufacturer_drawing"').block,true);
 assert.equal(edit('_photo','_drawing').block,true);
 assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:file,edits:[{old_string:'"SYNTHETIC"',new_string:'"SYNTHETIC 2"'},{old_string:'photo"',new_string:'cad"'}]}}).block,true);
 assert.equal(bashInRepo('sed -i "" s/manufacturer_photo/manufacturer_drawing/ jobs/motherboard/synthetic-kind/workflow.json'),true);
 assert.equal(bashInRepo('node -e "const fs=require(\'fs\'),f=\'jobs/motherboard/synthetic-kind/workflow.json\',s=JSON.parse(fs.readFileSync(f));s.sources[0].kind=\'manufacturer_cad\';fs.writeFileSync(f,JSON.stringify(s))"'),true);
 assert.equal(edit('"notes": "SYNTHETIC"','"notes": "SYNTHETIC, edited"').block,false);
 assert.equal(bashInRepo('jq ".sources[].kind" jobs/motherboard/synthetic-kind/workflow.json'),false);
});
test('A tiered job\'s workflow.json target cannot be changed by hand, so the audit keeps running its tiered gates',()=>{
 const job=path.join(repo,'jobs','motherboard','synthetic-tiered-config'),file=path.join(job,'workflow.json');
 mkdirSync(job,{recursive:true});
 writeFileSync(file,JSON.stringify({schemaVersion:'1.0',target:'tiered',notes:'SYNTHETIC',sources:[]},null,2)+'\n');
 const edit=(old_string,new_string)=>decide({tool_name:'Edit',tool_input:{file_path:file,old_string,new_string}});
 // Flipping the target away from tiered, which would skip the build, tier and stamped-review gates.
 assert.equal(edit('"target": "tiered"','"target": "synthetic-old"').block,true);
 assert.match(edit('"target": "tiered"','"target": "synthetic-old"').reason,/target of a tiered job's workflow\.json is fixed/);
 assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:file,edits:[{old_string:'"SYNTHETIC"',new_string:'"SYNTHETIC 2"'},{old_string:'"tiered"',new_string:'"synthetic-other"'}]}}).block,true);
 // Removing the target is a change too.
 assert.equal(edit('"target": "tiered",\n','').block,true);
 // An edit that leaves the file unparseable could hide the change, so it is blocked too.
 assert.equal(edit('"target": "tiered",','"target": "tiered"').block,true);
 // The same changes through the shell.
 assert.equal(bashInRepo('sed -i "" s/tiered/synthetic-old/ jobs/motherboard/synthetic-tiered-config/workflow.json'),true);
 assert.equal(bashInRepo('node -e "const fs=require(\'fs\'),f=\'jobs/motherboard/synthetic-tiered-config/workflow.json\',s=JSON.parse(fs.readFileSync(f));s.target=\'synthetic-old\';fs.writeFileSync(f,JSON.stringify(s))"'),true);
 // Other fields of a tiered job, and the target of a non-tiered job, stay editable.
 assert.equal(edit('"notes": "SYNTHETIC"','"notes": "SYNTHETIC, edited"').block,false);
 assert.equal(bashInRepo('jq .target jobs/motherboard/synthetic-tiered-config/workflow.json'),false);
 // cp writes only its destination: copying the file away reads it, copying onto it is a write.
 assert.equal(bashInRepo('cp jobs/motherboard/synthetic-tiered-config/workflow.json /tmp/model-backup.json'),false);
 assert.equal(bashInRepo('cp /tmp/model-backup.json jobs/motherboard/synthetic-tiered-config/workflow.json'),true);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:path.join(legacyJob,'workflow.json'),old_string:'"target":"synthetic-old"',new_string:'"target":"synthetic-other"'}}).block,false);
});
test('A job is any directory holding workflow.json: a job inside another job\'s folder is protected, a folder named evidence/ elsewhere in a job is not',()=>{
 const inner=path.join(tieredJob,'work','synthetic-inner');
 mkdirSync(path.join(inner,'evidence'),{recursive:true});
 writeFileSync(path.join(inner,'workflow.json'),JSON.stringify({schemaVersion:'1.0',target:'synthetic-other'}));
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(inner,'evidence','review.json'),content:'{}'}}).block,true);
 assert.equal(bashInRepo('echo {} > '+path.relative(repo,path.join(inner,'evidence','release.json'))),true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'work','evidence','notes.md'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'spec','evidence','review.json'),content:'{}'}}).block,false);
});
// The scratch repository holds the hook's path, .claude/hooks/protect-evidence.mjs, which is how the recursive
// deletion rule recognises a repository.
mkdirSync(path.join(repo,'.claude','hooks'),{recursive:true});
writeFileSync(path.join(repo,'.claude','hooks','protect-evidence.mjs'),'// SYNTHETIC marker of a repository for the hook tests\n');
const DELETION=/recursively\. Agents never delete a job, the library or anything under them recursively, except a job's work\/ or output\/ folder, which the tools regenerate\. Ask the user: they can run the command themselves by typing it after ! in the prompt\./;
test('Recursive deletion of a job, the library or anything under them is blocked, cwd-relative paths included, and the refusal says to ask the user',()=>{
 const job='jobs/motherboard/synthetic-tiered';
 for(const [command,cwd] of [
  ['rm -r '+job,repo],['rm -rf '+job+'/spec',repo],['rm -R jobs',repo],['rm --recursive library/standards/synthetic-header/2',repo],['rm -fr library',repo],
  ['rm -rf -- '+job+'/spec/../evidence',repo],['git rm -r -q '+job+'/spec',repo],['git -C '+job+' rm -r spec',repo],['find '+job+' -name "*.json" -delete',repo],
  ['find jobs -type f -exec rm {} +',repo],['rm -rf *',repo],['rm -rf j*',repo],['rm -rf .',repo],['rm -rf '+repo,'/'],
  ['rm -rf .',tieredJob],['rm -rf spec',tieredJob],['rm -rf ../synthetic-tiered',tieredJob],['find . -delete',path.join(repo,'library')],
  ['ls && sudo rm -rf '+job,repo],['for d in a b; do rm -r '+job+'/$d; done',repo],['xargs rm -rf '+job+' < /dev/null',repo]
 ]){
  const r=decide({tool_name:'Bash',cwd,tool_input:{command}});
  assert.equal(r.block,true,command+' in '+cwd);
  assert.match(r.reason,DELETION,command);
 }
 assert.match(decide({tool_name:'Bash',cwd:repo,tool_input:{command:'rm -rf '+job+'/spec'}}).reason,/^This command deletes jobs\/motherboard\/synthetic-tiered\/spec recursively\./);
 // The hook's own repository, and the folders above it.
 const hookRepo=path.resolve(path.dirname(hook),'..','..');
 for(const target of [hookRepo,path.dirname(hookRepo),path.join(hookRepo,'jobs'),path.join(hookRepo,'library','standards')])assert.equal(bash('rm -rf '+target),true,target);
 // The hook process exits 2.
 assert.equal(exitCode(JSON.stringify({tool_name:'Bash',cwd:repo,tool_input:{command:'rm -rf '+job}})),2);
});
test('Recursive deletion of a job\'s work/ or output/ stays allowed, and so do non-recursive deletions and folders outside a repository',()=>{
 const job='jobs/motherboard/synthetic-tiered';
 for(const [command,cwd] of [
  ['rm -r '+job+'/work',repo],['rm -rf '+job+'/output',repo],['rm -rf '+job+'/work/closeups '+job+'/output/model.glb',repo],['rm -rf work output',tieredJob],
  ['rm -rf closeups',path.join(tieredJob,'work')],['find '+job+'/work -name "*.png" -delete',repo],['git rm -r --cached '+job+'/output',repo],
  ['rm '+job+'/spec/notes.md',repo],['rm -rf node_modules/.cache docs/old',repo],['rm -rf '+path.join(tieredJob,'work','*'),'/']
 ])assert.equal(decide({tool_name:'Bash',cwd,tool_input:{command}}).block,false,command+' in '+cwd);
 // An OS temp folder that is no repository: jobs/ and library/ in it are ordinary folders.
 const outside=scratch('pc-hook-outside-');
 mkdirSync(path.join(outside,'jobs','fan','a'),{recursive:true});
 mkdirSync(path.join(outside,'library','standards'),{recursive:true});
 for(const command of ['rm -rf jobs library','rm -rf '+path.join(outside,'jobs'),'find . -delete','rm -rf '+outside])assert.equal(decide({tool_name:'Bash',cwd:outside,tool_input:{command}}).block,false,command);
 // A job folder named work or output elsewhere, and a glob for the folder, are not a job's work/ or output/.
 assert.equal(bashInRepo('rm -rf jobs/work'),true);
 assert.equal(bashInRepo('rm -rf '+job+'/w*'),true);
 // A command that only mentions rm -r is no deletion.
 assert.equal(bashInRepo('git commit -m "SYNTHETIC: refuse rm -rf jobs; allow work/"'),false);
 assert.equal(bashInRepo('echo rm -rf jobs'),false);
});
test('With the cwd inside a released version or a job\'s evidence/, writes outside it are allowed and writes to its files stay blocked',()=>{
 for(const command of ['rm /tmp/synthetic-x','mv /tmp/synthetic-a /tmp/synthetic-b','cp /tmp/synthetic-a /tmp/synthetic-b','echo x > /tmp/synthetic-y','rm -f /tmp/synthetic-x 2>/dev/null','tee /tmp/synthetic-y < /tmp/synthetic-x'])
  for(const cwd of [released,path.join(released,'renders'),path.join(tieredJob,'evidence')])assert.equal(decide({tool_name:'Bash',cwd,tool_input:{command}}).block,false,command+' in '+cwd);
 for(const command of ['rm notes.txt','sed -i "" s/a/b/ core.mjs','mv core.mjs /tmp/core.mjs','rm /tmp/synthetic-x notes.txt','tee notes.txt < /tmp/x'])
  assert.match(decide({tool_name:'Bash',cwd:released,tool_input:{command}}).reason,RELEASED_REASON,command);
 for(const command of ['rm review.json','sed -i "" s/a/b/ renders.json','mv /tmp/x observations.json'])
  assert.equal(decide({tool_name:'Bash',cwd:path.join(tieredJob,'evidence'),tool_input:{command}}).block,true,command);
 // The same in library/sources/.
 const sources=path.join(repo,'library','sources');
 mkdirSync(sources,{recursive:true});
 assert.equal(decide({tool_name:'Bash',cwd:sources,tool_input:{command:'rm /tmp/synthetic-x'}}).block,false);
 assert.equal(decide({tool_name:'Bash',cwd:sources,tool_input:{command:'rm atx-specification-2-2.pdf'}}).block,true);
});
test('Every per-file rule the hook had before the job layout is covered by the evidence/ rule, for every target',()=>{
 // Before: a tiered job's review.json, review/renders.json, review/observations.json, registrations/*.json,
 // measurements/placements.json and measurements/dimensions/*.json, and release.json and the ledger by name.
 // Each of those files now lives under evidence/, and a job with any other target gets the same rules.
 const before=['evidence/review.json','evidence/renders.json','evidence/observations.json','evidence/registrations/front-top.json','evidence/measurements/placements.json','evidence/measurements/dimensions/sata-housing-length.json','evidence/evidence-ledger.jsonl','evidence/release.json'];
 for(const job of [tieredJob,legacyJob])for(const file of before){
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(job,file),content:'{}'}}).block,true,job+' '+file);
  assert.equal(bashInRepo('echo {} > '+path.relative(repo,path.join(job,file))),true,job+' '+file);
 }
 // The name-based rules still hold anywhere, in a job or not.
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/anywhere/release.json',content:'{}'}}).block,true);
 assert.equal(bash('rm /repo/anywhere/evidence-ledger.lock'),true);
});
// Fail closed. A copy of the hook in a temporary repository without skills/ cannot load paths.mjs, so it cannot tell
// a job's tool-written files from the rest.
function bareHook(){
 const bare=scratch('pc-hook-bare-'),script=path.join(bare,'.claude','hooks','protect-evidence.mjs');
 mkdirSync(path.dirname(script),{recursive:true});
 copyFileSync(hook,script);
 const run=event=>{try{execFileSync(process.execPath,[script],{input:JSON.stringify({cwd:bare,...event}),stdio:['pipe','pipe','pipe']});return {status:0,stderr:''};}catch(e){return {status:e.status,stderr:String(e.stderr)};}};
 const edit=file=>run({tool_name:'Edit',tool_input:{file_path:file,old_string:'a',new_string:'b'}}).status;
 const shell=(command,cwd=bare)=>run({tool_name:'Bash',cwd,tool_input:{command}}).status;
 return {bare,run,edit,shell};
}
test('When paths.mjs cannot be loaded the hook blocks every write under jobs/ and keeps the rules that need no layout',()=>{
 const {bare,run,edit,shell}=bareHook();
 // Every write under jobs/, even to a file the layout leaves editable.
 const refused=run({tool_name:'Edit',tool_input:{file_path:'jobs/fan/a/spec/part.json',old_string:'a',new_string:'b'}});
 assert.equal(refused.status,2);
 assert.match(refused.stderr,/paths\.mjs failed to load: .*blocks every write under jobs\//);
 assert.equal(run({tool_name:'Write',tool_input:{file_path:path.join(bare,'jobs','fan','a','work','a.png'),content:'x'}}).status,2);
 assert.equal(run({tool_name:'NotebookEdit',tool_input:{notebook_path:'jobs/fan/a/work/n.ipynb',new_source:'x'}}).status,2);
 for(const command of ['rm -r jobs/fan/a','echo x > jobs/fan/a/work/n.txt','cp /tmp/x jobs/fan/a/resources/manual.pdf','cd jobs/fan/a && sed -i "" s/a/b/ spec/part.json','node -e "require(\'fs\').writeFileSync(\'jobs/fan/a/spec/part.json\',\'{}\')"'])assert.equal(shell(command),2,command);
 assert.equal(shell('echo x > notes.txt',path.join(bare,'jobs','fan','a')),2);
 // Reads, and writes outside jobs/, stay allowed.
 assert.equal(edit('docs/notes.md'),0);
 for(const command of ['cat jobs/fan/a/evidence/review.json','ls jobs','echo x > docs/n.txt','jq . jobs/fan/a/workflow.json 2>&1'])assert.equal(shell(command),0,command);
 // The rules that need no layout still hold.
 assert.equal(edit('library/sources/index.json'),2);
 assert.equal(shell('rm release.json'),2);
 assert.equal(shell('rm library/sources/atx-specification-2-2.pdf'),2);
});
test('When paths.mjs cannot be loaded a standard version\'s evidence/ and a released version stay blocked, and an unreleased version stays editable',()=>{
 const {bare,run,edit,shell}=bareHook();
 const version=path.join(bare,'library','standards','synthetic-header','1');
 mkdirSync(path.join(version,'evidence'),{recursive:true});
 writeFileSync(path.join(version,'evidence','release.json'),'{}');
 // Without STANDARD_LAYOUT the refusal names the standard tools together.
 for(const file of ['library/standards/synthetic-header/2/evidence/review.json','library/standards/synthetic-header/2/evidence/deprecation.json']){
  const refused=run({tool_name:'Write',tool_input:{file_path:file,content:'{}'}});
  assert.equal(refused.status,2,file);
  assert.match(refused.stderr,/written only by the standard tools \(standard_review, standard_release, standard_deprecate\)/,file);
 }
 assert.equal(shell('rm library/standards/synthetic-header/2/evidence/review.lock'),2);
 const releasedEdit=run({tool_name:'Edit',tool_input:{file_path:'library/standards/synthetic-header/1/core.mjs',old_string:'a',new_string:'b'}});
 assert.equal(releasedEdit.status,2);
 assert.match(releasedEdit.stderr,/synthetic-header@1 is released; released standard versions never change/);
 assert.equal(shell('echo x > library/standards/synthetic-header/1/notes.txt'),2);
 assert.equal(edit('library/standards/synthetic-header/2/core.mjs'),0);
 assert.equal(shell('sed -i "" s/a/b/ library/standards/synthetic-header/2/standard.json'),0);
 assert.equal(shell('cp library/standards/synthetic-header/1/core.mjs library/standards/synthetic-header/3/'),0);
 assert.equal(shell('cp -R library/standards/synthetic-header/1 library/standards/synthetic-header/3'),2);
 assert.equal(shell('cat library/standards/synthetic-header/1/evidence/release.json'),0);
});
test('A call the hook throws on while classifying is blocked under jobs/ and allowed elsewhere',()=>{
 const flaky=file=>{let calls=0;return {toString(){if(calls++===0)throw Error('SYNTHETIC classification failure');return file;}};};
 const refused=decide({tool_name:'Write',tool_input:{file_path:flaky('/repo/jobs/fan/a/spec/part.json'),content:'x'}});
 assert.equal(refused.block,true);
 assert.match(refused.reason,/SYNTHETIC classification failure.*blocks every write under jobs\//);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:flaky('/repo/docs/notes.md'),content:'x'}}).block,false);
});
console.log(passed+' evidence-protection hook tests passed');

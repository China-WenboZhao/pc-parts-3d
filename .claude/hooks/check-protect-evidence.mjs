import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,symlinkSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {decide} from './protect-evidence.mjs';
const hook=fileURLToPath(new URL('./protect-evidence.mjs',import.meta.url));
let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const exitCode=(input,script=hook)=>{try{execFileSync(process.execPath,[script],{input,stdio:['pipe','pipe','pipe']});return 0;}catch(e){return e.status;}};
const bash=command=>decide({tool_name:'Bash',tool_input:{command}}).block;
test('Writing release.json is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/jobs/a/release.json'}}).block,true));
test('Editing the evidence ledger is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/evidence-ledger.jsonl'}}).block,true));
test('Writing the review policy is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/registry/review-policy.json'}}).block,true));
test('Editing ordinary job artifacts is allowed',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/review.json'}}).block,false));
test('Shell deletion of the ledger is blocked',()=>assert.equal(bash('rm poc/A/evidence-ledger.jsonl'),true));
test('Shell redirection into release.json is blocked',()=>assert.equal(bash('echo {} > jobs/a/release.json'),true));
test('git restore of the ledger is blocked',()=>assert.equal(bash('git restore poc/A/evidence-ledger.jsonl'),true));
test('Reading evidence files is allowed',()=>assert.equal(bash('cat poc/A/release.json && wc -l poc/A/evidence-ledger.jsonl'),false));
test('Running the PC-part tools is allowed',()=>assert.equal(bash('node skills/pc-part-reconstruction/scripts/agent-tools.mjs call part_release --job poc/A 2>&1'),false));
test('Hook process exits 2 when blocking',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'rm release.json'}})),2));
test('Hook process exits 0 when allowing',()=>assert.equal(exitCode(JSON.stringify({tool_name:'Bash',tool_input:{command:'ls'}})),0));
test('Malformed hook input does not block',()=>assert.equal(exitCode('not json'),0));
test('Hook run through a symlinked directory still blocks',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'pc-hook-link-')),linked=path.join(dir,'hooks');
 symlinkSync(path.dirname(hook),linked,'dir');
 const event=JSON.stringify({tool_name:'Bash',tool_input:{command:'rm release.json'}});
 assert.equal(exitCode(event,path.join(linked,'protect-evidence.mjs')),2);
});
test('Editing the workflow.json ledger anchor is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/workflow.json',old_string:'"ledger": {"entries": 3}',new_string:''}}).block,true));
test('MultiEdit of the workflow.json ledger anchor is blocked',()=>assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:'/repo/poc/A/workflow.json',edits:[{old_string:'"target": "dimensioned"',new_string:'"target": "visual_reference"'},{old_string:'"ledger": {',new_string:'"x": {'}]}}).block,true));
test('Editing an unrelated workflow.json field is allowed',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/workflow.json',old_string:'"review": "review.json"',new_string:'"review": "review-v2.json"'}}).block,false));
test('Writing workflow.json is blocked',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/tmp/job/workflow.json',content:'{}'}}).block,true));
test('Protected names match case-insensitively',()=>assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/jobs/a/Release.json'}}).block,true));
test('Reading with stderr sent to /dev/null is allowed',()=>assert.equal(bash('cat poc/A/release.json 2>/dev/null'),false));
test('Reading with stderr merged into stdout is allowed',()=>assert.equal(bash('jq . poc/A/release.json 2>&1'),false));
test('An arrow function in a read-only one-liner is allowed',()=>assert.equal(bash('node -e "const f=x=>x" poc/A/release.json'),false));
test('Appending to an unrelated file that mentions a protected name is allowed',()=>assert.equal(bash('echo note >> notes.md # about release.json'),false));
test('Appending to the ledger is blocked',()=>assert.equal(bash('printf x >> poc/A/evidence-ledger.jsonl'),true));
test('Redirects to a partly quoted protected path are blocked',()=>{
 assert.equal(bash('echo {} > "$JOB"/release.json'),true);
 assert.equal(bash("printf x >> 'poc/A/'evidence-ledger.jsonl"),true);
 assert.equal(bash('echo {} > "${D}"/RELEASE.json'),true);
});
test('Redirects into a command substitution naming a protected file are blocked',()=>assert.equal(bash('echo {} > $(echo poc/A/release.json)'),true));
test('Renaming the workflow.json ledger key is blocked',()=>assert.equal(decide({tool_name:'Edit',tool_input:{file_path:'/repo/poc/A/workflow.json',old_string:'ledger": {',new_string:'xledger": {'}}).block,true));
// A temporary repository with one released and one unreleased SYNTHETIC component version.
const repo=mkdtempSync(path.join(tmpdir(),'pc-hook-library-'));
const released=path.join(repo,'library','components','synthetic-header','1.0.0');
const draft=path.join(repo,'library','components','synthetic-header','1.1.0');
mkdirSync(released,{recursive:true});
mkdirSync(draft,{recursive:true});
writeFileSync(path.join(released,'release.json'),'{}');
const inRepo=(tool,tool_input)=>decide({tool_name:tool,cwd:repo,tool_input}).block;
const bashInRepo=command=>inRepo('Bash',{command});

test('Edits and new files inside a released component version are blocked',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(released,'mating.mjs'),old_string:'a',new_string:'b'}),true);
 assert.equal(inRepo('Write',{file_path:path.join(released,'golden','combo-0-oblique.png'),content:'x'}),true);
 assert.equal(inRepo('Write',{file_path:'library/components/synthetic-header/1.0.0/component.json',content:'{}'}),true);
 assert.match(decide({tool_name:'Edit',cwd:repo,tool_input:{file_path:path.join(released,'review.json')}}).reason,/synthetic-header@1\.0\.0 is released; released component versions never change/);
});
test('Editing an unreleased component version is allowed',()=>{
 assert.equal(inRepo('Edit',{file_path:path.join(draft,'mating.mjs'),old_string:'a',new_string:'b'}),false);
 assert.equal(inRepo('Write',{file_path:'library/components/synthetic-header/1.1.0/component.json',content:'{}'}),false);
});
test('Shell writes into a released component version are blocked',()=>{
 assert.equal(bashInRepo('sed -i "" s/2.54/2.50/ library/components/synthetic-header/1.0.0/mating.mjs'),true);
 assert.equal(bashInRepo('echo x > library/components/synthetic-header/1.0.0/notes.txt'),true);
 assert.equal(bashInRepo('rm -r '+released),true);
 assert.equal(bashInRepo('cp /tmp/x.png library/components/synthetic-header/1.0.0/golden/'),true);
});
test('Reading a released version and copying it to a new version are allowed',()=>{
 assert.equal(bashInRepo('cat library/components/synthetic-header/1.0.0/mating.mjs'),false);
 assert.equal(bashInRepo('cp -R library/components/synthetic-header/1.0.0 library/components/synthetic-header/1.2.0'),false);
 assert.equal(bashInRepo('sed -i "" s/a/b/ library/components/synthetic-header/1.1.0/mating.mjs'),false);
});
test('A released version is recognised from the hook process with the event cwd',()=>{
 const event=JSON.stringify({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/components/synthetic-header/1.0.0/mating.mjs'}});
 assert.equal(exitCode(event),2);
});
test('cwd-relative paths to library review.json and sources/index.json are blocked',()=>{
 assert.equal(decide({tool_name:'Edit',cwd:draft,tool_input:{file_path:'review.json',old_string:'a',new_string:'b'}}).block,true);
 assert.equal(decide({tool_name:'Write',cwd:path.join(repo,'library'),tool_input:{file_path:'sources/index.json',content:'{}'}}).block,true);
});
test('Absolute paths with /. or .. that resolve to protected library files are blocked; index.json.bak is not blocked',()=>{
 const dot=path.join(repo,'library')+'/./sources/index.json';
 const dotdot=path.join(repo,'library','components','synthetic-new','1.0.0')+'/../1.0.0/review.json';
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:dot,content:'{}'}}).block,true);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:dotdot,content:'{}'}}).block,true);
 assert.equal(bash('echo {} > library/sources/index.json.bak'),false);
});
test('Writing a library component review.json is blocked',()=>{
 const result=inRepo('Write',{file_path:path.join(draft,'review.json'),content:'{}'});
 assert.equal(result,true);
 assert.match(decide({tool_name:'Edit',cwd:repo,tool_input:{file_path:'library/components/synthetic-header/1.1.0/review.json',old_string:'a',new_string:'b'}}).reason,/review\.json in the library is written only by component_review/);
});
test('Writing the library sources index is blocked',()=>{
 assert.match(decide({tool_name:'Write',tool_input:{file_path:'/repo/library/sources/index.json',content:'{}'}}).reason,/index\.json in the library is written only by library_source_import/);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:'/repo/library/sources/notes.md',content:'x'}}).block,false);
});
test('Shell writes to a component review or the sources index are blocked, reads are allowed',()=>{
 assert.equal(bash('echo {} > library/components/synthetic-header/1.1.0/review.json'),true);
 assert.equal(bash('rm library/sources/index.json'),true);
 assert.equal(bash('cat library/components/synthetic-header/1.1.0/review.json'),false);
 assert.equal(bash('jq .sources library/sources/index.json 2>&1'),false);
});
// SYNTHETIC jobs: one tiered, whose verdict files only part_review and part_render write, and one legacy job.
const tieredJob=path.join(repo,'jobs','motherboard','synthetic-tiered');
const legacyJob=path.join(repo,'jobs','fan','synthetic-legacy');
mkdirSync(path.join(tieredJob,'review'),{recursive:true});
mkdirSync(legacyJob,{recursive:true});
writeFileSync(path.join(tieredJob,'workflow.json'),JSON.stringify({schemaVersion:'1.0',target:'tiered'}));
writeFileSync(path.join(legacyJob,'workflow.json'),JSON.stringify({schemaVersion:'1.0',target:'dimensioned'}));
test('A tiered job\'s review.json and review/renders.json are blocked; a non-tiered job\'s review.json stays editable',()=>{
 for(const file of ['review.json','review/renders.json']){
  const target=path.join(tieredJob,file);
  assert.equal(decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}}).block,true,'Edit '+file);
  assert.equal(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).block,true,'Write '+file);
  assert.equal(inRepo('Write',{file_path:'jobs/motherboard/synthetic-tiered/'+file,content:'{}'}),true,'cwd-relative Write '+file);
  assert.equal(bashInRepo('node -e "require(\'fs\').writeFileSync(\'jobs/motherboard/synthetic-tiered/'+file+'\',\'{}\')"'),true,'node -e '+file);
 }
 assert.match(decide({tool_name:'Edit',tool_input:{file_path:path.join(tieredJob,'review.json'),old_string:'a',new_string:'b'}}).reason,/part_review/);
 assert.match(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'review','renders.json'),content:'{}'}}).reason,/part_render/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/review.json jobs/motherboard/synthetic-tiered/review/renders.json'),false);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:path.join(legacyJob,'review.json'),old_string:'a',new_string:'b'}}).block,false);
 assert.equal(bashInRepo('echo {} > jobs/fan/synthetic-legacy/review.json'),false);
});
test('Edits and shell writes that change a workflow.json receipt license, sha256, store or file are blocked',()=>{
 const job=path.join(repo,'jobs','motherboard','synthetic-receipts'),file=path.join(job,'workflow.json');
 mkdirSync(job,{recursive:true});
 const receipt={id:'manual',kind:'manufacturer_manual',file:null,store:true,sha256:'1'.repeat(64),license:'restricted'};
 writeFileSync(file,JSON.stringify({schemaVersion:'1.0',target:'tiered',files:{review:'review.json'},sources:[receipt]},null,2)+'\n');
 const edit=(old_string,new_string)=>decide({tool_name:'Edit',tool_input:{file_path:file,old_string,new_string}});
 assert.equal(edit('"license": "restricted"','"license": "redistributable"').block,true);
 assert.match(edit('"license": "restricted"','"license": "redistributable"').reason,/source receipts/i);
 // The value alone, without its key, still changes the receipt on disk.
 assert.equal(edit('"restricted"','"redistributable"').block,true);
 assert.equal(edit('"store": true','"store": false').block,true);
 assert.equal(edit('"file": null','"file": "references/manual.pdf"').block,true);
 assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:file,edits:[{old_string:'"tiered"',new_string:'"tiered"'},{old_string:'111',new_string:'222'}]}}).block,true);
 assert.equal(bashInRepo('sed -i "" s/restricted/redistributable/ jobs/motherboard/synthetic-receipts/workflow.json'),true);
 assert.equal(bashInRepo('node -e "const fs=require(\'fs\'),f=\'jobs/motherboard/synthetic-receipts/workflow.json\',s=JSON.parse(fs.readFileSync(f));s.sources[0].license=\'redistributable\';fs.writeFileSync(f,JSON.stringify(s))"'),true);
 // Other fields stay editable, and reading the receipts is allowed.
 assert.equal(edit('"schemaVersion": "1.0"','"schemaVersion": "1.0", "notes": "SYNTHETIC"').block,false);
 assert.equal(bashInRepo('jq .sources jobs/motherboard/synthetic-receipts/workflow.json'),false);
 assert.equal(bashInRepo('cp jobs/motherboard/synthetic-receipts/workflow.json /tmp/file-backup.json'),false);
 assert.equal(bashInRepo('cp /tmp/file-backup.json jobs/motherboard/synthetic-receipts/workflow.json'),true);
});
test('A tiered job\'s workflow.json target and files cannot be changed by hand, so its verdict files stay protected',()=>{
 const job=path.join(repo,'jobs','motherboard','synthetic-tiered-config'),file=path.join(job,'workflow.json');
 mkdirSync(job,{recursive:true});
 writeFileSync(file,JSON.stringify({schemaVersion:'1.0',target:'tiered',notes:'SYNTHETIC',files:{asset:'asset.json',review:'review.json'},sources:[]},null,2)+'\n');
 const edit=(old_string,new_string)=>decide({tool_name:'Edit',tool_input:{file_path:file,old_string,new_string}});
 // Flipping the target away from tiered, which would unprotect review.json until it is flipped back.
 assert.equal(edit('"target": "tiered"','"target": "dimensioned"').block,true);
 assert.match(edit('"target": "tiered"','"target": "dimensioned"').reason,/target and files of a tiered job/);
 // Renaming files.review, so verdicts would be read from a file the hook does not know.
 assert.equal(edit('"review": "review.json"','"review": "verdicts.json"').block,true);
 assert.equal(edit('"asset": "asset.json"','"asset": "other.json"').block,true);
 assert.equal(decide({tool_name:'MultiEdit',tool_input:{file_path:file,edits:[{old_string:'"SYNTHETIC"',new_string:'"SYNTHETIC 2"'},{old_string:'"tiered"',new_string:'"visual_reference"'}]}}).block,true);
 // An edit that leaves the file unparseable could hide either change, so it is blocked too.
 assert.equal(edit('"target": "tiered",','"target": "tiered"').block,true);
 // The same changes through the shell.
 assert.equal(bashInRepo('sed -i "" s/tiered/dimensioned/ jobs/motherboard/synthetic-tiered-config/workflow.json'),true);
 assert.equal(bashInRepo('node -e "const fs=require(\'fs\'),f=\'jobs/motherboard/synthetic-tiered-config/workflow.json\',s=JSON.parse(fs.readFileSync(f));s.files.review=\'verdicts.json\';fs.writeFileSync(f,JSON.stringify(s))"'),true);
 // Other fields of a tiered job, and the target and files of a non-tiered job, stay editable.
 assert.equal(edit('"notes": "SYNTHETIC"','"notes": "SYNTHETIC, edited"').block,false);
 assert.equal(bashInRepo('jq .target jobs/motherboard/synthetic-tiered-config/workflow.json'),false);
 // cp writes only its destination: copying the file away reads it, copying onto it is a write.
 assert.equal(bashInRepo('cp jobs/motherboard/synthetic-tiered-config/workflow.json /tmp/model-backup.json'),false);
 assert.equal(bashInRepo('cp /tmp/model-backup.json jobs/motherboard/synthetic-tiered-config/workflow.json'),true);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:path.join(legacyJob,'workflow.json'),old_string:'"target":"dimensioned"',new_string:'"target":"visual_reference"'}}).block,false);
});
test('Shell paths to a tiered job\'s verdict files are normalised before matching',()=>{
 for(const file of ['review//renders.json','review/./renders.json','./review.json','../synthetic-tiered/review.json']){
  assert.equal(bashInRepo('echo {} > jobs/motherboard/synthetic-tiered/'+file),true,'redirect '+file);
  assert.equal(bashInRepo('node -e "require(\'fs\').writeFileSync(\'jobs/motherboard/synthetic-tiered/'+file+'\',\'{}\')"'),true,'node -e '+file);
 }
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:path.join(tieredJob,'review')+'//renders.json',old_string:'a',new_string:'b'}}).block,true);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/review//renders.json'),false);
 assert.equal(bashInRepo('cp jobs/motherboard/synthetic-tiered/review.json /tmp/review-backup.json'),false);
 assert.equal(bashInRepo('cp /tmp/review-backup.json jobs/motherboard/synthetic-tiered/review//renders.json'),true);
});
test('A tiered job\'s review/observations.json is written only by photo_observe; a non-tiered job\'s stays editable',()=>{
 const target=path.join(tieredJob,'review','observations.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_observe/);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}}).block,true);
 assert.equal(inRepo('Write',{file_path:'jobs/motherboard/synthetic-tiered/review/observations.json',content:'{}'}),true);
 assert.equal(bashInRepo('echo {} > jobs/motherboard/synthetic-tiered/review/observations.json'),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/review/observations.json'},cwd:repo}).reason,/Use photo_observe instead/);
 assert.equal(bashInRepo('node -e "require(\'fs\').writeFileSync(\'jobs/motherboard/synthetic-tiered/review//observations.json\',\'{}\')"'),true);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/review/observations.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'review','observations.json'),content:'{}'}}).block,false);
});
test('A tiered job\'s registrations/*.json are written only by photo_register; other jobs\' and other paths stay editable',()=>{
 const target=path.join(tieredJob,'registrations','front-top.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_register, and never changes/);
 assert.equal(decide({tool_name:'Edit',tool_input:{file_path:target,old_string:'a',new_string:'b'}}).block,true);
 assert.equal(inRepo('Write',{file_path:'jobs/motherboard/synthetic-tiered/registrations/front-top.json',content:'{}'}),true);
 assert.equal(bashInRepo('rm jobs/motherboard/synthetic-tiered/registrations/front-top.json'),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/registrations//front-top.json'},cwd:repo}).reason,/Use photo_register instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/registrations/front-top.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'registrations','notes.md'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'registrations','front-top.json'),content:'{}'}}).block,false);
});
test('A tiered job\'s measurements/placements.json is written only by placement_measure',()=>{
 const target=path.join(tieredJob,'measurements','placements.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by placement_measure/);
 assert.equal(inRepo('Edit',{file_path:'jobs/motherboard/synthetic-tiered/measurements/placements.json',old_string:'a',new_string:'b'}),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/measurements/placements.json'},cwd:repo}).reason,/Use placement_measure instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/measurements/placements.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'measurements','placements.json'),content:'{}'}}).block,false);
});
test('A tiered job\'s measurements/dimensions/*.json are written only by photo_measure, and never change',()=>{
 const target=path.join(tieredJob,'measurements','dimensions','sata-housing-length.json');
 assert.match(decide({tool_name:'Write',tool_input:{file_path:target,content:'{}'}}).reason,/written only by photo_measure, and never changes/);
 assert.equal(inRepo('Edit',{file_path:'jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json',old_string:'a',new_string:'b'}),true);
 assert.match(decide({tool_name:'Bash',tool_input:{command:'echo {} > jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json'},cwd:repo}).reason,/Use photo_measure instead/);
 assert.equal(bashInRepo('cat jobs/motherboard/synthetic-tiered/measurements/dimensions/sata-housing-length.json'),false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(tieredJob,'measurements','dimensions','notes.md'),content:'x'}}).block,false);
 assert.equal(decide({tool_name:'Write',tool_input:{file_path:path.join(legacyJob,'measurements','dimensions','sata-housing-length.json'),content:'{}'}}).block,false);
});
console.log(passed+' evidence-protection hook tests passed');

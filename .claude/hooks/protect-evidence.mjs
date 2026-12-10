#!/usr/bin/env node
// PreToolUse hook: stops agent tool calls from writing tool-owned evidence and source files directly.
// A guard rail for cooperating agents, not tamper-proofing: people and indirect scripts can still write these files.
import {readFileSync,realpathSync,existsSync,readdirSync} from 'node:fs';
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
 /(^|[\/\\])evidence-ledger\.(jsonl|lock)$/i
];
// Library files that one PC-part tool writes: everything under library/sources/, the library source files and their
// index (library_source_import). A standard version's evidence/ folder has its own rule (standardsDecision).
// [pattern, tool, what the file is].
const librarySourcePath=/(^|[\/\\])library[\/\\]sources([\/\\]|$)/i;
const toolWrittenLibraryFiles=[
 [/(^|[\/\\])library[\/\\]sources[\/\\]index\.json$/i,'library_source_import',file=>path.basename(file)+' in the library'],
 [librarySourcePath,'library_source_import',file=>path.basename(file)+' is in library/sources/, which holds the library source files and their index, and']
];
const protectedNames=/release\.json|evidence-ledger\.(jsonl|lock)|library[\/\\]sources[\/\\]index\.json(?=$|[\s'"<>|;&()])/i;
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
// only reads it, and copying a released version's files one by one is how a new version starts (releasedCopies).
const versionWriteTokens=/\brm\b|\bmv\b|\btee\b|\btruncate\b|\bdd\b|\bsed\s+(-\w+\s+)*-\w*i|\bperl\s+-\w*i|writeFile|appendFile|unlink|rmSync|renameSync|copyFile|createWriteStream|\bgit\s+(checkout|restore|rm|mv)\b/;
// The destination, the last word, of each cp command in shell text.
const cpDestinations=text=>text.split(/&&|\|\||[;|]/).map(segment=>segment.trim().split(/\s+/)).filter(words=>words[0]==='cp').map(words=>words.at(-1));

// The source receipt fields that carry provenance and license. release.json takes its license from the receipts, so
// a receipt changed by hand could release restricted bytes as redistributable, and its kind sets the tier of the
// dimensions citing it: a photo restated as a manufacturer_drawing would make them T2. The source tools also bind
// these fields in the evidence ledger, so the audit catches a change the hook misses.
const RECEIPT_FIELDS=['kind','license','sha256','file'];
const receiptKey=new RegExp('(^|\\W)('+RECEIPT_FIELDS.join('|')+')"');
const receiptReason='Source receipts in '+LAYOUT.workflow+' (kind, license, sha256, file) are written only by source_fetch, source_attach and source_import. Do not change them by hand; ask the user to, or record the bytes again under a new ID.';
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

// The simple commands of shell text, each a list of words: split at unquoted ; & | newlines, parentheses and
// backquotes, words at unquoted whitespace, quotes and backslashes removed. Text matching, not a shell: $VAR, globs,
// cd and the input of xargs are not followed.
function shellCommands(text){
 const commands=[[]];
 let word=null,quote=null;
 const end=()=>{if(word!==null)commands.at(-1).push(word);word=null;};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quote){
   if(c===quote)quote=null;
   else if(c==='\\'&&quote==='"'&&i+1<text.length)word+=text[++i];
   else word+=c;
  }else if(c==='"'||c==="'"){quote=c;word??='';}
  else if(c==='\\'&&i+1<text.length)word=(word??'')+text[++i];
  else if(/[;&|()`\n]/.test(c)){end();if(commands.at(-1).length)commands.push([]);}
  else if(/\s/.test(c))end();
  else word=(word??'')+c;
 }
 end();
 return commands.filter(words=>words.length);
}
// Words that run the command after them: sudo, env, xargs and the like, and the shell's own keywords.
const PREFIX_COMMANDS=new Set(['sudo','env','command','builtin','nohup','time','exec','xargs','nice','do','then','else','elif','if','while','until','!','{']);
const assignment=/^[A-Za-z_]\w*=/;
// The index of a simple command's command name: after its assignments and its prefix commands with their flags.
function commandStart(words){
 let i=0;
 while(i<words.length){
  if(assignment.test(words[i]))i++;
  else if(PREFIX_COMMANDS.has(words[i])){i++;while(i<words.length&&words[i].startsWith('-'))i++;}
  else break;
 }
 return i;
}
// The argument words of shell text, joined, for the rules that look for a path a write command names: every word
// but the command names, a git subcommand and the flags without a '/'; an assignment keeps its value. So with the cwd
// inside a folder, rm, mv or -rf are not taken for files in it.
function argumentText(text){
 const args=[];
 for(const words of shellCommands(text)){
  let i=commandStart(words);
  for(const w of words.slice(0,i))if(assignment.test(w))args.push(w.slice(w.indexOf('=')+1));
  const name=path.basename(words[i++]??'');
  if(name==='git'){
   while(i<words.length&&words[i].startsWith('-')){if(words[i]==='-C'&&i+1<words.length){args.push(words[i+1]);i+=2;}else i+=words[i]==='-c'?2:1;}
   i++;
  }
  for(;i<words.length;i++)if(!(words[i].startsWith('-')&&!words[i].includes('/')))args.push(words[i]);
 }
 return args.join(' ');
}
// The options and operands of a command's words after its name: {flags: short flag letters and long options,
// operands}, with every word after -- an operand.
function optionsOf(words){
 const flags=[],operands=[];
 let options=true;
 for(const w of words){
  if(options&&w==='--')options=false;
  else if(options&&/^--./.test(w))flags.push(w.split('=')[0]);
  else if(options&&/^-[A-Za-z]/.test(w))flags.push(...[...w.slice(1)].map(c=>'-'+c));
  else operands.push(w);
 }
 return {flags,operands};
}

// Shell glob characters, and whether a glob segment could match a name, case-insensitively as on macOS and Windows.
const GLOB=/[*?[{]/;
function globSource(pattern){
 let source='';
 for(let i=0;i<pattern.length;i++){
  const c=pattern[i],close=c==='['?pattern.indexOf(']',i+1):c==='{'?pattern.indexOf('}',i+1):-1;
  if(c==='*')source+='.*';
  else if(c==='?')source+='.';
  else if(c==='['&&close>i)source+='['+pattern.slice(i+1,close).replace(/^!/,'^').replace(/\\/g,'\\\\')+']';
  else if(c==='{'&&close>i)source+='(?:'+pattern.slice(i+1,close).split(',').map(globSource).join('|')+')';
  else source+=escapeRegExp(c);
  if(close>i&&(c==='['||c==='{'))i=close;
 }
 return source;
}
const globMatches=(pattern,name)=>{try{return new RegExp('^'+globSource(pattern)+'$','i').test(name);}catch{return true;}};

// A shell command that writes a tiered job's workflow.json and mentions its target.
const tieredConfigWords=/\b(target|tiered)\b/i;
function shellWritesTieredConfig(command,cwd){
 if(!workflowName.test(command)||!tieredConfigWords.test(command))return false;
 const text=command.replace(harmlessRedirects,' ');
 const tiered=value=>pathWords(value,cwd).some(file=>workflowFile.test(file)&&workflowTarget(file)==='tiered');
 return [...text.matchAll(redirectTarget)].some(m=>tiered(m[1]))||cpDestinations(text).some(tiered)||((versionWriteTokens.test(text)||substitutedTarget.test(text))&&tiered(text));
}

// A shell command that writes workflow.json and mentions a receipt field, a license value or a source kind.
const receiptWords=/\b(kind|license|sha256|file|standard)\b|redistributable|restricted|manufacturer_|physical_measurement/i;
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
// command substitution in a command that names the path among its arguments (argumentText). Paths are normalised
// first (pathWords). cp counts only at its destination, so copying a version's files away, or one by one to a new
// version directory, stays allowed; a recursive copy of a released version is releasedCopies'.
function shellWritesStandards(command,cwd){
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).flatMap(file=>standardVersions(file,cwd));
 const hits=[];
 for(const m of text.matchAll(redirectTarget))hits.push(...named(m[1]));
 for(const destination of cpDestinations(text))hits.push(...named(destination));
 if(versionWriteTokens.test(text)||substitutedTarget.test(text))hits.push(...named(argumentText(text)));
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
 if(released.length)return {block:true,reason:released.join(', ')+(released.length>1?' are':' is')+' released; released standard versions never change. Start a new version: copy '+VERSION_FILES.join(', ')+' one by one into library/standards/<id>/<n+1>/, without '+standardEvidence+'/, change them there, and release it with standard_release.'};
 return {block:false};
}

// A recursive copy (cp -R, -r or -a, or rsync) into library/standards/ of a released version, or of a folder holding
// one, would carry its evidence/ folder, release record included, into the new version. A new version starts from
// the version's own files, copied one by one. These rules need no job layout either.
const VERSION_FILES=[STANDARD.standard??'standard.json',STANDARD.core??'core.mjs',STANDARD.note??'standard.md'];
const isReleased=dir=>existsSync(path.join(dir,standardRelease));
const subfolders=dir=>{try{return readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name);}catch{return [];}};
// The released versions below a folder that is no version: a standard's folder, library/standards/, library/ or a
// folder holding library/.
function releasedBelow(dir){
 if(isLibraryStandards(path.dirname(dir)))return subfolders(dir).filter(v=>isReleased(path.join(dir,v))).map(v=>path.basename(dir)+'@'+v);
 const standards=isLibraryStandards(dir)?dir:path.basename(dir).toLowerCase()==='library'?path.join(dir,'standards'):path.join(dir,'library','standards');
 return subfolders(standards).flatMap(id=>subfolders(path.join(standards,id)).filter(v=>isReleased(path.join(standards,id,v))).map(v=>id+'@'+v));
}
// The released versions whose evidence/ a copy of source would carry: the version itself, a glob at its top level
// that could match evidence, its evidence/ folder, or a folder above it. A glob higher up counts from the folder
// above it.
function releasedIn(source){
 const segments=source.split(path.sep),glob=segments.findIndex(s=>GLOB.test(s));
 const literal=glob<0?source:segments.slice(0,glob).join(path.sep)||path.sep;
 const [version]=standardVersions(literal,path.sep);
 if(!version)return releasedBelow(literal);
 if(!isReleased(version.dir))return [];
 const top=version.relative.split('/')[0];
 const carries=version.relative===''?glob<0||globMatches(segments[glob],standardEvidence):top.toLowerCase()===standardEvidence.toLowerCase();
 return carries?[version.ref]:[];
}
const underLibraryStandards=file=>{for(let dir=file;path.dirname(dir)!==dir;dir=path.dirname(dir))if(isLibraryStandards(dir))return true;return false;};
function releasedCopies(command,cwd){
 const refs=new Set();
 for(const words of shellCommands(command)){
  const start=commandStart(words),name=path.basename(words[start]??'');
  if(name!=='cp'&&name!=='rsync')continue;
  const {flags,operands}=optionsOf(words.slice(start+1));
  const recursive=name==='rsync'||flags.some(f=>['-R','-r','-a','--recursive','--archive'].includes(f));
  if(!recursive||operands.length<2||!underLibraryStandards(path.resolve(cwd,operands.at(-1))))continue;
  for(const source of operands.slice(0,-1))for(const ref of releasedIn(path.resolve(cwd,source)))refs.add(ref);
 }
 return [...refs].sort();
}
function releasedCopyReason(refs){
 const [id,version]=refs[0].split('@'),from='library/standards/'+id+'/'+version+'/',to='library/standards/'+id+'/<n+1>/';
 return 'This command copies the released standard version '+refs.join(', ')+' with its '+standardEvidence+'/ folder into library/standards/, so the new version would start with the old release record. Start a new version from its files alone: mkdir '+to+', copy '+VERSION_FILES.join(', ')+' into it one by one (cp '+from+VERSION_FILES[0]+' '+to+'), without '+standardEvidence+'/ or '+(STANDARD.renders??'renders')+'/, set version in '+VERSION_FILES[0]+' to <n+1>, change what needs changing, and run standard_render, standard_review and standard_release.';
}

// Recursive deletion (rm -r, git rm -r, find -delete or -exec rm) of a job, the library or anything under them, of a
// repository holding this hook, or of a folder above one. A repository is a folder holding
// .claude/hooks/protect-evidence.mjs. A job's work/ and output/ folders, which the tools regenerate, stay removable:
// the nearest folder above the path that holds workflow.json is its job. Folders elsewhere, OS temp folders
// included, are not affected. These rules need no job layout either.
const HOOK_MARKER=path.join('.claude','hooks','protect-evidence.mjs');
const HOOK_REPO=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..');
const segmentsOf=file=>file.split(/[\/\\]+/).filter(Boolean);
const realPath=file=>{try{return realpathSync(file);}catch{return file;}};
// Where a deletion target lies: {repo, below: its path segments under the repository} for the nearest repository
// above it, {holds: true} when it is this hook's repository or could be a folder above it, or null.
function deletionPlace(target){
 for(let dir=target;;dir=path.dirname(dir)){
  if(existsSync(path.join(dir,HOOK_MARKER)))return {repo:dir,below:segmentsOf(path.relative(dir,target))};
  if(path.dirname(dir)===dir)break;
 }
 const t=segmentsOf(realPath(target)),r=segmentsOf(realPath(HOOK_REPO));
 if(!t.slice(0,r.length).every((s,i)=>globMatches(s,r[i])))return null;
 return t.length<=r.length?{holds:true}:{repo:HOOK_REPO,below:t.slice(r.length)};
}
// Without the job layout (fail-closed mode) no folder counts as a job, so nothing under jobs/ is removable.
const JOB_SCRATCH=[LAYOUT.work??'work',LAYOUT.output??'output'];
function inJobScratch(target,repo){
 if(!LAYOUT.workflow)return false;
 for(let dir=path.dirname(target);dir!==repo&&path.dirname(dir)!==dir;dir=path.dirname(dir)){
  if(existsSync(path.join(dir,LAYOUT.workflow))){
   const [first]=segmentsOf(path.relative(dir,target));
   return JOB_SCRATCH.some(folder=>first?.toLowerCase()===folder.toLowerCase());
  }
 }
 return false;
}
function protectedDeletion(target){
 const place=deletionPlace(target);
 if(!place)return false;
 if(place.holds||!place.below.length)return true;
 if(!globMatches(place.below[0],'jobs')&&!globMatches(place.below[0],'library'))return false;
 return !inJobScratch(target,place.repo);
}
// The paths a shell command deletes recursively, resolved against cwd: rm with -r, -R or --recursive, git rm with
// -r (from its -C folder), and the start paths of a find with -delete or -exec rm (. when none is given).
function recursiveDeletions(command,cwd){
 const targets=[];
 for(const words of shellCommands(command)){
  const start=commandStart(words),name=path.basename(words[start]??'');
  let rest=words.slice(start+1),dir=cwd;
  if(name==='git'){
   while(rest.length&&rest[0].startsWith('-')){if(rest[0]==='-C'&&rest.length>1){dir=path.resolve(dir,rest[1]);rest=rest.slice(2);}else rest=rest.slice(rest[0]==='-c'?2:1);}
   if(rest[0]!=='rm')continue;
   rest=rest.slice(1);
  }
  if(name==='rm'||name==='git'){
   const {flags,operands}=optionsOf(rest);
   if(flags.some(f=>['-r','-R','--recursive'].includes(f)))targets.push(...operands.map(p=>path.resolve(dir,p)));
  }else if(name==='find'){
   while(rest.length&&/^-([HLP]|O\d*|D)$/.test(rest[0]))rest=rest.slice(rest[0]==='-D'?2:1);
   const starts=[];
   while(rest.length&&!/^[-(!]/.test(rest[0]))starts.push(rest.shift());
   const deletes=rest.includes('-delete')||rest.some((w,k)=>['-exec','-execdir','-ok','-okdir'].includes(w)&&['rm','rmdir','unlink'].includes(path.basename(rest[k+1]??'')));
   if(deletes)targets.push(...(starts.length?starts:['.']).map(p=>path.resolve(cwd,p)));
  }
 }
 return targets;
}
function recursiveDeletionReason(targets){
 const shown=targets.map(target=>{const place=deletionPlace(target);return place?.repo?path.relative(place.repo,target).split(path.sep).join('/')||'the repository':target;});
 return 'This command deletes '+[...new Set(shown)].join(', ')+' recursively. Agents never delete a job, the library or anything under them recursively, except a job\'s '+JOB_SCRATCH.map(f=>f+'/').join(' or ')+' folder, which the tools regenerate. Ask the user: they can run the command themselves by typing it after ! in the prompt.';
}

// A job's tool-written files (paths.mjs): everything under its evidence/ folder, release.json among them, and its
// source files in resources/. A directory is a job when it holds workflow.json. Each file has one owner, [file or
// folder, tool, note], named in the refusal; a folder as a whole, and any file in it without a listed owner, belongs
// to the PC-part tools.
const LEDGER_TOOLS='observation_record, observation_resolve, escape_record, escape_close, part_release and budget_extend';
const EVIDENCE_OWNERS=[
 [LAYOUT.resources,'source_fetch, source_attach or source_import','a source file never changes'],
 [LAYOUT.ledger,LEDGER_TOOLS],[LAYOUT.ledgerLock,LEDGER_TOOLS],
 [LAYOUT.review,'part_review'],[LAYOUT.reviewLock,'part_review'],
 [LAYOUT.renders,'part_render'],
 [LAYOUT.observations,'photo_observe'],[LAYOUT.observationsLock,'photo_observe'],
 [LAYOUT.registrations,'photo_register','a registration never changes'],
 [LAYOUT.placements,'placement_measure'],[LAYOUT.placementsLock,'placement_measure'],
 [LAYOUT.dimensionsLock,'photo_measure'],[LAYOUT.dimensions,'photo_measure','a measurement never changes'],
 [LAYOUT.format,'part_build'],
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
// command substitution in a command that names the file among its arguments (argumentText). Paths are normalised
// first (pathWords).
function shellWritesJobEvidence(command,cwd){
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).map(file=>jobEvidence(file,cwd)).filter(Boolean);
 const hits=[];
 for(const m of text.matchAll(redirectTarget))hits.push(...named(m[1]));
 for(const destination of cpDestinations(text))hits.push(...named(destination));
 if(versionWriteTokens.test(text)||substitutedTarget.test(text))hits.push(...named(argumentText(text)));
 return hits;
}
const jobEvidenceReason=hits=>{
 const folders=[...new Set(hits.map(hit=>hit.folder+'/'))].sort(),owners=[...new Set(hits.map(hit=>hit.tool))].sort();
 return 'This command appears to modify a file in a job\'s '+folders.join(' or ')+' folder, which only the PC-part tools write. Use '+owners.join(' or ')+' instead, or ask the user to run it.';
};

// A shell command that writes under library/sources/: through a redirect, a cp destination, or a write command or a
// command substitution in a command that names a path there among its arguments. Reading and copying a file away
// stay allowed.
function shellWritesLibrarySources(command,cwd){
 if(!/library[\/\\]+sources/i.test(command)&&!librarySourcePath.test(path.resolve(cwd)))return false;
 const text=command.replace(harmlessRedirects,' ');
 const named=value=>pathWords(value,cwd).some(file=>librarySourcePath.test(file));
 return [...text.matchAll(redirectTarget)].some(m=>named(m[1]))||cpDestinations(text).some(named)||((versionWriteTokens.test(text)||substitutedTarget.test(text))&&named(argumentText(text)));
}
const librarySourcesReason='This command appears to modify library/sources/, which holds the library source files and their index and is written only by library_source_import. Use the tool, or ask the user to run it.';

const eventParts=event=>({tool:event?.tool_name,input:event?.tool_input??{},cwd:typeof event?.cwd==='string'?event.cwd:process.cwd()});
const editedFile=input=>String(input.file_path??input.notebook_path??'');

// The rules that need no job layout: standard versions (their evidence/ folders, released versions and recursive
// copies of them), names protected anywhere, library/sources/ and recursive deletion. The standards rules come first
// so that a standard's evidence/release.json is refused with the standard tool's name.
function fixedDecision(tool,input,cwd){
 if(EDIT_TOOLS.includes(tool)){
  const file=editedFile(input);
  const standard=standardsDecision(standardVersions(file,cwd),false);if(standard.block)return standard;
  if(protectedPaths.some(p=>p.test(file)))return {block:true,reason:path.basename(file)+' is written only by the PC-part tools (part_release, observation_record, observation_resolve, budget_extend). Use the tool, or ask the user to change it by hand.'};
  const resolved=path.resolve(cwd,file);
  const libraryFile=toolWrittenLibraryFiles.find(([pattern])=>pattern.test(resolved));
  if(libraryFile)return {block:true,reason:libraryFile[2](file)+' is written only by '+libraryFile[1]+'. Use the tool, or ask the user to change it by hand.'};
 }
 if(tool==='Bash'){
  const command=String(input.command??'');
  const standard=standardsDecision(shellWritesStandards(command,cwd),true);if(standard.block)return standard;
  const copied=releasedCopies(command,cwd);if(copied.length)return {block:true,reason:releasedCopyReason(copied)};
  if(shellWritesEvidence(command))return {block:true,reason:'This command appears to modify a tool-owned evidence file (release.json, evidence-ledger.jsonl or library/sources/index.json). Use the PC-part tools instead, or ask the user to run it.'};
  if(shellWritesLibrarySources(command,cwd))return {block:true,reason:librarySourcesReason};
  const deleted=recursiveDeletions(command,cwd).filter(protectedDeletion);if(deleted.length)return {block:true,reason:recursiveDeletionReason(deleted)};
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

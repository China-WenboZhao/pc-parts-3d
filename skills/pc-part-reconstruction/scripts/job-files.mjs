import {readFile,writeFile,rename,rm,stat,open,unlink,mkdir} from 'node:fs/promises';
import {realpathSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const json = async file => JSON.parse(await readFile(file,'utf8'));

// Write a sibling temp file, then rename it over the target, so readers never see a half-written file. The parent
// folder is created when missing, so a tool can write into a job folder (evidence/, work/, output/) on first use.
export async function saveBytes(file,bytes){
 await mkdir(path.dirname(file),{recursive:true});
 const temp=file+'.'+randomUUID()+'.tmp';
 try{
  await writeFile(temp,bytes,{flag:'wx'});
  await rename(temp,file);
 }catch(e){await rm(temp,{force:true});throw e;}
}
export const save=(file,value)=>saveBytes(file,JSON.stringify(value,null,2)+'\n');

// Run fn while holding the lock file lockPath, so read-modify-writes of one file never interleave. The lock is
// created exclusively ('wx'): when it already exists another writer holds it, and the call fails with message.
// The lock is removed afterwards, whether fn succeeds or throws.
export async function withFileLock(lockPath, message, fn) {
  let handle;
  try {
    handle = await open(lockPath, 'wx');
  } catch (e) {
    if (e.code === 'EEXIST') throw Error(message);
    throw e;
  }
  try {
    return await fn();
  } finally {
    await handle.close();
    await unlink(lockPath).catch(() => {});
  }
}

// True when the module at moduleUrl is the script node was started with.
// Compares real paths: node reports import.meta.url with symlinks resolved, but argv[1] as typed.
export function isMain(moduleUrl){
 if(!process.argv[1])return false;
 try{return realpathSync(process.argv[1])===realpathSync(fileURLToPath(moduleUrl));}catch{return false;}
}
export async function confined(root,relative,mustExist=true){
 if(typeof relative!=='string'||!relative||path.isAbsolute(relative))throw Error('Use a relative artifact path inside the job');
 root=path.resolve(root);const file=path.resolve(root,relative);
 const inside=target=>{const rel=path.relative(realpathSync(root),target);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Artifact resolves outside job directory');};
 const rel=path.relative(root,file);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Artifact escapes job directory');
 if(mustExist)inside(realpathSync(file));
 else {let parent=file;while(true){try{await stat(parent);inside(realpathSync(parent));break;}catch(e){if(e.code!=='ENOENT')throw e;const next=path.dirname(parent);if(next===parent)throw e;parent=next;}}}
 return file;
}

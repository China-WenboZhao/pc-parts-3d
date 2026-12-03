import {readFile,writeFile,stat} from 'node:fs/promises';
import {realpathSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const json = async file => JSON.parse(await readFile(file,'utf8'));
export const save = async (file,value) => writeFile(file,JSON.stringify(value,null,2)+'\n');
export async function confined(root,relative,mustExist=true){
 if(typeof relative!=='string'||!relative||path.isAbsolute(relative))throw Error('Use a relative artifact path inside the job');
 root=path.resolve(root);const file=path.resolve(root,relative);
 const inside=target=>{const rel=path.relative(realpathSync(root),target);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Artifact resolves outside job directory');};
 const rel=path.relative(root,file);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Artifact escapes job directory');
 if(mustExist)inside(realpathSync(file));
 else {let parent=file;while(true){try{await stat(parent);inside(realpathSync(parent));break;}catch(e){if(e.code!=='ENOENT')throw e;const next=path.dirname(parent);if(next===parent)throw e;parent=next;}}}
 return file;
}

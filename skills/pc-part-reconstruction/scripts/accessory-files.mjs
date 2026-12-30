import {readFile, readdir, unlink} from 'node:fs/promises';
import {confined, hash} from './files.mjs';
import {LAYOUT} from './paths.mjs';
import {accessoryCatalog} from '../generators/shared/accessories.mjs';

export async function readAccessoryFiles(root, asset) {
  const files = new Map();
  for (const entry of accessoryCatalog(asset)) {
    const bytes = await readFile(await confined(root, entry.glb));
    if (hash(bytes) !== entry.sha256) throw Error('Accessory ' + entry.id + ' differs from its assembly contract');
    files.set(entry.glb, bytes);
  }
  return files;
}

// A changed spec can remove or rename kit pieces. Prune only generated GLBs in the dedicated directory.
export async function pruneAccessoryFiles(root, current) {
  const dir = await confined(root, LAYOUT.accessories, false);
  const entries = await readdir(dir, {withFileTypes: true}).catch(e => e.code === 'ENOENT' ? [] : Promise.reject(e));
  for (const entry of entries) {
    const file = LAYOUT.accessories + '/' + entry.name;
    if ((entry.isFile() || entry.isSymbolicLink()) && /^[a-z0-9][a-z0-9-]*\.glb$/.test(entry.name) && !current.has(file))
      await unlink(dir + '/' + entry.name);
  }
}

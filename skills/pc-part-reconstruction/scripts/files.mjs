// File helpers shared by every tool: hashes, atomic JSON writes, a lock, paths confined to a job, image headers and
// the repository roots. No three.js.
import {readFile, writeFile, rename, rm, stat, open, unlink, mkdir} from 'node:fs/promises';
import {realpathSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash, randomUUID} from 'node:crypto';

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const json = async file => JSON.parse(await readFile(file, 'utf8'));
// JSON with object keys sorted at every level, so a digest ignores key order and formatting.
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export const jsonDigest = value => hash(canonicalJson(value));
export const words = v => typeof v === 'string' && v.trim() !== '';

// Write through a temporary file and a rename, so a reader never sees half a file.
export async function saveBytes(file, bytes) {
  await mkdir(path.dirname(file), {recursive: true});
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, bytes, {flag: 'wx'});
    await rename(temp, file);
  } catch (e) {
    await rm(temp, {force: true});
    throw e;
  }
}
export const save = (file, value) => saveBytes(file, JSON.stringify(value, null, 2) + '\n');
export const readJsonOr = (file, fallback) => json(file).catch(e => (e.code === 'ENOENT' ? fallback : Promise.reject(Error(file + ' is unreadable: ' + e.message))));

// Run fn holding an exclusive lock file; a second writer fails fast with message instead of waiting.
export async function withFileLock(lockPath, message, fn) {
  await mkdir(path.dirname(lockPath), {recursive: true});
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

export function isMain(moduleUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

// The absolute path of a job-relative path, refused when it leaves the job, through '..' or a symlink.
export async function confined(root, relative, mustExist = true) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)) throw Error('Use a relative path inside the job: ' + relative);
  root = path.resolve(root);
  const file = path.resolve(root, relative);
  const outside = rel => rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
  if (outside(path.relative(root, file))) throw Error(relative + ' escapes the job directory');
  const inside = target => {
    if (outside(path.relative(realpathSync(root), target))) throw Error(relative + ' resolves outside the job directory');
  };
  if (mustExist) inside(realpathSync(file));
  else {
    let parent = file;
    for (;;) {
      try {
        await stat(parent);
        inside(realpathSync(parent));
        break;
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        const next = path.dirname(parent);
        if (next === parent) throw e;
        parent = next;
      }
    }
  }
  return file;
}

// {format, width, height} of PNG or JPEG bytes, or null.
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
export function imageInfo(bytes) {
  if (bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a && bytes.toString('latin1', 12, 16) === 'IHDR') return {format: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xff) i++;
      else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) i += 2;
      else if (marker === 0xd9 || marker === 0xda) return null;
      else if (SOF.has(marker)) return {format: 'jpeg', width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5)};
      else i += 2 + bytes.readUInt16BE(i + 2);
    }
  }
  return null;
}

// The repository, the skill and its shapes/; tests replace the library, jobs and generators roots.
export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const skillRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
export const shapesDir = () => path.join(skillRoot, 'shapes');
export function resolveRoots(roots = {}) {
  return {
    repoRoot: path.resolve(roots.repoRoot ?? repoRoot),
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(skillRoot, 'generators')),
    shapesDir: path.resolve(roots.shapesDir ?? shapesDir())
  };
}

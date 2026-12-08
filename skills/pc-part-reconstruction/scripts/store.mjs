// Content-addressed binary store: store/sha256/<first two hex chars>/<sha256>. Tracked with git LFS.
// A later S3 backend implements the same put/get/has calls.
import {readFile, writeFile, rename, rm, mkdir, access} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash} from './job-files.mjs';

const validHash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function openStore(storeRoot) {
  const pathFor = digest => {
    if (!validHash(digest)) throw Error('Store keys are lowercase sha256 hex digests');
    return path.join(storeRoot, 'sha256', digest.slice(0, 2), digest);
  };

  async function has(digest) {
    try {
      await access(pathFor(digest));
      return true;
    } catch (e) {
      if (e.code === 'ENOENT') return false;
      throw e;
    }
  }

  // Bytes are hashed on read, so a corrupted object is never returned.
  async function get(digest) {
    let bytes;
    try {
      bytes = await readFile(pathFor(digest));
    } catch (e) {
      if (e.code === 'ENOENT') throw Error('Store has no object ' + digest);
      throw e;
    }
    if (hash(bytes) !== digest) throw Error('Store object ' + digest + ' does not match its hash');
    return bytes;
  }

  // Writing is idempotent: an existing object is verified, never overwritten.
  async function put(bytes) {
    const digest = hash(bytes);
    if (await has(digest)) {
      await get(digest);
      return digest;
    }
    const file = pathFor(digest);
    await mkdir(path.dirname(file), {recursive: true});
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp, bytes, {flag: 'wx'});
      await rename(temp, file);
    } catch (e) {
      await rm(temp, {force: true});
      throw e;
    }
    return digest;
  }

  return {root: storeRoot, pathFor, has, get, put};
}

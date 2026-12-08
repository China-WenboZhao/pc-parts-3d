// Store and component library tests. Every component and source here is synthetic test data in temp directories.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash} from './job-files.mjs';
import {openStore} from './store.mjs';
import {repoRoot, resolveRoots} from './roots.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const tempStore = async () => openStore(path.join(await mkdtemp(path.join(tmpdir(), 'pc-store-test-')), 'store'));

await test('The store keeps bytes at sha256/<first two hex chars>/<hash>', async () => {
  const store = await tempStore();
  const bytes = Buffer.from('SYNTHETIC store object');
  const digest = await store.put(bytes);
  assert.equal(digest, hash(bytes));
  assert.equal(store.pathFor(digest), path.join(store.root, 'sha256', digest.slice(0, 2), digest));
  assert.deepEqual(await readFile(store.pathFor(digest)), bytes);
  assert.equal(await store.has(digest), true);
  assert.deepEqual(await store.get(digest), bytes);
});

await test('Putting the same bytes twice is idempotent and leaves no temp files', async () => {
  const store = await tempStore();
  const bytes = Buffer.from('SYNTHETIC repeated object');
  assert.equal(await store.put(bytes), await store.put(bytes));
  const digest = hash(bytes);
  assert.deepEqual(await readdir(path.dirname(store.pathFor(digest))), [digest]);
});

await test('A corrupted store object is never returned', async () => {
  const store = await tempStore();
  const digest = await store.put(Buffer.from('SYNTHETIC original'));
  await writeFile(store.pathFor(digest), 'tampered');
  await assert.rejects(store.get(digest), /does not match its hash/);
  await assert.rejects(store.put(Buffer.from('SYNTHETIC original')), /does not match its hash/);
});

await test('Missing objects and malformed keys are refused', async () => {
  const store = await tempStore();
  assert.equal(await store.has('0'.repeat(64)), false);
  await assert.rejects(store.get('0'.repeat(64)), /Store has no object/);
  for (const key of ['../../etc/passwd', 'A'.repeat(64), '0'.repeat(63), null]) assert.throws(() => store.pathFor(key), /lowercase sha256/);
});

await test('Default roots resolve from the repository and can be overridden', async () => {
  assert.deepEqual(resolveRoots(), {
    libraryRoot: path.join(repoRoot, 'library'), storeRoot: path.join(repoRoot, 'store'),
    jobsRoot: path.join(repoRoot, 'jobs'), generatorsRoot: path.join(repoRoot, 'generators')
  });
  assert.equal(resolveRoots({storeRoot: '/tmp/elsewhere'}).storeRoot, path.resolve('/tmp/elsewhere'));
  await readFile(path.join(repoRoot, 'AGENTS.md'));
});

await test('Store objects are tracked by git LFS', async () => {
  const attributes = execFileSync('git', ['check-attr', 'filter', 'diff', 'merge', '--', 'store/sha256/ab/' + 'ab'.repeat(32)], {cwd: repoRoot, encoding: 'utf8'});
  assert.match(attributes, /filter: lfs/);
  assert.match(attributes, /diff: lfs/);
  assert.match(attributes, /merge: lfs/);
});

console.log(passed + ' store and library tests passed; all components and sources are synthetic.');

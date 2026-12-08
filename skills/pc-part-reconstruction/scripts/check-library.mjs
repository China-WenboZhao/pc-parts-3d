// Store and component library tests. Every component and source here is synthetic test data in temp directories.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {hash} from './job-files.mjs';
import {openStore} from './store.mjs';
import {repoRoot, resolveRoots} from './roots.mjs';
import {parseRef, canonicalJson, componentDigest, componentSources, validateParams, paramCombos, validateComponent, scanMatingSource, validateExpected, loadComponent, resolveComponent, goldenTest, MAX_PARAM_COMBOS} from './library.mjs';
import {FIXTURE_COMPONENTS, createLibrary, writeComponent} from './test-library-fixture.mjs';
import {THREE} from '../../../library/kernel/geometry.mjs';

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

const fixture = ref => structuredClone(FIXTURE_COMPONENTS[ref]);
const componentDir = (libraryRoot, ref) => path.join(libraryRoot, 'components', ...ref.split('@'));
const golden = async (libraryRoot, ref) => goldenTest(await loadComponent(componentDir(libraryRoot, ref)));

await test('Component references, canonical JSON and the content digest', async () => {
  assert.deepEqual(parseRef('pin-header@1.0.0'), {id: 'pin-header', version: '1.0.0'});
  for (const bad of ['pin-header', 'Pin@1.0.0', 'pin-header@1.0', '../x@1.0.0', null]) assert.throws(() => parseRef(bad), /id@1\.2\.3/);
  assert.equal(canonicalJson({b: 1, a: [{d: 2, c: 3}]}), '{"a":[{"c":3,"d":2}],"b":1}');
  const component = fixture('pin-header@1.0.0').component;
  const digest = componentDigest(component);
  assert.equal(componentDigest({...component, status: 'released'}), digest);
  assert.equal(componentDigest({...component, status: 'deprecated', deprecation: {reason: 'x'}}), digest);
  assert.notEqual(componentDigest({...component, shapeTier: 'T1'}), digest);
  assert.deepEqual([...componentSources(fixture('fan-header@1.0.0').component)], ['lib:synthetic-header-drawing']);
});

await test('The synthetic fixture components validate', async () => {
  for (const [ref, definition] of Object.entries(FIXTURE_COMPONENTS)) assert.deepEqual(validateComponent(definition.component, parseRef(ref)), [], ref);
});

await test('Malformed component.json files are refused', async () => {
  const where = {id: 'pin-header', version: '1.0.0'};
  const issues = edit => {
    const component = fixture('pin-header@1.0.0').component;
    edit(component);
    return validateComponent(component, where).join('; ');
  };
  assert.match(issues(c => (c.version = '1.0.1')), /must match its directory/);
  assert.match(issues(c => (c.status = 'approved')), /status must be one of/);
  assert.match(issues(c => (c.matingRole = 'unknown')), /matingRole must be a known role/);
  assert.match(issues(c => (c.gender = 'unknown')), /Contact gender must be known/);
  assert.match(issues(c => (c.params.rows = {min: 1})), /param rows must be/);
  assert.match(issues(c => (c.shapeTier = 'T9')), /shapeTier must be one of/);
  assert.match(issues(c => (c.dimensions.pitch.tier = 'T1')), /dimension pitch is T1, below shapeTier T2/);
  assert.match(issues(c => (c.dimensions = {})), /shapeTier T2 needs sourced dimensions/);
  assert.match(issues(c => (c.dimensions.pitch.source = 'job-manual')), /must be a lib: ID/);
  assert.match(issues(c => (c.contacts = {pinout: [{pos: 1, function: 'gnd', direction: 'sideways'}]})), /needs a function and a direction/);
  const mount = fixture('mount-hole@1.0.0').component;
  mount.gender = 'male_pin';
  assert.match(validateComponent(mount, {id: 'mount-hole', version: '1.0.0'}).join('; '), /Contactless mounts use gender unknown/);
  const fan = fixture('fan-header@1.0.0').component;
  delete fan.contacts;
  assert.match(validateComponent(fan, {id: 'fan-header', version: '1.0.0'}).join('; '), /needs a static contacts\.pinout/);
});

await test('Golden combinations come from golden.params or the enum product, within the cap', async () => {
  const header = fixture('pin-header@1.0.0').component;
  assert.deepEqual(paramCombos(header), [{rows: 1, cols: 4}, {rows: 2, cols: 5}]);
  assert.deepEqual(validateParams(header, {rows: 3, cols: 0, shroud: true}), ['Unknown param shroud', 'Param rows must be one of 1, 2', 'Param cols must be an integer from 1 to 20']);
  assert.throws(() => paramCombos({...header, golden: {params: [{rows: 3, cols: 1}]}}), /golden\.params .*must be one of/);
  assert.throws(() => paramCombos({...header, golden: undefined}), /Integer params \(cols\) need an explicit golden\.params list/);
  assert.deepEqual(paramCombos({params: {color: {enum: ['black', 'white']}, guide: {enum: ['left', 'right']}}}), [
    {color: 'black', guide: 'left'}, {color: 'black', guide: 'right'}, {color: 'white', guide: 'left'}, {color: 'white', guide: 'right'}
  ]);
  const wide = Object.fromEntries(Array.from({length: 9}, (_, i) => ['p' + i, {enum: [0, 1]}]));
  assert.equal(MAX_PARAM_COMBOS, 256);
  assert.throws(() => paramCombos({params: wide}), /More than 256 param combinations/);
  assert.deepEqual(paramCombos({}), [{}]);
});

await test('mating.mjs may import only the kernel and must not use clocks, randomness, I/O or the process', async () => {
  assert.deepEqual(scanMatingSource(fixture('pin-header@1.0.0').mating), []);
  assert.match(scanMatingSource("import {readFileSync} from 'node:fs';").join(), /may import only/);
  assert.match(scanMatingSource("import x from '../../../kernel/../../skills/x.mjs';").join(), /may import only/);
  assert.match(scanMatingSource("import '../../other/geometry.mjs';").join(), /may import only/);
  for (const [text, what] of [['const t = Date.now();', 'Date'], ['const r = Math.random();', 'Math.random'], ["const m = await import('node:fs');", 'dynamic import'], ['process.exit(1);', 'process'], ['globalThis.x = 1;', 'globalThis']]) {
    assert.match(scanMatingSource(text).join(), new RegExp('it uses ' + what.replace('.', '\\.')));
  }
});

await test('expected() must describe a consistent grid', async () => {
  const {expected} = await import('data:text/javascript,' + encodeURIComponent(fixture('pin-header@1.0.0').mating.replace(/^import .*$/m, 'const box=()=>{},material=()=>{},mesh=()=>{},group=()=>{};')));
  const good = expected({rows: 2, cols: 3});
  assert.deepEqual(validateExpected(good, 'x'), []);
  assert.match(validateExpected({...good, populated: 5}, 'x').join(), /populated 5 differs from 6 positions/);
  const moved = structuredClone(good);
  moved.positions[1].mm[0] += 0.5;
  assert.match(validateExpected(moved, 'x').join(), /position 2 is not at its column_major grid cell/);
  assert.match(validateExpected({...good, missing: [1]}, 'x').join(), /not missing/);
  assert.match(validateExpected({...good, numbering: 'spiral'}, 'x').join(), /numbering must be one of/);
});

await test('Golden tests pass for every synthetic fixture and parameter combination', async () => {
  const {libraryRoot} = await createLibrary();
  for (const ref of Object.keys(FIXTURE_COMPONENTS)) {
    const result = await golden(libraryRoot, ref);
    assert.equal(result.status, 'pass', result.issues.join('; '));
    assert.equal(result.combos.length, ref === 'pin-header@1.0.0' ? 2 : 1);
    for (const combo of result.combos) assert.match(combo.glbSha256, /^[0-9a-f]{64}$/);
  }
  const loaded = await loadComponent(componentDir(libraryRoot, 'pin-header@1.0.0'));
  assert.ok(loaded.mating.build({rows: 1, cols: 2}).object3d instanceof THREE.Object3D, 'components must share the repository three.js instance');
});

await test('Golden tests catch moved pins, wrong outlines, impure builds and pinout gaps', async () => {
  const {libraryRoot} = await createLibrary();
  const variant = async (ref, edit) => {
    const definition = fixture(ref);
    edit(definition);
    await writeComponent(libraryRoot, ref, definition);
    return (await golden(libraryRoot, ref)).issues.join('; ');
  };
  assert.match(await variant('pin-header@1.0.0', d => (d.mating = d.mating.replace("box([0.64, 6, 0.64], p.mm)", "box([0.64, 6, 0.64], [p.mm[0] + (p.position === 3 ? 0.05 : 0), p.mm[1], p.mm[2]])"))), /Contact 3 is 0\.0500 mm from its grid cell/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('max: [8.89, 6, 2.27]', 'max: [8.89, 6, 3]'))), /Outline axis z/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('export function build() {', 'let builds = 0;\nexport function build() {\n  builds++;').replace('box([10.16, 4, 1], [3.81, 2, 1.77])', 'box([10.16, 4, builds], [3.81, 2, 1.77])'))), /building twice gave different GLB bytes/);
  assert.match(await variant('fan-header@1.0.0', d => d.component.contacts.pinout.pop()), /static pinout must cover exactly the populated positions/);
  assert.match(await variant('fan-header@1.0.0', d => (d.mating = d.mating.replace('contacts: [1, 2, 3, 4]', 'contacts: [1, 2, 3]'))), /build\(\) contacts differ from expected\(\) positions/);
  assert.match(await variant('mount-hole@1.0.0', d => (d.mating = d.mating.replace('keepOut: []', 'keepOut: [{minMm: [0, 0]}]'))), /keepOut must be/);
});

await test('Only released library components are usable; job-local components are always draft', async () => {
  const {root, libraryRoot} = await createLibrary();
  const candidate = await resolveComponent({libraryRoot}, 'pin-header@1.0.0');
  assert.equal(candidate.origin, 'library');
  assert.equal(candidate.usable, false);
  assert.deepEqual(candidate.issues, ['pin-header@1.0.0 is candidate; only released components can ship']);
  await assert.rejects(resolveComponent({libraryRoot}, 'pin-header@9.9.9'), /Unknown component pin-header@9\.9\.9/);
  const jobRoot = path.join(root, 'job');
  await writeComponent(jobRoot, 'local-header@0.1.0', {...fixture('fan-header@1.0.0'), component: {...fixture('fan-header@1.0.0').component, id: 'local-header', version: '0.1.0'}});
  const local = await resolveComponent({libraryRoot, jobRoot}, 'local-header@0.1.0');
  assert.equal(local.origin, 'job');
  assert.equal(local.usable, false);
  assert.equal(local.mating, null);
  assert.match(local.issues.join(), /job-local component, which is always draft/);
  await writeComponent(jobRoot, 'pin-header@1.0.0', fixture('pin-header@1.0.0'));
  await assert.rejects(resolveComponent({libraryRoot, jobRoot}, 'pin-header@1.0.0'), /exists both in the library and in the job/);
});

await test('A changed mating.mjs is loaded fresh, not from the module cache', async () => {
  const {libraryRoot} = await createLibrary();
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  const first = await loadComponent(dir);
  await writeFile(path.join(dir, 'mating.mjs'), fixture('fan-header@1.0.0').mating.replace('populated: 4', 'populated: 3'));
  const second = await loadComponent(dir);
  assert.notEqual(second.matingSha256, first.matingSha256);
  assert.equal(second.mating.expected().populated, 3);
  assert.equal(first.mating.expected().populated, 4);
});

await test('A missing release.json for a released component reports issues instead of throwing', async () => {
  const {root, libraryRoot} = await createLibrary();
  const ref = 'missing-release@1.0.0';
  const released = fixture('fan-header@1.0.0');
  released.component = {...released.component, id: 'missing-release', version: '1.0.0', status: 'released'};
  const dir = await writeComponent(libraryRoot, ref, released);
  // Do NOT write release.json, so it's missing
  const resolved = await resolveComponent({libraryRoot}, ref);
  assert.equal(resolved.usable, false);
  assert.match(resolved.issues.join('; '), /release\.json is missing or unreadable/);
});

console.log(passed + ' store and library tests passed; all components and sources are synthetic.');

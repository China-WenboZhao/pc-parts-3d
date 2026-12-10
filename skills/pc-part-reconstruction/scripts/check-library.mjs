// Library source and component library tests. Every component and source here is synthetic test data in temp
// directories.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, readdir, mkdir, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {hash} from './job-files.mjs';
import {kernelDir, repoRoot, resolveRoots, testRootsDir} from './roots.mjs';
import {importLibrarySource, librarySourceBytes, sourceExtension} from './sources.mjs';
import {parseRef, canonicalJson, componentDigest, componentSources, validateParams, paramCombos, validateComponent, scanMatingSource, validateExpected, loadComponent, resolveComponent, goldenTest, statedKeying, MAX_PARAM_COMBOS, releaseRecordIssues, componentLandmarks, literalIssues} from './library.mjs';
import {FIXTURE_COMPONENTS, SEGMENTED_COMPONENTS, LANDMARK_COMPONENTS, EVIDENCE_COMPONENTS, createLibrary, writeComponent, writeJobComponent} from './test-library-fixture.mjs';
import {THREE} from '#kernel/1/geometry.mjs';
import {renderGolden, effectiveVerdict, releaseComponent, deprecateComponent, libraryImpact, recordComponentVerdict, JUDGMENTS} from './library.mjs';
import {approveComponent, releaseFixtures, syntheticMeasurementRecord, writeLibrarySourceBytes, AGENT_REVIEWER, HUMAN_REVIEWER} from './test-library-fixture.mjs';
import {imageInfo} from './image-info.mjs';
import {statedKeying as sharedStatedKeying} from '../generators/shared/keying.mjs';
import {loadRubric, rubricBrief} from './rubric.mjs';
import {LAYOUT, LIBRARY_LAYOUT, libraryPaths} from './paths.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const tempLibrary = async () => path.join(await mkdtemp(path.join(tmpdir(), 'pc-library-sources-test-')), 'library');

await test('A library source\'s bytes live beside the index at library/sources/<id>.<ext>, the file its entry names', async () => {
  const libraryRoot = await tempLibrary(), library = libraryPaths(libraryRoot);
  assert.deepEqual([library.sources, library.sourceIndex, library.sourceFile('a.pdf')], [libraryRoot + '/sources', libraryRoot + '/' + LIBRARY_LAYOUT.sourceIndex, libraryRoot + '/sources/a.pdf']);
  assert.equal(LIBRARY_LAYOUT.sourceIndex, 'sources/index.json');
  const bytes = Buffer.from('SYNTHETIC library source');
  const written = await writeLibrarySourceBytes(libraryRoot, 'synthetic-a', bytes, '.txt');
  assert.deepEqual(written, {file: 'synthetic-a.txt', sha256: hash(bytes), bytes: bytes.length});
  assert.deepEqual(await readdir(library.sources), ['synthetic-a.txt']);
  assert.deepEqual(await librarySourceBytes(libraryRoot, {id: 'synthetic-a', ...written}), bytes);
});

await test('Library source bytes that changed, are missing or are not at <id>.<ext> are refused', async () => {
  const libraryRoot = await tempLibrary();
  const entry = {id: 'synthetic-b', ...await writeLibrarySourceBytes(libraryRoot, 'synthetic-b', Buffer.from('SYNTHETIC original'))};
  await writeFile(libraryPaths(libraryRoot).sourceFile(entry.file), 'tampered');
  await assert.rejects(librarySourceBytes(libraryRoot, entry), {message: 'library/sources/synthetic-b.txt does not match its sha256'});
  await assert.rejects(librarySourceBytes(libraryRoot, {...entry, id: 'synthetic-c', file: 'synthetic-c.txt'}), {message: 'library/sources/synthetic-c.txt is missing'});
  for (const file of ['../synthetic-b.txt', 'other.txt', 'synthetic-b', 'synthetic-b.TXT', undefined]) await assert.rejects(librarySourceBytes(libraryRoot, {...entry, file}), /its entry must name its file, library\/sources\/synthetic-b\.<ext>, beside library\/sources\/index\.json/);
});

await test('A source file\'s extension is its name\'s, else the content type\'s, else the bytes\' signature, else .bin', async () => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(8)]);
  assert.deepEqual([
    sourceExtension('Manual.PDF'), sourceExtension('w2000', 'image/png'), sourceExtension('detail', 'text/html; charset=utf-8'),
    sourceExtension('drawing.pdf', 'text/plain;charset=UTF-8'), sourceExtension('download', 'application/octet-stream', Buffer.from('%PDF-1.7')),
    sourceExtension('photo', null, png), sourceExtension('notes', null, Buffer.from('SYNTHETIC')), sourceExtension('.env'), sourceExtension('a.toolongext'),
    sourceExtension('page', null, Buffer.from('\n<!DOCTYPE html>\n<html><body>SYNTHETIC</body></html>')), sourceExtension('page', null, Buffer.from('<HTML lang="en">')),
    sourceExtension('page', null, Buffer.from('<htmlish>SYNTHETIC'))
  ], ['.pdf', '.png', '.html', '.pdf', '.pdf', '.png', '.bin', '.bin', '.bin', '.html', '.html', '.bin']);
});

await test('library_source_import writes library/sources/<id>.<ext> once and names it in the index; other bytes there are never overwritten', async () => {
  const roots = resolveRoots(await createLibrary()), library = libraryPaths(roots.libraryRoot);
  const file = path.join(path.dirname(roots.libraryRoot), 'synthetic-drawing.pdf'), bytes = Buffer.from('%PDF SYNTHETIC drawing for software tests; not real hardware');
  await writeFile(file, bytes);
  const entry = await importLibrarySource(roots, {id: 'synthetic-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC drawing', locator: 'SYNTHETIC sheet 1', license: 'redistributable', path: file});
  assert.deepEqual([entry.id, entry.file, entry.sha256], ['lib:synthetic-drawing', 'synthetic-drawing.pdf', hash(bytes)]);
  assert.deepEqual(await readFile(library.sourceFile('synthetic-drawing.pdf')), bytes);
  const index = JSON.parse(await readFile(library.sourceIndex, 'utf8'));
  assert.equal(index.sources.find(s => s.id === 'synthetic-drawing').file, 'synthetic-drawing.pdf');
  await writeFile(library.sourceFile('synthetic-squatter.pdf'), 'SYNTHETIC other bytes');
  await assert.rejects(importLibrarySource(roots, {id: 'synthetic-squatter', kind: 'manufacturer_drawing', title: 'SYNTHETIC', locator: 'SYNTHETIC', license: 'redistributable', path: file}), {message: 'library/sources/synthetic-squatter.pdf already exists with other bytes; source files are never overwritten'});
  assert.equal(JSON.parse(await readFile(library.sourceIndex, 'utf8')).sources.some(s => s.id === 'synthetic-squatter'), false);
});

await test('Default roots resolve from the repository and can be overridden, with no store', async () => {
  assert.deepEqual(resolveRoots(), {
    repoRoot, libraryRoot: path.join(repoRoot, 'library'),
    jobsRoot: path.join(repoRoot, 'jobs'), generatorsRoot: path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'generators')
  });
  assert.equal(kernelDir(), path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'kernel', '1'));
  assert.equal(testRootsDir, path.join(repoRoot, 'tmp'));
  assert.equal(resolveRoots({libraryRoot: '/tmp/elsewhere'}).libraryRoot, path.resolve('/tmp/elsewhere'));
  await readFile(path.join(repoRoot, 'AGENTS.md'));
});

await test('Source bytes, work/ images and the job GLB are tracked by git LFS; the library index and job specs are not', async () => {
  const attributes = file => execFileSync('git', ['check-attr', 'filter', 'diff', 'merge', '--', file], {cwd: repoRoot, encoding: 'utf8'});
  const lfs = ['jobs/motherboard/synthetic-board/resources/manual.pdf', 'jobs/motherboard/synthetic-board/resources/front.png', 'library/sources/synthetic-drawing.pdf', 'library/sources/synthetic-page.html', 'jobs/motherboard/synthetic-board/work/crops/front-0-0-10-10.png', 'jobs/motherboard/synthetic-board/work/views/front-beauty.png', 'jobs/motherboard/synthetic-board/work/page.png', 'jobs/motherboard/synthetic-board/output/model.glb'];
  for (const file of lfs) assert.match(attributes(file), /filter: lfs\n.*diff: lfs\n.*merge: lfs/, file);
  for (const file of ['library/sources/index.json', 'jobs/motherboard/synthetic-board/workflow.json', 'jobs/motherboard/synthetic-board/spec/part.json', 'jobs/motherboard/synthetic-board/work/workflow-report.json', 'jobs/motherboard/synthetic-board/output/model.json', 'store/sha256/ab/' + 'ab'.repeat(32)]) assert.doesNotMatch(attributes(file), /lfs/, file);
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
  assert.match(scanMatingSource("import x from '#kernel/1/../../scripts/x.mjs';").join(), /may import only #kernel\/<version>\/\*\.mjs/);
  assert.match(scanMatingSource("import {box} from '../../../kernel/geometry.mjs';").join(), /may import only/);
  assert.match(scanMatingSource("import * as THREE from 'three';").join(), /may import only/);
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
  await writeJobComponent(jobRoot, 'local-header@0.1.0',{...fixture('fan-header@1.0.0'), component: {...fixture('fan-header@1.0.0').component, id: 'local-header', version: '0.1.0'}});
  const local = await resolveComponent({libraryRoot, jobRoot}, 'local-header@0.1.0');
  assert.equal(local.origin, 'job');
  assert.equal(local.usable, false);
  assert.equal(local.mating, null);
  assert.match(local.issues.join(), /job-local component, which is always draft/);
  await writeJobComponent(jobRoot, 'pin-header@1.0.0', fixture('pin-header@1.0.0'));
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

const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const gateOf = (result, id) => result.gates.find(g => g.id === id);

await test('Golden renders cover every combination and mode, deterministically', async () => {
  const {libraryRoot} = await createLibrary();
  const first = await renderGolden({libraryRoot}, 'pin-header@1.0.0');
  assert.equal(first.renders.length, 6);
  assert.deepEqual(first.renders.map(r => r.file), ['golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png', 'golden/combo-0-geometry_only.png', 'golden/combo-1-mating_face.png', 'golden/combo-1-oblique.png', 'golden/combo-1-geometry_only.png']);
  const dir = componentDir(libraryRoot, 'pin-header@1.0.0');
  for (const r of first.renders) {
    const bytes = await readFile(path.join(dir, r.file));
    assert.equal(hash(bytes), r.sha256);
    assert.deepEqual(imageInfo(bytes), {format: 'png', width: 256, height: 256});
    assert.ok(r.interfacePixels > 40);
  }
  const again = await renderGolden({libraryRoot}, 'pin-header@1.0.0');
  assert.deepEqual(again.renders.map(r => r.sha256), first.renders.map(r => r.sha256));
  assert.equal((await readJson(path.join(dir, 'golden', 'renders.json'))).componentSha256, componentDigest(fixture('pin-header@1.0.0').component));
});

await test('A candidate releases end to end on agent verdicts alone', async () => {
  const {libraryRoot} = await createLibrary();
  const refused = await releaseComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(refused.released, false);
  assert.deepEqual(refused.gates.map(g => g.id + ':' + g.status), ['schema:pass', 'golden:pass', 'renders:fail', 'judgments:fail', 'sources:pass']);
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {reviewer: AGENT_REVIEWER});
  const result = await releaseComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  const record = await readJson(path.join(dir, 'release.json'));
  assert.deepEqual(Object.keys(record.files).sort(), ['golden/combo-0-geometry_only.png', 'golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png', 'golden/renders.json', 'mating.mjs', 'review.json']);
  // The record pins every kernel/1 file and the three.js package-lock.json locks, by version and integrity.
  assert.deepEqual(Object.keys(record.kernel), ['1/geometry.mjs', '1/profile.mjs']);
  for (const file of ['geometry.mjs', 'profile.mjs']) assert.equal(record.kernel['1/' + file], hash(await readFile(path.join(kernelDir(), file))));
  const locked = JSON.parse(await readFile(path.join(repoRoot, 'package-lock.json'), 'utf8')).packages['node_modules/three'];
  assert.deepEqual(record.three, {version: '0.180.0', integrity: locked.integrity});
  assert.match(record.three.integrity, /^sha512-/);
  assert.equal(record.threeRevision, undefined);
  assert.equal(record.golden.length, 1);
  assert.deepEqual(record.sources.map(s => s.id + ':' + s.license), ['lib:synthetic-header-drawing:redistributable']);
  assert.equal((await readJson(path.join(dir, 'component.json'))).status, 'released');
  const resolved = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(resolved.usable, true, resolved.issues.join('; '));
  assert.equal(resolved.releaseSha256, hash(await readFile(path.join(dir, 'release.json'))));
});

await test('Only candidates can be released, and released versions never change', async () => {
  const {libraryRoot} = await createLibrary();
  const draft = fixture('mount-hole@1.0.0');
  draft.component.status = 'draft';
  await writeComponent(libraryRoot, 'mount-hole@1.0.0', draft);
  await renderGolden({libraryRoot}, 'mount-hole@1.0.0');
  await approveComponent(libraryRoot, 'mount-hole@1.0.0');
  assert.match((await releaseComponent({libraryRoot}, 'mount-hole@1.0.0')).issues.join(), /status is draft; set it to candidate/);
  await releaseFixtures({libraryRoot}, ['pin-header@1.0.0']);
  await assert.rejects(renderGolden({libraryRoot}, 'pin-header@1.0.0'), /is released; released versions never change/);
  await assert.rejects(releaseComponent({libraryRoot}, 'pin-header@1.0.0'), /is released/);
  const dir = componentDir(libraryRoot, 'pin-header@1.0.0');
  await writeFile(path.join(dir, 'golden', 'combo-0-oblique.png'), 'tampered');
  await writeFile(path.join(dir, 'notes.txt'), 'added after release');
  const issues = (await resolveComponent({libraryRoot}, 'pin-header@1.0.0')).issues.join('; ');
  assert.match(issues, /golden\/combo-0-oblique\.png changed or was added since release/);
  assert.match(issues, /notes\.txt changed or was added since release/);
});

await test('A changed kernel, or another three.js version or integrity, makes released versions unusable', async () => {
  const {libraryRoot} = await createLibrary();
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  const file = path.join(componentDir(libraryRoot, 'fan-header@1.0.0'), 'release.json');
  const record = await readJson(file);
  const rewrite = async fields => {
    await writeFile(file, JSON.stringify({...record, ...fields}, null, 2) + '\n');
    return (await resolveComponent({libraryRoot}, 'fan-header@1.0.0')).issues.join('; ');
  };
  assert.match(await rewrite({kernel: {'1/geometry.mjs': '0'.repeat(64)}}), /kernel changed since release \(1\/geometry\.mjs\)/);
  // The keys of the old library/kernel record name no kernel/1 file, so they count as changed.
  assert.match(await rewrite({kernel: {'geometry.mjs': record.kernel['1/geometry.mjs']}}), /kernel changed since release \(geometry\.mjs\)/);
  assert.match(await rewrite({kernel: {}}), /kernel changed since release \(no kernel record\)/);
  assert.match(await rewrite({three: {...record.three, version: '0.179.0'}}), /three\.js 0\.180\.0 \(sha512-[^)]+\) in package-lock\.json differs from 0\.179\.0 \(sha512-[^)]+\) used at release/);
  assert.match(await rewrite({three: {...record.three, integrity: 'sha512-SYNTHETIC'}}), /differs from 0\.180\.0 \(sha512-SYNTHETIC\) used at release/);
  // A record from before the npm package, with only threeRevision, pins no lockfile integrity.
  const {three, ...older} = record;
  assert.match(await rewrite({three: undefined, ...older, threeRevision: '180'}), /differs from undefined \(undefined\) used at release/);
  await writeFile(file, JSON.stringify(record, null, 2) + '\n');
  assert.equal((await resolveComponent({libraryRoot}, 'fan-header@1.0.0')).usable, true);
});

await test('A lockfile that locks another three.js, or a node_modules/ that differs from the lockfile, makes released versions unusable', async () => {
  const {root, libraryRoot} = await createLibrary();
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  const loaded = await loadComponent(componentDir(libraryRoot, 'fan-header@1.0.0'));
  // A SYNTHETIC repository copy: its own package-lock.json and node_modules/three/package.json.
  const repo = path.join(root, 'repository-copy');
  const lock = JSON.parse(await readFile(path.join(repoRoot, 'package-lock.json'), 'utf8'));
  const writeCopy = async (lockedThree, installedVersion) => {
    await mkdir(path.join(repo, 'node_modules', 'three'), {recursive: true});
    await writeFile(path.join(repo, 'package-lock.json'), JSON.stringify({...lock, packages: {...lock.packages, 'node_modules/three': lockedThree}}, null, 2) + '\n');
    await writeFile(path.join(repo, 'node_modules', 'three', 'package.json'), JSON.stringify({name: 'three', version: installedVersion}) + '\n');
  };
  const locked = lock.packages['node_modules/three'];
  await writeCopy(locked, locked.version);
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {repo}), []);
  await writeCopy(locked, '0.181.0');
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {repo}), ['node_modules has three.js 0.181.0, not the 0.180.0 package-lock.json pins; run npm ci']);
  await writeCopy({...locked, version: '0.181.0', integrity: 'sha512-SYNTHETIC'}, '0.181.0');
  assert.match((await releaseRecordIssues(loaded, libraryRoot, {repo})).join('; '), /three\.js 0\.181\.0 \(sha512-SYNTHETIC\) in package-lock\.json differs from 0\.180\.0/);
  await writeCopy(undefined, locked.version);
  assert.match((await releaseRecordIssues(loaded, libraryRoot, {repo})).join('; '), /three\.js null \(null\) in package-lock\.json differs/);
});

await test('The latest human verdict takes precedence over agent verdicts', async () => {
  const pass = reviewer => ({status: 'pass', reason: 'SYNTHETIC looks right', reviewer, renderFiles: ['golden/combo-0-mating_face.png']});
  const fail = reviewer => ({status: 'fail', reason: 'SYNTHETIC ramp is on the wrong side', reviewer, renderFiles: ['golden/combo-0-mating_face.png']});
  assert.equal(effectiveVerdict([pass(AGENT_REVIEWER), fail(HUMAN_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict([fail(HUMAN_REVIEWER), pass(AGENT_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict([fail(AGENT_REVIEWER), pass(HUMAN_REVIEWER), fail(AGENT_REVIEWER)]).status, 'pass');
  assert.equal(effectiveVerdict([pass(AGENT_REVIEWER), fail(AGENT_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict(undefined), null);
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {polarization: [pass(AGENT_REVIEWER), fail(HUMAN_REVIEWER)]}});
  const result = await releaseComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(result.released, false);
  assert.deepEqual(gateOf(result, 'judgments').issues, ['polarization failed (human synthetic-user): SYNTHETIC ramp is on the wrong side']);
});

await test('Every verdict needs a reviewer stamp, a reason and cited golden renders', async () => {
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  const files = ['golden/combo-0-mating_face.png'];
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {
    housingProfile: {status: 'pass', reason: 'SYNTHETIC', renderFiles: files},
    matingFace: {status: 'pass', reason: 'SYNTHETIC', reviewer: {type: 'robot', id: 'x', session: 'y'}, renderFiles: files},
    contactShape: {status: 'pass', reason: 'SYNTHETIC', reviewer: {type: 'agent', id: 'x'}, renderFiles: files},
    contactLayout: {status: 'pass', reason: ' ', reviewer: AGENT_REVIEWER, renderFiles: files},
    polarization: {status: 'pass', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER, renderFiles: ['golden/not-a-golden-render.png']}
  }});
  const issues = gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'judgments').issues;
  assert.deepEqual(issues, [
    'housingProfile: each verdict needs reviewer {type: human|agent, id, session}',
    'contactShape: each verdict needs reviewer {type: human|agent, id, session}',
    'contactLayout: each verdict needs status pass|fail|not_applicable and a reason',
    'polarization: cite the golden renders the verdict was made from',
    'matingFace: each verdict needs reviewer {type: human|agent, id, session}'
  ]);
});

await test('Only cavity and retention may be not applicable, plus contact judgments on mounts', async () => {
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0', {overrides: {contactShape: {status: 'not_applicable', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER, renderFiles: ['golden/combo-0-oblique.png']}}});
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'judgments').issues, ['contactShape cannot be not_applicable for this component']);
  await releaseFixtures({libraryRoot}, ['mount-hole@1.0.0']);
});

await test('Review and renders go stale when component.json or mating.mjs change', async () => {
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const changed = fixture('fan-header@1.0.0');
  changed.component.keying = 'synthetic-ramp-v2';
  await writeComponent(libraryRoot, 'fan-header@1.0.0', changed);
  const result = await releaseComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.match(gateOf(result, 'renders').issues.join(), /Golden renders are stale/);
  assert.match(gateOf(result, 'judgments').issues.join(), /review\.json is stale/);
});

await test('Tampered golden renders fail the renders gate', async () => {
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  await writeFile(path.join(dir, 'golden', 'combo-0-oblique.png'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const record = await readJson(path.join(dir, 'golden', 'renders.json'));
  record.renders[0].viewport = [512, 512];
  await writeFile(path.join(dir, 'golden', 'renders.json'), JSON.stringify(record));
  const issues = gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'renders').issues;
  assert.deepEqual(issues, [
    'Golden render golden/combo-0-mating_face.png is 256x256 but declares 512,512',
    'Golden render hash differs: golden/combo-0-oblique.png',
    'Golden render is not a PNG: golden/combo-0-oblique.png'
  ]);
});

await test('Component sources must resolve through the sources index to intact bytes at library/sources/<id>.<ext>', async () => {
  const {libraryRoot} = await createLibrary();
  await renderGolden({libraryRoot}, 'fan-header@1.0.0');
  await approveComponent(libraryRoot, 'fan-header@1.0.0');
  const library = libraryPaths(libraryRoot), index = await readJson(library.sourceIndex);
  await writeFile(library.sourceFile(index.sources[0].file), 'tampered');
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'sources').issues, ['Library source lib:synthetic-header-drawing: library/sources/synthetic-header-drawing.txt does not match its sha256']);
  await unlink(library.sourceFile(index.sources[0].file));
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'sources').issues, ['Library source lib:synthetic-header-drawing: library/sources/synthetic-header-drawing.txt is missing']);
  await writeFile(library.sourceIndex, JSON.stringify({sources: []}));
  assert.deepEqual(gateOf(await releaseComponent({libraryRoot}, 'fan-header@1.0.0'), 'sources').issues, ['Library source lib:synthetic-header-drawing is not in library/sources/index.json']);
});

await test('Deprecating a released version makes it unusable and keeps its content hash', async () => {
  const {libraryRoot} = await createLibrary();
  await assert.rejects(deprecateComponent({libraryRoot}, 'fan-header@1.0.0', 'SYNTHETIC'), /Only a released version can be deprecated/);
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  await assert.rejects(deprecateComponent({libraryRoot}, 'fan-header@1.0.0', ' '), /Explain why/);
  const before = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.deepEqual(await deprecateComponent({libraryRoot}, 'fan-header@1.0.0', 'SYNTHETIC ramp moved in 1.0.1'), {deprecated: true, component: 'fan-header@1.0.0', reason: 'SYNTHETIC ramp moved in 1.0.1'});
  const after = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(after.componentSha256, before.componentSha256);
  assert.equal(after.releaseSha256, before.releaseSha256);
  assert.equal(after.usable, false);
  assert.deepEqual(after.issues, ['fan-header@1.0.0 is deprecated; only released components can ship']);
});

await test('library_impact lists jobs pinning a version and jobs on other versions', async () => {
  const {jobsRoot} = await createLibrary();
  const pin = async (job, components) => {
    await mkdir(path.dirname(path.join(jobsRoot, job, LAYOUT.manifest)), {recursive: true});
    await writeFile(path.join(jobsRoot, job, LAYOUT.manifest), JSON.stringify({components}));
  };
  await pin('motherboard/board-a', [{ref: 'fan-header@1.0.0', componentSha256: 'a'.repeat(64)}, {ref: 'mount-hole@1.0.0', componentSha256: 'b'.repeat(64)}]);
  await pin('motherboard/board-b', [{ref: 'fan-header@0.9.0', componentSha256: 'c'.repeat(64)}]);
  await pin('fan/fan-c', [{ref: 'pin-header@1.0.0', componentSha256: 'd'.repeat(64)}]);
  await mkdir(path.join(jobsRoot, 'motherboard', 'no-manifest'), {recursive: true});
  assert.deepEqual(await libraryImpact({jobsRoot}, 'fan-header@1.0.0'), {
    component: 'fan-header@1.0.0',
    pinned: [{job: 'motherboard/board-a', componentSha256: 'a'.repeat(64)}],
    otherVersions: [{job: 'motherboard/board-b', ref: 'fan-header@0.9.0'}]
  });
});

await test('An added kernel file keeps the version usable; a changed recorded file does not', async () => {
  const {root, libraryRoot} = await createLibrary();
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  const loaded = await loadComponent(componentDir(libraryRoot, 'fan-header@1.0.0'));
  // An editable copy of kernel/1, hashed in place of the repository's.
  const kernel = path.join(root, 'kernel-copy', '1');
  await mkdir(kernel, {recursive: true});
  for (const file of await readdir(kernelDir())) await writeFile(path.join(kernel, file), await readFile(path.join(kernelDir(), file)));
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {kernel}), []);
  // Adding a new kernel file: the recorded hashes are unchanged, so no issue.
  await writeFile(path.join(kernel, 'extra-synthetic.mjs'), '// SYNTHETIC extra kernel file for test');
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {kernel}), []);
  // Changing a recorded kernel file: its hash differs from the release record.
  await writeFile(path.join(kernel, 'geometry.mjs'), '// SYNTHETIC modified geometry');
  const issues = await releaseRecordIssues(loaded, libraryRoot, {kernel});
  assert.match(issues.join('; '), /kernel changed since release \(1\/geometry\.mjs\); release a new component version/);
});

await test('A changed sources index entry makes a released version unusable', async () => {
  const {libraryRoot} = await createLibrary();
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  // Confirm usable before the change.
  assert.equal((await resolveComponent({libraryRoot}, 'fan-header@1.0.0')).usable, true);
  // Re-point the index entry to a different sha256.
  const indexFile = path.join(libraryRoot, 'sources', 'index.json');
  const index = JSON.parse(await readFile(indexFile, 'utf8'));
  index.sources[0] = {...index.sources[0], sha256: '0'.repeat(64)};
  await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
  const resolved = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(resolved.usable, false);
  assert.match(resolved.issues.join('; '), /Library source lib:synthetic-header-drawing changed since release/);
});

// Static imports of a module and everything it reaches through relative paths and '#kernel/' specifiers, resolved by
// the package.json imports entry. Other bare specifiers, such as 'three' and 'node:fs', are collected, not followed.
// Dynamic import() is not followed.
const kernelTarget = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).imports['#kernel/*'];
const staticImports = (file, found = {seen: new Set(), bare: new Set()}) => {
  if (found.seen.has(file)) return found;
  found.seen.add(file);
  for (const match of readFileSync(file, 'utf8').matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] ?? match[2];
    if (specifier.startsWith('.')) staticImports(path.resolve(path.dirname(file), specifier), found);
    else if (specifier.startsWith('#kernel/')) staticImports(path.join(repoRoot, kernelTarget.replace('*', specifier.slice('#kernel/'.length))), found);
    else found.bare.add(specifier);
  }
  return found;
};
const repoRelative = file => path.relative(repoRoot, file).split(path.sep).join('/');

await test('Importing the tools, the gates or paths.mjs does not load three.js', async () => {
  // The generator rules shared with the tools: pure modules that import nothing, so they cannot reach three.js.
  const pureGeneratorModules = ['appearance', 'keying', 'layout', 'receipts'].map(name => 'skills/pc-part-reconstruction/generators/shared/' + name + '.mjs');
  for (const file of pureGeneratorModules) {
    const {seen, bare} = staticImports(path.join(repoRoot, file));
    assert.deepEqual([[...seen].map(repoRelative), [...bare]], [[file], []]);
  }
  const entries = ['workflow.mjs', 'agent-tools.mjs', 'library.mjs', 'render.mjs', 'measured-checks.mjs', 'policies.mjs', 'photo.mjs', 'observations.mjs', 'registration.mjs', 'placements.mjs', 'landmarks.mjs', 'rubric.mjs', 'escapes.mjs', 'paths.mjs'];
  for (const entry of entries) {
    const {seen, bare} = staticImports(fileURLToPath(new URL('./' + entry, import.meta.url)));
    const reached = [...seen].map(repoRelative);
    if (entry === 'workflow.mjs' || entry === 'agent-tools.mjs') assert.ok(reached.includes('skills/pc-part-reconstruction/scripts/library.mjs'), entry + ' should reach library.mjs');
    assert.deepEqual(reached.filter(f => f.startsWith('skills/pc-part-reconstruction/kernel/') || f.startsWith('node_modules/') || (f.includes('/generators/') && !pureGeneratorModules.includes(f))), [], entry);
    assert.deepEqual([...bare].filter(s => s === 'three' || s.startsWith('three/') || s.startsWith('#')), [], entry);
  }
  assert.deepEqual([...staticImports(fileURLToPath(new URL('./paths.mjs', import.meta.url))).bare], []);
  // The scan does see three.js where it is imported: the exporter reaches kernel/1 and both import the package.
  const exporter = staticImports(path.join(repoRoot, 'skills/pc-part-reconstruction/generators/shared/glb-export.mjs'));
  assert.ok([...exporter.seen].map(repoRelative).includes('skills/pc-part-reconstruction/kernel/1/geometry.mjs'));
  assert.ok(['three', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/exporters/GLTFExporter.js'].every(s => exporter.bare.has(s)));
});

await test('A released version is trusted through its release record, even when a newer schema rule rejects it', async () => {
  const {libraryRoot} = await createLibrary();
  await releaseFixtures({libraryRoot}, ['fan-header@1.0.0']);
  const dir = componentDir(libraryRoot, 'fan-header@1.0.0');
  // Simulate a version released before validateComponent required "family": drop it and re-lock the record.
  const {family, ...older} = await readJson(path.join(dir, 'component.json'));
  await writeFile(path.join(dir, 'component.json'), JSON.stringify(older, null, 2) + '\n');
  const recordFile = path.join(dir, 'release.json');
  await writeFile(recordFile, JSON.stringify({...await readJson(recordFile), componentSha256: componentDigest(older)}, null, 2) + '\n');
  assert.deepEqual(validateComponent(older, {id: 'fan-header', version: '1.0.0'}), ['family is required']);
  const resolved = await resolveComponent({libraryRoot}, 'fan-header@1.0.0');
  assert.equal(resolved.usable, true, resolved.issues.join('; '));
  // An unreleased version is still validated, and a released one copied to another directory is refused.
  const draft = fixture('mount-hole@1.0.0');
  delete draft.component.family;
  await writeComponent(libraryRoot, 'mount-hole@1.0.0', draft);
  assert.match((await resolveComponent({libraryRoot}, 'mount-hole@1.0.0')).issues.join('; '), /mount-hole@1\.0\.0: family is required/);
  const copy = path.join(libraryRoot, 'components', 'fan-header', '1.0.1');
  await mkdir(copy, {recursive: true});
  for (const file of ['component.json', 'mating.mjs', 'release.json']) await writeFile(path.join(copy, file), await readFile(path.join(dir, file)));
  assert.match((await resolveComponent({libraryRoot}, 'fan-header@1.0.1')).issues.join('; '), /component\.json id\/version must match its directory fan-header@1\.0\.1/);
});

await test('expected() may give segments, and broken segment chains, mixed forms and bad keying are refused', async () => {
  const {expected} = await import('data:text/javascript,' + encodeURIComponent(SEGMENTED_COMPONENTS['edge-slot@1.0.0'].mating.replace(/^import .*$/m, 'const box=()=>{},material=()=>{},mesh=()=>{},group=()=>{};')));
  const good = expected({population: 'full'});
  assert.deepEqual(validateExpected(good, 'x'), []);
  assert.deepEqual(validateExpected(expected({population: 'unknown'}), 'x'), []);
  const issues = edit => {
    const copy = structuredClone(good);
    edit(copy);
    return validateExpected(copy, 'x').join('; ');
  };
  assert.match(issues(e => (e.segments[1].firstPosition = 5)), /segment 2 must start at position 4/);
  assert.match(issues(e => (e.rows = 1)), /segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form/);
  assert.match(issues(e => (e.segments = [])), /segments must be a non-empty array/);
  assert.match(issues(e => (e.segments[2].colStepMm = [1, 0])), /segment 3 needs pin1Mm, colStepMm and rowStepMm as \[x, y, z\]/);
  assert.match(issues(e => (e.positions[4].mm[0] += 0.5)), /position 5 is not at its segment grid cell/);
  assert.match(issues(e => (e.keying = '')), /keying must be a non-empty string or null/);
  assert.match(issues(e => {
    e.positions.pop();
    e.populated = 13;
  }), /populated plus missing must equal the 14 layout positions/);
});

await test('A segmented slot passes the golden test; only contacts.modeled false lets a connector leave gender unknown', async () => {
  const {libraryRoot} = await createLibrary();
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(libraryRoot, ref, structuredClone(definition));
  const slot = await golden(libraryRoot, 'edge-slot@1.0.0');
  assert.equal(slot.status, 'pass', slot.issues.join('; '));
  assert.equal(slot.combos.length, 2);
  const bare = await golden(libraryRoot, 'bare-socket@1.0.0');
  assert.equal(bare.status, 'pass', bare.issues.join('; '));
  const where = {id: 'edge-slot', version: '1.0.0'};
  const component = () => structuredClone(SEGMENTED_COMPONENTS['edge-slot@1.0.0'].component);
  assert.match(validateComponent({...component(), gender: 'unknown'}, where).join('; '), /Contact gender must be known unless contacts\.modeled is false/);
  assert.deepEqual(validateComponent({...component(), gender: 'unknown', contacts: {modeled: false}}, where), []);
  assert.match(validateComponent({...component(), contacts: {modeled: 'no'}}, where).join('; '), /contacts\.modeled must be true or false/);
  // contacts.modeled false must hold for every combination, and an unmodelled combination declares no layout.
  await writeComponent(libraryRoot, 'edge-slot@1.0.0', {...structuredClone(SEGMENTED_COMPONENTS['edge-slot@1.0.0']), component: {...component(), contacts: {modeled: false}}});
  assert.match((await golden(libraryRoot, 'edge-slot@1.0.0')).issues.join('; '), /"population":"full"\}: contacts\.modeled is false, so expected\(\) must have no contacts/);
  const mating = SEGMENTED_COMPONENTS['edge-slot@1.0.0'].mating.replace("positions: [], populated: 0, rows: 0, cols: 0, missing: []", "positions: [], populated: 0, rows: 1, cols: 2, missing: [1, 2]");
  await writeComponent(libraryRoot, 'edge-slot@1.0.0', {component: component(), mating});
  assert.match((await golden(libraryRoot, 'edge-slot@1.0.0')).issues.join('; '), /"population":"unknown"\}: a connector without modelled contacts must declare no layout/);
});

await test('Golden combos and golden renders record the keying each combination states', async () => {
  const roots = await createLibrary();
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(roots.libraryRoot, ref, structuredClone(definition));
  const keyings = async ref => (await golden(roots.libraryRoot, ref)).combos.map(c => c.keying);
  assert.deepEqual(await keyings('edge-slot@1.0.0'), ['synthetic-key-gap', 'synthetic-key-gap']);
  assert.deepEqual(await keyings('fan-header@1.0.0'), ['synthetic-ramp']);
  assert.deepEqual(await keyings('pin-header@1.0.0'), ['none', 'none']);
  assert.deepEqual(await keyings('mount-hole@1.0.0'), [null]);
  // bare-socket: unmodelled, unkeyed → null (not 'none'): the contract states its polarization as unknown.
  assert.deepEqual(await keyings('bare-socket@1.0.0'), [null]);
  const {renders} = await renderGolden(roots, 'edge-slot@1.0.0');
  assert.deepEqual(renders.map(r => r.keying), Array(6).fill('synthetic-key-gap'));
});

await test('statedKeying is the one keying rule: unmodelled unkeyed non-mount is null, modelled unkeyed is none', async () => {
  // library.mjs records the rule that generators/shared/contract.mjs writes as the polarization code.
  assert.equal(statedKeying, sharedStatedKeying);
  // SYNTHETIC non-mount with no component-level keying.
  const unkeyed = {id: 'synthetic', version: '1.0.0', matingRole: 'receptacle'};
  // Unmodelled (populated 0, no stated keying) → null: the polarization is unknown.
  assert.equal(statedKeying(unkeyed, {populated: 0}), null);
  // Modelled with no keying → 'none'.
  assert.equal(statedKeying(unkeyed, {populated: 2}), 'none');
  // A stated keying is forwarded unchanged regardless of populated count.
  assert.equal(statedKeying(unkeyed, {populated: 0, keying: 'synthetic-key-gap'}), 'synthetic-key-gap');
  // A mount is always null regardless of modelled status.
  assert.equal(statedKeying({...unkeyed, matingRole: 'mount'}, {populated: 0}), null);
  assert.equal(statedKeying({...unkeyed, matingRole: 'mount'}, {populated: 4}), null);
});

await test('component_review appends stamped agent verdicts on current renders, and the release accepts them', async () => {
  const roots = await createLibrary();
  const ref = 'fan-header@1.0.0', reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-2'};
  const review = (judgment, status, extra = {}) => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC ' + judgment + ' compared with the drawing', ...reviewer, ...extra});
  await assert.rejects(review('cavity', 'pass'), /Golden renders are not current \(golden\/renders\.json is missing; run component_render\); run component_render first/);
  await renderGolden(roots, ref);
  const first = await review('polarization', 'fail');
  assert.deepEqual(first.verdict.reviewer, {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-2'});
  assert.deepEqual(first.verdict.renderFiles, ['golden/combo-0-geometry_only.png', 'golden/combo-0-mating_face.png', 'golden/combo-0-oblique.png']);
  assert.equal(first.replacedStaleReview, false);
  for (const judgment of JUDGMENTS) await review(judgment, ['cavity', 'retention'].includes(judgment) ? 'not_applicable' : 'pass', {sourceIds: ['lib:synthetic-header-drawing']});
  const saved = await readJson(path.join(componentDir(roots.libraryRoot, ref), 'review.json'));
  assert.equal(saved.judgments.polarization.length, 2);
  assert.equal(effectiveVerdict(saved.judgments.polarization).status, 'pass');
  await assert.rejects(review('cavity', 'pass', {renderFiles: ['golden/nope.png']}), /Cite current golden renders; not current: golden\/nope\.png/);
  await assert.rejects(review('cavity', 'pass', {sourceIds: ['lib:synthetic-missing']}), /Library source lib:synthetic-missing is not in library\/sources\/index\.json/);
  await assert.rejects(review('wiring', 'pass'), /judgment must be one of housingProfile/);
  const released = await releaseComponent(roots, ref);
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  await assert.rejects(review('cavity', 'pass'), /fan-header@1\.0\.0 is released; released versions never change/);
  // A review made before component.json changed is replaced, not extended.
  const other = 'pin-header@1.0.0';
  await renderGolden(roots, other);
  await recordComponentVerdict(roots, {component: other, judgment: 'cavity', status: 'not_applicable', reason: 'SYNTHETIC open header', ...reviewer});
  const file = path.join(componentDir(roots.libraryRoot, other), 'component.json');
  await writeFile(file, JSON.stringify({...await readJson(file), supplierParts: [{part: 'SYNTHETIC-2X5', source: 'lib:synthetic-header-drawing'}]}, null, 2) + '\n');
  await renderGolden(roots, other);
  const replaced = await recordComponentVerdict(roots, {component: other, judgment: 'retention', status: 'not_applicable', reason: 'SYNTHETIC no latch', ...reviewer});
  assert.equal(replaced.replacedStaleReview, true);
  assert.deepEqual(Object.keys((await readJson(path.join(componentDir(roots.libraryRoot, other), 'review.json'))).judgments), ['retention']);
  assert.deepEqual(replaced.pending, ['housingProfile', 'cavity', 'contactShape', 'contactLayout', 'polarization', 'matingFace']);
});
await test('component_review rejects not_applicable for judgments that cannot be not applicable', async () => {
  const roots = await createLibrary();
  const ref = 'fan-header@1.0.0';
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-na'};
  await assert.rejects(recordComponentVerdict(roots, {component: ref, judgment: 'housingProfile', status: 'not_applicable', reason: 'SYNTHETIC', ...reviewer}), /housingProfile cannot be not_applicable for fan-header@1\.0\.0/);
  await assert.rejects(recordComponentVerdict(roots, {component: ref, judgment: 'contactShape', status: 'not_applicable', reason: 'SYNTHETIC', ...reviewer}), /contactShape cannot be not_applicable/);
  const mountRef = 'mount-hole@1.0.0';
  await renderGolden(roots, mountRef);
  await recordComponentVerdict(roots, {component: mountRef, judgment: 'contactShape', status: 'not_applicable', reason: 'SYNTHETIC mount no contacts', ...reviewer});
});

await test('A held review lock stops recording without changing review.json', async () => {
  const roots = await createLibrary();
  const ref = 'pin-header@1.0.0';
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-lock'};
  const lockFile = path.join(componentDir(roots.libraryRoot, ref), 'review.lock');
  await writeFile(lockFile, 'test lock');
  await assert.rejects(recordComponentVerdict(roots, {component: ref, judgment: 'housingProfile', status: 'pass', reason: 'SYNTHETIC', ...reviewer}), /pin-header@1\.0\.0 is locked; retry/);
  await assert.rejects(readFile(path.join(componentDir(roots.libraryRoot, ref), 'review.json')), /ENOENT/);
  await unlink(lockFile);
  await recordComponentVerdict(roots, {component: ref, judgment: 'housingProfile', status: 'pass', reason: 'SYNTHETIC', ...reviewer});
});

await test('A component built in registration units with the profile kernel passes the golden test', async () => {
  const {libraryRoot} = await createLibrary();
  // SYNTHETIC: the fan-header fixture rebuilt the way the e48523c ports are, in invented 0.5 mm units.
  const mating = `import {mesh, group} from '#kernel/1/geometry.mjs';
import {roundedRect, extrude, squarePost, hexMaterial, bake, bakeScale} from '#kernel/1/profile.mjs';
const UNIT = 0.5, STEP = 5.08, BOTTOM = -2, TOP = 12;
const nylon = hexMaterial('SYNTHETIC nylon', '#27282c'), tin = hexMaterial('SYNTHETIC tin', '#d4d1c6', 0.42, 0.31);
export function expected() {
  const positions = [1, 2, 3, 4].map(p => ({position: p, mm: [(p - 1) * STEP * UNIT, ((BOTTOM + TOP) / 2) * UNIT, 0]}));
  return {positions, populated: 4, rows: 1, cols: 4, missing: [], numbering: 'row_major', pitchMm: {row: STEP * UNIT, col: STEP * UNIT}, pin1Mm: positions[0].mm,
    outlineMm: {min: [-2.54 * UNIT, BOTTOM * UNIT, -2.54 * UNIT], max: [17.78 * UNIT, TOP * UNIT, 2.54 * UNIT]}};
}
export function build() {
  const housing = bake([[extrude(roundedRect(7.62, 0, 20.32, 5.08, 0.5), [], 0, 5), nylon]]);
  const pins = [1, 2, 3, 4].map(p => mesh('pin' + p, squarePost((p - 1) * STEP, 0, BOTTOM, TOP, 1.28), tin, {featureType: 'contact', contactPosition: p}));
  return {object3d: bakeScale(group('synthetic-unit-header', [...housing, ...pins]), UNIT), contacts: [1, 2, 3, 4], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`;
  await writeComponent(libraryRoot, 'fan-header@1.0.0', {component: fixture('fan-header@1.0.0').component, mating});
  const result = await golden(libraryRoot, 'fan-header@1.0.0');
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.combos.length, 1);
});

await test('contactShape and contactLayout cannot pass while the contacts are not modelled, in component_review and component_release', async () => {
  const roots = await createLibrary();
  for (const [ref, definition] of Object.entries(SEGMENTED_COMPONENTS)) await writeComponent(roots.libraryRoot, ref, structuredClone(definition));
  const review = (component, judgment, status) => recordComponentVerdict(roots, {component, judgment, status, reason: 'SYNTHETIC ' + judgment + ' verdict', reviewer: 'synthetic-reviewer', session: 'synthetic-session-unmodelled'});
  const refused = judgment => judgment + ' cannot pass while the contacts are not modelled; record fail or model the contacts';
  // bare-socket declares contacts.modeled false.
  await renderGolden(roots, 'bare-socket@1.0.0');
  for (const judgment of ['contactShape', 'contactLayout']) {
    await assert.rejects(review('bare-socket@1.0.0', judgment, 'pass'), {message: refused(judgment)});
    await assert.rejects(review('bare-socket@1.0.0', judgment, 'not_applicable'), /cannot be not_applicable for bare-socket@1\.0\.0/);
    assert.equal((await review('bare-socket@1.0.0', judgment, 'fail')).verdict.status, 'fail');
  }
  // A modelled component may still pass.
  await renderGolden(roots, 'fan-header@1.0.0');
  assert.equal((await review('fan-header@1.0.0', 'contactShape', 'pass')).verdict.status, 'pass');
  // component_release applies the same rule to the recorded judgments: here a pass written without the tool.
  await approveComponent(roots.libraryRoot, 'bare-socket@1.0.0');
  const release = await releaseComponent(roots, 'bare-socket@1.0.0');
  assert.equal(release.released, false);
  assert.deepEqual(release.gates.find(g => g.id === 'judgments').issues, [refused('contactShape'), refused('contactLayout')]);
});

await test('Landmarks are derived from the gaps in expected(), and declared landmarks are checked', async () => {
  const {libraryRoot} = await createLibrary();
  await writeComponent(libraryRoot, 'gap-header@1.0.0', structuredClone(LANDMARK_COMPONENTS['gap-header@1.0.0']));
  const load = ref => loadComponent(componentDir(libraryRoot, ref));
  // Position 10 is column 4, row 1 of the column-major grid; the tolerance is half the 2.54 mm pitch.
  assert.deepEqual(componentLandmarks(await load('gap-header@1.0.0'), {}), {landmarks: [{id: 'missing_contact:10', kind: 'missing_contact', localMm: [10.16, 3, 2.54], view: 'top', toleranceMm: 1.27}], issues: []});
  assert.equal((await golden(libraryRoot, 'gap-header@1.0.0')).status, 'pass');
  // A full grid is symmetric: no landmarks.
  assert.deepEqual(componentLandmarks(await load('pin-header@1.0.0'), {rows: 2, cols: 5}), {landmarks: [], issues: []});
  // Declared landmarks: the fan header's ramp, with the default tolerance.
  const declare = async body => {
    const definition = fixture('fan-header@1.0.0');
    await writeComponent(libraryRoot, 'fan-header@1.0.0', {...definition, mating: definition.mating + '\nexport function landmarks() {\n' + body + '\n}\n'});
    return load('fan-header@1.0.0');
  };
  assert.deepEqual(componentLandmarks(await declare("  return [{id: 'polarizing_wall', kind: 'polarizing_wall', localMm: [3.81, 2, 1.77], view: 'top'}];"), {}), {landmarks: [{id: 'polarizing_wall', kind: 'polarizing_wall', localMm: [3.81, 2, 1.77], view: 'top', toleranceMm: 1.27}], issues: []});
  const broken = await declare(`  return [
    {id: 'key', kind: 'bump', localMm: [0, 0, 0], view: 'top'},
    {id: 'latch left', kind: 'latch', localMm: [0, 0, 0], view: 'top'},
    {id: 'key', kind: 'key', localMm: [0, 0], view: 'side', toleranceMm: 0},
    {id: 'notch', kind: 'notch', localMm: [0, 0, 0], view: 'top'},
    {id: 'notch', kind: 'notch', localMm: [1, 0, 0], view: 'top'}
  ];`);
  const found = componentLandmarks(broken, {});
  assert.deepEqual(found.landmarks.map(l => l.id), ['notch']);
  assert.deepEqual(found.issues, [
    'landmark key kind must be one of missing_contact, contact, key, latch, polarizing_wall, notch',
    'landmark latch left id must be latch or start with "latch:", with no spaces',
    'landmark key localMm must be [x, y, z] in mm',
    'landmark key view must be top or rear',
    'landmark key toleranceMm must be a positive number',
    'landmark notch is declared twice'
  ]);
  // The golden test checks the landmarks of every combination, so a component with broken landmarks never releases.
  const result = await golden(libraryRoot, 'fan-header@1.0.0');
  assert.equal(result.status, 'fail');
  assert.ok(result.issues.includes('fan-header@1.0.0 {}: landmark notch is declared twice'), result.issues.join('; '));
  assert.deepEqual(componentLandmarks(await declare("  throw Error('SYNTHETIC landmark failure');"), {}), {landmarks: [], issues: ['landmarks() failed: SYNTHETIC landmark failure']});
});

await test('Components from 2.0.0 carry a sourced dimension table, the observed variant and parameters in millimetres; earlier versions may not use them', async () => {
  const ruled = () => structuredClone(EVIDENCE_COMPONENTS['ruled-header@2.0.0'].component);
  const where = {id: 'ruled-header', version: '2.0.0'};
  assert.deepEqual(validateComponent(ruled(), where), []);
  const bad = ruled();
  // The raw reading of 0.11 in is 2.794 mm, not 2.54.
  bad.dimensions.pitch.raw.value = 0.11;
  // The M1 form of a dimension, a missing raw reading, a name mating.mjs cannot read as dims.<name>, a bare source.
  bad.dimensions.pinLength = {value: 6.096, toleranceMm: 0.01, tier: 'T2', source: 'lib:synthetic-header-drawing'};
  delete bad.dimensions.pinWidth.raw;
  bad.dimensions['housing-height'] = bad.dimensions.housingHeight;
  delete bad.dimensions.housingHeight;
  bad.dimensions.keyWidth = {valueMm: 1.2, raw: {value: 1.2, unit: 'mm', locator: 'SYNTHETIC sheet 1, key'}, sourceId: 'synthetic-header-drawing'};
  delete bad.variantObserved.description;
  bad.params.pitchPx = {enum: [5, 10]};
  bad.params.offset = {enum: [1.27, 2.54]};
  bad.params.offsetMm = {enum: [1.27, 2.54]};
  assert.deepEqual(validateComponent(bad, where), [
    'dimension pitch: Check raw units/value and source locator',
    'dimension pinLength needs valueMm > 0, raw {value, unit, locator} and a lib: sourceId',
    'dimension pinWidth: Verified dimensions require original value/units and locator',
    'dimension housing-height must be a camelCase name, so mating.mjs can read it as dims.housing-height',
    'variantObserved needs sourceId, locator and description: the variant the photo shows, which the drawing must be for',
    'param pitchPx is in photo pixels; parameters carry millimetres, counts or names of dimensions, never photo-grid units',
    'param offset has fractional values, so it carries millimetres; name it offsetMm',
    'Component source synthetic-header-drawing must be a lib: ID from library/sources/index.json'
  ]);
  const empty = ruled();
  delete empty.dimensions;
  assert.deepEqual(validateComponent(empty, where), ['a component authored under the evidence rules needs a dimensions table, {<name>: {valueMm, raw: {value, unit, locator}, sourceId}}']);
  // Decision D2: a version below 2.0.0 keeps the M1 rules and may not use the evidence-rule fields.
  const early = ruled();
  early.version = '1.1.0';
  assert.deepEqual(validateComponent(early, {id: 'ruled-header', version: '1.1.0'}), ['components authored under the evidence rules start at 2.0.0']);
  assert.deepEqual(validateComponent(fixture('pin-header@1.0.0').component, {id: 'pin-header', version: '1.0.0'}), []);
});

await test('mating.mjs of a 2.0.0 component reads its lengths from dims and may write only the literals 0, 1, 2 and 0.5', async () => {
  // Comments, strings and template text are skipped, and so are digits inside names; template ${} expressions are code.
  assert.deepEqual(literalIssues([
    '// SYNTHETIC 2.54 in a comment, /* and 3 */',
    "const a = 'pin 3', b = \"6.1\", c = `row ${dims.pitch * 2} of 4`, pin1Mm = x1;",
    '/* 2.54',
    '   5 */ const d = -1 + 0.5 * 2 - .5 + 0x10;',
    'const e = `${{f: 2.54}.f}`, g = 1e3, h = 1_000;'
  ].join('\n')), [
    'mating.mjs line 4 uses the literal 0x10; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 2.54; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 1e3; put the dimension in component.json dimensions with its source',
    'mating.mjs line 5 uses the literal 1_000; put the dimension in component.json dimensions with its source'
  ]);
  assert.deepEqual(literalIssues(EVIDENCE_COMPONENTS['ruled-header@2.0.0'].mating), []);
  assert.deepEqual(literalIssues(fixture('pin-header@1.0.0').mating).slice(0, 2), [
    'mating.mjs line 3 uses the literal 2.54; put the dimension in component.json dimensions with its source',
    'mating.mjs line 4 uses the literal 0.85; put the dimension in component.json dimensions with its source'
  ]);
  // build() and expected() receive the dimension table as dims, and the 2.0.0 header passes the golden test.
  const {libraryRoot} = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  await writeComponent(libraryRoot, ref, definition);
  const loaded = await loadComponent(componentDir(libraryRoot, ref));
  assert.deepEqual([loaded.mating.expected({cols: 4}).pin1Mm, loaded.mating.expected({cols: 4}).outlineMm.max], [[-3.81, 3.048, 0], [5.08, 6.096, 1.27]]);
  assert.equal((await golden(libraryRoot, ref)).status, 'pass');
  // A literal in mating.mjs fails the schema gate of the release; a 1.0.0 component is not linted.
  const lines = definition.mating.split('\n').length;
  await writeComponent(libraryRoot, ref, {...definition, mating: definition.mating + 'export const SYNTHETIC_WIDTH = 0.635;\n'});
  const refused = await releaseComponent({libraryRoot}, ref);
  assert.deepEqual(refused.gates.find(g => g.id === 'schema').issues, ['mating.mjs line ' + lines + ' uses the literal 0.635; put the dimension in component.json dimensions with its source']);
  assert.deepEqual((await releaseComponent({libraryRoot}, 'pin-header@1.0.0')).gates.find(g => g.id === 'schema').issues, []);
  // Fix 1: divisions are not flagged; a regex literal emits its own issue (spec §7.2: "a regular-expression literal is read as code").
  assert.deepEqual(literalIssues('const half = pitch / 2, q = (a + b) / 2, r = x[0] / 2;'), []);
  const regexMsg = n => 'mating.mjs line ' + n + ' has a regular-expression literal; a 2.0.0 mating.mjs may not use one, because the literal lint reads it as code';
  assert.deepEqual(literalIssues('const r = /`/;\nconst w = 6.096, h = 2.5;\nconst s = /`/;'), [
    regexMsg(1),
    'mating.mjs line 2 uses the literal 6.096; put the dimension in component.json dimensions with its source',
    'mating.mjs line 2 uses the literal 2.5; put the dimension in component.json dimensions with its source',
    regexMsg(3)
  ]);
  assert.ok(literalIssues("const r = /'/; const w = 2.54; // '").includes(regexMsg(1)));
  assert.ok(literalIssues('const r = /a\\//; const w = 2.54;').includes(regexMsg(1)));
  // Fix 2: a 2.0.0 mating.mjs may import only geometry.mjs and profile.mjs of kernel/1, by their #kernel specifiers.
  const only = '; a 2.0.0 mating.mjs may import only #kernel/1/geometry.mjs and #kernel/1/profile.mjs';
  for (const spec of ['#kernel/1/header-lengths.mjs', '#kernel/2/geometry.mjs', '../../../kernel/geometry.mjs']) {
    await writeComponent(libraryRoot, ref, {...definition, mating: definition.mating + "import {SYNTHETIC} from '" + spec + "';\n"});
    const refused2 = await releaseComponent({libraryRoot}, ref);
    assert.ok(refused2.gates.find(g => g.id === 'schema').issues.includes("mating.mjs imports '" + spec + "'" + only), spec);
  }
});

await test('The shape tier of a 2.0.0 component is the lowest tier of its dimension sources, and no dimension cites a reconstruction', async () => {
  const roots = resolveRoots(await createLibrary());
  const {libraryRoot} = roots;
  const addSource = async (id, kind, title) => {
    const file = path.join(path.dirname(libraryRoot), id + '.json');
    // A physical_measurement source is a photo_measure record; this one measures the 2.54 mm pitch.
    const bytes = kind === 'physical_measurement' ? syntheticMeasurementRecord('synthetic-pitch', 2.54) : {SYNTHETIC: title + ', for software tests; not real hardware'};
    await writeFile(file, JSON.stringify(bytes) + '\n');
    await importLibrarySource(roots, {id, kind, title, locator: 'distanceMm', license: 'redistributable', path: file});
  };
  await addSource('synthetic-pitch-measurement', 'physical_measurement', 'SYNTHETIC pitch measured on a registered photo');
  await addSource('synthetic-old-model', 'reconstruction', 'SYNTHETIC earlier model');
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  const release = async () => {
    await writeComponent(libraryRoot, ref, definition);
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    return releaseComponent({libraryRoot}, ref);
  };
  // A pitch measured on a photo is T1, so the stated T2 is refused.
  definition.component.dimensions.pitch.sourceId = 'lib:synthetic-pitch-measurement';
  let result = await release();
  assert.deepEqual(result.gates.map(g => g.id + ':' + g.status), ['schema:pass', 'golden:pass', 'renders:pass', 'judgments:pass', 'sources:fail']);
  assert.deepEqual(result.issues, ['shapeTier T2 differs from T1, the lowest tier its dimension sources give; state shapeTier T1']);
  // An earlier model is never evidence for a dimension.
  definition.component.dimensions.pinLength.sourceId = 'lib:synthetic-old-model';
  result = await release();
  assert.deepEqual(result.issues, ['dimension pinLength cites lib:synthetic-old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension']);
  // With the drawing for the pin length and the stated tier T1, the version releases.
  definition.component.dimensions.pinLength.sourceId = 'lib:synthetic-header-drawing';
  definition.component.shapeTier = 'T1';
  result = await release();
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
  assert.deepEqual(result.release.sources.map(s => s.id).sort(), ['lib:synthetic-header-drawing', 'lib:synthetic-pitch-measurement']);
  // Fix 3: §2.1 and §2.2 also apply to M1 (non-evidence-rules) releases.
  const m1 = structuredClone(fixture('pin-header@1.0.0'));
  m1.component.id = 'synthetic-m1-header';
  const m1ref = 'synthetic-m1-header@1.0.0';
  const m1release = async () => {
    await writeComponent(libraryRoot, m1ref, m1);
    await renderGolden({libraryRoot}, m1ref);
    await approveComponent(libraryRoot, m1ref);
    return releaseComponent({libraryRoot}, m1ref);
  };
  m1.component.dimensions.pitch.source = 'lib:synthetic-old-model';
  let m1result = await m1release();
  assert.ok(m1result.issues.some(i => i.includes('dimension pitch cites lib:synthetic-old-model, a reconstruction')));
  m1.component.dimensions.pitch.source = 'lib:synthetic-pitch-measurement';
  m1.component.dimensions.pitch.tier = 'T2';
  m1result = await m1release();
  assert.ok(m1result.issues.some(i => i.includes('dimension pitch states T2')));
});

await test('The outline of a 2.0.0 component is centred on its frame origin in the board plane, and at mid-height when inserted from the side', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  // Pin 1 at the origin, as the 1.0.0 headers have it, puts the 4-pin housing centre 3.81 mm along +x.
  definition.mating = definition.mating.replace('const first = -(cols - 1) * pitch / 2;', 'const first = 0;');
  await writeComponent(libraryRoot, ref, definition);
  const result = await golden(libraryRoot, ref);
  assert.deepEqual(result.issues, ['ruled-header@2.0.0 {"cols":4}: outlineMm is centred at [3.81, 0, 0] mm, 3.81 mm off the frame origin (tolerance 0.01 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  // Inserted from the side along -x, the part is still measured on the top photo, so the x offset counts, and so
  // does the height: its origin is at mid-height too.
  definition.component.frame.insertionAxis = [-1, 0, 0];
  await writeComponent(libraryRoot, ref, definition);
  assert.deepEqual((await golden(libraryRoot, ref)).issues, ['ruled-header@2.0.0 {"cols":4}: outlineMm is centred at [3.81, 3.048, 0] mm, 4.879 mm off the frame origin (tolerance 0.01 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  // A 1.0.0 component keeps its pin-1 origin.
  assert.equal((await golden(libraryRoot, 'pin-header@1.0.0')).status, 'pass');
});

await test('A housingProfile verdict on a 2.0.0 component lists every housing feature, where it was seen and the golden node that models it, and cannot pass with a feature unmodelled', async () => {
  const roots = await createLibrary();
  const ref = 'ruled-header@2.0.0';
  await writeComponent(roots.libraryRoot, ref, structuredClone(EVIDENCE_COMPONENTS[ref]));
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-housing'};
  const rubric = {'R-HOUSING-1': 'SYNTHETIC the housing body and the first pin, each with its node', 'R-VARIANT-1': 'SYNTHETIC the drawing shows the straight single-row header of the photo'};
  const review = (status, features, judgment = 'housingProfile') => recordComponentVerdict(roots, {component: ref, judgment, status, reason: 'SYNTHETIC housing compared with the drawing', ...reviewer, rubric, ...(features ? {features} : {})});
  const body = {name: 'SYNTHETIC housing body', seenIn: ['lib:synthetic-header-drawing'], modelledAs: 'housing'};
  const latch = {name: 'SYNTHETIC latch at each end', seenIn: ['lib:synthetic-header-drawing'], modelledAs: null};
  await assert.rejects(review('pass'), {message: 'housingProfile needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the drawing or the photo'});
  await assert.rejects(review('pass', [body, latch]), {message: 'housingProfile cannot pass: SYNTHETIC latch at each end is not modelled (modelledAs null); record fail, or model it and run component_render again'});
  await assert.rejects(review('fail', [body, {...latch, modelledAs: 'latch'}]), {message: 'housingProfile feature SYNTHETIC latch at each end names node latch, which the golden GLB of {"cols":4} does not contain'});
  await assert.rejects(review('fail', [{...body, seenIn: ['synthetic-header-drawing']}]), {message: 'housingProfile feature 1 needs name, seenIn [lib: source IDs] and modelledAs, a golden GLB node name or null'});
  await assert.rejects(review('fail', [body, body]), {message: 'housingProfile feature SYNTHETIC housing body is listed twice'});
  await assert.rejects(review('fail', [{...body, seenIn: ['lib:synthetic-missing']}]), /Library source lib:synthetic-missing is not in library\/sources\/index\.json/);
  await assert.rejects(review('pass', [body], 'matingFace'), {message: 'features belong to a housingProfile verdict only'});
  // A refused verdict writes nothing.
  await assert.rejects(readFile(path.join(componentDir(roots.libraryRoot, ref), 'review.json')), /ENOENT/);
  // The unmodelled latch is recorded as a failure; a pass names a golden node for every feature.
  assert.deepEqual((await review('fail', [body, latch])).verdict.features, [body, latch]);
  const pin = {name: 'SYNTHETIC first pin', seenIn: ['lib:synthetic-header-drawing'], modelledAs: 'pin1'};
  assert.deepEqual((await review('pass', [body, pin])).verdict.features, [body, pin]);
  const saved = await readJson(path.join(componentDir(roots.libraryRoot, ref), 'review.json'));
  assert.deepEqual(saved.judgments.housingProfile.map(v => v.status), ['fail', 'pass']);
  // The rule starts at 2.0.0: a verdict on the synthetic 1.0.0 header may leave the features out.
  await renderGolden(roots, 'pin-header@1.0.0');
  const earlier = await recordComponentVerdict(roots, {component: 'pin-header@1.0.0', judgment: 'housingProfile', status: 'pass', reason: 'SYNTHETIC', ...reviewer});
  assert.equal(earlier.verdict.features, undefined);
});

await test('The review rubric loads with unique item IDs and gives each brief, and a 2.0.0 component verdict answers every item of its judgment that applies', async () => {
  const items = await loadRubric();
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  assert.equal(rubricBrief(items, {target: 'component', feature: 'polarization'}), 'Answer each rubric item in rubric: {<itemId>: <answer>}:\n- R-POLAR-1 (only for a part with landmarks or a keying): Where is each key, gap or ramp in the drawing, and where in the golden renders?');
  assert.equal(rubricBrief(items, {target: 'component', feature: 'cavity'}), 'The review rubric has no items for component cavity.');
  // A malformed rubric file is refused with what to fix.
  const dir = await mkdtemp(path.join(tmpdir(), 'pc-rubric-test-'));
  const rubricFile = async value => {
    const file = path.join(dir, 'review-rubric.json');
    await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  };
  await assert.rejects(loadRubric(await rubricFile('{SYNTHETIC not json')), /The review rubric .*review-rubric\.json cannot be read: /);
  await assert.rejects(loadRubric(await rubricFile({items: 5})), {message: 'The review rubric needs an items list'});
  const item = {id: 'R-SYNTHETIC-1', target: 'instance', feature: 'type', appliesWhen: 'always', question: 'SYNTHETIC question'};
  await assert.rejects(loadRubric(await rubricFile({items: [{...item, target: 'board'}]})), {message: 'Rubric item 1 needs id R-<NAME>-<n>, target instance|component, feature, appliesWhen always|keyed and a question'});
  await assert.rejects(loadRubric(await rubricFile({items: [item, item]})), {message: 'Rubric item R-SYNTHETIC-1 is listed twice'});
  // From 2.0.0 a component verdict answers the items of its judgment; polarization's only when a combination is keyed.
  const roots = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  await writeComponent(roots.libraryRoot, ref, definition);
  await renderGolden(roots, ref);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric'};
  const review = (judgment, rubric, component = ref) => recordComponentVerdict(roots, {component, judgment, status: 'pass', reason: 'SYNTHETIC ' + judgment + ' compared with the drawing', ...reviewer, ...(rubric ? {rubric} : {})});
  const layout = {'R-LAYOUT-1': 'SYNTHETIC one row of four in the drawing and in the renders, none missing'};
  await assert.rejects(review('contactLayout'), {message: 'Answer rubric item R-LAYOUT-1: Count the contacts per row and per column in the drawing and in the golden renders, including every missing contact. Give both counts.'});
  await assert.rejects(review('contactLayout', {'R-LAYOUT-1': ' '}), {message: 'rubric item R-LAYOUT-1 needs an answer in words'});
  await assert.rejects(review('contactLayout', {...layout, 'R-ORIENT-1': 'SYNTHETIC'}), {message: 'rubric item R-ORIENT-1 is for instance orientation, not component contactLayout'});
  await assert.rejects(review('contactLayout', {...layout, 'R-SYNTHETIC-1': 'SYNTHETIC'}), {message: 'rubric item R-SYNTHETIC-1 is not in the review rubric'});
  assert.deepEqual((await review('contactLayout', layout)).verdict.rubric, layout);
  // The header states no keying and has no landmarks, so its polarization verdict needs no answer.
  assert.equal((await review('polarization')).verdict.rubric, undefined);
  definition.component.keying = 'SYNTHETIC key beside pin 1';
  await writeComponent(roots.libraryRoot, ref, definition);
  await renderGolden(roots, ref);
  await assert.rejects(review('polarization'), {message: 'Answer rubric item R-POLAR-1: Where is each key, gap or ramp in the drawing, and where in the golden renders?'});
  await review('polarization', {'R-POLAR-1': 'SYNTHETIC beside pin 1 in the drawing and in the renders'});
  // Before 2.0.0 the rubric may be left out; given, it is checked.
  await renderGolden(roots, 'pin-header@1.0.0');
  assert.equal((await review('contactLayout', undefined, 'pin-header@1.0.0')).verdict.rubric, undefined);
  await assert.rejects(review('contactLayout', {}, 'pin-header@1.0.0'), {message: 'Answer rubric item R-LAYOUT-1: Count the contacts per row and per column in the drawing and in the golden renders, including every missing contact. Give both counts.'});
});

await test('From 2.0.0 a dimension citing a physical_measurement source releases only within the photo_measure record\'s distance and uncertainty', async () => {
  const roots = resolveRoots(await createLibrary());
  const {libraryRoot} = roots;
  const addRecord = async (id, record) => {
    const file = path.join(path.dirname(libraryRoot), id + '.json');
    await writeFile(file, JSON.stringify(record) + '\n');
    await importLibrarySource(roots, {id, kind: 'physical_measurement', title: 'SYNTHETIC pitch measured on a registered photo', locator: 'distanceMm', license: 'redistributable', path: file});
  };
  await addRecord('synthetic-pitch-far', syntheticMeasurementRecord('synthetic-pitch-far', 2.6, 0.05));
  await addRecord('synthetic-pitch-near', syntheticMeasurementRecord('synthetic-pitch-near', 2.56, 0.05));
  // An entry of kind physical_measurement whose bytes are not a photo_measure record, as an import before this rule allowed.
  const notes = Buffer.from('SYNTHETIC pitch notes, for software tests; not real hardware');
  const written = await writeLibrarySourceBytes(libraryRoot, 'synthetic-pitch-notes', notes);
  const indexFile = libraryPaths(libraryRoot).sourceIndex, index = JSON.parse(await readFile(indexFile, 'utf8'));
  index.sources.push({id: 'synthetic-pitch-notes', kind: 'physical_measurement', title: 'SYNTHETIC pitch notes', locator: 'SYNTHETIC', license: 'redistributable', ...written});
  await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  definition.component.shapeTier = 'T1';
  const release = async source => {
    definition.component.dimensions.pitch.sourceId = source;
    await writeComponent(libraryRoot, ref, definition);
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    return releaseComponent({libraryRoot}, ref);
  };
  let result = await release('lib:synthetic-pitch-far');
  assert.deepEqual(result.issues, ['dimension pitch is 2.54 mm, outside lib:synthetic-pitch-far, which measures 2.6 ± 0.05 mm']);
  result = await release('lib:synthetic-pitch-notes');
  assert.deepEqual(result.issues, ['dimension pitch cites lib:synthetic-pitch-notes, a physical_measurement that is not a photo_measure record']);
  result = await release('lib:synthetic-pitch-near');
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
});

await test('A golden combination whose landmarks are malformed or throw counts as keyed for the review rubric', async () => {
  const roots = await createLibrary();
  const ref = 'ruled-header@2.0.0', definition = structuredClone(EVIDENCE_COMPONENTS[ref]);
  const reviewer = {reviewer: 'synthetic-reviewer', session: 'synthetic-session-keyed'};
  const polarization = () => recordComponentVerdict(roots, {component: ref, judgment: 'polarization', status: 'pass', reason: 'SYNTHETIC polarization compared with the drawing', ...reviewer});
  const keyed = {message: 'Answer rubric item R-POLAR-1: Where is each key, gap or ramp in the drawing, and where in the golden renders?'};
  for (const body of ["  return [{id: 'notch', kind: 'notch', localMm: [0, 0], view: 'top'}];", "  throw Error('SYNTHETIC landmark failure');"]) {
    await writeComponent(roots.libraryRoot, ref, {...definition, mating: definition.mating + '\nexport function landmarks() {\n' + body + '\n}\n'});
    await renderGolden(roots, ref);
    await assert.rejects(polarization(), keyed);
  }
});
console.log(passed + ' library source and component library tests passed; all components and sources are synthetic.');

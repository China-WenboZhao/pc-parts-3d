// The connectors: library sources, the standard.json schema, the literal lint, the interface a connector gives, its
// self-test and the conformance rules, on SYNTHETIC connectors in the OS temp folder; resolution (the job's, then the
// library's) and library_promote; and every connector in the repository's library/ through its schema, lint and
// self-test.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readdir, readFile, writeFile, rm, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {repoRoot, resolveRoots, shapesDir, canonicalJson, jsonDigest} from './files.mjs';
import {librarySources} from './sources.mjs';
import {parseRef, validateStandard, validateParams, paramCombos, forbiddenImports, purityIssues, literalIssues, loadConnector, resolveConnector, connectorInterface, selfTest, conformanceIssues, frameQuaternion} from './connectors.mjs';
import {readGeometry} from './glb.mjs';
import {LAYOUT} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {exportGlb} from '../generators/shared/glb-export.mjs';
import {applyFinishes, ROLE_PREVIEW} from '../generators/shared/finishes.mjs';
import {closeupSheet} from './review.mjs';
import {box, material, role, mesh, group} from '#shapes/geometry.mjs';
import {pitchedBlade} from '#shapes/blade.mjs';
import {projectPhotos} from '../generators/shared/assemble.mjs';
import {createLibrary, createJob, builtJob, register, review, writeStandard, writeConnector, addJobConnector, writeJobModel, tempRoot, STANDARDS, JOB_CONNECTOR, call, editJson, readJson} from './test-fixture.mjs';

// --only <id@version>[,<id@version>]: only the repository library test, on those connectors (a porting loop).
const onlyAt = process.argv.indexOf('--only'), only = onlyAt > 0 ? process.argv[onlyAt + 1]?.split(',') ?? [] : null;
let passed = 0;
async function test(name, fn) {
  if (only && !name.startsWith(REPOSITORY_TEST)) return;
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const REPOSITORY_TEST = 'Every connector in the repository library';
const world = await createLibrary(), {roots, libraryRoot} = world;
const dirOf = ref => path.join(libraryRoot, 'standards', ...ref.split('@'));
const load = ref => loadConnector(dirOf(ref));
const definition = ref => structuredClone(STANDARDS[ref]);

await test('source_add library writes library/sources/<id>.<ext> once and indexes it; changed or missing bytes are refused', async () => {
  const index = JSON.parse(await readFile(path.join(libraryRoot, 'sources', 'index.json'), 'utf8')).sources;
  assert.deepEqual(index.map(s => [s.id, s.file, s.kind]), [['synthetic-drawing', 'synthetic-drawing.txt', 'manufacturer_drawing'], ['atx-specification-2-2', 'atx-specification-2-2.txt', 'standard'], ['mini-itx-addendum-2-0', 'mini-itx-addendum-2-0.txt', 'standard']]);
  const found = await librarySources(libraryRoot, ['lib:synthetic-drawing', 'lib:nope', 'synthetic-drawing']);
  assert.deepEqual([[...found.entries.keys()], found.issues], [['lib:synthetic-drawing'], ['library source lib:nope is not in library/sources/index.json', 'library source synthetic-drawing is not in library/sources/index.json']]);
  const file = path.join(await tempRoot(), 'again.txt');
  await writeFile(file, 'SYNTHETIC other bytes\n');
  await assert.rejects(call(roots, 'source_add', {library: true, id: 'synthetic-drawing', file, kind: 'standard', license: 'redistributable', title: 'T', locator: 'L'}), /already exists; library sources are permanent/);
  const scratch = await createLibrary();
  await writeFile(path.join(scratch.libraryRoot, 'sources', 'synthetic-drawing.txt'), 'SYNTHETIC changed\n');
  await rm(path.join(scratch.libraryRoot, 'sources', 'atx-specification-2-2.txt'));
  assert.deepEqual((await librarySources(scratch.libraryRoot, ['lib:synthetic-drawing', 'lib:atx-specification-2-2'])).issues, ['library source lib:synthetic-drawing does not match its sha256', 'library source lib:atx-specification-2-2 has no file atx-specification-2-2.txt']);
  const originalIndex = await readFile(path.join(scratch.libraryRoot, 'sources', 'index.json'));
  const original = index.find(source => source.id === 'atx-specification-2-2');
  const {id, title, kind, locator, license} = original;
  const input = {id, title, kind, locator, license, library: true, file: path.join(libraryRoot, 'sources', original.file)};
  await call(scratch.roots, 'source_add', input);
  assert.deepEqual((await librarySources(scratch.libraryRoot, ['lib:' + original.id])).issues, []);
  assert.deepEqual(await readFile(path.join(scratch.libraryRoot, 'sources', 'index.json')), originalIndex);
});

await test('The roots, module resolution, and Git rules for local jobs and shared sources', async () => {
  assert.deepEqual(resolveRoots(), {repoRoot, libraryRoot: path.join(repoRoot, 'library'), jobsRoot: path.join(repoRoot, 'jobs'), generatorsRoot: path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'generators'), shapesDir: shapesDir()});
  assert.equal(resolveRoots({libraryRoot: '/tmp/elsewhere'}).libraryRoot, path.resolve('/tmp/elsewhere'));
  const dir = await tempRoot(), probe = path.join(dir, 'probe.mjs');
  await writeFile(probe, "import * as THREE from 'three';\nimport * as geometry from '#shapes/geometry.mjs';\nexport {THREE, geometry};\n");
  registerResolveHooks();
  const loaded = await import(pathToFileURL(probe).href);
  assert.equal(loaded.THREE.Object3D, (await import('three')).Object3D);
  assert.equal(loaded.geometry, await import('#shapes/geometry.mjs'));
  const attributes = file => execFileSync('git', ['check-attr', 'filter', '--', file], {cwd: repoRoot, encoding: 'utf8'});
  assert.doesNotMatch(attributes('library/sources/x.pdf'), /lfs/);
  for (const file of ['library/sources/index.json', 'library/standards/x/1/standard.json', 'jobs/motherboard/x/job.json', 'jobs/motherboard/x/evidence/registrations.json', 'jobs/motherboard/x/spec/connectors/x/1/core.mjs']) assert.doesNotMatch(attributes(file), /lfs/, file);
  const ignored = file => {
    try {
      execFileSync('git', ['check-ignore', '-q', '--no-index', '--', file], {cwd: repoRoot});
      return true;
    } catch {
      return false;
    }
  };
  for (const file of ['job.json', 'resources/front.png', 'evidence/review.json', 'spec/part.json', 'work/crops/front.png', 'output/model.glb']) {
    assert.equal(ignored('jobs/motherboard/x/' + file), true, file);
  }
  assert.equal(ignored('library/renders/x@1.png'), true);
  assert.equal(ignored('library/standards/x/1/core.mjs'), false);
  assert.equal(ignored('library/sources/x.pdf'), true);
  assert.equal(ignored('library/sources/index.json'), false);
});

await test('Malformed standard.json files are refused with what to fix; a job connector may cite the job\'s sources', async () => {
  assert.deepEqual(parseRef('pin-header@1'), {id: 'pin-header', version: '1'});
  for (const bad of ['pin-header', 'pin-header@1.0', 'Pin@1', 'pin-header@0', '../x@1', null]) assert.throws(() => parseRef(bad), /A connector reference looks like id@1/);
  assert.equal(canonicalJson({b: 1, a: [{d: 2, c: 3}]}), '{"a":[{"c":3,"d":2}],"b":1}');
  assert.equal(jsonDigest({a: 1, b: 2}), jsonDigest({b: 2, a: 1}));
  const good = definition('pin-header@1').standard, where = {id: 'pin-header', version: '1'};
  const issues = change => validateStandard(change(structuredClone(good)), where);
  assert.deepEqual(issues(s => s), []);
  assert.deepEqual(issues(s => ({...s, version: '2'})), ['standard.json id and version must match its directory pin-header@1']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'unknown'})), ['matingRole must be a known role other than unknown']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'mount'})), ['a contactless mount has gender unknown']);
  // An optical port (TOSLINK) mates by light: contactless, like a mount.
  assert.deepEqual(issues(s => ({...s, matingRole: 'optical_receptacle'})), ['a contactless optical_receptacle has gender unknown']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'optical_receptacle', gender: 'unknown'})), []);
  // orientation says in words where the key or wall sits relative to pin 1; keySide is a connector-frame side.
  assert.deepEqual(issues(s => ({...s, orientation: {text: 'the shroud slot on the pin-1 row wall', keySide: '+z'}})), []);
  assert.deepEqual(issues(s => ({...s, orientation: {text: '', keySide: 'up'}})), ['orientation needs text saying where the key or wall sits relative to pin 1, and keySide, if given, one of +x, -x, +z, -z']);
  assert.deepEqual(issues(s => ({...s, dimensions: {}})), ['dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator}}']);
  assert.deepEqual(issues(s => ({...s, dimensions: {...s.dimensions, pitch: {...s.dimensions.pitch, source: 'lib:other'}}})), ['dimension pitch needs valueMm > 0, toleranceMm >= 0, a source listed in sources and a locator']);
  assert.deepEqual(issues(s => ({...s, insertionAxis: [0, 0.6, 0.8]})), ['insertionAxis must be a unit axis, such as [0, 1, 0] for a part inserted from the top']);
  assert.deepEqual(issues(s => ({...s, pinout: [{pos: 1, function: 'ground', direction: 'sideways'}]})), ['pinout must list unique positions from 1, each with a function and a direction (input, output, reference, bidirectional)']);
  assert.deepEqual(validateParams(good.params, {rows: 3, cols: 4, extra: 1}).length, 2);
  assert.throws(() => paramCombos({params: Object.fromEntries(Array.from({length: 9}, (_, i) => ['p' + i, {enum: [1, 2]}]))}), /more than 256 param combinations; list combos explicitly/);
  // An outline-only connector records the contact count's source and the failed search for a drawing.
  const outline = definition('outline-socket@1').standard;
  assert.deepEqual(validateStandard(outline, {id: 'outline-socket', version: '1'}), []);
  assert.deepEqual(validateStandard({...outline, outlineOnly: {...outline.outlineOnly, drawingSearch: []}}, {id: 'outline-socket', version: '1'}), ['outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}]']);
  // In the library only lib: sources; in a job, the job's source IDs too.
  const led = JOB_CONNECTOR.standard, ledWhere = {id: 'debug-led', version: '1'};
  assert.deepEqual(validateStandard(led, ledWhere), ['sources must list the lib: IDs the connector cites']);
  assert.deepEqual(validateStandard(led, ledWhere, new Set(['manual'])), []);
  assert.deepEqual(validateStandard(led, ledWhere, new Set(['front'])), ['sources must list the job source IDs and lib: IDs the connector cites']);
  assert.deepEqual(frameQuaternion([0, 0, -1]), [0, 1, 0, 0]);
});

await test('Pitched blades have outward faces on both sweeps and a rear label takes only its own photograph', () => {
  const plastic = role('body');
  for (const sign of [-1, 1]) {
    const points = [1, 2, 4].map(r => ({
      leading: [r, 2, 0], trailing: [r * Math.cos(0.4), 1, sign * r * Math.sin(0.4)]
    }));
    const shell = pitchedBlade(points, {thickness: 0.1, camber: 0.15, subdivisions: 6});
    const normal = shell.attributes.normal, position = shell.attributes.position;
    assert.ok(normal.getY(3) > 0 && normal.getY(24) < 0);
    assert.ok(position.getY(0) - position.getY(6) > 0.9);
    assert.ok(Math.abs(position.getY(3) - 1.65) < 1e-5);
    const blade = mesh('blade', shell, plastic, {featureType: 'fanBlade'});
    const label = mesh('label', box([1, 1, 1], [6, 0, 0]), plastic, {photoTargets: ['bottom']});
    const object = group('rotor', [blade, label]);
    object.updateMatrixWorld(true);
    const photos = ['top', 'bottom'].map((target, i) => ({
      target, outward: [0, i ? -1 : 1, 0], material: role(target), uv: () => [0, 0], plane: () => [0, 0]
    }));
    assert.deepEqual([...projectPhotos(object, photos)], [1]);
    assert.equal(blade.material, plastic);
    assert.deepEqual(label.material, [photos[1].material, plastic]);
  }
});

await test('core.mjs and model.mjs may import only the shapes/ files, must be pure, and may write only the literals 0, 1, 2 and 0.5', async () => {
  assert.deepEqual(forbiddenImports("import {box} from '#shapes/geometry.mjs';\nimport {hexMaterial} from '#shapes/profile.mjs';", 'core.mjs'), []);
  assert.deepEqual(forbiddenImports("import fs from 'node:fs';\nimport * as THREE from 'three';", 'model.mjs'), ["model.mjs imports 'node:fs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs and #shapes/blade.mjs", "model.mjs imports 'three'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs and #shapes/blade.mjs"]);
  assert.deepEqual(purityIssues('const t = Date.now() + Math.random(); process.exit();', 'core.mjs').length, 3);
  const core = {file: 'core.mjs', table: 'standard.json dimensions'}, model = {file: 'model.mjs', table: 'component.json look'};
  assert.deepEqual(literalIssues('// 2.54 in a comment\nconst a = -1 * 2 + 0.5 * x / 2;', core), []);
  assert.deepEqual(literalIssues('const pitch = 2.54;', core), ['core.mjs line 1 uses the literal 2.54; put the dimension in standard.json dimensions with its source']);
  assert.deepEqual(literalIssues("const colour = '#1a1a1e';", core), ['core.mjs line 1 writes the colour "#1a1a1e"; a connector has no colours']);
  assert.deepEqual(literalIssues('const w = look.width * 3;', model), ['model.mjs line 1 uses the literal 3; put the dimension in component.json look with its source']);
  // A connector whose core.mjs breaks the lint is listed with its schema issues.
  await writeStandard(libraryRoot, 'lint-pad@1', {...definition('mount-pad@1'), standard: {...definition('mount-pad@1').standard, id: 'lint-pad'}, core: definition('mount-pad@1').core + 'export const extra = () => 7;\n'});
  assert.deepEqual((await resolveConnector(roots, 'lint-pad@1', null, null)).schemaIssues, ['core.mjs line 5 uses the literal 7; put the dimension in standard.json dimensions with its source']);
});

await test('A connector\'s interface: a centred envelope holding the contacts, a flat mating face, and a gap among the contacts', async () => {
  const loaded = await load('pin-header@1'), params = {rows: 2, cols: 5};
  assert.deepEqual(connectorInterface(loaded, params).issues, []);
  const broken = overrides => connectorInterface({...loaded, core: {...loaded.core, ...overrides}}, params).issues;
  const envelope = loaded.core.envelope(loaded.dims, params), shift = v => v.map((x, k) => (k === 0 ? x + 1 : x));
  assert.deepEqual(broken({envelope: () => ({min: shift(envelope.min), max: shift(envelope.max)})}).at(-1), 'the envelope is centred at [1, 0, 0] mm, 1 mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  assert.deepEqual(broken({matingFace: () => ({min: [-1, 0, -1], max: [1, 2.5, 1]})}), ['matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis']);
  assert.deepEqual(broken({contacts: () => { throw Error('SYNTHETIC failure'); }}), ['contacts() failed: SYNTHETIC failure']);
  const gap = connectorInterface(await load('gap-header@1'), {});
  assert.deepEqual([gap.issues, gap.expected.populated, gap.expected.missing], [[], 9, [10]]);
  const outline = connectorInterface(await load('outline-socket@1'), {});
  assert.deepEqual([outline.issues, outline.outlineOnly, outline.expected.contactCount, outline.envelope], [[], true, 24, null]);
  // A side-inserted connector has its origin at mid-height.
  const side = connectorInterface(await load('side-port@1'), {});
  assert.deepEqual([side.issues, side.envelope.min[1] + side.envelope.max[1]], [[], 0]);
});

await test('The self-test passes every synthetic connector, and fails a housing() off its mating face or an impure one', async () => {
  const results = {};
  for (const ref of Object.keys(STANDARDS)) {
    const r = await selfTest(await load(ref));
    results[ref] = [r.status, r.combos];
  }
  assert.deepEqual(results, {'pin-header@1': ['pass', 2], 'fan-4pin@1': ['pass', 1], 'mount-pad@1': ['pass', 1], 'gap-header@1': ['pass', 1], 'outline-socket@1': ['pass', 1], 'side-port@1': ['pass', 1]});
  const loaded = await load('pin-header@1');
  const low = await selfTest({...loaded, core: {...loaded.core, housing: (dims, {rows, cols}) => mesh('mating-face', box([cols * dims.pitch, dims.housingHeight / 2, rows * dims.pitch], [0, dims.housingHeight / 4, 0]), material('m', [0, 0, 0]))}});
  assert.equal(low.status, 'fail');
  assert.match(low.issues[0], /housing\(\): mating face: the outer side of node mating-face lies at y 1\.25 mm, the connector face at 2\.5 mm/);
  let n = 0;
  const impure = await selfTest({...loaded, core: {...loaded.core, housing: (dims, params) => loaded.core.housing({...dims, housingHeight: dims.housingHeight + n++ * 0.001}, params)}});
  assert.match(impure.issues.join('\n'), /housing\(\) is not pure/);
});

await test('Conformance refuses a moved contact, a contact on a missing position, a housing outside the envelope and an off-centre origin', async () => {
  registerResolveHooks();
  const loaded = await load('gap-header@1'), iface = connectorInterface(loaded, {}), {dims, core} = loaded;
  const issuesOf = async object => conformanceIssues({geometry: readGeometry(await exportGlb(object)), iface, toleranceMm: loaded.standard.toleranceMm, axis: loaded.standard.insertionAxis, block: true});
  const housing = (size, centre) => mesh('housing', box(size, centre), material('m', [0, 0, 0]));
  assert.deepEqual(await issuesOf(group('ok', [housing([12.7, 6, 5.08], [0, 3, 0]), core.buildCore(dims, {})])), []);
  const moved = core.buildCore(dims, {});
  moved.children[0].position.x += 0.5;
  assert.match((await issuesOf(group('m', [moved]))).join('\n'), /contacts: contact 1 is 0\.5000 mm from its grid cell \(tolerance 0\.05 mm\)/);
  const extra = core.buildCore(dims, {});
  extra.add(mesh('pin10', box([0.64, 6, 0.64], [5.08, 3, 1.27]), material('p', [1, 0.5, 0]), {featureType: 'contact', contactPosition: 10}));
  assert.match((await issuesOf(group('e', [extra]))).join('\n'), /contacts: .*10/);
  assert.match((await issuesOf(group('w', [housing([20, 6, 5.08], [0, 3, 0]), core.buildCore(dims, {})]))).join('\n'), /envelope: the model spans x -10\.\.10 mm, beyond the envelope -6\.35\.\.6\.35 mm/);
  assert.match((await issuesOf(group('o', [housing([12.7, 6, 5.08], [0.2, 3, 0]), core.buildCore(dims, {})]))).join('\n'), /origin: the model is centred at \[0\.2, 0, 0\] mm, 0\.2 mm off the frame origin/);
});

await test('A job connector resolves from the job before the library, is labelled estimated, and an id in both places is an error', async () => {
  const job = await createJob(world, 'resolve-board');
  await addJobConnector(job);
  const jobRecord = await readJson(path.join(job, LAYOUT.job));
  const fromJob = await resolveConnector(roots, 'debug-led@1', job, jobRecord);
  assert.deepEqual([fromJob.origin, fromJob.schemaIssues, Object.keys(fromJob.files)], ['job', [], ['spec/connectors/debug-led/1/standard.json', 'spec/connectors/debug-led/1/core.mjs']]);
  const fromLibrary = await resolveConnector(roots, 'pin-header@1', job, jobRecord);
  assert.deepEqual([fromLibrary.origin, Object.keys(fromLibrary.files)], ['library', ['standards/pin-header/1/standard.json', 'standards/pin-header/1/core.mjs']]);
  await assert.rejects(resolveConnector(roots, 'debug-led@2', job, jobRecord), /Unknown connector debug-led@2/);
  // The same id in the job and the library.
  await writeConnector(path.join(job, 'spec', 'connectors', 'pin-header', '1'), definition('pin-header@1'));
  await assert.rejects(resolveConnector(roots, 'pin-header@1', job, jobRecord), /pin-header is both a job connector \(spec\/connectors\/pin-header\) and a library connector \(library\/standards\/pin-header\); use the library's, or give the job's another id/);
  await register(roots, job);
  const status = await call(roots, 'part_status', {job});
  assert.equal(status.phase, 'spec');
  assert.ok(status.missing.some(m => /pin-header is both a job connector/.test(m)), JSON.stringify(status.missing));
  await rm(path.join(job, 'spec', 'connectors', 'pin-header'), {recursive: true});
  const built = await call(roots, 'part_build', {job}), report = await readJson(path.join(job, LAYOUT.report));
  const led = report.interfaces.find(i => i.id === 'LED1');
  assert.deepEqual([built.checks.connectors, led.origin, led.position, led.shape], ['pass', 'job', 'drawn', 'estimated']);
  assert.deepEqual(report.jobConnectors, [{connector: 'debug-led@1', sources: ['manual'], instances: ['LED1'], shape: 'estimated'}]);
  assert.ok(!Object.keys(report.library.files).some(f => f.includes('debug-led')), 'the library digest holds only library files');
  assert.match((await call(roots, 'part_status', {job})).notes.join('\n'), /job connector debug-led@1 is labelled estimated; library_promote it between batches/);
});

await test('library_promote copies a job connector into the library with its sources as lib:, refuses an existing version and lists the done jobs on older ones', async () => {
  const fresh = await createLibrary(), source = await createJob(fresh, 'promo-board');
  await addJobConnector(source);
  const promoted = await call(fresh.roots, 'library_promote', {job: source, connector: 'debug-led@1', as: 'status-led@1'});
  assert.deepEqual([promoted.connector, promoted.citations, promoted.imported, promoted.doneJobsOnOlderVersions, promoted.next], ['status-led@1', {manual: 'lib:promo-board-manual'}, ['lib:promo-board-manual'], [], undefined]);
  const standard = await readJson(path.join(fresh.libraryRoot, 'standards', 'status-led', '1', 'standard.json'));
  assert.deepEqual([standard.id, standard.sources, standard.dimensions.width.source], ['status-led', ['lib:promo-board-manual'], 'lib:promo-board-manual']);
  const library = await resolveConnector(fresh.roots, 'status-led@1', null, null);
  assert.deepEqual([library.schemaIssues, (await selfTest(library)).status], [[], 'pass']);
  assert.equal((await librarySources(fresh.libraryRoot, ['lib:promo-board-manual'])).issues.length, 0);
  await assert.rejects(call(fresh.roots, 'library_promote', {job: source, connector: 'debug-led@1', as: 'status-led@1'}), /status-led@1 already exists in the library; promote as a new version or a new id/);
  await assert.rejects(call(fresh.roots, 'library_promote', {job: source, connector: 'nope@1'}), /The job has no connector nope@1/);
  // A second job ships on status-led@1 from the library; promoting version 2 lists it, and reuses the manual's entry.
  const user = await createJob(fresh, 'user-board');
  await writeJobModel(user, 'status-led', {component: {implements: 'status-led@1', title: 'SYNTHETIC status LED'}});
  await editJson(path.join(user, LAYOUT.part), part => {
    part.instances.push({id: 'LED2', component: 'status-led', at: {mm: [200, 250], source: 'manual', locator: 'SYNTHETIC manual p.2, LED2'}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'SYNTHETIC manual p.3, LED2'}}});
  });
  await register(fresh.roots, user);
  await call(fresh.roots, 'part_build', {job: user});
  await review(fresh.roots, user);
  const second = await call(fresh.roots, 'library_promote', {job: source, connector: 'debug-led@1', as: 'status-led@2'});
  assert.deepEqual([second.imported, second.citations, second.doneJobsOnOlderVersions], [[], {manual: 'lib:promo-board-manual'}, [{job: 'jobs/motherboard/user-board', uses: ['status-led@1'], done: true}]]);
  assert.equal((await call(fresh.roots, 'part_status', {job: user})).notes[0], 'a newer version status-led@2 exists');
  // Promoted under its own id, the source job switches to the library copy: its own copy goes and it builds.
  const same = await call(fresh.roots, 'library_promote', {job: source, connector: 'debug-led@1'});
  assert.deepEqual(same.switched, ['debug-led']);
  assert.match(same.next, /now implements debug-led@1 from the library \(spec\/connectors\/debug-led\/1 removed, debug-led switched\): part_build it/);
  assert.equal((await resolveConnector(fresh.roots, 'debug-led@1', source, await readJson(path.join(source, LAYOUT.job)))).origin ?? 'library', 'library');
  assert.deepEqual(await readdir(path.join(source, 'spec/connectors')).catch(() => []), []);
  assert.deepEqual((await call(fresh.roots, 'part_build', {job: source})).checks.connectors, 'pass');
  // A connector that fails its checks is refused and leaves nothing behind.
  const broken = await createJob(fresh, 'broken-board');
  await addJobConnector(broken, {...structuredClone(JOB_CONNECTOR), core: JOB_CONNECTOR.core + 'export const extra = () => 7;\n'});
  await assert.rejects(call(fresh.roots, 'library_promote', {job: broken, connector: 'debug-led@1', as: 'broken-led@1'}), /is not ready for the library: core\.mjs line 5 uses the literal 7/);
  assert.deepEqual(await readdir(path.join(fresh.libraryRoot, 'standards')).then(names => names.includes('broken-led')), false);
});

await test('A library connector names surface roles, never colours or finishes; a job connector may still colour itself', async () => {
  const core = definition('pin-header@1').core, coloured = core.replace("role('housing')", "material('m', [0, 0, 0], 0, 0.5)").replace('{box, role, mesh, group}', '{box, role, material, mesh, group}');
  await writeStandard(libraryRoot, 'painted-header@1', {standard: {...definition('pin-header@1').standard, id: 'painted-header'}, core: coloured});
  assert.deepEqual((await resolveConnector(roots, 'painted-header@1', null, null)).schemaIssues, ['core.mjs uses material(); a connector has no colours or finishes: give each mesh its surface role with role() from #shapes/geometry.mjs']);
  await writeStandard(libraryRoot, 'shiny-header@1', {standard: {...definition('pin-header@1').standard, id: 'shiny-header'}, core: core.replace("role('contact')", "Object.assign(role('contact'), {metalness: 1, roughness: 1})")});
  assert.deepEqual((await resolveConnector(roots, 'shiny-header@1', null, null)).schemaIssues.length, 2);
  await writeStandard(libraryRoot, 'tinted-header@1', {standard: {...definition('pin-header@1').standard, id: 'tinted-header', colors: {housing: '#101010'}}, core});
  assert.ok((await resolveConnector(roots, 'tinted-header@1', null, null)).schemaIssues.includes('standard.json gives a colour or finish; a connector has none: the job gives each surface role its finish'));
  // The same coloured core in a job resolves: the jobs made before roles keep building.
  const job = await createJob(world, 'painted-job');
  await addJobConnector(job, {standard: {...structuredClone(JOB_CONNECTOR.standard)}, core: JOB_CONNECTOR.core.replace(/^/, "import {material} from '#shapes/geometry.mjs';\nexport const paint = () => material('m', [0, 0, 0]);\n")});
  assert.deepEqual((await resolveConnector(roots, 'debug-led@1', job, await readJson(path.join(job, 'job.json')))).schemaIssues, []);
});

await test('The visible-contact check: a housing must show its tagged contacts from the mating side', async () => {
  const header = await selfTest(await load('pin-header@1'));
  assert.deepEqual(header.visibility, {status: 'pass', visible: 4, total: 4});
  // SYNTHETIC: a closed box over the pins hides every contact; a build with no tagged contact meshes fails too.
  const loaded = await load('pin-header@1');
  const boxed = await selfTest({...loaded, core: {...loaded.core, housing: ({pitch, housingHeight}, {rows, cols}) => group('boxed', [mesh('mating-face', box([cols * pitch, housingHeight, rows * pitch], [0, housingHeight / 2, 0]), role('housing')), mesh('lid', box([cols * pitch, 0.5, rows * pitch], [0, 6.5, 0]), role('housing'))])}});
  assert.deepEqual([boxed.status, boxed.visibility.status, boxed.visibility.visible], ['fail', 'fail', 0]);
  assert.match(boxed.issues.join('\n'), /every contact lies inside the housing: none is visible from the mating side along \[0,1,0\]/);
  const untagged = await selfTest({...loaded, core: {...loaded.core, buildCore: () => mesh('pins', box([1, 6, 1], [0, 3, 0]), role('pin'))}});
  assert.match(untagged.issues.join('\n'), /housing\(\) and buildCore\(\) draw no tagged contact meshes/);
  // A connector with contacts and no housing() is listed for porting; a contactless one has nothing to show.
  assert.deepEqual([(await selfTest(await load('gap-header@1'))).visibility.status, (await selfTest(await load('mount-pad@1'))).visibility.status], ['not_ported', 'none']);
});

// A library connector's close-up sheet: its build at the first combination, in preview finishes that tell the roles
// apart, written to library/renders/<id>@<version>.png for a reviewer.
async function libraryCloseup(repository, loaded) {
  const params = paramCombos(loaded.standard)[0] ?? {}, parts = [loaded.core.housing?.(loaded.dims, structuredClone(params)), loaded.core.buildCore?.(loaded.dims, structuredClone(params))].filter(Boolean);
  if (!parts.length) return null;
  const object = group(loaded.ref, parts);
  applyFinishes(object, ROLE_PREVIEW);
  const geometry = readGeometry(await exportGlb(object)), triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
  const file = path.join(repository.libraryRoot, 'renders', loaded.ref + '.png');
  await mkdir(path.dirname(file), {recursive: true});
  await writeFile(file, closeupSheet({title: [loaded.ref, JSON.stringify(params).replace(/[{}"]/g, ''), '- preview finishes'].filter(Boolean).join(' '), triangles, normal: loaded.standard.insertionAxis}));
  return path.relative(repository.repoRoot, file);
}

await test(REPOSITORY_TEST + ' passes its schema, lint and self-test, with its close-up sheet', async () => {
  const repository = resolveRoots(), refs = [];
  for (const id of await readdir(path.join(repository.libraryRoot, 'standards'))) for (const version of await readdir(path.join(repository.libraryRoot, 'standards', id))) refs.push(id + '@' + version);
  assert.ok(refs.length >= 20, refs.length + ' connectors');
  const failing = [], backlog = [], sheets = [];
  for (const ref of refs.filter(r => !only || only.includes(r))) {
    const loaded = await resolveConnector(repository, ref, null, null), result = await selfTest(loaded);
    if (loaded.schemaIssues.length || result.status !== 'pass') failing.push(ref + ': ' + [...loaded.schemaIssues, ...result.issues].slice(0, 3).join('; '));
    if (result.visibility.status === 'not_ported') backlog.push(ref);
    else if (result.visibility.status === 'pass') console.log('  ' + ref + ': ' + result.visibility.visible + ' of ' + result.visibility.total + ' contacts visible from the mating side');
    const sheet = await libraryCloseup(repository, loaded).catch(e => failing.push(ref + ': close-up: ' + e.message));
    if (typeof sheet === 'string') sheets.push(sheet);
  }
  assert.deepEqual(failing, []);
  if (backlog.length) console.log('  to port (no housing(), drawn as a block over default pins): ' + backlog.join(', '));
  console.log('  close-up sheets: ' + (sheets.length ? path.dirname(sheets[0]) + '/ (' + sheets.length + ')' : 'none'));
  // The library holds only each connector's two files.
  for (const ref of refs) assert.deepEqual((await readdir(path.join(repository.libraryRoot, 'standards', ...ref.split('@')))).sort(), ['core.mjs', 'standard.json'], ref);
});

console.log(passed + ' library tests passed; the synthetic connectors are SYNTHETIC and live in the OS temp folder.');

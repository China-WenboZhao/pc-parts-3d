// The library: its sources, the standard schema, the literal lint, the interface a standard gives, its self-test,
// standard_check and the conformance rules, on SYNTHETIC standards in the OS temp folder; and every standard in the
// repository's library/ through its schema, lint and self-test.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readdir, readFile, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {repoRoot, resolveRoots, shapesDir, canonicalJson, jsonDigest} from './files.mjs';
import {librarySources} from './sources.mjs';
import {parseStandardRef, validateStandard, validateParams, paramCombos, forbiddenImports, purityIssues, literalIssues, loadStandard, resolveStandard, standardInterface, interfaceKeyed, selfTest, conformanceIssues, frameQuaternion} from './standards.mjs';
import {readGeometry} from './glb.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {exportGlb} from '../generators/shared/glb-export.mjs';
import {box, material, mesh, group} from '#shapes/geometry.mjs';
import {createLibrary, writeStandard, tempRoot, STANDARDS, call, editJson} from './test-fixture.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const world = await createLibrary(), {roots, libraryRoot} = world;
const dirOf = ref => path.join(libraryRoot, 'standards', ...ref.split('@'));
const load = ref => loadStandard(dirOf(ref));
const definition = ref => structuredClone(STANDARDS[ref]);

await test('source_add library writes library/sources/<id>.<ext> once and indexes it; changed or missing bytes are refused', async () => {
  const index = JSON.parse(await readFile(path.join(libraryRoot, 'sources', 'index.json'), 'utf8')).sources;
  assert.deepEqual(index.map(s => [s.id, s.file, s.kind]), [['synthetic-drawing', 'synthetic-drawing.txt', 'manufacturer_drawing'], ['atx-specification-2-2', 'atx-specification-2-2.txt', 'standard']]);
  const found = await librarySources(libraryRoot, ['lib:synthetic-drawing', 'lib:nope', 'synthetic-drawing']);
  assert.deepEqual([[...found.entries.keys()], found.issues], [['lib:synthetic-drawing'], ['library source lib:nope is not in library/sources/index.json', 'library source synthetic-drawing is not in library/sources/index.json']]);
  const file = path.join(await tempRoot(), 'again.txt');
  await writeFile(file, 'SYNTHETIC other bytes\n');
  await assert.rejects(call(roots, 'source_add', {library: true, id: 'synthetic-drawing', file, kind: 'standard', license: 'redistributable', title: 'T', locator: 'L'}), /already exists; library sources are permanent/);
  const scratch = await createLibrary();
  await writeFile(path.join(scratch.libraryRoot, 'sources', 'synthetic-drawing.txt'), 'SYNTHETIC changed\n');
  await rm(path.join(scratch.libraryRoot, 'sources', 'atx-specification-2-2.txt'));
  assert.deepEqual((await librarySources(scratch.libraryRoot, ['lib:synthetic-drawing', 'lib:atx-specification-2-2'])).issues, ['library source lib:synthetic-drawing does not match its sha256', 'library source lib:atx-specification-2-2 has no file atx-specification-2-2.txt']);
});

await test('The roots, the resolve hook for code outside the repository, git LFS for source bytes, and the ignored regenerable folders', async () => {
  assert.deepEqual(resolveRoots(), {repoRoot, libraryRoot: path.join(repoRoot, 'library'), generatorsRoot: path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'generators'), shapesDir: shapesDir()});
  assert.equal(resolveRoots({libraryRoot: '/tmp/elsewhere'}).libraryRoot, path.resolve('/tmp/elsewhere'));
  const dir = await tempRoot(), probe = path.join(dir, 'probe.mjs');
  await writeFile(probe, "import * as THREE from 'three';\nimport * as geometry from '#shapes/geometry.mjs';\nexport {THREE, geometry};\n");
  registerResolveHooks();
  const loaded = await import(pathToFileURL(probe).href);
  assert.equal(loaded.THREE.Object3D, (await import('three')).Object3D);
  assert.equal(loaded.geometry, await import('#shapes/geometry.mjs'));
  const attributes = file => execFileSync('git', ['check-attr', 'filter', '--', file], {cwd: repoRoot, encoding: 'utf8'});
  for (const file of ['jobs/motherboard/x/resources/front.png', 'jobs/motherboard/x/resources/manual.pdf', 'library/sources/x.pdf']) assert.match(attributes(file), /filter: lfs/, file);
  for (const file of ['library/sources/index.json', 'library/standards/x/1/standard.json', 'jobs/motherboard/x/job.json', 'jobs/motherboard/x/evidence/marks.json']) assert.doesNotMatch(attributes(file), /lfs/, file);
  const ignored = file => {
    try {
      execFileSync('git', ['check-ignore', '-q', '--no-index', '--', file], {cwd: repoRoot});
      return true;
    } catch {
      return false;
    }
  };
  for (const file of ['jobs/motherboard/x/work/crops/front-0-0-10-10.png', 'jobs/motherboard/x/output/model.glb', 'library/standards/x/1/renders/combo-0-oblique.png']) assert.equal(ignored(file), true, file);
  for (const file of ['jobs/motherboard/x/job.json', 'jobs/motherboard/x/evidence/review.json', 'library/standards/x/1/review.json', 'library/standards/x/1/freeze.json']) assert.equal(ignored(file), false, file);
});

await test('Malformed standard.json files are refused with what to fix', async () => {
  assert.deepEqual(parseStandardRef('pin-header@1'), {id: 'pin-header', version: '1'});
  for (const bad of ['pin-header', 'pin-header@1.0', 'Pin@1', 'pin-header@0', '../x@1', null]) assert.throws(() => parseStandardRef(bad), /A standard reference looks like id@1/);
  assert.equal(canonicalJson({b: 1, a: [{d: 2, c: 3}]}), '{"a":[{"c":3,"d":2}],"b":1}');
  assert.equal(jsonDigest({a: 1, b: 2}), jsonDigest({b: 2, a: 1}));
  const good = definition('pin-header@1').standard, where = {id: 'pin-header', version: '1'};
  const issues = change => validateStandard(change(structuredClone(good)), where);
  assert.deepEqual(issues(s => s), []);
  assert.deepEqual(issues(s => ({...s, version: '2'})), ['standard.json id and version must match its directory pin-header@1']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'unknown'})), ['matingRole must be a known role other than unknown']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'mount'})), ['a contactless mount has gender unknown']);
  assert.deepEqual(issues(s => ({...s, dimensions: {}})), ['dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator}}']);
  assert.deepEqual(issues(s => ({...s, dimensions: {...s.dimensions, pitch: {...s.dimensions.pitch, source: 'lib:other'}}})), ['dimension pitch needs valueMm > 0, toleranceMm >= 0, a source listed in sources and a locator']);
  assert.deepEqual(issues(s => ({...s, insertionAxis: [0, 0.6, 0.8]})), ['insertionAxis must be a unit axis, such as [0, 1, 0] for a part inserted from the top']);
  assert.deepEqual(issues(s => ({...s, pinout: [{pos: 1, function: 'ground', direction: 'sideways'}]})), ['pinout must list unique positions from 1, each with a function and a direction (input, output, reference, bidirectional)']);
  assert.deepEqual(validateParams(good.params, {rows: 3, cols: 4, extra: 1}).length, 2);
  assert.throws(() => paramCombos({params: Object.fromEntries(Array.from({length: 9}, (_, i) => ['p' + i, {enum: [1, 2]}]))}), /more than 256 param combinations; list combos explicitly/);
  // An outline-only standard records the contact count's source and the failed search for a drawing.
  const outline = definition('outline-socket@1').standard;
  assert.deepEqual(validateStandard(outline, {id: 'outline-socket', version: '1'}), []);
  assert.deepEqual(validateStandard({...outline, outlineOnly: {...outline.outlineOnly, drawingSearch: []}}, {id: 'outline-socket', version: '1'}), ['outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}]']);
  assert.deepEqual(frameQuaternion([0, 0, -1]), [0, 1, 0, 0]);
});

await test('core.mjs and model.mjs may import only the shapes/ files, must be pure, and may write only the literals 0, 1, 2 and 0.5', async () => {
  assert.deepEqual(forbiddenImports("import {box} from '#shapes/geometry.mjs';\nimport {hexMaterial} from '#shapes/profile.mjs';", 'core.mjs'), []);
  assert.deepEqual(forbiddenImports("import fs from 'node:fs';\nimport * as THREE from 'three';", 'model.mjs'), ["model.mjs imports 'node:fs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs", "model.mjs imports 'three'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs"]);
  assert.deepEqual(purityIssues('const t = Date.now() + Math.random(); process.exit();', 'core.mjs').length, 3);
  const core = {file: 'core.mjs', table: 'standard.json dimensions'}, model = {file: 'model.mjs', table: 'component.json look'};
  assert.deepEqual(literalIssues('// 2.54 in a comment\nconst a = -1 * 2 + 0.5 * x / 2;', core), []);
  assert.deepEqual(literalIssues('const pitch = 2.54;', core), ['core.mjs line 1 uses the literal 2.54; put the dimension in standard.json dimensions with its source']);
  assert.deepEqual(literalIssues("const colour = '#1a1a1e';", core), ['core.mjs line 1 writes the colour "#1a1a1e"; a standard has no colours']);
  assert.deepEqual(literalIssues('const w = look.width * 3;', model), ['model.mjs line 1 uses the literal 3; put the dimension in component.json look with its source']);
  // A standard whose core.mjs breaks the lint is listed by resolveStandard and fails standard_check.
  await writeStandard(libraryRoot, 'lint-pad@1', {...definition('mount-pad@1'), standard: {...definition('mount-pad@1').standard, id: 'lint-pad'}, core: definition('mount-pad@1').core + 'export const extra = () => 7;\n'});
  assert.deepEqual((await resolveStandard({libraryRoot, shapesDir: shapesDir()}, 'lint-pad@1')).schemaIssues, ['core.mjs line 5 uses the literal 7; put the dimension in standard.json dimensions with its source']);
  const checked = await call(roots, 'standard_check', {standard: 'lint-pad@1'});
  assert.deepEqual([checked.passed, checked.renders], [false, []]);
});

await test('A standard\'s interface: a centred envelope holding the contacts, a flat mating face, and the landmarks, a gap among them', async () => {
  const loaded = await load('pin-header@1'), params = {rows: 2, cols: 5};
  assert.deepEqual(standardInterface(loaded, params).issues, []);
  const broken = overrides => standardInterface({...loaded, core: {...loaded.core, ...overrides}}, params).issues;
  const envelope = loaded.core.envelope(loaded.dims, params), shift = v => v.map((x, k) => (k === 0 ? x + 1 : x));
  assert.deepEqual(broken({envelope: () => ({min: shift(envelope.min), max: shift(envelope.max)})}).at(-1), 'the envelope is centred at [1, 0, 0] mm, 1 mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  assert.deepEqual(broken({matingFace: () => ({min: [-1, 0, -1], max: [1, 2.5, 1]})}), ['matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis']);
  assert.deepEqual(broken({contacts: () => { throw Error('SYNTHETIC failure'); }}), ['contacts() failed: SYNTHETIC failure']);
  assert.deepEqual(broken({landmarks: () => [{id: 'notch:far', kind: 'notch', localMm: [0, 0, 9], view: 'top'}]}), ['landmark notch:far lies outside the envelope']);
  const gap = standardInterface(await load('gap-header@1'), {});
  assert.deepEqual(gap.landmarks.landmarks, [
    {id: 'key', kind: 'key', localMm: [-5.08, 2.75, -1.27], view: 'top', toleranceMm: 1.27},
    {id: 'missing_contact:10', kind: 'missing_contact', localMm: [5.08, 3, 1.27], view: 'top', toleranceMm: 1.27}
  ]);
  assert.deepEqual([interfaceKeyed((await load('gap-header@1')).standard, gap), interfaceKeyed(loaded.standard, standardInterface(loaded, params))], [true, false]);
  const fan = await load('fan-4pin@1');
  assert.equal(interfaceKeyed(fan.standard, standardInterface(fan, {})), true);
  const outline = standardInterface(await load('outline-socket@1'), {});
  assert.deepEqual([outline.issues, outline.outlineOnly, outline.expected.contactCount, outline.envelope], [[], true, 24, null]);
});

await test('The self-test passes every synthetic standard, and fails a housing() off its mating face or an impure one', async () => {
  const results = {};
  for (const ref of Object.keys(STANDARDS)) {
    const r = await selfTest(await load(ref));
    results[ref] = [r.status, r.combos.map(c => c.landmarks.length)];
  }
  assert.deepEqual(results, {'pin-header@1': ['pass', [0, 0]], 'fan-4pin@1': ['pass', [0]], 'mount-pad@1': ['pass', [0]], 'gap-header@1': ['pass', [2]], 'outline-socket@1': ['pass', [0]]});
  const loaded = await load('pin-header@1');
  const low = await selfTest({...loaded, core: {...loaded.core, housing: (dims, {rows, cols}) => mesh('mating-face', box([cols * dims.pitch, dims.housingHeight / 2, rows * dims.pitch], [0, dims.housingHeight / 4, 0]), material('m', [0, 0, 0]))}});
  assert.equal(low.status, 'fail');
  assert.match(low.issues[0], /housing\(\): mating face: the outer side of node mating-face lies at y 1\.25 mm, the standard face at 2\.5 mm/);
  let n = 0;
  const impure = await selfTest({...loaded, core: {...loaded.core, housing: (dims, params) => loaded.core.housing({...dims, housingHeight: dims.housingHeight + n++ * 0.001}, params)}});
  assert.match(impure.issues.join('\n'), /housing\(\) is not pure/);
});

await test('standard_check renders every combination for the reviewer; a missing standard.md or an unknown library source fails it', async () => {
  const checked = await call(roots, 'standard_check', {standard: 'pin-header@1'});
  assert.deepEqual([checked.passed, checked.combos, checked.housing, checked.outlineOnly, checked.frozen, checked.renders.length], [true, 2, true, false, 'unfrozen', 6]);
  assert.equal(checked.renders[0], 'renders/combo-0-mating_face.png');
  const outline = await call(roots, 'standard_check', {standard: 'outline-socket@1'});
  assert.deepEqual([outline.passed, outline.outlineOnly], [true, true]);
  await rm(path.join(dirOf('mount-pad@1'), 'standard.md'));
  assert.match((await call(roots, 'standard_check', {standard: 'mount-pad@1'})).issues.join('\n'), /standard\.md is missing/);
  await writeFile(path.join(dirOf('mount-pad@1'), 'standard.md'), definition('mount-pad@1').note);
  await editJson(path.join(dirOf('mount-pad@1'), 'standard.json'), s => {
    s.sources = ['lib:nope'];
    for (const d of Object.values(s.dimensions)) d.source = 'lib:nope';
  });
  assert.deepEqual((await call(roots, 'standard_check', {standard: 'mount-pad@1'})).issues, ['library source lib:nope is not in library/sources/index.json']);
  await writeStandard(libraryRoot, 'mount-pad@1', definition('mount-pad@1'));
  await assert.rejects(call(roots, 'standard_check', {standard: 'nope@1'}), /Unknown standard nope@1/);
});

await test('Conformance refuses a moved contact, a contact on a missing position, a missing key node, a housing outside the envelope and an off-centre origin', async () => {
  registerResolveHooks();
  const loaded = await load('gap-header@1'), iface = standardInterface(loaded, {}), {dims, core} = loaded;
  const issuesOf = async object => conformanceIssues({geometry: readGeometry(await exportGlb(object)), iface, toleranceMm: loaded.standard.toleranceMm, axis: loaded.standard.insertionAxis, block: true});
  const housing = (size, centre) => mesh('housing', box(size, centre), material('m', [0, 0, 0]));
  const key = mesh('key', box([1, 0.5, 1], iface.landmarks.landmarks[0].localMm), material('m', [0, 0, 0]));
  assert.deepEqual(await issuesOf(group('ok', [housing([12.7, 6, 5.08], [0, 3, 0]), key, core.buildCore(dims, {})])), []);
  const moved = core.buildCore(dims, {});
  moved.children[0].position.x += 0.5;
  assert.match((await issuesOf(group('m', [key, moved]))).join('\n'), /contacts: contact 1 is 0\.5000 mm from its grid cell \(tolerance 0\.05 mm\)/);
  const extra = core.buildCore(dims, {});
  extra.add(mesh('pin10', box([0.64, 6, 0.64], [5.08, 3, 1.27]), material('p', [1, 0.5, 0]), {featureType: 'contact', contactPosition: 10}));
  assert.match((await issuesOf(group('e', [key, extra]))).join('\n'), /landmark missing_contact:10: contact 10 sits where the standard leaves the position empty/);
  assert.match((await issuesOf(group('k', [core.buildCore(dims, {})]))).join('\n'), /landmark key: the model has no node key/);
  assert.match((await issuesOf(group('w', [housing([20, 6, 5.08], [0, 3, 0]), key, core.buildCore(dims, {})]))).join('\n'), /envelope: the model spans x -10\.\.10 mm, beyond the envelope -6\.35\.\.6\.35 mm/);
  assert.match((await issuesOf(group('o', [housing([12.7, 6, 5.08], [0.2, 3, 0]), key, core.buildCore(dims, {})]))).join('\n'), /origin: the model is centred at \[0\.2, 0, 0\] mm, 0\.2 mm off the frame origin/);
});

await test('Every standard in the repository library passes its schema, lint and self-test', async () => {
  const repository = resolveRoots(), refs = [];
  for (const id of await readdir(path.join(repository.libraryRoot, 'standards'))) for (const version of await readdir(path.join(repository.libraryRoot, 'standards', id))) refs.push(id + '@' + version);
  assert.ok(refs.length >= 30, refs.length + ' standards');
  const failing = [];
  for (const ref of refs) {
    const loaded = await resolveStandard(repository, ref), result = await selfTest(loaded);
    if (loaded.schemaIssues.length || result.status !== 'pass' || loaded.frozen === 'changed') failing.push(ref + ': ' + [...loaded.schemaIssues, ...result.issues, ...loaded.freezeIssues].slice(0, 3).join('; '));
  }
  assert.deepEqual(failing, []);
});

console.log(passed + ' library tests passed; the synthetic standards are SYNTHETIC and live in the OS temp folder.');

// Library source, standard and job model tests. Every standard, model and source here is synthetic test data in
// temporary directories.
import assert from 'node:assert/strict';
import {mkdtemp, readFile, writeFile, readdir, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {hash} from './job-files.mjs';
import {shapesDir, repoRoot, resolveRoots} from './roots.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {importLibrarySource, librarySourceBytes, sourceExtension} from './sources.mjs';
import {
  parseStandardRef, canonicalJson, jsonDigest, validateParams, paramCombos, validateStandard, validateExpected, loadStandard, standardInterface,
  selfTest, renderStandard, recordStandardVerdict, releaseStandard, deprecateStandard, resolveStandard, releaseRecordIssues, standardKeyed,
  forbiddenImports, purityIssues, literalIssues, conformanceIssues, frameQuaternion, MAX_PARAM_COMBOS
} from './standards.mjs';
import {conformance, modelKeyed, resolveModel} from './job-models.mjs';
import {effectiveVerdict, verdictStampIssues} from './verdicts.mjs';
import {
  FIXTURE_STANDARDS, LANDMARK_STANDARDS, SEGMENTED_STANDARDS, OUTLINE_STANDARDS, FIXTURE_MODELS, LANDMARK_MODELS, SEGMENTED_MODELS, OUTLINE_MODELS, SYNTHETIC_RECEIPTS, STANDARD_AUTHOR, AGENT_REVIEWER,
  createLibrary, writeStandard, reviewStandard, releaseStandards, rubricAnswers, writeJobModels, syntheticMeasurementRecord, writeLibrarySourceBytes, tempRoot
} from './test-library-fixture.mjs';
import {imageInfo} from './image-info.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {applicableItems, loadRubric, refutedSources, rubricBrief, rubricIssues} from './rubric.mjs';
import {LIBRARY_LAYOUT, STANDARD_LAYOUT, dimensionFile, jobPaths, libraryPaths, resourceFile} from './paths.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const tempLibrary = async () => path.join(await tempRoot('pc-library-sources-test-'), 'library');
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));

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

await test('Default roots resolve from the repository and can be overridden', async () => {
  assert.deepEqual(resolveRoots(), {
    repoRoot, libraryRoot: path.join(repoRoot, 'library'),
    jobsRoot: path.join(repoRoot, 'jobs'), generatorsRoot: path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'generators')
  });
  assert.equal(shapesDir(), path.join(repoRoot, 'skills', 'pc-part-reconstruction', 'shapes'));
  assert.equal(resolveRoots({libraryRoot: '/tmp/elsewhere'}).libraryRoot, path.resolve('/tmp/elsewhere'));
  await readFile(path.join(repoRoot, 'AGENTS.md'));
});

await test('The resolve hook resolves three and #shapes/... from the repository for code outside it, with one three.js instance', async () => {
  const dir = await tempRoot('pc-resolve-hook-');
  assert.ok(path.relative(repoRoot, dir).startsWith('..'), dir);
  const probe = path.join(dir, 'probe.mjs'), other = path.join(dir, 'other.mjs');
  await writeFile(probe, "import * as THREE from 'three';\nimport {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';\nimport * as geometry from '#shapes/geometry.mjs';\nexport {THREE, geometry, mergeGeometries};\n");
  await writeFile(other, "import 'gltf-validator';\n");
  registerResolveHooks();
  registerResolveHooks();
  const loaded = await import(pathToFileURL(probe).href);
  assert.equal(loaded.THREE.Object3D, (await import('three')).Object3D);
  assert.equal(loaded.geometry, await import('#shapes/geometry.mjs'));
  assert.equal(typeof loaded.mergeGeometries, 'function');
  // Any other bare specifier resolves as Node would, from the importing file, where nothing provides it.
  await assert.rejects(import(pathToFileURL(other).href), /Cannot find package 'gltf-validator'/);
  // The code loaders register the hook: a standard in an OS temp library loads its '#shapes/...' imports.
  const {libraryRoot} = await createLibrary();
  assert.ok(path.relative(repoRoot, libraryRoot).startsWith('..'), libraryRoot);
  assert.equal(typeof (await loadStandard(path.join(libraryRoot, 'standards', 'pin-header', '1'))).core.contacts, 'function');
});

await test('Source bytes are tracked by git LFS; the library index, standards and job specs are not; work/ and output/ are git-ignored', async () => {
  const attributes = file => execFileSync('git', ['check-attr', 'filter', 'diff', 'merge', '--', file], {cwd: repoRoot, encoding: 'utf8'});
  const lfs = ['jobs/motherboard/synthetic-board/resources/manual.pdf', 'jobs/motherboard/synthetic-board/resources/front.png', 'library/sources/synthetic-drawing.pdf', 'library/sources/synthetic-page.html'];
  for (const file of lfs) assert.match(attributes(file), /filter: lfs\n.*diff: lfs\n.*merge: lfs/, file);
  const plain = ['library/sources/index.json', 'library/standards/synthetic-header/1/standard.json', 'library/standards/synthetic-header/1/core.mjs', 'jobs/motherboard/synthetic-board/workflow.json', 'jobs/motherboard/synthetic-board/spec/part.json', 'jobs/motherboard/synthetic-board/spec/components/synthetic-header/component.json', 'jobs/motherboard/synthetic-board/spec/components/synthetic-header/model.mjs', 'jobs/motherboard/synthetic-board/evidence/review.json'];
  for (const file of plain) assert.doesNotMatch(attributes(file), /lfs/, file);
  // The tools regenerate work/ (photo_crop, part_render) and output/ (part_build), so neither is committed.
  const ignored = file => {
    try {
      execFileSync('git', ['check-ignore', '-q', '--', file], {cwd: repoRoot});
      return true;
    } catch {
      return false;
    }
  };
  for (const file of ['jobs/motherboard/synthetic-board/work/crops/front-0-0-10-10.png', 'jobs/motherboard/synthetic-board/work/views/front-beauty.png', 'jobs/motherboard/synthetic-board/output/model.glb', 'jobs/motherboard/synthetic-board/output/model.json']) assert.equal(ignored(file), true, file + ' is not git-ignored');
  for (const file of ['jobs/motherboard/synthetic-board/workflow.json', 'jobs/motherboard/synthetic-board/spec/part.json', 'jobs/motherboard/synthetic-board/resources/front.png', 'jobs/motherboard/synthetic-board/evidence/review.json']) assert.equal(ignored(file), false, file + ' is git-ignored');
});

// ---- Standards ----

const ALL_STANDARDS = {...FIXTURE_STANDARDS, ...LANDMARK_STANDARDS, ...SEGMENTED_STANDARDS};
const standardDir = (libraryRoot, ref) => libraryPaths(libraryRoot).standardDir(...ref.split('@'));
const load = (libraryRoot, ref) => loadStandard(standardDir(libraryRoot, ref));
const definition = ref => structuredClone(ALL_STANDARDS[ref]);
// Render, review as a separate agent and release; returns the release result, refused or not.
const releaseAfter = async (libraryRoot, ref) => {
  await renderStandard({libraryRoot}, ref);
  await reviewStandard(libraryRoot, ref);
  return releaseStandard({libraryRoot}, ref);
};

await test('Standard references, canonical JSON and the content digest', async () => {
  assert.deepEqual(parseStandardRef('pin-header@1'), {id: 'pin-header', version: '1'});
  assert.deepEqual(parseStandardRef('sata-7pin@12'), {id: 'sata-7pin', version: '12'});
  for (const bad of ['pin-header', 'pin-header@1.0.0', 'Pin@1', 'pin-header@0', 'pin-header@01', '../x@1', null]) assert.throws(() => parseStandardRef(bad), /A standard reference must look like id@1, such as sata-7pin@1/);
  assert.equal(canonicalJson({b: 1, a: [{d: 2, c: 3}]}), '{"a":[{"c":3,"d":2}],"b":1}');
  const {standard} = definition('pin-header@1');
  assert.equal(jsonDigest({...standard}), jsonDigest(Object.fromEntries(Object.entries(standard).reverse())));
  assert.notEqual(jsonDigest({...standard, toleranceMm: 0.06}), jsonDigest(standard));
});

await test('The synthetic fixture standards validate and pass their self-test, with the keying and landmarks of each combination', async () => {
  const {libraryRoot} = await createLibrary();
  const combos = {};
  for (const ref of Object.keys(ALL_STANDARDS)) {
    const loaded = await load(libraryRoot, ref);
    assert.deepEqual(validateStandard(loaded.standard, parseStandardRef(ref)), [], ref);
    const result = await selfTest(loaded);
    assert.deepEqual([result.status, result.issues], ['pass', []], ref);
    combos[ref] = result.combos.map(({params, keying, landmarks, coreGlbSha256}) => ({params, keying, landmarks, core: typeof coreGlbSha256 === 'string'}));
  }
  assert.deepEqual(combos, {
    'pin-header@1': [{params: {rows: 1, cols: 4}, keying: 'none', landmarks: [], core: true}, {params: {rows: 2, cols: 5}, keying: 'none', landmarks: [], core: true}],
    'fan-4pin@1': [{params: {}, keying: 'synthetic-ramp', landmarks: [], core: true}],
    'mount-pad@1': [{params: {}, keying: null, landmarks: [], core: false}],
    'gap-header@1': [{params: {}, keying: 'none', landmarks: ['key', 'missing_contact:10'], core: true}],
    'edge-slot@1': [{params: {left: 3, right: 4}, keying: 'synthetic-key-gap', landmarks: [], core: true}]
  });
  assert.deepEqual(frameQuaternion([0, 1, 0]).map(v => Number(v.toFixed(6))), [-0.707107, 0, 0, 0.707107]);
  assert.deepEqual(frameQuaternion([0, 0, -1]), [0, 1, 0, 0]);
});

await test('Malformed standard.json files are refused with what to fix', async () => {
  const good = definition('pin-header@1').standard, where = {id: 'pin-header', version: '1'};
  const issues = change => validateStandard(change(structuredClone(good)), where);
  assert.deepEqual(issues(s => s), []);
  assert.deepEqual(issues(s => ({...s, version: '2'})), ['standard.json id/version must match its directory pin-header@1']);
  assert.deepEqual(issues(s => ({...s, author: {id: 'synthetic-standard-author'}})), ['author must be {id, session} of the agent that wrote the standard; its reviewer must be another agent']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'unknown'})), ['matingRole must be a known role other than unknown']);
  assert.deepEqual(issues(s => ({...s, gender: 'unknown'})), ['A connector standard states its contact gender']);
  assert.deepEqual(issues(s => ({...s, matingRole: 'mount'})), ['A contactless mount has gender unknown']);
  assert.deepEqual(issues(s => ({...s, sources: ['synthetic-header-drawing']})), ['sources must list the lib: IDs the standard cites, from library/sources/index.json', 'dimension pitch needs a source listed in sources', 'dimension pinLength needs a source listed in sources', 'dimension pinWidth needs a source listed in sources', 'dimension housingHeight needs a source listed in sources']);
  assert.deepEqual(issues(s => ({...s, dimensions: {}})), ['dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator, tier}}']);
  assert.deepEqual(issues(s => ({...s, dimensions: {...s.dimensions, pitch: {...s.dimensions.pitch, tier: undefined}}})), ['dimension pitch needs valueMm > 0, toleranceMm >= 0, a locator and a tier (T0, T1, T2, T3)']);
  assert.deepEqual(issues(s => ({...s, dimensions: {...s.dimensions, 'pin-pitch': s.dimensions.pitch}})), ['dimension pin-pitch must be a camelCase name, so core.mjs reads it as dims.pin-pitch']);
  assert.deepEqual(issues(s => ({...s, params: {...s.params, widthPx: {type: 'integer', min: 1, max: 9}}, combos: [{rows: 1, cols: 4, widthPx: 1}]})), ['param widthPx is in photo pixels; params are counts and names, never photo-grid units']);
  assert.deepEqual(issues(s => ({...s, params: {...s.params, gapMm: {enum: [0.5]}}, combos: undefined})), ['param gapMm must be {enum: [integers or names]} or {type: "integer", min, max}; a length belongs in the dimension table', 'Integer params (cols) need an explicit combos list']);
  assert.deepEqual(issues(s => ({...s, combos: undefined})), ['Integer params (cols) need an explicit combos list']);
  assert.deepEqual(issues(s => ({...s, insertionAxis: [0, 0.6, 0.8]})), ['insertionAxis must be a unit axis, such as [0, 1, 0] for a part inserted from the top']);
  assert.deepEqual(issues(s => ({...s, toleranceMm: 0})), ['toleranceMm, the conformance tolerance of job models, must be a positive number']);
  assert.deepEqual(issues(s => ({...s, pinout: [{pos: 1, function: 'ground', direction: 'sideways'}]})), ['pinout pin 1 needs a function and a direction (input, output, reference, bidirectional)']);
  assert.deepEqual(validateParams(good.params, {rows: 3, cols: 4, extra: 1}), ['Unknown param extra', 'Param rows must be one of 1, 2']);
  assert.throws(() => paramCombos({params: Object.fromEntries(Array.from({length: 9}, (_, i) => ['p' + i, {enum: [1, 2]}]))}), new RegExp('More than ' + MAX_PARAM_COMBOS + ' param combinations'));
});

await test('core.mjs and model.mjs may import only the shapes/ files, must be pure, and may write only the literals 0, 1, 2 and 0.5', async () => {
  assert.deepEqual(forbiddenImports("import {box} from '#shapes/geometry.mjs';\nimport {hexMaterial} from '#shapes/profile.mjs';", 'core.mjs'), []);
  assert.deepEqual(forbiddenImports("import fs from 'node:fs';\nimport * as THREE from 'three';\nexport {x} from '../core.mjs';", 'model.mjs'), [
    "model.mjs imports 'node:fs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs",
    "model.mjs imports 'three'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs",
    "model.mjs imports '../core.mjs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs"
  ]);
  assert.deepEqual(purityIssues('const t = Date.now() + Math.random(); process.exit(); await import("x");', 'core.mjs'), ['core.mjs must be pure; it uses dynamic import', 'core.mjs must be pure; it uses process', 'core.mjs must be pure; it uses Date', 'core.mjs must be pure; it uses Math.random']);
  const core = {file: 'core.mjs', table: 'standard.json dimensions'}, model = {file: 'model.mjs', table: 'component.json look'};
  assert.deepEqual(literalIssues('// 2.54 in a comment\nconst a = -1 * 2 + 0.5 * x / 2;\nconst b = `${0} and 7`;', core), []);
  assert.deepEqual(literalIssues('const pitch = 2.54;\nconst h = 1e3;', core), ['core.mjs line 1 uses the literal 2.54; put the dimension in standard.json dimensions with its source', 'core.mjs line 2 uses the literal 1e3; put the dimension in standard.json dimensions with its source']);
  assert.deepEqual(literalIssues("const colour = '#1a1a1e';", core), ['core.mjs line 1 writes the colour "#1a1a1e"; a standard has no colours']);
  assert.deepEqual(literalIssues("const colour = `#1A1A1E`;\nconst w = look.width * 3;", model), ['model.mjs line 1 writes the colour "#1A1A1E"; put it in component.json colors with the photo it was read from', 'model.mjs line 2 uses the literal 3; put the dimension in component.json look with its source']);
  assert.deepEqual(literalIssues('const pattern = /2.54/;', core), ['core.mjs line 1 has a regular-expression literal, which the literal lint cannot read as code']);
  // A core.mjs with a forbidden import is refused before it is loaded.
  const {libraryRoot} = await createLibrary();
  const bad = definition('mount-pad@1');
  await writeStandard(libraryRoot, 'mount-pad@1', {...bad, core: "import {readFileSync} from 'node:fs';\n" + bad.core});
  await assert.rejects(load(libraryRoot, 'mount-pad@1'), {message: "core.mjs imports 'node:fs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs"});
  await writeStandard(libraryRoot, 'mount-pad@1', {...bad, core: 'export const contacts = () => null;\n'});
  await assert.rejects(load(libraryRoot, 'mount-pad@1'), /core\.mjs of .+ must export contacts, matingFace and envelope, each a function of \(dims, params\)/);
});

await test('A standard\'s interface keeps its contract: a centred envelope holding the contacts, the mating face and the landmarks', async () => {
  const {libraryRoot} = await createLibrary();
  const loaded = await load(libraryRoot, 'pin-header@1'), params = {rows: 2, cols: 5};
  assert.deepEqual(standardInterface(loaded, params).issues, []);
  const broken = overrides => standardInterface({...loaded, core: {...loaded.core, ...overrides}}, params).issues;
  const envelope = loaded.core.envelope(loaded.dims, params);
  const shifted = {min: envelope.min.map((v, k) => (k === 0 ? v + 1 : v)), max: envelope.max.map((v, k) => (k === 0 ? v + 1 : v))};
  assert.deepEqual(broken({envelope: () => shifted}), ['the mating face [-6.35, 2.5, -2.54]..[6.35, 2.5, 2.54] mm lies outside the envelope [-5.35, 0, -2.54]..[7.35, 6, 2.54] mm', 'the envelope is centred at [1, 0, 0] mm, 1 mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  assert.deepEqual(broken({matingFace: () => ({min: [-1, 0, -1], max: [1, 2.5, 1]})}), ['matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis']);
  assert.deepEqual(broken({matingFace: () => ({min: [-9, 2.5, -1], max: [1, 2.5, 1]})}), ['the mating face [-9, 2.5, -1]..[1, 2.5, 1] mm lies outside the envelope [-6.35, 0, -2.54]..[6.35, 6, 2.54] mm']);
  assert.deepEqual(broken({contacts: () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null})}), ['a connector standard models its contacts; contacts() lists none']);
  assert.deepEqual(broken({contacts: () => { throw Error('SYNTHETIC failure'); }}), ['contacts() failed: SYNTHETIC failure']);
  const grid = loaded.core.contacts(loaded.dims, params);
  assert.deepEqual(broken({contacts: () => ({...grid, positions: grid.positions.map(p => (p.position === 2 ? {...p, mm: [p.mm[0] + 1, p.mm[1], p.mm[2]]} : p))})}), ['contacts(): position 2 is not at its column_major grid cell']);
  assert.deepEqual(broken({landmarks: () => [{id: 'notch:far', kind: 'notch', localMm: [0, 0, 9], view: 'top'}]}), ['landmark notch:far lies outside the envelope']);
  const mount = await load(libraryRoot, 'mount-pad@1');
  assert.deepEqual(standardInterface({...mount, core: {...mount.core, contacts: () => grid}}, {}).issues, ['contact 1 lies outside the envelope', 'contact 2 lies outside the envelope', 'contact 3 lies outside the envelope', 'contact 4 lies outside the envelope', 'contact 5 lies outside the envelope', 'contact 6 lies outside the envelope', 'contact 7 lies outside the envelope', 'contact 8 lies outside the envelope', 'contact 9 lies outside the envelope', 'contact 10 lies outside the envelope', 'a mount has no contacts']);
});

await test('Landmarks: a gap in a top-inserted grid gives a missing_contact landmark at its cell, and declared landmarks are checked', async () => {
  const {libraryRoot} = await createLibrary();
  const loaded = await load(libraryRoot, 'gap-header@1');
  const {landmarks} = standardInterface(loaded, {});
  assert.deepEqual(landmarks, {issues: [], landmarks: [
    {id: 'key', kind: 'key', localMm: [-5.08, 2.75, -1.27], view: 'top', toleranceMm: 1.27},
    {id: 'missing_contact:10', kind: 'missing_contact', localMm: [5.08, 3, 1.27], view: 'top', toleranceMm: 1.27}
  ]});
  const declared = list => standardInterface({...loaded, core: {...loaded.core, landmarks: () => list}}, {}).landmarks.issues;
  assert.deepEqual(declared([{id: 'key', kind: 'key', localMm: [0, 0], view: 'side', toleranceMm: -1}]), ['landmark key localMm must be [x, y, z] in mm', 'landmark key view must be top or rear', 'landmark key toleranceMm must be a positive number']);
  assert.deepEqual(declared([{id: 'latch left', kind: 'latch', localMm: [0, 0, 0], view: 'top'}, {id: 'key', kind: 'ramp', localMm: [0, 0, 0], view: 'top'}]), ['landmark latch left id must be latch or start with "latch:", with no spaces', 'landmark key kind must be one of missing_contact, contact, key, latch, polarizing_wall, notch']);
  assert.deepEqual(declared([{id: 'key', kind: 'key', localMm: [0, 1, 0], view: 'top'}, {id: 'key', kind: 'key', localMm: [0, 1, 0], view: 'top'}]), ['landmark key is declared twice']);
  assert.equal(standardKeyed(loaded), true);
  assert.equal(standardKeyed(await load(libraryRoot, 'pin-header@1')), false);
  assert.equal(standardKeyed(await load(libraryRoot, 'fan-4pin@1')), true);
  // A standard whose landmarks are malformed or throw counts as keyed: it cannot be shown to be symmetric.
  const header = await load(libraryRoot, 'pin-header@1');
  for (const landmarks of [() => [{id: 'notch', kind: 'notch', localMm: [0, 0], view: 'top'}], () => { throw Error('SYNTHETIC landmark failure'); }]) assert.equal(standardKeyed({...header, core: {...header.core, landmarks}}), true);
});

await test('contacts() may give segments, and broken segment chains, mixed forms and bad keying are refused', async () => {
  const {libraryRoot} = await createLibrary();
  const slot = await load(libraryRoot, 'edge-slot@1'), params = {left: 3, right: 4};
  const iface = standardInterface(slot, params);
  assert.deepEqual(iface.issues, []);
  assert.deepEqual(iface.expected.segments.map(s => [s.firstPosition, s.cols, s.pin1Mm]), [[1, 3, [-3.75, 2, -1]], [4, 4, [0.75, 2, -1]], [8, 3, [-3.75, 2, 1]], [11, 4, [0.75, 2, 1]]]);
  const {segments, ...rest} = iface.expected;
  assert.deepEqual(validateExpected({...iface.expected, segments: [segments[0], {...segments[1], firstPosition: 5}, segments[2], segments[3]]}, 'contacts()').slice(0, 1), ['contacts(): segment 2 must start at position 4']);
  assert.deepEqual(validateExpected({...iface.expected, rows: 1}, 'contacts()'), ['contacts(): segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form']);
  assert.deepEqual(validateExpected({...rest, segments, keying: ''}, 'contacts()'), ['contacts(): keying must be a non-empty string or null']);
});

await test('statedKeying is the one keying rule: a mount states none, an unkeyed connector with contacts states none, else its keying', async () => {
  const header = {matingRole: 'board_header', keying: null};
  assert.equal(statedKeying(header, {populated: 2}), 'none');
  assert.equal(statedKeying(header, {populated: 0}), null);
  assert.equal(statedKeying({...header, keying: 'synthetic-ramp'}, {populated: 4}), 'synthetic-ramp');
  assert.equal(statedKeying(header, {populated: 4, keying: 'synthetic-key-gap'}), 'synthetic-key-gap');
  assert.equal(statedKeying({...header, matingRole: 'mount'}, {populated: 0}), null);
});

await test('standard_render covers every combination and mode deterministically, and the renders go stale when standard.json or core.mjs change', async () => {
  const {libraryRoot} = await createLibrary();
  const first = await renderStandard({libraryRoot}, 'pin-header@1');
  assert.deepEqual(first.renders.map(r => r.file), [0, 1].flatMap(n => ['mating_face', 'oblique', 'geometry_only'].map(mode => 'renders/combo-' + n + '-' + mode + '.png')));
  const dir = standardDir(libraryRoot, 'pin-header@1');
  for (const r of first.renders) {
    const info = imageInfo(await readFile(path.join(dir, r.file)));
    assert.deepEqual([info.format, info.width, info.height], ['png', 256, 256]);
  }
  const again = await renderStandard({libraryRoot}, 'pin-header@1');
  assert.deepEqual(again.renders.map(r => r.sha256), first.renders.map(r => r.sha256));
  await assert.rejects(recordStandardVerdict({libraryRoot}, {standard: 'pin-header@1', judgment: 'contactLayout', status: 'pass', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER.id, session: AGENT_REVIEWER.session, rubric: await rubricAnswers('standard', 'contactLayout', false), renderFiles: ['renders/combo-9-oblique.png']}), {message: 'Cite current renders; not current: renders/combo-9-oblique.png'});
  const changed = definition('pin-header@1');
  changed.standard.dimensions.pinLength.valueMm = 6.5;
  await writeStandard(libraryRoot, 'pin-header@1', changed);
  await assert.rejects(recordStandardVerdict({libraryRoot}, {standard: 'pin-header@1', judgment: 'contactLayout', status: 'pass', reason: 'SYNTHETIC', reviewer: AGENT_REVIEWER.id, session: AGENT_REVIEWER.session, rubric: await rubricAnswers('standard', 'contactLayout', false)}), /The renders are not current \(The renders are stale; run standard_render again\); run standard_render first/);
});

await test('A keyed 2 x 5 header with a missing contact releases on a separate reviewer\'s verdicts: every dimension against its source, the layout and polarization on its renders', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'gap-header@1';
  const refused = await releaseStandard({libraryRoot}, ref);
  assert.equal(refused.released, false);
  assert.deepEqual(refused.gates.map(g => [g.id, g.status]), [['schema', 'pass'], ['selfTest', 'pass'], ['renders', 'fail'], ['review', 'fail'], ['sources', 'pass']]);
  await renderStandard({libraryRoot}, ref);
  const verdicts = await reviewStandard(libraryRoot, ref);
  assert.deepEqual(verdicts.map(v => [v.judgment, v.verdict.status]), [['dimension:pitch', 'pass'], ['dimension:pinLength', 'pass'], ['dimension:pinWidth', 'pass'], ['dimension:housingHeight', 'pass'], ['dimension:keyHeight', 'pass'], ['contactLayout', 'pass'], ['polarization', 'pass']]);
  assert.deepEqual(verdicts[0].verdict.sourceIds, ['lib:synthetic-header-drawing']);
  assert.equal(verdicts[0].verdict.renderFiles, undefined);
  assert.deepEqual(Object.keys(verdicts.at(-1).verdict.rubric), ['R-POLAR-1']);
  assert.deepEqual(verdicts.at(-1).pending, []);
  const result = await releaseStandard({libraryRoot}, ref);
  assert.equal(result.released, true, (result.issues ?? []).join('; '));
  const record = await readJson(path.join(standardDir(libraryRoot, ref), STANDARD_LAYOUT.release));
  assert.deepEqual(Object.keys(record.files), ['core.mjs', 'renders/combo-0-geometry_only.png', 'renders/combo-0-mating_face.png', 'renders/combo-0-oblique.png', 'renders/renders.json', 'standard.json', 'standard.md']);
  assert.deepEqual([record.standard, record.tier, record.combos[0].landmarks, Object.keys(record.shapes), record.three.version], [ref, 'T2', ['key', 'missing_contact:10'], ['geometry.mjs', 'profile.mjs'], '0.180.0']);
  assert.deepEqual(record.sources.map(s => s.id), ['lib:synthetic-header-drawing']);
  const resolved = await resolveStandard({libraryRoot}, ref);
  assert.deepEqual([resolved.usable, resolved.released, resolved.tier, resolved.toleranceMm, resolved.issues], [true, true, 'T2', 0.05, []]);
  assert.equal(resolved.releaseSha256, hash(await readFile(path.join(standardDir(libraryRoot, ref), STANDARD_LAYOUT.release))));
});

await test('An outline-only standard, a recorded last resort, gives a sourced contact count and no contact geometry, records its drawing search, renders, and releases on its contact count, search and landmarks', async () => {
  const {libraryRoot} = await createLibrary({standards: {...ALL_STANDARDS, ...OUTLINE_STANDARDS}});
  const keyedRef = 'outline-keyed@1', plainRef = 'outline-socket@1';
  const good = structuredClone(OUTLINE_STANDARDS[keyedRef].standard), where = {id: 'outline-keyed', version: '1'};
  const issues = change => validateStandard(change(structuredClone(good)), where);
  assert.deepEqual(issues(s => s), []);
  // The search for a drawing is recorded: no outline-only standard without it.
  const searchForm = 'outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}], the makers and part numbers tried, each URL fetched and query run, and why each failed; an outline-only standard is a last resort';
  assert.deepEqual(issues(s => { delete s.outlineOnly.drawingSearch; return s; }), [searchForm]);
  assert.deepEqual(issues(s => { s.outlineOnly.drawingSearch = []; return s; }), [searchForm]);
  assert.deepEqual(issues(s => { s.outlineOnly.drawingSearch = [{maker: 'SYNTHETIC maker', failed: 'SYNTHETIC'}, {maker: ' ', url: 'not a url', query: 'SYNTHETIC'}]; return s; }), [
    'outlineOnly.drawingSearch[0] needs the url fetched or the query run', 'outlineOnly.drawingSearch[1] needs maker, the maker whose drawing was sought', 'outlineOnly.drawingSearch[1] url must be the URL fetched', 'outlineOnly.drawingSearch[1] needs failed, why it gave no drawing'
  ]);
  // The contact count is sourced, and no static pinout is given for contacts the standard does not model.
  assert.deepEqual(issues(s => { s.outlineOnly.contactCount = 0; s.outlineOnly.source = 'lib:other'; s.outlineOnly.locator = ''; return s; }), ['outlineOnly.contactCount must be the contact count a source gives, a positive integer', 'outlineOnly.source must be the lib: source listed in sources that gives the contact count', 'outlineOnly.locator must say where its source gives the contact count']);
  assert.deepEqual(issues(s => ({...s, pinout: [{pos: 1, function: 'ground', direction: 'reference'}]})), ['an outline-only standard models no contacts, so it has no static pinout; an instance gives the manual\'s pinout in part.json']);
  // A standard that is not outline-only still needs its dimension table and its contacts.
  const header = definition('pin-header@1').standard;
  assert.deepEqual(validateStandard({...header, dimensions: {}}, {id: 'pin-header', version: '1'}), ['dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator, tier}}']);
  const pin = await load(libraryRoot, 'pin-header@1');
  assert.deepEqual(standardInterface({...pin, core: {...pin.core, contacts: () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null})}}, {rows: 2, cols: 5}).issues, ['a connector standard models its contacts; contacts() lists none']);
  // The interface: no contacts, the sourced count, and the envelope, mating face and landmarks a source gives.
  const keyed = await load(libraryRoot, keyedRef), plain = await load(libraryRoot, plainRef);
  const iface = standardInterface(keyed, {});
  assert.deepEqual([iface.issues, iface.expected.outlineOnly, iface.expected.contactCount, iface.expected.positions, iface.landmarks.landmarks.map(l => [l.id, l.localMm])], [[], true, 8, [], [['notch', [-4, 2.5, -2]]]]);
  const bare = standardInterface(plain, {});
  assert.deepEqual([bare.issues, bare.envelope, bare.matingFace, bare.expected.outlineMm, bare.expected.contactCount], [[], null, null, null, 24]);
  assert.deepEqual(standardInterface({...keyed, core: {...keyed.core, contacts: () => ({}), landmarks: () => [{id: 'contact:1', kind: 'contact', localMm: [0, 0, 0], view: 'top'}]}}, {}).issues, ['an outline-only standard models no contacts, so core.mjs exports no contacts()']);
  assert.deepEqual(standardInterface({...keyed, core: {...keyed.core, landmarks: () => [{id: 'contact:1', kind: 'contact', localMm: [0, 0, 0], view: 'top'}]}}, {}).issues, ['landmark contact:1 is a contact, but an outline-only standard models no contacts; declare a key, latch, polarizing_wall or notch, such as a pin-1 marker']);
  // standard_render draws the envelope, the face and the notch, or only the frame origin when the source gives nothing.
  for (const ref of [keyedRef, plainRef]) assert.equal((await renderStandard({libraryRoot}, ref)).renders.length, 3, ref);
  // The review judges the contact count, the drawing search and the landmarks, and never a contact layout.
  const verdict = async (ref, judgment, fields = {}) => recordStandardVerdict({libraryRoot}, {standard: ref, judgment, status: 'pass', reason: 'SYNTHETIC ' + judgment, reviewer: AGENT_REVIEWER.id, session: AGENT_REVIEWER.session, rubric: await rubricAnswers('standard', judgment, true, [], true), ...fields});
  await assert.rejects(verdict(keyedRef, 'contactLayout'), /judgment must be one of dimension:bodyWidth, dimension:bodyDepth, dimension:bodyHeight, dimension:notchSize, contactCount, drawingSearch, polarization/);
  assert.deepEqual(Object.keys(await rubricAnswers('standard', 'contactLayout', true, [], true)), []);
  await assert.rejects(verdict(keyedRef, 'drawingSearch', {rubric: {'R-SEARCH-1': 'SYNTHETIC it looks fine'}}), {message: 'rubric item R-SEARCH-1 needs an answer that starts with yes or no and says why'});
  await assert.rejects(verdict(keyedRef, 'drawingSearch', {renderFiles: ['renders/combo-0-oblique.png']}), {message: 'A drawingSearch verdict is read from the search record; it cites no renders'});
  // A no to R-SEARCH-1 fails the review: a pass with it is refused, and a fail blocks the release.
  const no = {'R-SEARCH-1': 'no, SYNTHETIC: the maker\'s drawing page was never fetched'};
  await assert.rejects(verdict(keyedRef, 'drawingSearch', {rubric: no}), {message: 'Rubric item R-SEARCH-1 answers no, which fails the drawingSearch judgment; record it as fail'});
  await reviewStandard(libraryRoot, keyedRef, {overrides: {drawingSearch: {status: 'fail', rubric: no, reason: 'SYNTHETIC the search skipped the maker\'s drawing page'}}});
  const refused = await releaseStandard({libraryRoot}, keyedRef);
  assert.equal(refused.released, false);
  assert.deepEqual(refused.gates.find(g => g.id === 'review').issues, ['drawingSearch failed (agent synthetic-reviewer): SYNTHETIC the search skipped the maker\'s drawing page']);
  // A yes on every item releases it; the contact count's verdict cites the source that gives it.
  const verdicts = await reviewStandard(libraryRoot, keyedRef);
  assert.deepEqual(verdicts.map(v => [v.judgment, v.verdict.status]), [['dimension:bodyWidth', 'pass'], ['dimension:bodyDepth', 'pass'], ['dimension:bodyHeight', 'pass'], ['dimension:notchSize', 'pass'], ['contactCount', 'pass'], ['drawingSearch', 'pass'], ['polarization', 'pass']]);
  assert.deepEqual([verdicts[4].verdict.sourceIds, verdicts[4].verdict.renderFiles, Object.keys(verdicts[4].verdict.rubric), Object.keys(verdicts[5].verdict.rubric)], [['lib:synthetic-header-drawing'], undefined, ['R-COUNT-1'], ['R-SEARCH-1']]);
  const released = await releaseStandard({libraryRoot}, keyedRef);
  assert.equal(released.released, true, (released.issues ?? []).join('; '));
  assert.deepEqual(released.release.combos[0].landmarks, ['notch']);
  // With no dimensions and nothing but the frame origin to render, the plain one releases on its count and search.
  const plainVerdicts = await reviewStandard(libraryRoot, plainRef);
  assert.deepEqual(plainVerdicts.map(v => [v.judgment, v.verdict.status]), [['contactCount', 'pass'], ['drawingSearch', 'pass'], ['polarization', 'not_applicable']]);
  const plainRelease = await releaseStandard({libraryRoot}, plainRef);
  assert.equal(plainRelease.released, true, (plainRelease.issues ?? []).join('; '));
  assert.equal((await resolveStandard({libraryRoot}, plainRef)).usable, true);
});

await test('standard_review refuses the author, a dimension verdict that cites renders or another source, not_applicable where it does not apply, and unanswered rubric items', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'pin-header@1';
  await renderStandard({libraryRoot}, ref);
  const verdict = async fields => recordStandardVerdict({libraryRoot}, {standard: ref, judgment: 'dimension:pitch', status: 'pass', reason: 'SYNTHETIC pitch read from sheet 1', reviewer: AGENT_REVIEWER.id, session: AGENT_REVIEWER.session, rubric: await rubricAnswers('standard', 'dimension', false), ...fields});
  await assert.rejects(verdict({reviewer: STANDARD_AUTHOR.id}), {message: 'The reviewer shares id synthetic-standard-author with the author of pin-header@1; a standard is reviewed by a separate agent with its own session'});
  await assert.rejects(verdict({session: STANDARD_AUTHOR.session}), {message: 'The reviewer shares session synthetic-standard-1 with the author of pin-header@1; a standard is reviewed by a separate agent with its own session'});
  await assert.rejects(verdict({renderFiles: ['renders/combo-0-oblique.png']}), {message: 'A dimension verdict is read from its source; it cites no renders'});
  await assert.rejects(verdict({sourceIds: ['lib:other']}), {message: 'A dimension:pitch verdict cites lib:synthetic-header-drawing, the source the dimension gives, at SYNTHETIC sheet 1, pitch'});
  await assert.rejects(verdict({judgment: 'dimension:width'}), /judgment must be one of dimension:pitch, dimension:pinLength, dimension:pinWidth, dimension:housingHeight, contactLayout, polarization/);
  await assert.rejects(verdict({status: 'not_applicable'}), {message: 'dimension:pitch cannot be not_applicable for pin-header@1'});
  await assert.rejects(verdict({judgment: 'contactLayout', status: 'not_applicable', rubric: await rubricAnswers('standard', 'contactLayout', false)}), {message: 'contactLayout cannot be not_applicable for pin-header@1'});
  await assert.rejects(verdict({rubric: {}}), {message: 'Answer rubric item R-DIM-1: Where in the cited source is this dimension, and what value and tolerance does it give there? Do they match standard.json?'});
  await assert.rejects(verdict({rubric: {'R-DIM-1': ' '}}), {message: 'rubric item R-DIM-1 needs an answer in words'});
  await assert.rejects(verdict({rubric: {'R-DIM-1': 'SYNTHETIC', 'R-ORIENT-1': 'SYNTHETIC'}}), {message: 'rubric item R-ORIENT-1 is for instance orientation, not standard dimension'});
  // An unkeyed standard's polarization is not applicable and answers no rubric item.
  const polarization = await verdict({judgment: 'polarization', status: 'not_applicable', rubric: undefined});
  assert.equal(polarization.verdict.rubric, undefined);
  // A verdict a reviewer wrote by hand without a stamp fails the review gate.
  const review = path.join(standardDir(libraryRoot, ref), STANDARD_LAYOUT.review);
  const recorded = await readJson(review);
  recorded.judgments['dimension:pitch'] = [{status: 'pass', reason: 'SYNTHETIC'}];
  await writeFile(review, JSON.stringify(recorded));
  const refused = await releaseStandard({libraryRoot}, ref);
  assert.match(refused.gates.find(g => g.id === 'review').issues.join('; '), /dimension:pitch/);
});

await test('The latest human verdict takes precedence over agent verdicts, and every verdict needs a stamp and a reason', async () => {
  const pass = reviewer => ({status: 'pass', reason: 'SYNTHETIC looks right', reviewer});
  const fail = reviewer => ({status: 'fail', reason: 'SYNTHETIC looks wrong', reviewer});
  const human = {type: 'human', id: 'synthetic-user', session: 'synthetic-spot-check-1'};
  assert.equal(effectiveVerdict([pass(AGENT_REVIEWER), fail(human), pass(AGENT_REVIEWER)]).status, 'fail');
  assert.equal(effectiveVerdict([fail(AGENT_REVIEWER), pass(AGENT_REVIEWER)]).status, 'pass');
  assert.equal(effectiveVerdict(pass(AGENT_REVIEWER)).status, 'pass');
  assert.deepEqual(verdictStampIssues([pass(AGENT_REVIEWER)], 'housing'), []);
  assert.ok(verdictStampIssues({status: 'pass', reason: 'SYNTHETIC'}, 'housing').length > 0);
  assert.ok(verdictStampIssues({status: 'pass', reviewer: AGENT_REVIEWER}, 'housing').length > 0);
});

await test('A held review lock stops standard_review without changing review.json', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'mount-pad@1';
  await renderStandard({libraryRoot}, ref);
  const dir = standardDir(libraryRoot, ref);
  await mkdir(path.join(dir, STANDARD_LAYOUT.evidence), {recursive: true});
  await writeFile(path.join(dir, STANDARD_LAYOUT.reviewLock), 'SYNTHETIC held lock');
  await assert.rejects(reviewStandard(libraryRoot, ref), {message: 'The review of mount-pad@1 is locked; retry'});
  await assert.rejects(readFile(path.join(dir, STANDARD_LAYOUT.review)), {code: 'ENOENT'});
});

await test('Released versions never change: render, review and release refuse them, and a changed or added file or review makes them unusable', async () => {
  const {libraryRoot} = await createLibrary();
  const ref = 'pin-header@1';
  await releaseStandards({libraryRoot}, [ref]);
  for (const call of [() => renderStandard({libraryRoot}, ref), () => releaseStandard({libraryRoot}, ref), () => reviewStandard(libraryRoot, ref)]) await assert.rejects(call(), {message: 'pin-header@1 is released; released versions never change, so create a new version'});
  const dir = standardDir(libraryRoot, ref);
  await writeFile(path.join(dir, 'renders', 'combo-0-oblique.png'), 'tampered');
  await writeFile(path.join(dir, 'notes.txt'), 'added after release');
  const review = path.join(dir, STANDARD_LAYOUT.review), reviewBytes = await readFile(review);
  await writeFile(review, reviewBytes.toString('utf8') + ' ');
  const resolved = await resolveStandard({libraryRoot}, ref);
  assert.equal(resolved.usable, false);
  assert.deepEqual(resolved.issues, ['pin-header@1: notes.txt changed or was added since release', 'pin-header@1: renders/combo-0-oblique.png changed or was added since release', 'pin-header@1: evidence/review.json changed since release']);
  await writeFile(path.join(dir, STANDARD_LAYOUT.standard), JSON.stringify({...definition(ref).standard, toleranceMm: 0.5}));
  assert.match((await resolveStandard({libraryRoot}, ref)).issues.join('; '), /pin-header@1: standard\.json changed since release/);
});

await test('A changed shapes/ file, three.js version, lockfile or library source makes a released version unusable', async () => {
  const {root, libraryRoot} = await createLibrary();
  const ref = 'fan-4pin@1';
  await releaseStandards({libraryRoot}, [ref]);
  const file = path.join(standardDir(libraryRoot, ref), STANDARD_LAYOUT.release);
  const record = await readJson(file);
  const rewrite = async fields => {
    await writeFile(file, JSON.stringify({...record, ...fields}, null, 2) + '\n');
    return (await resolveStandard({libraryRoot}, ref)).issues.join('; ');
  };
  assert.match(await rewrite({shapes: {...record.shapes, 'geometry.mjs': '0'.repeat(64)}}), /shapes changed since release \(geometry\.mjs\); release a new standard version/);
  assert.match(await rewrite({shapes: {}}), /shapes changed since release \(no shapes record\)/);
  assert.match(await rewrite({three: {...record.three, version: '0.179.0'}}), /three\.js 0\.180\.0 \(sha512-[^)]+\) in package-lock\.json differs from 0\.179\.0 \(sha512-[^)]+\) used at release/);
  assert.match(await rewrite({three: {...record.three, integrity: 'sha512-SYNTHETIC'}}), /differs from 0\.180\.0 \(sha512-SYNTHETIC\) used at release/);
  await writeFile(file, JSON.stringify(record, null, 2) + '\n');
  assert.equal((await resolveStandard({libraryRoot}, ref)).usable, true);
  // An added shapes/ file keeps the version usable; only the files the release recorded are compared.
  const loaded = await load(libraryRoot, ref);
  const shapes = path.join(root, 'shapes-copy');
  await mkdir(shapes, {recursive: true});
  for (const name of ['geometry.mjs', 'profile.mjs']) await writeFile(path.join(shapes, name), await readFile(path.join(shapesDir(), name)));
  await writeFile(path.join(shapes, 'extra.mjs'), '// SYNTHETIC added shapes module\n');
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {shapes}), []);
  await writeFile(path.join(shapes, 'profile.mjs'), '// SYNTHETIC changed shapes module\n');
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {shapes}), ['shapes changed since release (profile.mjs); release a new standard version']);
  // A repository copy whose lockfile or node_modules/ differs.
  const repo = path.join(root, 'repository-copy');
  const lock = JSON.parse(await readFile(path.join(repoRoot, 'package-lock.json'), 'utf8')), locked = lock.packages['node_modules/three'];
  const writeCopy = async (lockedThree, installedVersion) => {
    await mkdir(path.join(repo, 'node_modules', 'three'), {recursive: true});
    await writeFile(path.join(repo, 'package-lock.json'), JSON.stringify({...lock, packages: {...lock.packages, 'node_modules/three': lockedThree}}, null, 2) + '\n');
    await writeFile(path.join(repo, 'node_modules', 'three', 'package.json'), JSON.stringify({name: 'three', version: installedVersion}) + '\n');
  };
  await writeCopy(locked, locked.version);
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {repo}), []);
  await writeCopy(locked, '0.181.0');
  assert.deepEqual(await releaseRecordIssues(loaded, libraryRoot, {repo}), ['node_modules has three.js 0.181.0, not the 0.180.0 package-lock.json pins; run npm ci']);
  await writeCopy({...locked, version: '0.181.0', integrity: 'sha512-SYNTHETIC'}, '0.181.0');
  assert.match((await releaseRecordIssues(loaded, libraryRoot, {repo})).join('; '), /three\.js 0\.181\.0 \(sha512-SYNTHETIC\) in package-lock\.json differs from 0\.180\.0/);
  // A changed sources index entry.
  const indexFile = libraryPaths(libraryRoot).sourceIndex, index = await readJson(indexFile);
  index.sources[0] = {...index.sources[0], sha256: '0'.repeat(64)};
  await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
  const resolved = await resolveStandard({libraryRoot}, ref);
  assert.equal(resolved.usable, false);
  assert.match(resolved.issues.join('; '), /fan-4pin@1: Library source lib:synthetic-header-drawing changed since release; release a new standard version/);
});

await test('Only a released, undeprecated version is usable: drafts and deprecated versions report why, and unknown versions throw', async () => {
  const {libraryRoot} = await createLibrary();
  const draft = await resolveStandard({libraryRoot}, 'pin-header@1');
  assert.deepEqual([draft.usable, draft.released, draft.releaseSha256, draft.issues], [false, false, null, ['pin-header@1 is not released; only released standards can ship (standard_render, standard_review by a separate reviewer, standard_release)']]);
  await assert.rejects(resolveStandard({libraryRoot}, 'nope@1'), {message: 'Unknown standard nope@1; it is not in library/standards/'});
  await assert.rejects(deprecateStandard({libraryRoot}, 'pin-header@1', 'SYNTHETIC wrong pitch'), {message: 'Only a released version can be deprecated; pin-header@1 is not released'});
  await releaseStandards({libraryRoot}, ['pin-header@1']);
  await assert.rejects(deprecateStandard({libraryRoot}, 'pin-header@1', ' '), {message: 'Explain why the version is deprecated'});
  assert.deepEqual(await deprecateStandard({libraryRoot}, 'pin-header@1', 'SYNTHETIC wrong pitch'), {deprecated: true, standard: 'pin-header@1', reason: 'SYNTHETIC wrong pitch'});
  await assert.rejects(deprecateStandard({libraryRoot}, 'pin-header@1', 'again'), {message: 'pin-header@1 is already deprecated'});
  const deprecated = await resolveStandard({libraryRoot}, 'pin-header@1');
  assert.deepEqual([deprecated.usable, deprecated.issues], [false, ['pin-header@1 is deprecated: SYNTHETIC wrong pitch; implement a newer version']]);
});

await test('A changed core.mjs is loaded fresh, not from the module cache', async () => {
  const {libraryRoot} = await createLibrary();
  const before = await load(libraryRoot, 'mount-pad@1');
  const changed = definition('mount-pad@1');
  changed.core = changed.core.replace('min: [-padDiameter / 2, 0, -padDiameter / 2]', 'min: [-padDiameter / 2, -padThickness, -padDiameter / 2]');
  await writeStandard(libraryRoot, 'mount-pad@1', changed);
  const after = await load(libraryRoot, 'mount-pad@1');
  assert.notEqual(after.coreSha256, before.coreSha256);
  assert.notDeepEqual(after.core.envelope(after.dims, {}), before.core.envelope(before.dims, {}));
});

await test('The standard evidence rules: a reconstruction source is refused, the literal lint applies, and no dimension states a tier above its source', async () => {
  const roots = resolveRoots(await createLibrary()), {libraryRoot} = roots;
  const ref = 'pin-header@1';
  const indexFile = libraryPaths(libraryRoot).sourceIndex;
  const addEntry = async (id, kind, bytes) => {
    const written = await writeLibrarySourceBytes(libraryRoot, id, bytes, '.json');
    const index = await readJson(indexFile);
    index.sources.push({id, kind, title: 'SYNTHETIC ' + id, locator: 'SYNTHETIC', license: 'redistributable', ...written});
    await writeFile(indexFile, JSON.stringify(index, null, 2) + '\n');
  };
  const addRecord = async (id, record) => {
    const file = path.join(path.dirname(libraryRoot), id + '.json');
    await writeFile(file, JSON.stringify(record) + '\n');
    await importLibrarySource(roots, {id, kind: 'physical_measurement', title: 'SYNTHETIC pitch measured on a registered photo', locator: 'distanceMm', license: 'redistributable', path: file});
  };
  await addEntry('synthetic-old-model', 'reconstruction', Buffer.from('{"SYNTHETIC": "an earlier model"}'));
  await addEntry('synthetic-photo', 'manufacturer_photo', Buffer.from('{"SYNTHETIC": "a photo"}'));
  await addEntry('synthetic-pitch-notes', 'physical_measurement', Buffer.from('{"SYNTHETIC": "pitch notes, not a record"}'));
  await addRecord('synthetic-pitch-far', syntheticMeasurementRecord('synthetic-pitch-far', 2.6, 0.05));
  await addRecord('synthetic-pitch-near', syntheticMeasurementRecord('synthetic-pitch-near', 2.56, 0.05));
  const release = async (source, tier = 'T2', core) => {
    const d = definition(ref);
    d.standard.sources = [...d.standard.sources, source];
    d.standard.dimensions.pitch = {...d.standard.dimensions.pitch, source, tier};
    if (core) d.core = core;
    await writeStandard(libraryRoot, ref, d);
    const result = await releaseAfter(libraryRoot, ref);
    return result.released ? [] : result.issues;
  };
  assert.deepEqual(await release('lib:synthetic-old-model'), ['dimension pitch cites lib:synthetic-old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension']);
  assert.deepEqual(await release('lib:synthetic-photo'), ['dimension pitch cites lib:synthetic-photo, a manufacturer_photo, which gives no dimension tier; cite a manufacturer_drawing, manufacturer_cad, standard, physical_measurement or a photo_measure record']);
  assert.deepEqual(await release('lib:synthetic-pitch-near'), ['dimension pitch states T2, above the T1 that lib:synthetic-pitch-near, a physical_measurement, gives']);
  assert.deepEqual(await release('lib:synthetic-pitch-far', 'T1'), ['dimension pitch is 2.54 mm, outside lib:synthetic-pitch-far, which measures 2.6 ± 0.05 mm']);
  assert.deepEqual(await release('lib:synthetic-pitch-notes', 'T1'), ['dimension pitch cites lib:synthetic-pitch-notes, a physical_measurement that is not a photo_measure record']);
  const literal = definition(ref).core.replace('export const contacts', 'const PITCH = 2.54;\nexport const contacts');
  const lint = await release('lib:synthetic-header-drawing', 'T2', literal);
  assert.ok(lint.some(i => /^core\.mjs line \d+ uses the literal 2\.54; put the dimension in standard\.json dimensions with its source$/.test(i)), lint.join('; '));
  // Within the record and at its tier, the dimension releases; the standard's tier is its lowest dimension's.
  assert.deepEqual(await release('lib:synthetic-pitch-near', 'T1'), []);
  assert.equal((await resolveStandard({libraryRoot}, ref)).tier, 'T1');
});

await test('The review rubric loads with unique item IDs, gives each brief, and refuses a malformed file', async () => {
  const items = await loadRubric();
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  assert.deepEqual([...new Set(items.map(i => i.target))], ['instance', 'model', 'standard']);
  assert.equal(rubricBrief(items, {target: 'standard', feature: 'polarization'}), 'Answer each rubric item in rubric: {<itemId>: <answer>}:\n- R-POLAR-1 (only for a part with landmarks or a keying): Where is each key, gap or ramp in the source, and where in the standard renders?');
  assert.deepEqual(rubricBrief(items, {target: 'model', feature: 'housing'}).split('\n').slice(1).map(line => line.split(':')[0]), ['- R-HOUSING-1', '- R-VARIANT-1', '- R-SOURCE-1 (once for each source the brief lists for this part']);
  assert.equal(rubricBrief(items, {target: 'standard', feature: 'cavity'}), 'The review rubric has no items for standard cavity.');
  // R-SOURCE-1 applies only to a model whose look dimensions cite a source at T2, and is answered once per source,
  // yes or no first; a no is a refuted source.
  const housing = sources => ({target: 'model', feature: 'housing', keyed: false, sources});
  assert.deepEqual(applicableItems(items, housing([])).map(i => i.id), ['R-HOUSING-1', 'R-VARIANT-1']);
  assert.deepEqual(applicableItems(items, housing(['drawing'])).map(i => i.id), ['R-HOUSING-1', 'R-VARIANT-1', 'R-SOURCE-1']);
  const words = {'R-HOUSING-1': 'SYNTHETIC block, mating-face', 'R-VARIANT-1': 'SYNTHETIC same variant'};
  assert.deepEqual(rubricIssues(items, housing(['drawing']), words), ['Answer rubric item R-SOURCE-1: ' + items.find(i => i.id === 'R-SOURCE-1').question]);
  assert.deepEqual(rubricIssues(items, housing(['drawing']), {...words, 'R-SOURCE-1': 'yes, SYNTHETIC a drawing'}), ['rubric item R-SOURCE-1 needs {<sourceId>: "yes, ..." or "no, ..."}, one answer for each source: drawing']);
  assert.deepEqual(rubricIssues(items, housing(['drawing', 'cad']), {...words, 'R-SOURCE-1': {drawing: 'maybe', photo: 'yes, SYNTHETIC'}}), [
    'rubric item R-SOURCE-1 answers drawing without yes or no and what the source is',
    'rubric item R-SOURCE-1 answers photo, which no dimension of this part cites at T2 or better',
    'rubric item R-SOURCE-1: answer cad, yes or no, and say what it is'
  ]);
  const answered = {...words, 'R-SOURCE-1': {drawing: 'yes, SYNTHETIC the maker\'s dimensioned drawing', cad: 'No: SYNTHETIC a forum photo of a board, not CAD'}};
  assert.deepEqual(rubricIssues(items, housing(['drawing', 'cad']), answered), []);
  assert.deepEqual(refutedSources(items, answered), ['cad']);
  assert.deepEqual(refutedSources(items, words), []);
  const dir = await tempRoot('pc-rubric-test-');
  const rubricFile = async value => {
    const file = path.join(dir, 'review-rubric.json');
    await writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  };
  await assert.rejects(loadRubric(await rubricFile('{SYNTHETIC not json')), /The review rubric .*review-rubric\.json cannot be read: /);
  await assert.rejects(loadRubric(await rubricFile({items: 5})), {message: 'The review rubric needs an items list'});
  const item = {id: 'R-SYNTHETIC-1', target: 'instance', feature: 'type', appliesWhen: 'always', question: 'SYNTHETIC question'};
  await assert.rejects(loadRubric(await rubricFile({items: [{...item, target: 'component'}]})), {message: 'Rubric item 1 needs id R-<NAME>-<n>, target instance|model|standard, feature, appliesWhen always|keyed|cited|contacts and a question'});
  await assert.rejects(loadRubric(await rubricFile({items: [item, item]})), {message: 'Rubric item R-SYNTHETIC-1 is listed twice'});
});

// Static imports of a module and everything it reaches through relative paths and '#shapes/' specifiers, resolved by
// the package.json imports entry. Other bare specifiers, such as 'three' and 'node:fs', are collected, not followed.
// Dynamic import() is not followed.
const shapesTarget = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).imports['#shapes/*'];
const staticImports = (file, found = {seen: new Set(), bare: new Set()}) => {
  if (found.seen.has(file)) return found;
  found.seen.add(file);
  for (const match of readFileSync(file, 'utf8').matchAll(/\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] ?? match[2];
    if (specifier.startsWith('.')) staticImports(path.resolve(path.dirname(file), specifier), found);
    else if (specifier.startsWith('#shapes/')) staticImports(path.join(repoRoot, shapesTarget.replace('*', specifier.slice('#shapes/'.length))), found);
    else found.bare.add(specifier);
  }
  return found;
};
const repoRelative = file => path.relative(repoRoot, file).split(path.sep).join('/');

await test('Importing the tools, the gates or paths.mjs does not load three.js', async () => {
  // The generator rules shared with the tools: pure modules that import nothing, so they cannot reach three.js.
  const pureGeneratorModules = ['appearance', 'keying', 'layout', 'receipts', 'tiers', 'variants'].map(name => 'skills/pc-part-reconstruction/generators/shared/' + name + '.mjs');
  for (const file of pureGeneratorModules) {
    const {seen, bare} = staticImports(path.join(repoRoot, file));
    assert.deepEqual([[...seen].map(repoRelative), [...bare]], [[file], []]);
  }
  const entries = ['workflow.mjs', 'agent-tools.mjs', 'standards.mjs', 'job-models.mjs', 'job-review.mjs', 'tiered-gates.mjs', 'build-job.mjs', 'verdicts.mjs', 'sources.mjs', 'render.mjs', 'measured-checks.mjs', 'policies.mjs', 'photo.mjs', 'observations.mjs', 'registration.mjs', 'placements.mjs', 'landmarks.mjs', 'rubric.mjs', 'escapes.mjs', 'procedure.mjs', 'role-brief.mjs', 'resolve-hooks.mjs', 'regenerate.mjs', 'glb-validator.mjs', 'paths.mjs'];
  for (const entry of entries) {
    const {seen, bare} = staticImports(fileURLToPath(new URL('./' + entry, import.meta.url)));
    const reached = [...seen].map(repoRelative);
    if (entry === 'workflow.mjs' || entry === 'agent-tools.mjs') for (const module of ['standards.mjs', 'job-models.mjs']) assert.ok(reached.includes('skills/pc-part-reconstruction/scripts/' + module), entry + ' should reach ' + module);
    assert.deepEqual(reached.filter(f => f.startsWith('skills/pc-part-reconstruction/shapes/') || f.startsWith('node_modules/') || (f.includes('/generators/') && !pureGeneratorModules.includes(f))), [], entry);
    assert.deepEqual([...bare].filter(s => s === 'three' || s.startsWith('three/') || s.startsWith('#')), [], entry);
  }
  assert.deepEqual([...staticImports(fileURLToPath(new URL('./paths.mjs', import.meta.url))).bare], []);
  // The scan does see three.js where it is imported: the exporter reaches shapes/ and both import the package.
  const exporter = staticImports(path.join(repoRoot, 'skills/pc-part-reconstruction/generators/shared/glb-export.mjs'));
  assert.ok([...exporter.seen].map(repoRelative).includes('skills/pc-part-reconstruction/shapes/geometry.mjs'));
  assert.ok(['three', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/exporters/GLTFExporter.js'].every(s => exporter.bare.has(s)));
});

// ---- Job models ----

// A temporary job holding the given job models and photo_measure records, under the library's jobs root in the OS
// temp folder; the resolve hook resolves the models' '#shapes/...' imports. Its receipts are SYNTHETIC_RECEIPTS.
async function modelJob(roots, models, records = {}) {
  await mkdir(roots.jobsRoot, {recursive: true});
  const job = await mkdtemp(path.join(roots.jobsRoot, 'models-'));
  await writeJobModels(job, models);
  for (const [name, record] of Object.entries(records)) {
    const file = jobPaths(job).file(dimensionFile(name));
    await mkdir(path.dirname(file), {recursive: true});
    await writeFile(file, JSON.stringify(record, null, 2) + '\n');
  }
  return job;
}
const STATE = {sources: SYNTHETIC_RECEIPTS};
const resolveIn = async (roots, job, name) => {
  const resolved = await resolveModel(job, name, roots, STATE);
  resolved.conformance = await conformance(resolved);
  return resolved;
};

// A SYNTHETIC model of pin-header@1 (2 x 5) whose body is the given code: a block housing (block), the contacts at
// shifted positions (pins) and the standard's core; it draws its own pins so tests can move or drop one.
const PIN_MODEL = body => `import {box, material, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model for conformance tests.
const pinMaterial = material('synthetic-pin', [1, 0.5, 0], 1, 0.5);
const block = (face, colour, name) => mesh(name, box([face.max[0] - face.min[0], face.max[1], face.max[2] - face.min[2]], [(face.min[0] + face.max[0]) / 2, face.max[1] / 2, (face.min[2] + face.max[2]) / 2]), colour);
const none = () => [0, 0, 0];
const pins = (dims, positions, shift = none) => positions.map(p => mesh('pin' + p.position, box([dims.pinWidth, dims.pinLength, dims.pinWidth], p.mm.map((v, k) => v + shift(p)[k])), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
export function build({params, dims, core, look, colors}) {
  const face = core.matingFace(dims, params), housing = hexMaterial('synthetic-housing', colors.housing), layout = core.contacts(dims, params);
${body}
}
`;
const pinModel = (body, component = {}) => ({
  component: {implements: 'pin-header@1', title: 'SYNTHETIC conformance test model', params: {rows: 2, cols: 5}, colors: {housing: {hex: '#1a1a1e', sourceId: 'front', locator: 'SYNTHETIC front photo'}}, housingProfile: {features: [{name: 'housing block', seenIn: ['front'], modelledAs: 'mating-face'}]}, ...component},
  model: PIN_MODEL(body)
});
const GOOD_BODY = "  return group('m', [block(face, housing, 'mating-face'), ...pins(dims, layout.positions)]);";

// The keyed header's model with the key rib and the contacts shifted: the 'TPM case' turns or mirrors one of them.
const GAP_MODEL = (keyShift, pinShift) => ({
  component: structuredClone(LANDMARK_MODELS['gap-header'].component),
  model: PIN_MODEL(`  const [key] = core.landmarks(dims, params);
  const at = ${keyShift};
  const rib = mesh('key', box([dims.pitch / 2, dims.keyHeight, dims.pitch / 2], at), housing);
  return group('m', [block(face, housing, 'mating-face'), rib, ...pins(dims, layout.positions, ${pinShift})]);`)
});

await test('A job model builds and conforms with its own look: another housing colour, and latches sized by photo_measure records', async () => {
  const roots = await createLibrary();
  await releaseStandards(roots, ['pin-header@1']);
  const latched = pinModel(`  const latch = side => mesh('latch-' + side, box([look.latchWidth, look.latchHeight, face.max[2] - face.min[2]], [side === 'left' ? face.min[0] + look.latchWidth / 2 : face.max[0] - look.latchWidth / 2, face.max[1] + look.latchHeight / 2, 0]), housing);
  return group('m', [block(face, housing, 'mating-face'), latch('left'), latch('right'), ...pins(dims, layout.positions)]);`, {
    title: 'SYNTHETIC latched 2 x 5 header',
    look: {latchWidth: {valueMm: 1, measurement: 'synthetic-latch-width'}, latchHeight: {valueMm: 1.2, measurement: 'synthetic-latch-height'}},
    colors: {housing: {hex: '#f0f0e6', sourceId: 'front', locator: 'SYNTHETIC front photo, the white latched header'}},
    housingProfile: {features: [{name: 'housing block', seenIn: ['front'], modelledAs: 'mating-face'}, {name: 'left latch', seenIn: ['front'], modelledAs: 'latch-left'}, {name: 'right latch', seenIn: ['front'], modelledAs: 'latch-right'}]}
  });
  const job = await modelJob(roots, {'pin-header-2x5': FIXTURE_MODELS['pin-header-2x5'], 'pin-header-latched': latched}, {
    'synthetic-latch-width': syntheticMeasurementRecord('synthetic-latch-width', 1.02, 0.05), 'synthetic-latch-height': syntheticMeasurementRecord('synthetic-latch-height', 1.2, 0.05)
  });
  // Two job models implement one standard, and both conform to it.
  const plain = await resolveIn(roots, job, 'pin-header-2x5'), model = await resolveIn(roots, job, 'pin-header-latched');
  for (const resolved of [plain, model]) assert.deepEqual([resolved.standardIssues, resolved.conformance, resolved.standard.usable], [[], [], true], resolved.name);
  assert.deepEqual([plain.component.implements, model.component.implements], ['pin-header@1', 'pin-header@1']);
  // The shape tier is the lower of the standard's and the look dimensions'; the interface keeps the standard's.
  assert.deepEqual([plain.component.shapeTier, model.component.shapeTier, model.component.interfaceTier], ['T2', 'T1', 'T2']);
  assert.deepEqual(model.mating.expected(), plain.mating.expected());
  assert.notEqual(model.componentSha256, plain.componentSha256);
  assert.equal(modelKeyed(model), false);
  const materials = object => {
    const names = new Set();
    object.traverse(node => { if (node.material?.color) names.add(node.material.name + ' ' + node.material.color.getHexString()); });
    return [...names].sort();
  };
  assert.ok(materials(model.mating.build().object3d).includes('synthetic-housing f0f0e6'));
  assert.ok(materials(plain.mating.build().object3d).includes('pin-header-housing 1a1a1e'));
});

await test('A job model of an outline-only standard conforms with a housing measured by photo_measure and no contacts; a contact mesh, a drawn look dimension or no look is refused', async () => {
  const roots = await createLibrary({standards: {...FIXTURE_STANDARDS, ...OUTLINE_STANDARDS}});
  await releaseStandards(roots, ['outline-socket@1']);
  const records = {'soc1-width': syntheticMeasurementRecord('soc1-width', 8), 'soc1-depth': syntheticMeasurementRecord('soc1-depth', 5), 'soc1-height': syntheticMeasurementRecord('soc1-height', 2.5)};
  const base = OUTLINE_MODELS['outline-socket'];
  const variant = (component, model = base.model) => ({component: {...structuredClone(base.component), ...component}, model});
  const withPin = base.model.replace("return group('outline-socket', [", "return group('outline-socket', [mesh('pin1', box([look.height, look.height, look.height], [0, look.height, 0]), hexMaterial('pin', colors.housing), {featureType: 'contact', contactPosition: 1}), ");
  const job = await modelJob(roots, {'outline-socket': base, 'outline-pin': variant({}, withPin), 'outline-drawn': variant({look: {...base.component.look, width: {valueMm: 8, sourceId: 'manual', locator: 'SYNTHETIC manual p.1'}}}), 'outline-bare': variant({look: undefined})}, records);
  const model = await resolveIn(roots, job, 'outline-socket');
  assert.deepEqual([model.standardIssues, model.conformance, model.component.shapeTier, model.component.outlineOnly], [[], [], 'T0', {contactCount: 24, reason: 'no public drawing; contacts not modelled', upgrade: 'upgrade when a drawing is found'}]);
  assert.deepEqual([model.mating.expected().outlineOnly, model.mating.expected().positions, model.iface.envelope], [true, [], null]);
  assert.deepEqual((await resolveIn(roots, job, 'outline-pin')).conformance, ['outline-pin: contacts: Measured 1 contacts, expected 0', 'outline-pin: contacts: Contact position 1 is not a populated position']);
  assert.ok((await resolveIn(roots, job, 'outline-drawn')).conformance.includes('outline-drawn: look width cites a source receipt, but outline-socket@1 is outline-only: measure every housing dimension on this board\'s photos with photo_measure'));
  assert.ok((await resolveIn(roots, job, 'outline-bare')).conformance.includes('outline-bare: outline-socket@1 is outline-only, so the housing comes from this board\'s photos: give look dimensions, each measured with photo_measure'));
});

await test('The conformance gate refuses a moved or skipped contact, a housing outside the envelope, an off-centre origin and a missing mating face, naming the model', async () => {
  const roots = await createLibrary();
  await releaseStandards(roots, ['pin-header@1']);
  const models = {
    moved: pinModel("  return group('m', [block(face, housing, 'mating-face'), ...pins(dims, layout.positions, p => (p.position === 2 + 1 ? [dims.pinWidth, 0, 0] : [0, 0, 0]))]);"),
    skipped: pinModel("  return group('m', [block(face, housing, 'mating-face'), ...pins(dims, layout.positions.filter(p => p.position !== 2 + 1))]);"),
    tall: pinModel("  return group('m', [block({min: face.min, max: [face.max[0], dims.pinLength + face.max[1], face.max[2]]}, housing, 'mating-face'), ...pins(dims, layout.positions)]);"),
    narrow: pinModel("  return group('m', [block({min: face.min, max: [face.max[0] - dims.pitch, face.max[1], face.max[2]]}, housing, 'mating-face'), ...pins(dims, layout.positions)]);"),
    faceless: pinModel("  return group('m', [block(face, housing, 'housing'), ...pins(dims, layout.positions)]);", {housingProfile: {features: [{name: 'housing block', seenIn: ['front'], modelledAs: 'housing'}, {name: 'latch', seenIn: ['front'], modelledAs: 'latch-left'}]}})
  };
  const job = await modelJob(roots, models);
  const issues = async name => (await resolveIn(roots, job, name)).conformance;
  assert.deepEqual(await issues('moved'), ['moved: contacts: Contact 3 is 0.6400 mm from its grid cell (tolerance 0.05 mm)']);
  assert.deepEqual(await issues('skipped'), ['skipped: contacts: Measured 9 contacts, expected 10', 'skipped: contacts: No contact for populated position 3']);
  assert.deepEqual(await issues('tall'), ['tall: mating face: the outer side of node mating-face lies at y 8.5 mm, the standard face at 2.5 mm (tolerance 0.05 mm)', 'tall: envelope: the model reaches y 8.5 mm, 2.5 mm beyond the envelope 0..6 mm (tolerance 0.05 mm)']);
  assert.deepEqual(await issues('narrow'), ['narrow: mating face: node mating-face spans x -6.35..3.81 mm, the standard face -6.35..6.35 mm (tolerance 0.05 mm)', 'narrow: origin: the model is centred at [-0.475, 0, 0] mm, 0.475 mm off the frame origin (tolerance 0.05 mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side']);
  assert.deepEqual(await issues('faceless'), ['faceless: mating face: the model has no node mating-face; draw the part whose outer side is the mating face as mating-face', 'faceless: housing feature latch: node latch-left is not in the model']);
});

await test('The conformance gate refuses a turned key and mirrored contacts, the TPM case, against the standard\'s landmarks', async () => {
  const roots = await createLibrary();
  await releaseStandards(roots, ['gap-header@1']);
  const job = await modelJob(roots, {
    'gap-header': LANDMARK_MODELS['gap-header'],
    'key-mirrored': GAP_MODEL('[key.localMm[0], key.localMm[1], -key.localMm[2]]', 'none'),
    'key-turned': GAP_MODEL('[-key.localMm[0], key.localMm[1], -key.localMm[2]]', 'none'),
    'pins-mirrored': GAP_MODEL('key.localMm', 'p => [0, 0, -2 * p.mm[2]]')
  });
  const good = await resolveIn(roots, job, 'gap-header');
  assert.deepEqual([good.conformance, modelKeyed(good)], [[], true]);
  assert.deepEqual((await resolveIn(roots, job, 'key-mirrored')).conformance, ['key-mirrored: landmark key: node key is centred 2.54 mm from the standard position [-5.08, 2.75, -1.27] mm (tolerance 1.27 mm)']);
  assert.deepEqual((await resolveIn(roots, job, 'key-turned')).conformance, ['key-turned: landmark key: node key is centred 10.473 mm from the standard position [-5.08, 2.75, -1.27] mm (tolerance 1.27 mm)']);
  const mirrored = (await resolveIn(roots, job, 'pins-mirrored')).conformance;
  assert.equal(mirrored[0], 'pins-mirrored: contacts: Contact 1 is 2.5400 mm from its grid cell (tolerance 0.05 mm)');
  assert.ok(mirrored.includes('pins-mirrored: landmark missing_contact:10: contact 9 sits 0 mm from [5.08, 3, 1.27] mm, where the standard leaves the position empty'), mirrored.join('; '));
});

await test('component.json and model.mjs rules: the look cites measurements or drawings, colours cite photos, features are listed, and model.mjs is pure shapes/ code', async () => {
  const roots = await createLibrary();
  await releaseStandards(roots, ['pin-header@1']);
  const base = pinModel(GOOD_BODY);
  const variant = component => ({...base, component: {...base.component, ...component}});
  const job = await modelJob(roots, {
    extra: variant({notes: 'SYNTHETIC'}),
    colours: variant({colors: {housing: {hex: 'black', sourceId: 'manual', locator: 'SYNTHETIC'}}}),
    features: variant({housingProfile: {features: [{name: 'housing block', seenIn: ['nowhere'], modelledAs: 'mating-face'}, {name: 'latch', seenIn: ['front']}]}}),
    unlisted: variant({housingProfile: {}}),
    looks: variant({look: {fromManual: {valueMm: 1, sourceId: 'manual', locator: 'SYNTHETIC p.1'}, fromPhoto: {valueMm: 1, sourceId: 'front', locator: 'SYNTHETIC'}, far: {valueMm: 2, measurement: 'synthetic-far'}, missing: {valueMm: 1, measurement: 'synthetic-missing'}, both: {valueMm: 1}, citedUnknown: {valueMm: 1, unknown: 'SYNTHETIC', measurement: 'synthetic-far'}}}),
    // Missing evidence degrades: a dimension no photo or drawing gives is recorded unknown, and one measured through a
    // registration accepted without the blind cross-check takes one tier lower. Both are T0 and not assessable.
    'unknown-look': variant({look: {height: {valueMm: 2.5, unknown: 'SYNTHETIC: no photo shows the side of the housing'}, width: {valueMm: 2.5, measurement: 'synthetic-unchecked'}}}),
    literal: {...base, model: base.model.replace("const none = () => [0, 0, 0];", "const none = () => [0, 0, 0];\nconst spare = 3;\nconst tint = '#123456';")},
    impure: {...base, model: base.model.replace("export function build", 'let builds = 0;\nexport function build').replace("return group('m',", "builds += 1;\n  return group('m' + builds,")}
  }, {'synthetic-far': syntheticMeasurementRecord('synthetic-far', 2.5, 0.05), 'synthetic-unchecked': {...syntheticMeasurementRecord('synthetic-unchecked', 2.5, 0.05), basis: 'unchecked'}});
  const modelIssues = async name => (await resolveIn(roots, job, name)).modelIssues;
  assert.deepEqual(await modelIssues('extra'), ['component.json key notes is not one of implements, title, params, look, colors, housingProfile']);
  assert.deepEqual(await modelIssues('colours'), ['colour housing needs hex #rrggbb', 'colour housing needs sourceId, the manufacturer_photo receipt it was read from, and a locator']);
  assert.deepEqual(await modelIssues('features'), ['housing feature housing block needs name, seenIn [job source receipt IDs] and modelledAs, a node of the model or null', 'housing feature latch needs name, seenIn [job source receipt IDs] and modelledAs, a node of the model or null']);
  assert.deepEqual(await modelIssues('unlisted'), ['housingProfile.features must list every housing feature seen, [{name, seenIn, modelledAs}]']);
  const looks = await resolveIn(roots, job, 'looks');
  assert.deepEqual(looks.modelIssues, [
    'look fromManual cites manual, a manufacturer_manual, which gives no dimension tier; cite a manufacturer_drawing, manufacturer_cad, standard, physical_measurement or a photo_measure record',
    'look fromPhoto cites front, a manufacturer_photo, which gives no dimension tier; cite a manufacturer_drawing, manufacturer_cad, standard, physical_measurement or a photo_measure record; measure the photo with photo_measure',
    'look far is 2 mm, outside measurement synthetic-far, which measures 2.5 ± 0.05 mm',
    'look missing cites measurement synthetic-missing, which is not in evidence/measurements/dimensions/; measure it with photo_measure',
    'look both cites either measurement, a photo_measure record in evidence/measurements/dimensions/, or sourceId and locator, a drawing in resources/; or, when no photo or drawing gives it, says why as unknown',
    'look citedUnknown is unknown: give unknown, why no photo or drawing gives it, and cite neither a measurement nor a source'
  ]);
  assert.equal(looks.component.shapeTier, 'T0');
  const unknownLook = await resolveIn(roots, job, 'unknown-look');
  assert.deepEqual([unknownLook.modelIssues, unknownLook.component.shapeTier, unknownLook.component.notAssessable], [[], 'T0', [
    {check: 'dimension', reason: 'look height is unknown: SYNTHETIC: no photo shows the side of the housing'},
    {check: 'dimension', reason: 'look width is measured through registration top-board, accepted without the blind cross-check'}
  ]]);
  assert.match(looks.conformance[0], /^looks: look fromManual cites manual/);
  assert.deepEqual((await modelIssues('literal')).filter(i => /line/.test(i)), ['model.mjs line 7 uses the literal 3; put the dimension in component.json look with its source', 'model.mjs line 8 writes the colour "#123456"; put it in component.json colors with the photo it was read from']);
  assert.deepEqual((await resolveIn(roots, job, 'impure')).conformance, ['impure: building twice gave different GLB bytes; build() is not pure']);
});

await test('A look dimension citing a physical_measurement receipt is T1 only as the job\'s own photo_measure record, within its distance', async () => {
  const roots = await createLibrary();
  await releaseStandards(roots, ['pin-header@1']);
  const base = pinModel(GOOD_BODY);
  const looks = (sourceId, valueMm = 2.5) => ({...base, component: {...base.component, look: {housingLength: {valueMm, sourceId, locator: 'distanceMm'}}}});
  const record = syntheticMeasurementRecord('synthetic-length', 2.5, 0.05);
  const job = await modelJob(roots, {measured: looks('length'), far: looks('length', 2), notes: looks('notes'), copied: looks('copied')}, {'synthetic-length': record});
  await mkdir(jobPaths(job).file('resources'), {recursive: true});
  // Receipts written by hand, as a hand-edited workflow.json would hold them; source_attach refuses the last two.
  const receipt = async (id, bytes) => {
    const file = resourceFile(id, '.json');
    await writeFile(jobPaths(job).file(file), bytes);
    return {id, kind: 'physical_measurement', file, locator: 'distanceMm', sha256: hash(bytes), bytes: bytes.length};
  };
  const state = {sources: [...SYNTHETIC_RECEIPTS,
    await receipt('length', await readFile(jobPaths(job).file(dimensionFile('synthetic-length')))),
    await receipt('notes', Buffer.from('{"note": "SYNTHETIC housing length 2.5 mm read off a ruler"}')),
    await receipt('copied', Buffer.from(JSON.stringify({...record, note: 'SYNTHETIC record copied from another job'})))]};
  const resolved = async name => resolveModel(job, name, roots, state);
  const measured = await resolved('measured');
  assert.deepEqual([measured.modelIssues, measured.component.shapeTier], [[], 'T1']);
  assert.deepEqual((await resolved('far')).modelIssues, ['look housingLength is 2 mm, outside measurement synthetic-length, which measures 2.5 ± 0.05 mm']);
  assert.deepEqual((await resolved('notes')).modelIssues, ['look housingLength: Source notes is a physical_measurement, so it must be a photo_measure record, evidence/measurements/dimensions/<name>.json as photo_measure writes it']);
  const copied = await resolved('copied');
  assert.deepEqual([copied.modelIssues, copied.component.shapeTier], [['look housingLength: Source copied is not this job\'s photo_measure record evidence/measurements/dimensions/synthetic-length.json; measure it with photo_measure'], 'T0']);
});

await test('A job model that cannot be built is refused: unknown names and standards, invalid params, forbidden imports and a missing build()', async () => {
  const roots = await createLibrary();
  const base = pinModel(GOOD_BODY);
  const job = await modelJob(roots, {
    'bad-params': {...base, component: {...base.component, params: {rows: 3, cols: 5}}},
    'bad-standard': {...base, component: {...base.component, implements: 'pin-header@1.0.0'}},
    'unknown-standard': {...base, component: {...base.component, implements: 'nope@1'}},
    'reads-files': {...base, model: "import {readFileSync} from 'node:fs';\n" + base.model},
    'no-build': {...base, model: "export const draw = () => null;\n"},
    draft: base
  });
  await assert.rejects(resolveModel(job, 'Bad Name', roots, STATE), {message: 'An instance component names a job model, a directory under spec/components/ of lowercase letters, digits and dashes: Bad Name'});
  await assert.rejects(resolveModel(job, 'absent', roots, STATE), {message: 'Unknown job model absent: write spec/components/absent/component.json and spec/components/absent/model.mjs'});
  await assert.rejects(resolveModel(job, 'bad-params', roots, STATE), {message: 'spec/components/bad-params/component.json params are invalid for pin-header@1: Param rows must be one of 1, 2'});
  await assert.rejects(resolveModel(job, 'bad-standard', roots, STATE), {message: 'A standard reference must look like id@1, such as sata-7pin@1: pin-header@1.0.0'});
  await assert.rejects(resolveModel(job, 'unknown-standard', roots, STATE), {message: 'Unknown standard nope@1; it is not in library/standards/'});
  await assert.rejects(resolveModel(job, 'reads-files', roots, STATE), {message: "reads-files: model.mjs imports 'node:fs'; it may import only #shapes/geometry.mjs and #shapes/profile.mjs"});
  await assert.rejects(resolveModel(job, 'no-build', roots, STATE), {message: 'spec/components/no-build/model.mjs must export build({params, dims, look, colors, core})'});
  // A model of an unreleased standard builds for inspection, and conforms, but its standard cannot ship.
  const draft = await resolveIn(roots, job, 'draft');
  assert.deepEqual([draft.conformance, draft.standard.usable, draft.releaseSha256, draft.standardIssues], [[], false, null, ['pin-header@1 is not released; only released standards can ship (standard_render, standard_review by a separate reviewer, standard_release)']]);
});

await test('The conformance check reads geometry the way the build does: a standard\'s own buildCore conforms without a housing', async () => {
  const roots = await createLibrary();
  const loaded = await load(roots.libraryRoot, 'edge-slot@1'), params = {left: 3, right: 4};
  const iface = standardInterface(loaded, params);
  const {exportGlb} = await import('../generators/shared/glb-export.mjs');
  const {readGeometry} = await import('./glb-reader.mjs');
  const geometry = readGeometry(await exportGlb(loaded.core.buildCore(loaded.dims, params)));
  assert.deepEqual(conformanceIssues({geometry, iface, toleranceMm: 0.05, axis: [0, 1, 0], core: true}), []);
  assert.deepEqual(conformanceIssues({geometry, iface, toleranceMm: 0.05, axis: [0, 1, 0]}), ['mating face: the model has no node mating-face; draw the part whose outer side is the mating face as mating-face']);
  const job = await modelJob(roots, SEGMENTED_MODELS);
  await releaseStandards(roots, ['edge-slot@1']);
  assert.deepEqual((await resolveIn(roots, job, 'edge-slot')).conformance, []);
});

console.log(passed + ' library source, standard and job model tests passed; all standards, models and sources are synthetic.');

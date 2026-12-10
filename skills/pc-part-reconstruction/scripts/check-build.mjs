// part_build on the synthetic ATX board: the default housings, the position and shape labels, every check that can
// fail it, frozen standards and the report. Every job, library and photo is SYNTHETIC, in the OS temp folder.
import assert from 'node:assert/strict';
import {readFile, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {readGeometry, bounds} from './glb.mjs';
import {LAYOUT, componentFile} from './paths.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
import {createLibrary, createJob, markBlind, place, builtJob, copyJob, call, readJson, editJson, reviewAll, px, HOLES, AUTHOR, REVIEWER, REGISTRATION_POINTS} from './test-fixture.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const near = (a, b, tolerance = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tolerance, 'expected ' + b + ' but got ' + a));
const world = await createLibrary(), {roots} = world;
const {job: base, build: first} = await builtJob(world, 'build-board');
const report = async job => readJson(path.join(job, LAYOUT.report));
const row = (r, id) => r.interfaces.find(i => i.id === id);
const checkOf = (r, id) => r.checks.find(c => c.id === id);
// A copy of the built job with a change, built again.
async function rebuilt(slug, change) {
  const job = await copyJob(base, slug);
  await change(job);
  return {job, build: await call(roots, 'part_build', {job}), report: await report(job)};
}

await test('Each interface gets a position and a shape label, and missing evidence lowers them and is listed, never blocking', async () => {
  assert.equal(first.passed, true);
  const r = await report(base);
  const labels = Object.fromEntries(r.interfaces.map(i => [i.id, [i.position, i.shape, i.housing ?? null]]));
  assert.deepEqual(labels, {
    MH_A: ['drawn', 'estimated', 'block'], MH_C: ['drawn', 'estimated', 'block'], FAN1: ['drawn', 'drawn', 'model'],
    JHDR1: ['measured', 'drawn', 'standard'], TPM1: ['measured', 'estimated', 'block'], SOC1: ['measured', 'estimated', 'block'], M2_1: ['unknown', 'unknown', null]
  });
  assert.deepEqual(r.confidence, {interfaces: 7, built: 6, position: {drawn: 3, measured: 3, estimated: 0, unknown: 1}, shape: {drawn: 2, measured: 0, estimated: 4, unknown: 1}, score: 0.571});
  assert.deepEqual(r.unknowns, ['SOC1 look height: no source gives the height', 'M2_1: unplaced, under the SYNTHETIC heatsink in every photo', 'body thickness: none given, 1.6 mm assumed']);
  assert.deepEqual(Object.fromEntries(r.checks.map(c => [c.id, c.status])), {sources: 'pass', models: 'pass', standards: 'not_assessable', conformance: 'pass', contacts: 'pass', frames: 'pass', 'kind-rules': 'pass', placement: 'not_assessable', landmarks: 'pass', format: 'pass'});
  assert.deepEqual(checkOf(r, 'placement').reasons, ['FAN1: placed from a cited drawing']);
  assert.equal(r.modelSha256, first.modelSha256);
  assert.deepEqual(row(r, 'TPM1').landmarks.map(l => [l.id, l.boardMm]), [['key', [114.92, 2.75, 148.73]], ['missing_contact:10', [125.08, 3, 151.27]]]);
  // The contract states the labels: measured or drawn as nominal, estimated as estimated.
  const asset = await readJson(path.join(base, LAYOUT.asset)), contract = id => asset.interfaces.find(i => i.id === id).geometry.status;
  assert.deepEqual([contract('FAN1'), contract('JHDR1'), contract('TPM1')], ['nominal', 'nominal', 'estimated']);
  assert.deepEqual([asset.dimensions.width.status, asset.dimensions.thickness.status], ['nominal', 'estimated']);
  // An unchecked registration makes what is measured through it estimated, with the reason.
  const {report: unchecked} = await rebuilt('unchecked-board', job => call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS, checkPoints: []}));
  assert.deepEqual([row(unchecked, 'JHDR1').position, row(unchecked, 'JHDR1').note], ['estimated', 'placed on front, registered unchecked']);
  assert.equal(unchecked.confidence.position.estimated, 3);
});

await test('Default housings: the standard\'s housing() in the job colour, the envelope block with landmark markers, and the look block of an outline-only standard', async () => {
  const geometry = readGeometry(await readFile(path.join(base, LAYOUT.glb)));
  const colour = name => geometry.triangles(geometry.byName.get(name))[0].color;
  near(colour('JHDR1/mating-face'), hexMaterial('x', '#1a1a1e').color.toArray());
  near(colour('TPM1/housing'), hexMaterial('x', '#1e1e22').color.toArray());
  assert.ok(geometry.byName.has('TPM1/key'), 'the gap header block has its key marker');
  const box = name => bounds(geometry.subtree(geometry.byName.get(name)).flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)));
  const socket = box('instance:SOC1');
  near([socket.max[0] - socket.min[0], socket.max[1] - socket.min[1], socket.max[2] - socket.min[2]], [20, 5, 15], 1e-6);
  const pad = box('instance:MH_A');
  near([pad.max[0] - pad.min[0], pad.max[1] - pad.min[1]], [6, 0.1], 1e-6);
  // An outline-only standard with no envelope and no look has nothing to size it: listed, not built.
  const {report: bare} = await rebuilt('bare-socket', job => editJson(path.join(job, componentFile('outline-socket', 'component')), c => {
    delete c.look;
  }));
  assert.deepEqual([row(bare, 'SOC1').shape, row(bare, 'SOC1').notBuilt], ['unknown', 'outline-socket@1 is outline-only with no envelope: give look width, depth and height, or a model.mjs']);
  assert.equal(bare.confidence.built, 5);
});

await test('The placement and landmark checks fail a part placed off its mark, turned against it, or keyed the other way round, naming what matches', async () => {
  const {build: moved} = await rebuilt('moved-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'JHDR1').placement.positionMm = [63, 0, 100];
  }));
  assert.equal(moved.passed, false);
  assert.match(moved.failing[0], /^placement: JHDR1 is 3 mm from placement mark m-\d+ at \[60, 100\]/);
  const {build: turned} = await rebuilt('turned-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'JHDR1').placement.rotationDeg = 90;
  }));
  assert.match(turned.failing.join('\n'), /placement: JHDR1 rotation 90° does not match mark m-\d+: its long axis \(local x\) is at 0°/);
  // TPM1 turned 180° keeps its footprint, so only the blind key and gap marks show it.
  const {build: keyed, report: r} = await rebuilt('keyed-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'TPM1').placement.rotationDeg = 180;
  }));
  assert.equal(keyed.checks.placement, 'not_assessable');
  assert.equal(keyed.checks.landmarks, 'fail');
  assert.deepEqual(checkOf(r, 'landmarks').issues.map(i => i.replace(/ lands [\d.]+ px/, ' lands N px')), [
    'TPM1 key lands N px from synthetic-reviewer\'s key on front (limit 3.0 px); a 180° turn matches',
    'TPM1 missing_contact:10 lands N px from synthetic-reviewer\'s gap on front (limit 3.0 px); a 180° turn matches'
  ]);
  // The author's own blind marks never count: with the reviewer's removed, the landmarks are not assessable.
  const {build: authored} = await rebuilt('authored-board', job => editJson(path.join(job, LAYOUT.marks), marks => {
    for (const m of marks.marks) if (m.subject.startsWith('TPM1 ')) m.by = AUTHOR;
  }));
  assert.equal(authored.checks.landmarks, 'not_assessable');
});

await test('The ATX kind rule fails a pad off its hole and a board of another size', async () => {
  const {build: off} = await rebuilt('off-hole', job => editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'MH_C').placement.positionMm = [HOLES.C[0] + 1, 0, HOLES.C[1]];
  }));
  assert.match(off.failing.join('\n'), /kind-rules: kind rule atx: MH_C is 1\.0000 mm from ATX hole C \(tolerance 0\.01 mm\)/);
  const {build: small} = await rebuilt('small-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.outlineMm.width = 240;
  }));
  assert.match(small.failing.join('\n'), /kind rule atx: ATX board width \(x\) is 240\.0000 mm, expected 243\.84 mm/);
});

await test('A look dimension must agree with the mark it cites, and the models check names a model that cannot resolve', async () => {
  const {build: wide} = await rebuilt('wide-socket', job => editJson(path.join(job, componentFile('outline-socket', 'component')), c => {
    c.look.width.valueMm = 25;
  }));
  assert.match(wide.failing.join('\n'), /conformance: outline-socket: look width is 25 mm, but mark m-\d+ measures 20 ± 0\.7681 mm/);
  const {build: missing, report: r} = await rebuilt('missing-model', job => editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'FAN1').component = 'no-such-model';
  }));
  assert.equal(missing.checks.models, 'fail');
  assert.match(row(r, 'FAN1').notBuilt, /job model no-such-model needs spec\/components\/no-such-model\/component\.json/);
  const job = await copyJob(base, 'unplaced-board');
  await editJson(path.join(job, LAYOUT.part), part => {
    for (const i of part.instances) delete i.placement;
  });
  await assert.rejects(call(roots, 'part_build', {job}), /Nothing to build/);
});

await test('The build is repeatable: the same inputs give the same model.glb, and missing crops are recreated from evidence/crops.json', async () => {
  const job = await copyJob(base, 'repeat-board');
  await rm(path.join(job, 'work'), {recursive: true, force: true});
  const again = await call(roots, 'part_build', {job});
  assert.deepEqual([again.modelSha256, again.crops], [first.modelSha256, '1 recreated']);
  const crop = (await readJson(path.join(job, LAYOUT.cropIndex))).crops[0];
  assert.equal((await import('./files.mjs')).hash(await readFile(path.join(job, crop.file))), crop.sha256);
});

await test('A frozen standard pins its files and shapes/: freezing needs a passing verdict, and a job using it fails once a file changes', async () => {
  const fresh = await createLibrary();
  const job = await createJob(fresh, 'frozen-board'), crop = await markBlind(fresh.roots, job);
  await place(fresh.roots, job, crop);
  await call(fresh.roots, 'part_build', {job});
  const freeze = ref => call(fresh.roots, 'standard_freeze', {standard: ref});
  await assert.rejects(freeze('pin-header@1'), /needs a passing reviewer verdict on its current files/);
  await reviewAll(fresh.roots, job);
  for (const ref of ['mount-pad@1', 'fan-4pin@1', 'pin-header@1', 'gap-header@1', 'outline-socket@1']) assert.equal((await freeze(ref)).frozen, true);
  await assert.rejects(freeze('pin-header@1'), /already frozen/);
  const frozen = await call(fresh.roots, 'part_build', {job});
  assert.equal(frozen.checks.standards, 'pass');
  assert.equal((await call(fresh.roots, 'part_status', {job})).phase, 'done', 'freezing changes no byte of model.glb, so every verdict stays current');
  const core = path.join(fresh.libraryRoot, 'standards', 'pin-header', '1', 'core.mjs');
  await writeFile(core, (await readFile(core, 'utf8')) + '// SYNTHETIC edit\n');
  const changed = await call(fresh.roots, 'part_build', {job});
  assert.deepEqual([changed.passed, changed.failing], [false, ['standards: pin-header@1: core.mjs changed since standard_freeze; make a new version']]);
  assert.equal((await call(fresh.roots, 'standard_check', {standard: 'pin-header@1'})).frozen, 'changed');
});

await test('Done needs a passing build, every verdict passing on the current model, and the blind marks', async () => {
  const job = await copyJob(base, 'done-board');
  await call(roots, 'part_build', {job});
  await reviewAll(roots, job, REVIEWER);
  assert.equal((await call(roots, 'part_status', {job})).phase, 'done');
  // A later blind mark by another reviewer that misses the key fails the landmark check on the next build.
  const crop = (await readJson(path.join(job, LAYOUT.cropIndex))).crops[0].file;
  await call(roots, 'photo_mark', {job, sourceId: 'front', crop, purpose: 'blind', subject: 'TPM1 key', imagePx: px([140, 160]), by: 'second-reviewer'});
  const failed = await call(roots, 'part_build', {job});
  assert.equal(failed.checks.landmarks, 'fail');
  const status = await call(roots, 'part_status', {job});
  assert.deepEqual([status.phase, status.failing[0].startsWith('landmarks: TPM1 key lands')], ['build', true]);
});

console.log(passed + ' build tests passed; every job, library and photo is SYNTHETIC.');

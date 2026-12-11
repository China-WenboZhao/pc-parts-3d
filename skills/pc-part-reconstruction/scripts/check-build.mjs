// part_build on the synthetic ATX board: placement from at, the default housings, the position and shape labels,
// every check that can fail, the library digest and the known issues. Every job, library and photo is SYNTHETIC, in
// the OS temp folder.
import assert from 'node:assert/strict';
import {readFile, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {readGeometry, bounds} from './glb.mjs';
import {LAYOUT, componentFile} from './paths.mjs';
import {hash} from './files.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
import {createLibrary, createJob, register, builtJob, copyJob, call, readJson, editJson, review, writeStandard, px, rearPx, HOLES, PLACED, STANDARDS, REGISTRATION_POINTS} from './test-fixture.mjs';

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
const editInstance = (id, change) => job => editJson(path.join(job, LAYOUT.part), part => {
  change(part.instances.find(i => i.id === id), part);
});

await test('Each interface gets a position and a shape label from its at and its connector; missing evidence lowers them and is listed, never blocking', async () => {
  assert.equal(first.passed, true);
  const r = await report(base);
  const labels = Object.fromEntries(r.interfaces.map(i => [i.id, [i.position, i.shape, i.housing ?? null]]));
  assert.deepEqual(labels, {
    MH_A: ['drawn', 'estimated', 'block'], MH_C: ['drawn', 'estimated', 'block'], FAN1: ['drawn', 'drawn', 'model'], JHDR1: ['measured', 'drawn', 'standard'],
    TPM1: ['measured', 'estimated', 'block'], SOC1: ['measured', 'estimated', 'block'], REAR1: ['measured', 'estimated', 'block'], M2_1: ['unknown', 'unknown', null]
  });
  assert.deepEqual(r.confidence, {interfaces: 8, built: 7, position: {drawn: 3, measured: 4, estimated: 0, unknown: 1}, shape: {drawn: 2, measured: 0, estimated: 5, unknown: 1}, score: 0.563});
  assert.deepEqual(r.unknowns, ['body thickness: none given, 1.6 mm assumed', 'SOC1 look height: no source gives the height', 'M2_1: unplaced, under the SYNTHETIC heatsink in every photo']);
  assert.deepEqual(Object.fromEntries(r.checks.map(c => [c.id, c.status])), {sources: 'pass', connectors: 'pass', conformance: 'pass', contacts: 'pass', frames: 'pass', manual: 'pass', mating: 'pass', outline: 'pass', registration: 'pass', 'kind-rules': 'pass', format: 'pass'});
  assert.deepEqual([r.modelSha256, r.knownIssues, r.jobConnectors], [first.modelSha256, [], []]);
  // Placed on the registered photo: the pixel through the homography, resting on the board.
  const placed = Object.fromEntries((await readJson(path.join(base, LAYOUT.asset))).interfaces.map(i => [i.id, i.frame.positionMm]));
  near(placed.JHDR1, [60, 0, 100]);
  near(placed.REAR1, [5, 3, 50], 1e-4);
  // The contract states the labels: measured or drawn as nominal, estimated as estimated.
  const asset = await readJson(path.join(base, LAYOUT.asset)), contract = id => asset.interfaces.find(i => i.id === id).geometry.status;
  assert.deepEqual([contract('FAN1'), contract('JHDR1'), contract('TPM1')], ['nominal', 'nominal', 'estimated']);
  // A registration of four points cannot be checked: what is placed on it is estimated, with the reason.
  const {report: unchecked} = await rebuilt('unchecked-board', job => call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.slice(0, 4)}));
  assert.deepEqual([row(unchecked, 'JHDR1').position, row(unchecked, 'JHDR1').note], ['estimated', 'placed on front, registered unchecked']);
  assert.deepEqual([unchecked.confidence.position.estimated, checkOf(unchecked, 'registration').status], [3, 'not_assessable']);
  // A position from a photo source by mm is estimated; from the manual it is drawn.
  const {report: byPhoto} = await rebuilt('photo-mm-board', editInstance('FAN1', i => {
    i.at = {mm: [100, 220], source: 'front', locator: 'SYNTHETIC front photo, read off'};
  }));
  assert.deepEqual([row(byPhoto, 'FAN1').position, row(byPhoto, 'FAN1').note], ['estimated', 'front is not a drawing, so the position is estimated']);
});

await test('Default housings: the connector\'s housing() in the job colour, the envelope block, and the look block of an outline-only connector', async () => {
  const geometry = readGeometry(await readFile(path.join(base, LAYOUT.glb)));
  const colour = name => geometry.triangles(geometry.byName.get(name))[0].color;
  near(colour('JHDR1/mating-face'), hexMaterial('x', '#1a1a1e').color.toArray());
  near(colour('TPM1/housing'), hexMaterial('x', '#1e1e22').color.toArray());
  const box = name => bounds(geometry.subtree(geometry.byName.get(name)).flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)));
  const socket = box('instance:SOC1');
  near([socket.max[0] - socket.min[0], socket.max[1] - socket.min[1], socket.max[2] - socket.min[2]], [20, 5, 15], 1e-6);
  const pad = box('instance:MH_A');
  near([pad.max[0] - pad.min[0], pad.max[1] - pad.min[1]], [6, 0.1], 1e-6);
  // The rear port turned to face out of the rear edge, flush with it: its 10 mm depth along x from 0.
  const port = box('instance:REAR1');
  near([port.min[0], port.max[0], port.min[1], port.max[1]], [0, 10, 0, 6], 1e-4);
  // An outline-only connector with no envelope and no look has nothing to size it: listed, not built.
  const {report: bare} = await rebuilt('bare-socket', job => editJson(path.join(job, componentFile('outline-socket', 'component')), c => {
    delete c.look;
  }));
  assert.deepEqual([row(bare, 'SOC1').shape, row(bare, 'SOC1').notBuilt], ['unknown', 'outline-socket@1 is outline-only with no envelope: give look width, depth and height, or a model.mjs']);
  assert.equal(bare.confidence.built, 6);
});

await test('The manual cross-check fails a pin count that is not the connector\'s and a pin 1 on the wrong side; a field left out checks nothing', async () => {
  const {build: count, report: r} = await rebuilt('count-board', editInstance('JHDR1', i => {
    i.manual.pins = 8;
  }));
  assert.deepEqual([count.passed, count.checks.manual], [false, 'fail']);
  assert.deepEqual(checkOf(r, 'manual').issues, ['JHDR1: the manual gives 8 pins (SYNTHETIC manual p.3, JHDR1 pinout), but pin-header@1 has 10 contacts; the connector is the wrong type or size']);
  // The outline-only socket's count is the sourced contact count.
  const {build: socket} = await rebuilt('socket-count-board', editInstance('SOC1', i => {
    i.manual.pins = 20;
  }));
  assert.match(socket.failing.join('\n'), /manual: SOC1: the manual gives 20 pins .* but outline-socket@1 has 24 contacts/);
  // JHDR1 turned 180°: the same footprint, but pin 1 now on the +x side.
  const {build: turned, report: t} = await rebuilt('turned-board', editInstance('JHDR1', i => {
    i.rotationDeg = 180;
  }));
  assert.deepEqual([turned.checks.manual, turned.checks.contacts, turned.checks.outline], ['fail', 'pass', 'pass']);
  assert.match(checkOf(t, 'manual').issues[0], /^JHDR1: the manual puts pin 1 on the -x side \(SYNTHETIC manual p\.3, JHDR1 pinout\), but the built pin 1 lies 5\.08 mm along x from the housing centre; turn it by 180° or 90°/);
  const {build: side} = await rebuilt('pin1-z-board', editInstance('FAN1', i => {
    i.manual.pin1Side = '+z';
  }));
  assert.match(side.failing.join('\n'), /manual: FAN1: the manual puts pin 1 on the \+z side/);
  const {build: bad} = await rebuilt('pin1-y-board', editInstance('FAN1', i => {
    i.manual.pin1Side = '+y';
  }));
  assert.match(bad.failing.join('\n'), /manual: FAN1: manual needs a locator, pins a whole number and pin1Side one of \+x, -x, \+z, -z/);
  const {build: loose} = await rebuilt('loose-board', editInstance('JHDR1', i => {
    i.manual = {locator: 'SYNTHETIC manual p.3, no pin count'};
  }));
  assert.equal(loose.checks.manual, 'pass');
});

await test('The outline check fails a part off the board and two parts that overlap, unless one declares the other in overlaps', async () => {
  const {build: overlap, report: r} = await rebuilt('overlap-board', editInstance('TPM1', i => {
    i.at.px = px([PLACED.JHDR1.at[0] + 4, PLACED.JHDR1.at[1]]);
  }));
  assert.deepEqual([overlap.passed, overlap.checks.outline], [false, 'fail']);
  assert.deepEqual(checkOf(r, 'outline').issues, ['JHDR1 and TPM1 overlap by 5.08 mm; move one, or declare overlaps if one sits over the other (an M.2 under its heatsink)']);
  const {build: declared} = await rebuilt('declared-board', editInstance('TPM1', i => {
    i.at.px = px([PLACED.JHDR1.at[0] + 4, PLACED.JHDR1.at[1]]);
    i.overlaps = ['JHDR1'];
  }));
  assert.equal(declared.checks.outline, 'pass');
  const {build: off} = await rebuilt('off-board', editInstance('FAN1', i => {
    i.at.mm = [1, 220];
  }));
  assert.match(off.failing.join('\n'), /outline: FAN1 reaches outside the board outline 243\.84 x 304\.8 mm/);
  // A wrong at is listed and the instance not built; the rest still builds.
  const {build: wrong, report: w} = await rebuilt('wrong-at-board', editInstance('TPM1', i => {
    i.at = {view: 'side', px: [1, 1]};
  }));
  assert.deepEqual([wrong.built, row(w, 'TPM1').notBuilt], [6, 'at: view side is not a registered photo or layout drawing; photo_register it first']);
});

await test('The mating check fails a rear I/O port that does not face out of the rear edge', async () => {
  const {build: turned, report: r} = await rebuilt('rear-turned-board', editInstance('REAR1', i => {
    i.rotationDeg = 0;
  }));
  assert.deepEqual([turned.passed, turned.checks.mating], [false, 'fail']);
  assert.deepEqual(checkOf(r, 'mating').issues, ['REAR1: it is placed on the rear I/O photo, so it faces out of the rear edge (-x), but it faces [0, 0, 1]']);
  // A header placed on the rear photo is not a rear I/O connector.
  const {build: header} = await rebuilt('rear-header-board', editInstance('JHDR1', i => {
    i.at = {view: 'rear_io', px: rearPx([120, -3])};
  }));
  assert.match(header.failing.join('\n'), /mating: JHDR1: it is placed on the rear I\/O photo, so it faces out of the rear edge \(-x\), but it faces \[0, 1, 0\]; its connector is inserted from the top, not a rear I\/O connector/);
});

await test('The ATX kind rule fails a pad off its hole and a board of another size; the rule places the holes as drawn', async () => {
  const {build: off} = await rebuilt('off-hole', editInstance('MH_C', i => {
    i.at.mm = [HOLES.C[0] + 1, HOLES.C[1]];
  }));
  assert.match(off.failing.join('\n'), /kind-rules: kind rule atx: MH_C is 1\.0000 mm from ATX hole C \(tolerance 0\.01 mm\)/);
  const {build: small} = await rebuilt('small-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.outlineMm.width = 240;
  }));
  assert.match(small.failing.join('\n'), /kind rule atx: ATX board width \(x\) is 240\.0000 mm, expected 243\.84 mm/);
});

await test('The connectors check names a model that cannot resolve; with nothing placed there is nothing to build', async () => {
  const {build: missing, report: r} = await rebuilt('missing-model', editInstance('FAN1', i => {
    i.component = 'no-such-model';
  }));
  assert.equal(missing.checks.connectors, 'fail');
  assert.match(row(r, 'FAN1').notBuilt, /job model no-such-model needs spec\/components\/no-such-model\/component\.json/);
  const job = await copyJob(base, 'unplaced-board');
  await editJson(path.join(job, LAYOUT.part), part => {
    for (const i of part.instances) delete i.at;
  });
  await assert.rejects(call(roots, 'part_build', {job}), /Nothing to build/);
});

await test('The report records the library digest, a hash of each library file the build used; a changed file changes it', async () => {
  const r = await report(base);
  assert.deepEqual(Object.keys(r.library.files).filter(f => f.startsWith('sources/')), ['sources/atx-specification-2-2.txt', 'sources/synthetic-drawing.txt']);
  assert.equal(Object.keys(r.library.files).filter(f => f.startsWith('standards/')).length, 12);
  assert.match(r.library.digest, /^[0-9a-f]{64}$/);
  const fresh = await createLibrary(), job = await createJob(fresh, 'digest-board');
  await register(fresh.roots, job);
  await call(fresh.roots, 'part_build', {job});
  assert.equal((await report(job)).library.digest, r.library.digest, 'the same library files give the same digest');
  const core = path.join(fresh.libraryRoot, 'standards', 'pin-header', '1', 'core.mjs');
  await writeFile(core, (await readFile(core, 'utf8')) + '// SYNTHETIC edit\n');
  await call(fresh.roots, 'part_build', {job});
  const changed = await report(job);
  assert.notEqual(changed.library.digest, r.library.digest);
  assert.equal(changed.library.files['standards/pin-header/1/core.mjs'], hash(await readFile(core)));
  // A newer library version is a note in part_status, never a block.
  await writeStandard(fresh.libraryRoot, 'pin-header@2', {...STANDARDS['pin-header@1'], standard: {...STANDARDS['pin-header@1'].standard, version: '2'}});
  const status = await call(fresh.roots, 'part_status', {job});
  assert.deepEqual([status.phase, status.notes], ['review', ['a newer version pin-header@2 exists']]);
});

await test('Failing checks and the reviewer\'s issues are known issues in report.json; a failing check never blocks done', async () => {
  const {job, build} = await rebuilt('known-board', editInstance('JHDR1', i => {
    i.manual.pins = 8;
  }));
  assert.equal(build.passed, false);
  assert.deepEqual((await report(job)).knownIssues, [{check: 'manual', issue: 'JHDR1: the manual gives 8 pins (SYNTHETIC manual p.3, JHDR1 pinout), but pin-header@1 has 10 contacts; the connector is the wrong type or size'}]);
  await review(roots, job, {issues: [{instance: 'TPM1', issue: 'SYNTHETIC: the housing reads taller in the photo', severity: 'minor'}]});
  const r = await report(job);
  assert.deepEqual(r.knownIssues.map(i => i.check ?? 'review ' + i.review), ['manual', 'review 1']);
  assert.deepEqual(r.knownIssues[1], {review: 1, instance: 'TPM1', issue: 'SYNTHETIC: the housing reads taller in the photo', severity: 'minor'});
  const status = await call(roots, 'part_status', {job});
  assert.deepEqual([status.phase, status.knownIssues, status.failing.length], ['done', 2, 1]);
  // A rebuild keeps the latest review's issues while the model is the same.
  await call(roots, 'part_build', {job});
  assert.equal((await report(job)).knownIssues.length, 2);
});

await test('The build is repeatable: the same inputs give the same model.glb, and missing crops are recreated from evidence/crops.json', async () => {
  const job = await copyJob(base, 'repeat-board');
  await call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [0, 0, 200, 200]});
  await rm(path.join(job, 'work'), {recursive: true, force: true});
  const again = await call(roots, 'part_build', {job});
  assert.deepEqual([again.modelSha256, again.crops], [first.modelSha256, '1 recreated']);
  const crop = (await readJson(path.join(job, LAYOUT.cropIndex))).crops[0];
  assert.equal(hash(await readFile(path.join(job, crop.file))), crop.sha256);
});

console.log(passed + ' build tests passed; every job, library and photo is SYNTHETIC.');

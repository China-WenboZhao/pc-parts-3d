// The tools as an agent drives them: the CLI contract and batches, the sources, the photo tools, and the whole loop
// from part_init to done on the synthetic ATX board, with the review rules. Every file is SYNTHETIC and lives in the
// OS temp folder; nothing touches the network.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {writeFile, readFile, rm, mkdir, access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {toolDefinitions, executeBatch} from './agent-tools.mjs';
import {LAYOUT, componentFile, jobConnectorDir} from './paths.mjs';
import {repoRoot} from './files.mjs';
import {decodePng} from './photo.mjs';
import {comparedOn} from './review.mjs';
import {createLibrary, createJob, writeConnector, JOB_CONNECTOR, register, review, passes, builtJob, copyJob, call, tempRoot, saveJson, readJson, editJson, drawnPng, px, PHOTO, AUTHOR, REVIEWER, REGISTRATION_POINTS, REAR_POINTS, BOARD} from './test-fixture.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const cli = fileURLToPath(new URL('./agent-tools.mjs', import.meta.url));
const run = (...args) => {
  const result = spawnSync(process.execPath, [cli, ...args], {cwd: repoRoot, encoding: 'utf8'});
  return {status: result.status, out: JSON.parse(result.stdout)};
};
const exists = file => access(file).then(() => true, () => false);
const world = await createLibrary(), {roots} = world;

await test('The CLI lists the tools, prints {ok, tool, result}, runs a JSON array as a batch stopped at its first failure, and exits 0, 1 or 2', async () => {
  const names = ['part_init', 'source_add', 'photo_crop', 'photo_register', 'part_build', 'part_render', 'part_review', 'part_status', 'library_sources', 'library_promote', 'knowledge_query', 'mating_assess'];
  const refs = await call(roots, 'library_sources', {});
  assert.ok(refs.passed && refs.total > 0 && refs.total === refs.verified && !refs.issues.length);
  const listed = run('list');
  assert.equal(listed.status, 0);
  assert.deepEqual(listed.out.tools.map(t => t.name), names);
  assert.deepEqual(toolDefinitions.map(t => t.name), names);
  const scratch = await tempRoot(), job = path.join(scratch, 'jobs', 'motherboard', 'cli-board'), input = path.join(scratch, 'input.json');
  assert.deepEqual(run('call', 'part_status', '--job', job).out.result.phase, 'init');
  await saveJson(input, {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC CLI board', generator: 'motherboard', author: AUTHOR});
  const init = run('call', 'part_init', '--input', input);
  assert.deepEqual([init.status, init.out.ok, init.out.tool, init.out.result.author], [0, true, 'part_init', AUTHOR]);
  // A batch runs in order and stops at the first failure, which it names by index.
  const manual = path.join(scratch, 'manual.pdf');
  await writeFile(manual, 'SYNTHETIC manual\n');
  const source = id => ({job, id, file: manual, kind: 'manufacturer_manual'});
  await saveJson(input, [source('manual'), {...source('b'), license: 'public'}, source('c')]);
  const batch = run('call', 'source_add', '--input', input);
  assert.deepEqual([batch.status, batch.out.ok, batch.out.index, batch.out.completed], [1, false, 1, 1]);
  assert.match(batch.out.error, /license must be restricted, redistributable or unknown/);
  assert.deepEqual((await readJson(path.join(job, LAYOUT.job))).sources.map(s => [s.id, s.license]), [['manual', 'unknown']]);
  const unknown = run('call', 'no_such_tool', '--job', job);
  assert.deepEqual([unknown.status, unknown.out.ok, unknown.out.error], [1, false, 'Unknown tool: no_such_tool']);
  assert.equal(run('call', 'part_status').status, 1);
  // The CLI uses a job-local test connector, so the result is independent of the user's downloaded references.
  await executeBatch('source_add', [{job, id: 'photo', file: await (async () => {
    const file = path.join(scratch, 'photo.png');
    await writeFile(file, drawnPng(64, 64));
    return file;
  })(), kind: 'manufacturer_photo', license: 'restricted', view: 'front'}]);
  await writeConnector(path.join(job, jobConnectorDir('debug-led', '1')), JOB_CONNECTOR);
  await saveJson(path.join(job, componentFile('led', 'component')), {implements: 'debug-led@1'});
  await saveJson(path.join(job, LAYOUT.part), {schemaVersion: '1.0', identity: {kind: 'motherboard', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC CLI board'}, extends: null, body: {outlineMm: {width: 100, depth: 100}}, inventory: {complete: true, sources: ['manual']}, instances: [{id: 'LED1', component: 'led', at: {mm: [10, 10], source: 'manual', locator: 'SYNTHETIC p.1'}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'SYNTHETIC p.1'}}}]});
  const built = run('call', 'part_build', '--job', job);
  assert.deepEqual([built.status, built.out.result.passed, built.out.result.checks.sources], [0, true, 'pass']);
  await writeFile(path.join(job, 'resources', 'manual.pdf'), 'SYNTHETIC other bytes\n');
  const failed = run('call', 'part_build', '--job', job);
  assert.deepEqual([failed.status, failed.out.ok, failed.out.result.passed, failed.out.result.checks.sources], [2, true, false, 'fail']);
  assert.match(failed.out.result.failing[0], /^sources: Source manual changed/);
});

await test('No tool module loads three.js or shapes/ on import', async () => {
  const modules = ['agent-tools', 'files', 'paths', 'sources', 'photo', 'connectors', 'build', 'review', 'glb', 'render', 'asset-contract'].map(m => new URL('./' + m + '.mjs', import.meta.url).href);
  // The probe records every three, #shapes/ and generator module resolved: none for the tools, then, as the
  // control, three for the GLB exporter.
  const probe = `import * as m from 'node:module';
const seen = [];
if (typeof m.registerHooks === 'function') m.registerHooks({resolve(s, c, next) { if (/^(three(\\/|$)|#shapes\\/)|glb-export|default-housing|generate\\.mjs/.test(s)) seen.push(s); return next(s, c); }});
for (const url of ${JSON.stringify(modules)}) await import(url);
const tools = [...seen];
await import(${JSON.stringify(new URL('../generators/shared/glb-export.mjs', import.meta.url).href)});
console.log(JSON.stringify({hooks: typeof m.registerHooks === 'function', tools, control: seen.slice(tools.length)}));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {cwd: repoRoot, encoding: 'utf8'});
  const {hooks, tools, control} = JSON.parse(result.stdout);
  if (!hooks) return console.log('  (module.registerHooks is not in this Node; the import probe is skipped)');
  assert.deepEqual(tools, []);
  assert.ok(control.includes('three'), JSON.stringify(control));
});

await test('source_add imports a file or fetches HTTPS through redirects, records url, kind, license and sha256, and refuses what it cannot trust', async () => {
  const scratch = await tempRoot(), job = path.join(world.jobsRoot, 'motherboard', 'sources-board');
  await call(roots, 'part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC sources board', generator: 'motherboard', author: AUTHOR});
  await assert.rejects(call(roots, 'part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'again', generator: 'motherboard', author: AUTHOR}), /already exists/);
  await assert.rejects(call(roots, 'part_init', {job: path.join(scratch, 'x'), kind: 'motherboard', manufacturer: 'S', name: 'S', generator: 'nope', author: AUTHOR}), /generator must name/);
  const bytes = Buffer.from('%PDF-1.4 SYNTHETIC manual\n');
  const pages = new Map([['https://example.invalid/m', () => new Response(null, {status: 302, headers: {location: '/manual'}})], ['https://example.invalid/manual', () => new Response(bytes, {headers: {'content-type': 'application/pdf'}})]]);
  const fetch = async url => (pages.get(url.href) ?? (() => new Response('missing', {status: 404})))();
  const fetched = await executeBatch('source_add', [{job, id: 'manual', url: 'https://example.invalid/m', kind: 'manufacturer_manual', license: 'restricted', locator: 'SYNTHETIC manual'}], {roots, fetch});
  assert.equal(fetched.error, undefined);
  const record = fetched.results[0].source;
  assert.deepEqual([record.file, record.url, record.bytes, record.license], ['resources/manual.pdf', 'https://example.invalid/m', bytes.length, 'restricted']);
  assert.ok((await readFile(path.join(job, record.file))).equals(bytes));
  const add = (input, context = {roots, fetch}) => executeBatch('source_add', [{job, kind: 'manufacturer_manual', ...input}], context).then(r => (r.error ? Promise.reject(Error(r.error)) : r.results[0]));
  await assert.rejects(add({id: 'http', url: 'http://example.invalid/manual'}), /not HTTPS/);
  await assert.rejects(add({id: 'gone', url: 'https://example.invalid/gone'}), /HTTP 404/);
  await assert.rejects(add({id: 'manual', url: 'https://example.invalid/manual'}), /already exists/);
  await assert.rejects(add({id: 'hash', url: 'https://example.invalid/manual', sha256: '0'.repeat(64)}), /not the expected/);
  const page = path.join(scratch, 'page.png');
  await writeFile(page, drawnPng(80, 80));
  await assert.rejects(add({id: 'photo', file: path.join(scratch, 'manual.pdf'), kind: 'manufacturer_photo'}), /Cannot read/);
  await writeFile(path.join(scratch, 'not-an-image.png'), 'SYNTHETIC');
  await assert.rejects(add({id: 'photo', file: path.join(scratch, 'not-an-image.png'), kind: 'manufacturer_photo'}), /must be PNG or JPEG/);
  await mkdir(path.join(scratch, '.hidden'));
  await writeFile(path.join(scratch, '.hidden', 'x.pdf'), 'SYNTHETIC');
  await assert.rejects(add({id: 'hidden', file: path.join(scratch, '.hidden', 'x.pdf')}), /hidden folder/);
  // A page rendered from the manual is a layout drawing; it is restricted like its parent.
  await assert.rejects(add({id: 'p2', file: page, license: 'redistributable', derivedFrom: 'manual'}), /restricted too/);
  await assert.rejects(add({id: 'p2', file: page, derivedFrom: 'nope'}), /derivedFrom must name/);
  const derived = await add({id: 'p2', file: page, derivedFrom: 'manual', locator: 'SYNTHETIC manual p.2 as PNG'});
  assert.deepEqual(derived.source.derivedFrom, {id: 'manual', sha256: record.sha256});
  assert.equal(derived.source.license, 'restricted');
  const undocumented = await add({id: 'undocumented', url: 'https://example.invalid/m'});
  assert.deepEqual([undocumented.source.license, undocumented.source.sha256], ['unknown', record.sha256]);
  await assert.rejects(add({id: 'p3', file: page, derivedFrom: 'undocumented', license: 'redistributable'}), /undocumented/);
  assert.equal((await add({id: 'p3', file: page, derivedFrom: 'undocumented'})).source.license, 'unknown');
  // A library source needs a title and a locator, and is cited as lib:<id>.
  await assert.rejects(call(roots, 'source_add', {library: true, id: 'loose', file: page, kind: 'standard', license: 'redistributable'}), /needs a title and a locator/);
  const library = await call(roots, 'source_add', {library: true, id: 'synthetic-page', file: page, kind: 'standard', title: 'SYNTHETIC page', locator: 'SYNTHETIC p.1'});
  assert.deepEqual([library.source.id, library.source.file, library.source.license], ['lib:synthetic-page', 'synthetic-page.png', 'unknown']);
  await assert.rejects(call(roots, 'source_add', {job, library: true, id: 'both', file: page, kind: 'standard', license: 'redistributable'}), /Give job, a job directory, or library: true/);
});

const {LABEL_MARGIN: {left: LABEL_LEFT, top: LABEL_TOP}} = await import('./photo.mjs');
await test('photo_crop writes ruled crops, records them, and refuses boxes off the photo and sources that are not photos', async () => {
  const job = await createJob(world, 'photo-board');
  const crop = await call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [100, 200, 200, 260]});
  assert.deepEqual([crop.file, crop.scale, crop.gridStepPx], ['work/crops/front-100-200-200-260.png', 5, 5]);
  // How a pixel of the crop file maps to the full photo, so a box read on the crop needs no ruler arithmetic.
  assert.deepEqual(crop.fullPx, {x: 'x0 + (u - ' + LABEL_LEFT + ') / 5', y: 'y0 + (v - ' + LABEL_TOP + ') / 5', x0: 100, y0: 200, left: LABEL_LEFT, top: LABEL_TOP, scale: 5});
  assert.ok(await exists(path.join(job, crop.file)));
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [100, 200, 200, 260], scale: 2}), /too small; use at least 5/);
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [0, 0, PHOTO.width + 1, 10]}), /boxPx must be four integers/);
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'manual', boxPx: [0, 0, 10, 10]}), /not a part photograph or a layout drawing/);
  // An editorial or field photo retains its provenance when it is used for the same measurements.
  for (const kind of ['editorial_photo', 'field_photo']) {
    const id = kind.replace('_', '-');
    const receipt = await call(roots, 'source_add', {job, id, kind, license: 'restricted', file: path.join(job, 'resources/front.png')});
    assert.equal(receipt.source?.kind ?? receipt.kind, kind);
    const result = await call(roots, 'photo_register', {job, sourceId: id, target: 'top', points: REGISTRATION_POINTS});
    assert.equal(result.basis, 'checked');
  }
  const index = await readJson(path.join(job, LAYOUT.cropIndex));
  assert.deepEqual(index.crops.map(c => [c.file, c.boxPx]), [[crop.file, [100, 200, 200, 260]]]);
});

await test('photo_register is checked by leave-one-out over five points or by check points, unchecked with four, and a layout drawing registers only top', async () => {
  const job = await createJob(world, 'register-board');
  const checked = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS});
  assert.deepEqual([checked.basis, checked.mmPerPx, checked.check.method, checked.check.status, checked.check.maxPx, checked.check.limitPx, checked.passed], ['checked', 0.5, 'leave-one-out', 'pass', 0, 2, true]);
  const stored = (await readJson(path.join(job, LAYOUT.registrations))).registrations.front;
  assert.deepEqual(stored.check.residuals.map(r => r.name), REGISTRATION_POINTS.map(p => p.name));
  // Four points fix the homography and leave nothing to check: unchecked.
  const four = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.slice(0, 4)});
  assert.deepEqual([four.basis, four.check.status, four.passed], ['unchecked', 'not_assessable', true]);
  assert.match(four.check.reason, /give a fifth point or checkPoints/);
  // With explicit check points, measured against the fit of the points.
  const withChecks = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.slice(0, 4), checkPoints: [REGISTRATION_POINTS[4], {...REGISTRATION_POINTS[4], name: 'datum 6', boardMm: [150, 200], imagePx: [320, 420]}]});
  assert.deepEqual([withChecks.basis, withChecks.check.method, withChecks.check.status], ['checked', 'check points', 'pass']);
  // A point read 6 px off: the held-out residual fails, the registration is recorded unchecked and passed is false.
  const off = REGISTRATION_POINTS.map((p, i) => (i === 4 ? {...p, imagePx: [p.imagePx[0] + 6, p.imagePx[1]]} : p));
  const failed = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: off});
  assert.deepEqual([failed.basis, failed.check.status, failed.passed, failed.saved], ['unchecked', 'fail', false, true]);
  assert.match(failed.note, /^saved unchecked: the held-out residual .* exceeds .*, so what is placed on it is estimated/);
  assert.equal((await readJson(path.join(job, LAYOUT.registrations))).registrations.front.basis, 'unchecked');
  // A photo in strong perspective: the fit is kept and checked; how far it departs from a flat interpolation is
  // reported, never refused.
  const tilted = REGISTRATION_POINTS.map(p => {
    const [x, z] = p.boardMm, w = 1 + 0.002 * z;
    return {...p, imagePx: [(20 + 2 * x) / w, (20 + 2 * z) / w]};
  });
  const perspective = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: tilted});
  assert.deepEqual([perspective.saved, perspective.basis, perspective.check.status], [true, 'checked', 'pass']);
  assert.ok(perspective.interpolationErrorPx > 1, 'expected a perspective of more than 1 px, got ' + perspective.interpolationErrorPx);
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.map(p => ({...p, sourceId: 'unknown'}))}), /cites unknown source unknown/);
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.slice(0, 3)}), /at least four points/);
  const page = path.join(await tempRoot(), 'layout.png');
  await writeFile(page, drawnPng(PHOTO.width, PHOTO.height));
  await call(roots, 'source_add', {job, id: 'layout', file: page, kind: 'manufacturer_manual', license: 'redistributable', derivedFrom: 'manual', locator: 'SYNTHETIC manual p.2'});
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'layout', target: 'rear', points: REGISTRATION_POINTS}), /register it with target top/);
  assert.equal((await call(roots, 'photo_register', {job, sourceId: 'layout', target: 'top', points: REGISTRATION_POINTS})).basis, 'layout_drawing');
});

await test('part_status walks init, sources, spec, build, review and done, and says what to do next', async () => {
  const job = path.join(world.jobsRoot, 'motherboard', 'loop-board');
  const status = () => call(roots, 'part_status', {job});
  assert.equal((await status()).phase, 'init');
  await call(roots, 'part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard', author: AUTHOR});
  const sources = await status();
  assert.deepEqual([sources.phase, sources.missing], ['sources', ['the exact part\'s manual or drawing', 'manufacturer photos showing the whole part']]);
  await rm(job, {recursive: true});
  await createJob(world, 'loop-board');
  await editJson(path.join(job, LAYOUT.part), part => {
    part.inventory.complete = false;
  });
  const spec = await status();
  assert.deepEqual([spec.phase, spec.missing], ['spec', ['spec/part.json inventory.complete is not true', 'JHDR1 is placed on front, which is not registered: photo_register it', 'TPM1 is placed on front, which is not registered: photo_register it', 'SOC1 is placed on front, which is not registered: photo_register it', 'REAR1 is placed on rear_io, which is not registered: photo_register it']]);
  // The kind's registration points: the nine ATX holes on top, the I/O shield's inner panel corners at the rear.
  assert.deepEqual(spec.registrationPoints.map(set => [set.target, set.points.length]), [['top', 9], ['rear', 4]]);
  assert.match(spec.registrationPoints[1].what, /inner corners of the I\/O shield's flat panel/);
  await register(roots, job);
  // With the photos registered, inventory.complete is the only thing left, and next names it.
  const inventory = await status();
  assert.deepEqual([inventory.missing, inventory.next], [['spec/part.json inventory.complete is not true'], 'only inventory.complete: false is left: set it to true in spec/part.json once every part the inventory sources list is an instance or in unplaced, then part_build']);
  await editJson(path.join(job, LAYOUT.part), part => {
    part.inventory.complete = true;
  });
  assert.deepEqual([(await status()).phase, (await status()).missing], ['build', ['no output/report.json']]);
  assert.equal((await call(roots, 'part_build', {job})).passed, true);
  const unrendered = await status();
  assert.deepEqual([unrendered.phase, unrendered.next], ['review', 'part_render, then dispatch the reviewer (agents/reviewer.md) for round 1 of 2']);
  await call(roots, 'part_render', {job});
  assert.match((await status()).next, /^dispatch the reviewer \(agents\/reviewer\.md\) for round 1 of 2/);
  await call(roots, 'part_review', {job, by: REVIEWER, verdict: 'fix', issues: [{instance: 'FAN1', issue: 'SYNTHETIC: one pin is off', severity: 'major'}], passes: await passes(job, 'refine')});
  const fix = await status();
  assert.deepEqual([fix.phase, fix.latest, fix.knownIssues], ['review', {round: 1, verdict: 'fix', issues: 1, onCurrentModel: true}, 1]);
  assert.match(fix.next, /^fix the reviewer's round 1 issues, part_build and part_render, then the reviewer reviews round 2 of 2/);
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'FAN1').at.mm = [101, 220];
  });
  assert.deepEqual([(await status()).phase, (await status()).missing], ['build', ['output/report.json is older than the job\'s files']]);
  await call(roots, 'part_build', {job});
  await review(roots, job);
  const done = await status();
  assert.deepEqual(done.reviewIssues, {major: 0, minor: 0});
  assert.deepEqual([done.phase, done.done, done.counts.rounds, done.confidence, done.unknowns, done.knownIssues], ['done', true, 2, 0.563, 3, 0]);
  assert.match(done.next, /^Commit .*loop-board in the local job repository using AGENTS\.md$/);
  // A change in pin-numbering evidence changes only the contract. Keep the GLB renders for its review.
  const shipped = (await readJson(path.join(job, LAYOUT.review))).reviews.at(-1);
  assert.equal(shipped.assetSha256, (await readJson(path.join(job, LAYOUT.manifest))).outputs[LAYOUT.asset]);
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'FAN1').evidence.pin1 = {status: 'unknown', locator: 'Synthetic photo shows pins without a pin 1 mark.'};
  });
  await call(roots, 'part_build', {job});
  const metadata = await status();
  assert.deepEqual([metadata.phase, metadata.latest.onCurrentModel], ['review', true]);
  assert.match(metadata.next, /review the updated asset.json with the existing renders/);
  const updated = await call(roots, 'part_review', {job, by: REVIEWER, verdict: 'ship', passes: await passes(job)});
  assert.notEqual(updated.assetSha256, shipped.assetSha256);
  assert.equal((await status()).phase, 'done');
  // A historical review retains its original GLB-only semantics.
  await editJson(path.join(job, LAYOUT.review), r => { delete r.reviews.at(-1).assetSha256; });
  assert.equal((await status()).phase, 'done');
  // A modified output must be rebuilt before a reviewer can sign it.
  await writeFile(path.join(job, LAYOUT.asset), '{}');
  assert.equal((await status()).phase, 'build');
  await assert.rejects(call(roots, 'part_review', {job, by: REVIEWER, verdict: 'ship', passes: []}), /build is missing or older/);
  // Geometry changes also reopen the review.
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'FAN1').at.mm = [102, 220];
  });
  await call(roots, 'part_build', {job});
  const reopened = await status();
  assert.deepEqual([reopened.phase, reopened.latest.onCurrentModel], ['review', false]);
  assert.match(reopened.next, /round 1 of 2/);
  await call(roots, 'part_render', {job});
  const newFix = await call(roots, 'part_review', {job, by: REVIEWER, verdict: 'fix',
    issues: [{severity: 'minor', issue: 'SYNTHETIC: revise the new housing'}], passes: await passes(job)});
  assert.equal(newFix.roundsLeft, 1);
  assert.ok(newFix.round > 1, 'the earlier releases keep their historical round numbers');
});

await test('part_review: never the author, only on a current build and its renders, issues with a severity, and a final ship by round two', async () => {
  const fresh = await createJob(world, 'review-early');
  const verdict = async (job, input) => call(roots, 'part_review', {job, by: REVIEWER, verdict: 'ship', passes: await passes(job).catch(() => []), ...input});
  await assert.rejects(verdict(fresh, {by: AUTHOR}), /is the author of this job/);
  await register(roots, fresh);
  await assert.rejects(verdict(fresh, {}), /The build is missing or older than the job's files/);
  // A look part, so an issue may name one.
  await editJson(path.join(fresh, LAYOUT.part), part => {
    part.looks = [{id: 'CAP', shape: 'cylinder', at: {view: 'front', boxes: [[px([140, 200]), px([148, 208])], [px([150, 200]), px([158, 208])]]}, height: {valueMm: 8, unknown: 'SYNTHETIC: no source gives the height'}, locator: 'SYNTHETIC front photo, two capacitors'}];
  });
  await call(roots, 'part_build', {job: fresh});
  await assert.rejects(verdict(fresh, {}), /The renders are missing or show another model\.glb or accessory set; the author runs part_render first/);
  await call(roots, 'part_render', {job: fresh});
  // A decision on each comparison sheet, as img2threejs records one per pass.
  const sheets = await passes(fresh);
  await assert.rejects(verdict(fresh, {passes: sheets.slice(1)}), /Record a decision on each comparison sheet in passes: work\/renders\/compare\/front-structural-pass\.png has none/);
  await assert.rejects(verdict(fresh, {passes: [{...sheets[0], decision: 'maybe'}, ...sheets.slice(1)]}), /needs sheet .*decision continue \| refine and notes/);
  await assert.rejects(verdict(fresh, {verdict: 'fix'}), /A fix lists the issues to fix/);
  await assert.rejects(verdict(fresh, {verdict: 'maybe'}), /verdict must be ship or fix/);
  await assert.rejects(verdict(fresh, {verdict: 'fix', issues: [{issue: 'x', severity: 'huge'}]}), /needs issue, severity major\|minor/);
  await assert.rejects(verdict(fresh, {verdict: 'fix', issues: [{instance: 'NOPE', issue: 'x', severity: 'minor'}]}), /an instance or look id of part\.json/);
  const issue = {instance: 'TPM1', issue: 'SYNTHETIC: the housing reads taller in the photo', severity: 'minor'};
  const outputs = (await readJson(path.join(fresh, LAYOUT.manifest))).outputs;
  assert.deepEqual(await verdict(fresh, {verdict: 'fix', issues: [issue]}), {round: 1, verdict: 'fix', issues: 1,
    bound: 'model.glb ' + outputs[LAYOUT.glb].slice(0, 12), assetSha256: outputs[LAYOUT.asset], roundsLeft: 1, done: false});
  await assert.rejects(verdict(fresh, {verdict: 'fix', issues: [issue]}), /Round 2 of 2 is final\. Record ship/);
  const final = await call(roots, 'part_status', {job: fresh});
  assert.match(final.next, /round 2 of 2\. This is the final round/);
  // An issue may name a look, by its id or a batch's numbered part.
  const shipped = await verdict(fresh, {issues: [issue, {instance: 'CAP.2', issue: 'SYNTHETIC: the can reads 1 mm wider', severity: 'minor'}, {instance: 'CAP', issue: 'SYNTHETIC: the cans read 1 mm taller', severity: 'minor'}]});
  assert.deepEqual([shipped.round, shipped.done], [2, true]);
  await assert.rejects(verdict(fresh, {}), /This export already has a ship review/);
  const status = await call(roots, 'part_status', {job: fresh});
  assert.deepEqual([status.phase, status.knownIssues], ['done', 3]);
  const reviews = (await readJson(path.join(fresh, LAYOUT.review))).reviews;
  assert.deepEqual(reviews.map(r => [r.round, r.by, r.verdict, r.passes.length]), [[1, REVIEWER, 'fix', 4], [2, REVIEWER, 'ship', 4]]);
});

await test('part_review keeps the previous limit for a release already in review', async () => {
  const {job} = await builtJob(world, 'legacy-review-limit');
  await call(roots, 'part_render', {job});
  const issues = [{severity: 'major', issue: 'SYNTHETIC: the mating face is obscured'}];
  const input = {job, by: REVIEWER, verdict: 'fix', issues, passes: await passes(job, 'refine')};
  await call(roots, 'part_review', input);
  await editJson(path.join(job, LAYOUT.review), r => { delete r.reviews[0].roundLimit; });
  const second = await call(roots, 'part_review', input);
  assert.deepEqual([second.round, second.roundsLeft], [2, 1]);
  assert.match((await call(roots, 'part_status', {job})).next, /round 3 of 3\. This is the final round/);
  await assert.rejects(call(roots, 'part_review', input), /Round 3 of 3 is final/);
  const shipped = await call(roots, 'part_review', {...input, verdict: 'ship'});
  assert.deepEqual([shipped.round, shipped.roundsLeft, shipped.done], [3, 0, true]);
});

await test('part_render writes the whole-part views, a comparison sheet per registered photo and pass, a close-up per component and the contact sheets, indexed with the model', async () => {
  const {job, build} = await builtJob(world, 'render-board');
  const rendered = await call(roots, 'part_render', {job});
  assert.deepEqual([rendered.views, rendered.compare, rendered.closeups, rendered.sheets, rendered.modelSha256], [8, 4, 6, 1, build.modelSha256]);
  for (const file of ['work/renders/sheets/sheet-1.png', 'work/renders/views/front-beauty.png', 'work/renders/views/rear_io-geometry_only.png', 'work/renders/views/rear_stack-geometry_only.png', 'work/renders/closeups/fan-4pin.png']) assert.ok(await exists(path.join(job, file)), file);
  const index = await readJson(path.join(job, LAYOUT.renderIndex));
  assert.deepEqual(index.sheets, [{file: 'work/renders/sheets/sheet-1.png', instances: ['MH_A', 'MH_C', 'FAN1', 'JHDR1', 'TPM1', 'SOC1', 'REAR1']}]);
  // The comparison sheets, after img2threejs make_comparison_sheet.py: the photo left, the model drawn through the
  // photo's registration right, one sheet per pass; the two panels are the same size, so the same scale and crop.
  assert.deepEqual(index.compare.map(c => [c.file, c.sourceId, c.pass, c.layout]), ['front', 'rear'].flatMap(id => ['structural-pass', 'material-pass'].map(pass => ['work/renders/compare/' + id + '-' + pass + '.png', id, pass, 'left=reference,right=render'])));
  const compared = decodePng(await readFile(path.join(job, index.compare[1].file))), panel = (compared.width - 3 * 24) / 2;
  assert.ok(Number.isInteger(panel) && panel > 100, 'two equal panels');
  // The model's board top on the right takes the photo: the right panel's pixels match the left's on average.
  const meanAt = x0 => {
    let sum = 0, n = 0;
    for (let y = 24 + 28 + 20; y < compared.height - 44; y += 3) for (let x = x0 + 20; x < x0 + panel - 20; x += 3) {
      sum += compared.rgb[(y * compared.width + x) * 3 + 1];
      n++;
    }
    return sum / n;
  };
  assert.ok(Math.abs(meanAt(24) - meanAt(48 + panel)) < 40, 'photo ' + meanAt(24) + ', render ' + meanAt(48 + panel));
  // The overlay marks: TPM1's missing position and FAN1's ramp wall side, drawn over the photo cells with each
  // model's footprint outline and pin 1.
  const report = await readJson(path.join(job, LAYOUT.report)), marks = id => report.interfaces.find(i => i.id === id).marks;
  assert.deepEqual([marks('TPM1').missingMm.length, marks('FAN1').keySide, marks('JHDR1')], [1, '+z', undefined]);
  const sheet = decodePng(await readFile(path.join(job, 'work/renders/sheets/sheet-1.png'))), has = colour => {
    for (let i = 0; i < sheet.rgb.length; i += 3) if (colour.every((v, k) => sheet.rgb[i + k] === v)) return true;
    return false;
  };
  assert.deepEqual([[255, 214, 0], [0, 210, 60], [235, 40, 205]].map(has), [true, true, true]);
  const one = await call(roots, 'part_render', {job, interfaces: ['TPM1']});
  assert.deepEqual([one.views, one.compare, one.closeups, one.sheets], [0, 0, 1, 1]);
  await assert.rejects(call(roots, 'part_render', {job, interfaces: ['M2_1']}), /has no built interface M2_1/);
});

await test('GPU structural comparison keeps the whole source when the model is registered only on the chip clamp', async () => {
  const job = path.join(world.jobsRoot, 'gpu', 'synthetic-cropped-card');
  await call(roots, 'part_init', {job, kind: 'gpu', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC card', generator: 'gpu', author: AUTHOR});
  const file = path.join(await tempRoot(), 'card.png');
  const card = [32, 48, 60], clamp = [110, 110, 110];
  await writeFile(file, drawnPng(400, 200, [{box: [40, 40, 360, 160], color: card}, {box: [155, 85, 205, 115], color: clamp}]));
  await call(roots, 'source_add', {job, id: 'back', file, kind: 'manufacturer_photo', license: 'redistributable', view: 'bottom', locator: 'SYNTHETIC full-card photo'});
  await saveJson(path.join(job, componentFile('pad', 'component')), {implements: 'mount-pad@1'});
  const spec = {schemaVersion: '1.0', identity: {kind: 'gpu', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC card', revision: null},
    extends: null, body: {outlineMm: {width: 100, depth: 60, sources: ['back'], locator: 'SYNTHETIC perimeter'}},
    instances: [{id: 'PAD1', component: 'pad', at: {mm: [50, 30], source: 'back', locator: 'SYNTHETIC middle pad'},
      rotationDeg: 0, evidence: {identity: {sources: ['back'], locator: 'SYNTHETIC pad'}}}], inventory: {complete: true, sources: ['back']}};
  await saveJson(path.join(job, LAYOUT.part), spec);
  const points = [[0, -60], [100, -60], [100, 0], [0, 0]].map(([x, z], i) => ({
    name: 'corner ' + i, imagePx: [155 + 0.5 * x, 115 + 0.5 * z], boardMm: [x, z], sourceId: 'back', locator: 'SYNTHETIC erroneous clamp-only registration'
  }));
  await call(roots, 'photo_register', {job, sourceId: 'back', target: 'bottom', points});
  await call(roots, 'part_build', {job});
  await call(roots, 'part_render', {job});
  const index = await readJson(path.join(job, LAYOUT.renderIndex));
  assert.equal(index.compare.length, 2);
  assert.equal(index.reviewPhoto.status, 'unassessable');
  const sheet = decodePng(await readFile(path.join(job, index.compare.find(c => c.pass === 'structural-pass').file)));
  const x0 = 24, y0 = 52, width = (sheet.width - 3 * x0) / 2;
  const pixel = (x, y) => [...sheet.rgb.subarray(3 * (y * sheet.width + x), 3 * (y * sheet.width + x) + 3)];
  const point = (u, v) => [x0 + Math.floor(u * width / 400), y0 + Math.floor(v * width / 400)];
  assert.deepEqual(pixel(...point(70, 80)), card);
  assert.deepEqual(pixel(...point(180, 100)), clamp);
  const outlineX = new Set();
  for (let y = y0; y < y0 + width / 2; y++) for (let x = x0; x < x0 + width; x++) {
    const i = 3 * (y * sheet.width + x);
    if (sheet.rgb[i] === 0 && sheet.rgb[i + 1] === 192 && sheet.rgb[i + 2] === 215) outlineX.add(x);
  }
  assert.ok(outlineX.size > 60);
  assert.ok(Math.min(...outlineX) >= point(154, 0)[0] && Math.max(...outlineX) <= point(206, 0)[0]);
  // A registered edge/bottom photo textures faces by default. Reserving it for review excludes it on the next build.
  assert.ok((await readJson(path.join(job, LAYOUT.report))).appearance.some(view => view.default && view.source === 'back'));
  spec.appearance = {views: [], reviewPhoto: {source: 'back', planeOffsetMm: 0, locator: 'SYNTHETIC clamp'}};
  await saveJson(path.join(job, LAYOUT.part), spec);
  await call(roots, 'part_render', {job});
  assert.match((await readJson(path.join(job, LAYOUT.renderIndex))).reviewPhoto.reason, /supplies a surface texture/);
  await call(roots, 'part_build', {job});
  assert.equal(((await readJson(path.join(job, LAYOUT.report))).appearance ?? []).length, 0);
});

await test('An edge photo registers on its edge plane and gets its comparison sheets, is never placed from, and compares the parts facing it; part_status notes a whole-part photo no plane registers', async () => {
  const {job} = await builtJob(world, 'edge-board');
  // The +z edge seen from outside: edge-plane (x, -y) mm at [20 + 2x, 60 + 2(-y)] px, the board's edge a strip.
  const edgePx = ([x, ny]) => [20 + 2 * x, 60 + 2 * ny], scratch = await tempRoot();
  await writeFile(path.join(scratch, 'edge.png'), drawnPng(528, 100, [{box: [...edgePx([0, 0]), ...edgePx([BOARD.width, 1.6])].map(Math.round), color: [20, 90, 50]}]));
  await writeFile(path.join(scratch, 'angled.png'), drawnPng(64, 64));
  await call(roots, 'source_add', {job, id: 'edge', file: path.join(scratch, 'edge.png'), kind: 'manufacturer_photo', license: 'redistributable', locator: 'SYNTHETIC gallery image 3', view: 'side'});
  await call(roots, 'source_add', {job, id: 'angled', file: path.join(scratch, 'angled.png'), kind: 'manufacturer_photo', license: 'redistributable', locator: 'SYNTHETIC gallery image 4', view: 'angled'});
  // A whole-part photo no plane registers is noted; an angled one is not.
  const NOTE = 'edge (view side) is registered on no plane, so no sheet compares it: photo_register it with target top, rear, bottom, edge-z, edge+z or edge+x';
  assert.ok((await call(roots, 'part_status', {job})).notes.includes(NOTE));
  assert.ok(!(await call(roots, 'part_status', {job})).notes.some(n => n.startsWith('angled')));
  const points = [[0, 0], [200, 0], [200, -20], [0, -20], [60, -15]].map((boardMm, i) => ({name: 'edge datum ' + (i + 1), imagePx: edgePx(boardMm), boardMm, sourceId: 'manual', locator: 'SYNTHETIC manual p.2, edge datum ' + (i + 1)}));
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'edge', target: 'edge', points}), /target must be top, rear, bottom, edge-z, edge\+z or edge\+x/);
  const registered = await call(roots, 'photo_register', {job, sourceId: 'edge', target: 'edge+z', points});
  assert.deepEqual([registered.target, registered.basis], ['edge+z', 'checked']);
  assert.ok(!((await call(roots, 'part_status', {job})).notes ?? []).includes(NOTE));
  // Its comparison sheets, drawn through the edge's registration; the model is not changed by it.
  const before = (await readJson(path.join(job, LAYOUT.report))).modelSha256, built = await call(roots, 'part_build', {job});
  assert.equal(built.modelSha256, before);
  const rendered = await call(roots, 'part_render', {job});
  assert.equal(rendered.compare, 6);
  assert.deepEqual((await readJson(path.join(job, LAYOUT.renderIndex))).compare.filter(c => c.sourceId === 'edge').map(c => c.pass), ['structural-pass', 'material-pass']);
  // An edge photo gives no position: at px on it is refused.
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'JHDR1').at = {view: 'edge', px: edgePx([60, -2])};
  });
  const refused = await call(roots, 'part_build', {job});
  assert.ok(refused.failing.some(f => /JHDR1.*at px is read on edge \(target edge\+z\), which is compared, never placed from/.test(f)), JSON.stringify(refused.failing));
  // A part is compared on the photo of the side it faces, else the top; a rear-facing one only on a rear photo.
  const regs = {front: {sourceId: 'front', target: 'top', basis: 'checked'}, side: {sourceId: 'side', target: 'edge+z', basis: 'unchecked'}, rear: {sourceId: 'rear', target: 'rear', basis: 'checked'}, under: {sourceId: 'under', target: 'bottom', basis: 'unchecked'}};
  assert.deepEqual([[0, 0, 1], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, -1, 0]].map(n => comparedOn({}, n, regs)?.sourceId), ['side', 'front', 'front', 'rear', 'under']);
  assert.equal(comparedOn({}, [-1, 0, 0], {front: regs.front}), null);
  assert.equal(comparedOn({placedOn: 'front'}, [0, 0, 1], regs).sourceId, 'front');
});

await test('knowledge_query returns the source-backed facts that match; mating_assess compares two jobs\' interfaces', async () => {
  const {job} = await builtJob(world, 'knowledge-board');
  const found = await call(roots, 'knowledge_query', {job, query: 'pwm'});
  assert.deepEqual([found.total, found.facts[0].id], [1, 'fan1-pwm']);
  assert.equal((await call(roots, 'knowledge_query', {job, query: 'nothing like this'})).total, 0);
  const other = await copyJob(job, 'knowledge-other');
  const assessed = await call(roots, 'mating_assess', {job, interfaceId: 'FAN1', otherJob: other, otherInterfaceId: 'JHDR1'});
  // Both contracts validate, so the pair is assessed by domain: a board with no sourced thickness (the default 1.6 mm)
  // has it unknown in asset.json, never an invalid contract.
  assert.deepEqual([assessed.reasons?.includes('Invalid asset contract') ?? false, (assessed.validation ?? []).every(v => v.valid)], [false, true], JSON.stringify(assessed.validation ?? assessed.reasons));
});

console.log(passed + ' tool tests passed; every job, library and photo is SYNTHETIC and lives in the OS temp folder.');

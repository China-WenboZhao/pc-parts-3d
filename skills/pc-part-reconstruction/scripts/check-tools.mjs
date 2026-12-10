// The tools as an agent drives them: the CLI contract and batches, the sources, the photo tools, and the whole loop
// from part_init to done on the synthetic ATX board, with the review rules. Every file is SYNTHETIC and lives in the
// OS temp folder; nothing touches the network.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {writeFile, readFile, rm, mkdir, access} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {toolDefinitions, executeBatch} from './agent-tools.mjs';
import {LAYOUT, componentFile} from './paths.mjs';
import {repoRoot} from './files.mjs';
import {createLibrary, createJob, markBlind, place, reviewAll, builtJob, copyJob, call, tempRoot, saveJson, readJson, editJson, drawnPng, PHOTO, AUTHOR, REVIEWER, REGISTRATION_POINTS} from './test-fixture.mjs';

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
  const names = ['part_init', 'source_add', 'photo_crop', 'photo_mark', 'photo_register', 'standard_check', 'standard_freeze', 'part_build', 'part_render', 'part_review', 'part_status', 'knowledge_query', 'mating_assess'];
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
  const source = id => ({job, id, file: manual, kind: 'manufacturer_manual', license: 'restricted'});
  await saveJson(input, [source('a'), {...source('b'), license: 'public'}, source('c')]);
  const batch = run('call', 'source_add', '--input', input);
  assert.deepEqual([batch.status, batch.out.ok, batch.out.index, batch.out.completed], [1, false, 1, 1]);
  assert.match(batch.out.error, /license must be restricted or redistributable/);
  assert.deepEqual((await readJson(path.join(job, LAYOUT.job))).sources.map(s => s.id), ['a']);
  const unknown = run('call', 'no_such_tool', '--job', job);
  assert.deepEqual([unknown.status, unknown.out.ok, unknown.out.error], [1, false, 'Unknown tool: no_such_tool']);
  assert.equal(run('call', 'part_status').status, 1);
  // Exit 2: the tool ran and its result did not pass. A placed pad of the repository's atx-mounting-hole@1, then
  // the manual's bytes changed, fails part_build's sources check.
  await executeBatch('source_add', [{job, id: 'photo', file: await (async () => {
    const file = path.join(scratch, 'photo.png');
    await writeFile(file, drawnPng(64, 64));
    return file;
  })(), kind: 'manufacturer_photo', license: 'restricted', view: 'front'}]);
  await saveJson(path.join(job, componentFile('hole', 'component')), {implements: 'atx-mounting-hole@1'});
  await saveJson(path.join(job, LAYOUT.part), {schemaVersion: '1.0', identity: {kind: 'motherboard', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC CLI board'}, extends: null, body: {outlineMm: {width: 100, depth: 100}}, inventory: {complete: true, sources: ['a']}, instances: [{id: 'MH1', component: 'hole', placement: {positionMm: [10, 0, 10], rotationDeg: 0, side: 'top'}, evidence: {identity: {sources: ['a'], locator: 'SYNTHETIC p.1'}}}]});
  const built = run('call', 'part_build', '--job', job);
  assert.deepEqual([built.status, built.out.result.passed, built.out.result.checks.sources], [0, true, 'pass']);
  await writeFile(path.join(job, 'resources', 'a.pdf'), 'SYNTHETIC other bytes\n');
  const failed = run('call', 'part_build', '--job', job);
  assert.deepEqual([failed.status, failed.out.ok, failed.out.result.passed, failed.out.result.checks.sources], [2, true, false, 'fail']);
  assert.match(failed.out.result.failing[0], /^sources: Source a changed/);
});

await test('No tool module loads three.js or shapes/ on import', async () => {
  const modules = ['agent-tools', 'files', 'paths', 'sources', 'photo', 'standards', 'build', 'review', 'glb', 'render', 'asset-contract'].map(m => new URL('./' + m + '.mjs', import.meta.url).href);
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
  const add = (input, context = {roots, fetch}) => executeBatch('source_add', [{job, kind: 'manufacturer_manual', license: 'restricted', ...input}], context).then(r => (r.error ? Promise.reject(Error(r.error)) : r.results[0]));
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
  // A library source needs a title and a locator, and is cited as lib:<id>.
  await assert.rejects(call(roots, 'source_add', {library: true, id: 'loose', file: page, kind: 'standard', license: 'redistributable'}), /needs a title and a locator/);
  const library = await call(roots, 'source_add', {library: true, id: 'synthetic-page', file: page, kind: 'standard', license: 'redistributable', title: 'SYNTHETIC page', locator: 'SYNTHETIC p.1'});
  assert.deepEqual([library.source.id, library.source.file], ['lib:synthetic-page', 'synthetic-page.png']);
  await assert.rejects(call(roots, 'source_add', {job, library: true, id: 'both', file: page, kind: 'standard', license: 'redistributable'}), /Give job, a job directory, or library: true/);
});

await test('photo_crop records ruled crops part_build recreates; photo_mark refuses the author\'s blind marks, points off the crop and unrecorded crops', async () => {
  const job = await createJob(world, 'photo-board');
  const crop = await call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [100, 200, 200, 260]});
  assert.deepEqual([crop.file, crop.scale, crop.gridStepPx], ['work/crops/front-100-200-200-260.png', 5, 5]);
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [100, 200, 200, 260], scale: 2}), /too small; use at least 5/);
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [0, 0, PHOTO.width + 1, 10]}), /boxPx must be four integers/);
  await assert.rejects(call(roots, 'photo_crop', {job, sourceId: 'manual', boxPx: [0, 0, 10, 10]}), /not a manufacturer_photo or a layout drawing/);
  const index = await readJson(path.join(job, LAYOUT.cropIndex));
  assert.deepEqual(index.crops.map(c => [c.file, c.boxPx]), [[crop.file, [100, 200, 200, 260]]]);
  const mark = input => call(roots, 'photo_mark', {job, sourceId: 'front', crop: crop.file, purpose: 'blind', subject: 'TPM1 key', by: REVIEWER, ...input});
  await assert.rejects(mark({imagePx: [150, 230], by: AUTHOR}), /Blind marks come from the reviewer/);
  await assert.rejects(mark({imagePx: [250, 230]}), /outside the crop box/);
  await assert.rejects(mark({imagePx: [150, 230], crop: 'work/crops/front-0-0-1-1.png'}), /crop it first/);
  await assert.rejects(mark({}), /Give imagePx, or hidden/);
  await assert.rejects(mark({purpose: 'placement', hidden: 'covered'}), /Only a blind mark may be hidden/);
  await assert.rejects(mark({purpose: 'placement', imagePx: [[150, 230]]}), /gives 4 points/);
  assert.deepEqual(await mark({imagePx: [150, 230]}), {mark: 'm-1', subject: 'TPM1 key'});
  await rm(path.join(job, crop.file));
  await call(roots, 'photo_crop', {job, sourceId: 'front', boxPx: [0, 0, PHOTO.width, PHOTO.height]});
  const marks = await readJson(path.join(job, LAYOUT.marks));
  assert.deepEqual(marks.marks.map(m => [m.id, m.purpose, m.by]), [['m-1', 'blind', REVIEWER]]);
  return job;
});

await test('photo_register is checked when the reviewer\'s blind check points match, refused when they miss, unchecked without them, and a layout drawing registers only top', async () => {
  const job = await createJob(world, 'register-board');
  const unchecked = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS});
  assert.deepEqual([unchecked.basis, unchecked.crossCheck.status], ['unchecked', 'not_assessable']);
  assert.match(unchecked.crossCheck.reason, /fewer than 2 blind mounting-hole marks/);
  await markBlind(roots, job);
  const checked = await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS});
  assert.deepEqual([checked.basis, checked.mmPerPx, checked.crossCheck.status, checked.crossCheck.limitPx], ['checked', 0.5, 'pass', 2]);
  // Board corners read 3 px off along x: the blind holes no longer match.
  const shifted = REGISTRATION_POINTS.map(p => ({...p, imagePx: [p.imagePx[0] + 3, p.imagePx[1]]}));
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: shifted}), /misses the blind check points/);
  assert.equal((await readJson(path.join(job, LAYOUT.registrations))).registrations.front.basis, 'checked');
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.map(p => ({...p, sourceId: 'unknown'}))}), /cites unknown source unknown/);
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS.slice(0, 3)}), /at least four points/);
  const page = path.join(await tempRoot(), 'layout.png');
  await writeFile(page, drawnPng(PHOTO.width, PHOTO.height));
  await call(roots, 'source_add', {job, id: 'layout', file: page, kind: 'manufacturer_manual', license: 'redistributable', derivedFrom: 'manual', locator: 'SYNTHETIC manual p.2'});
  await assert.rejects(call(roots, 'photo_register', {job, sourceId: 'layout', target: 'rear', points: REGISTRATION_POINTS}), /register it with target top/);
  assert.equal((await call(roots, 'photo_register', {job, sourceId: 'layout', target: 'top', points: REGISTRATION_POINTS})).basis, 'layout_drawing');
});

await test('part_status walks init, sources, spec, blind, placement, build, review and done, with the reviewer\'s subjects and verdicts', async () => {
  const job = path.join(world.jobsRoot, 'motherboard', 'loop-board');
  const status = async (role) => call(roots, 'part_status', {job, ...(role ? {role} : {})});
  assert.equal((await status()).phase, 'init');
  await call(roots, 'part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard', author: AUTHOR});
  const sources = await status();
  assert.deepEqual([sources.phase, sources.missing], ['sources', ['the exact part\'s manual or drawing', 'a photo of each whole-part view (front, side, rear_io)']]);
  await rm(job, {recursive: true});
  await createJob(world, 'loop-board');
  await editJson(path.join(job, LAYOUT.part), part => {
    part.inventory.complete = false;
  });
  const spec = await status();
  assert.deepEqual([spec.phase, spec.missing], ['spec', ['spec/part.json inventory.complete is not true']]);
  await editJson(path.join(job, LAYOUT.part), part => {
    part.inventory.complete = true;
  });
  const blind = await status('reviewer');
  assert.deepEqual([blind.phase, blind.counts.blind], ['blind', {done: 0, total: 4}]);
  assert.deepEqual(blind.subjects, ['pending mounting-hole (9 on one front photo)', 'pending TPM1 key (one front photo)', 'pending TPM1 missing_contact:10 (one front photo)', 'pending M2_1 housing (every photo)']);
  assert.match(blind.next, /not synthetic-author/);
  const crop = await markBlind(roots, job);
  const placement = await status();
  assert.deepEqual([placement.phase, placement.counts.blind, placement.missing], ['placement', {done: 4, total: 4}, ['a top registration of the front photo', 'JHDR1 has no placement', 'TPM1 has no placement', 'SOC1 has no placement']]);
  await place(roots, job, crop);
  assert.deepEqual((await status()).missing, ['no output/report.json']);
  const build = await call(roots, 'part_build', {job});
  assert.equal(build.passed, true);
  await call(roots, 'part_render', {job});
  const review = await status('reviewer');
  assert.deepEqual([review.phase, review.counts.verdicts], ['review', {passed: 0, total: 13}]);
  assert.deepEqual(review.verdicts.map(v => v.split(' ').slice(1).join(' ')), ['standard mount-pad@1', 'standard fan-4pin@1', 'standard pin-header@1', 'standard gap-header@1', 'standard outline-socket@1', 'model mount-pad', 'model fan-4pin', 'model pin-header-2x5', 'model gap-header', 'model outline-socket', 'instance FAN1', 'instance TPM1', 'appearance']);
  await reviewAll(roots, job);
  const done = await status();
  assert.deepEqual([done.phase, done.done, done.counts.verdicts, done.confidence.score, done.unknowns], ['done', true, {passed: 13, total: 13}, 0.571, 3]);
  // A change to part.json makes the report stale; a rebuild of other bytes makes the job verdicts stale.
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'FAN1').placement.positionMm = [101, 0, 220];
  });
  assert.deepEqual([(await status()).phase, (await status()).missing], ['build', ['output/report.json is older than the job\'s files']]);
  await call(roots, 'part_build', {job});
  const stale = await status();
  assert.equal(stale.phase, 'review');
  assert.deepEqual(stale.missing, ['stale model mount-pad', 'stale model fan-4pin', 'stale model pin-header-2x5', 'stale model gap-header', 'stale model outline-socket', 'stale instance FAN1', 'stale instance TPM1', 'stale appearance']);
});

await test('part_review refuses the author and verdicts before the blind marks; a functional feature not modelled fails a model verdict; standard verdicts bind the standard\'s files', async () => {
  const fresh = await createJob(world, 'review-early');
  const verdict = (job, input) => call(roots, 'part_review', {job, by: REVIEWER, verdict: 'pass', notes: 'SYNTHETIC notes', ...input});
  await assert.rejects(verdict(fresh, {target: 'appearance', by: AUTHOR}), /is the author of this job/);
  await assert.rejects(verdict(fresh, {target: 'appearance'}), /Mark every subject blind first \(4 pending: mounting-hole; TPM1 key; TPM1 missing_contact:10; M2_1 housing\)/);
  const {job} = await builtJob(world, 'review-board');
  await assert.rejects(verdict(job, {target: 'model fan-4pin'}), /lists the housing features checked/);
  await assert.rejects(verdict(job, {target: 'model fan-4pin', features: [{name: 'ramp', kind: 'ridge', status: 'modelled'}]}), /needs name, kind/);
  const failed = await verdict(job, {target: 'model fan-4pin', features: [{name: 'polarizing ramp', kind: 'ramp', status: 'modelled'}, {name: 'latch window', kind: 'latch', status: 'missing'}, {name: 'logo', kind: 'cosmetic', status: 'seen_not_modelled'}]});
  assert.deepEqual([failed.verdict, failed.why], ['fail', 'functional features not modelled: latch window']);
  await assert.rejects(verdict(job, {target: 'instance M2_1'}), /is not built/);
  await assert.rejects(verdict(job, {target: 'model nope', features: []}), /No instance places job model nope/);
  await assert.rejects(verdict(job, {target: 'everything'}), /target must be/);
  await assert.rejects(verdict(job, {target: 'appearance', verdict: 'maybe'}), /verdict must be pass or fail/);
  const status = await call(roots, 'part_status', {job, role: 'reviewer'});
  assert.ok(status.verdicts.includes('fail model fan-4pin'));
  // A standard's verdict lives in its review.json, bound to its files: an edit leaves it stale.
  assert.equal((await verdict(job, {target: 'standard fan-4pin@1'})).bound, 'the files of fan-4pin@1');
  const dir = path.join(world.libraryRoot, 'standards', 'fan-4pin', '1');
  const latest = (await readJson(path.join(dir, 'review.json'))).verdicts.at(-1);
  assert.deepEqual([latest.by, latest.verdict, latest.job], [REVIEWER, 'pass', 'review-board']);
  const note = await readFile(path.join(dir, 'standard.md'), 'utf8');
  await writeFile(path.join(dir, 'standard.md'), note + '\nSYNTHETIC edit.\n');
  assert.ok((await call(roots, 'part_status', {job, role: 'reviewer'})).verdicts.includes('stale standard fan-4pin@1'));
  await writeFile(path.join(dir, 'standard.md'), note);
  assert.ok((await call(roots, 'part_status', {job, role: 'reviewer'})).verdicts.includes('pass standard fan-4pin@1'));
});

await test('part_render writes close-ups of each built interface, the whole-part views and an overlay per instance on the registered photo', async () => {
  const {job} = await builtJob(world, 'render-board');
  const rendered = await call(roots, 'part_render', {job});
  assert.deepEqual([rendered.closeups, rendered.views, rendered.overlays], [18, 6, 6]);
  for (const file of ['work/renders/closeups/TPM1-mating_face.png', 'work/renders/views/front-beauty.png', 'work/renders/overlays/TPM1-front.png']) assert.ok(await exists(path.join(job, file)), file);
  const one = await call(roots, 'part_render', {job, interfaces: ['TPM1']});
  assert.deepEqual([one.closeups, one.views, one.overlays], [3, 0, 1]);
  await assert.rejects(call(roots, 'part_render', {job, interfaces: ['M2_1']}), /has no built interface M2_1/);
});

await test('knowledge_query returns the source-backed facts that match; mating_assess compares two jobs\' interfaces', async () => {
  const {job} = await builtJob(world, 'knowledge-board');
  const found = await call(roots, 'knowledge_query', {job, query: 'pwm'});
  assert.deepEqual([found.total, found.facts[0].id], [1, 'fan1-pwm']);
  assert.equal((await call(roots, 'knowledge_query', {job, query: 'nothing like this'})).total, 0);
  const other = await copyJob(job, 'knowledge-other');
  const assessed = await call(roots, 'mating_assess', {job, interfaceId: 'FAN1', otherJob: other, otherInterfaceId: 'JHDR1'});
  assert.equal(typeof assessed.status, 'string');
});

console.log(passed + ' tool tests passed; every job, library and photo is SYNTHETIC and lives in the OS temp folder.');

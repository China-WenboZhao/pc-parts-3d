// Generator, build and part_build tests. Every part, standard, job model and source here is synthetic.
import assert from 'node:assert/strict';
import {readFile, writeFile, access, unlink, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateAsset} from './asset-contract.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {readGeometry, bounds, readGlb, readAccessor, contactCentres} from './glb-reader.mjs';
import {FIXTURE_STANDARDS, OUTLINE_STANDARDS, OUTLINE_MODELS, OUTLINE_MEASUREMENTS, SYNTHETIC_TOP} from './test-library-fixture.mjs';
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS, FIXTURE_MODELS, LANDMARK_MODELS, SEGMENTED_MODELS, syntheticAppearance, syntheticImages, releaseStandards, createBuildJob, rewriteGlb, reviewTieredJob, runSyntheticLoop, AGENT_REVIEWER, HUMAN_REVIEWER, registerFixturePhoto, measureFixturePlacements, FIXTURE_OBSERVER, FIXTURE_AUTHOR, writeLibrarySourceBytes, tempRoot} from './test-library-fixture.mjs';
import {validatePart} from '../generators/shared/part.mjs';
import {placementQuaternion} from '../generators/shared/assemble.mjs';
import {generate, generator, SIDE_MATERIALS} from '../generators/motherboard/generate.mjs';
import {ATX, atxHoleCentres, measureAtx, kindRules} from '../generators/motherboard/kind-rules.mjs';
import {FEATURE_MATERIALS} from '../generators/shared/part.mjs';
import {homography, projectPoint, viewUv} from '../generators/shared/appearance.mjs';
import {boardBody} from '../generators/shared/body.mjs';
import {roundedRect, circle} from '#shapes/profile.mjs';
import {embedImages} from '../generators/shared/glb-images.mjs';
import {exportGlb} from '../generators/shared/glb-export.mjs';
import {material, box, mesh, group} from '#shapes/geometry.mjs';
import {syntheticPng, drawnPng} from './test-fidelity-fixture.mjs';
import {resolveRoots} from './roots.mjs';
import {deprecateStandard, jsonDigest} from './standards.mjs';
import {buildGates, generateJob} from './build-job.mjs';
import {placementMatrix} from './measured-checks.mjs';
import {fromTRS, quatFromAxisAngle, quatMultiply} from './transform.mjs';
import {executeTool} from './agent-tools.mjs';
import {hash} from './job-files.mjs';
import {registrationQuad} from './registration.mjs';
import {placementIssues} from './placements.mjs';
import {landmarkGate, judgeLandmark} from './landmarks.mjs';
import {decodePng} from './photo.mjs';
import {imageInfo} from './image-info.mjs';
import {updateWorkflow, readLedger, receiptBindingIssues} from './evidence-ledger.mjs';
import {audit} from './workflow.mjs';
import {loadRubric} from './rubric.mjs';
import {BUILD_OUTPUTS, LAYOUT as L, STANDARD_LAYOUT, componentFile, libraryPaths, resourceFile, closeupFile} from './paths.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const near = (actual, expected, tolerance = 1e-9) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, 'expected ' + expected + ' but got ' + actual));
};
const parsed = files => Object.fromEntries(Object.entries(files).filter(([name]) => name.endsWith('.json')).map(([name, bytes]) => [name, JSON.parse(bytes.toString('utf8'))]));
const roots = await createLibrary();
const components = await fixtureComponents(roots);
const build = (part = syntheticPart()) => generate({part, partSha256: 'f'.repeat(64), layout: L, sources: SYNTHETIC_RECEIPTS, components});
const NOT_RELEASED = ref => ref + ' is not released; only released standards can ship (standard_render, standard_review by a separate reviewer, standard_release)';

await test('A valid synthetic part passes validation', async () => {
  assert.deepEqual(validatePart(syntheticPart(), {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}), []);
});

await test('Malformed part.json files are refused before anything is built', async () => {
  const issues = edit => {
    const part = syntheticPart();
    edit(part);
    return validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
  };
  assert.match(issues(p => (p.identity.kind = 'fan')), /identity\.kind must be motherboard/);
  assert.match(issues(p => (p.extends = 'jobs/motherboard/base')), /extends is not supported yet/);
  assert.match(issues(p => (p.body.outlineMm.width = 0)), /positive width and depth/);
  assert.match(issues(p => (p.body.thicknessMm.sources = ['unknown-photo'])), /cites unknown source receipt unknown-photo/);
  assert.match(issues(p => delete p.inventory), /inventory\.complete must be true or false/);
  assert.match(issues(p => (p.instances[1].id = 'JHDR1')), /duplicate instance id/);
  assert.match(issues(p => (p.instances[1].id = '../x')), /id must match/);
  assert.match(issues(p => (p.instances[1].component = 'synthetic-missing')), /instances\[1\] FAN1: job model synthetic-missing was not resolved/);
  assert.match(issues(p => (p.instances[1].placement.side = 'left')), /side top\|bottom/);
  assert.match(issues(p => (p.instances[1].evidence.position.tier = 'T5')), /evidence\.position\.tier must be one of/);
  assert.match(issues(p => (p.instances[1].pinout = [{pos: 1, function: 'ground', direction: 'reference'}])), /a pinout override is only for pinoutRequired standards without a static pinout/);
  assert.equal(syntheticPart().instances.length, 4);
  await assert.rejects(build({...syntheticPart(), schemaVersion: '2.0'}), /part\.json is invalid: part\.json schemaVersion must be 1\.0/);
});


await test('The motherboard generator writes five files, with identical bytes on every run', async () => {
  const first = await build();
  assert.deepEqual(Object.keys(first), [L.glb, L.asset, L.inventory, L.model, L.manifest]);
  const again = await build();
  for (const name of Object.keys(first)) assert.deepEqual(again[name], first[name], name + ' differs between runs');
  assert.deepEqual(generator, {id: 'motherboard', version: '0.4.0'});
});

await test('The generated contract validates and every interface has its tagged contacts', async () => {
  const files = await build();
  const {[L.asset]: asset} = parsed(files);
  const result = validateAsset(asset);
  assert.equal(result.valid, true, result.errors.join('; '));
  const geometry = readGeometry(files[L.glb]);
  for (const i of asset.interfaces) {
    assert.ok(geometry.byName.has(i.nodeName), i.nodeName);
    const evidence = contactEvidence(geometry.gltf, i);
    assert.deepEqual(evidence.issues, [], i.id);
  }
  assert.deepEqual(asset.interfaces.map(i => i.id + ':' + i.component + ':' + i.contacts.populated.value), ['JHDR1:pin-header-2x5:10', 'FAN1:fan-4pin:4', 'MH1:mount-pad:0', 'MH2:mount-pad:0']);
  const nodeNames = (geometry.gltf.nodes ?? []).map(n => n.name);
  assert.equal(new Set(nodeNames).size, nodeNames.length, 'Generated GLB has duplicate node names: ' + nodeNames.filter((n, i) => nodeNames.indexOf(n) !== i).join(', '));
});

await test('Evidence tiers map to contract states, and standard geometry is never verified', async () => {
  const {[L.asset]: asset} = parsed(await build());
  const byId = Object.fromEntries(asset.interfaces.map(i => [i.id, i]));
  assert.equal(byId.JHDR1.identityStatus, 'verified');
  assert.deepEqual(byId.JHDR1.contacts.gender, {value: 'male_pin', status: 'verified', sourceIds: ['manual', 'lib:synthetic-header-drawing']});
  assert.equal(byId.JHDR1.contacts.pinout.status, 'verified');
  assert.deepEqual(byId.JHDR1.contacts.pinout.sourceIds, ['manual']);
  assert.equal(byId.JHDR1.frame.status, 'nominal');
  assert.equal(byId.JHDR1.geometry.status, 'nominal');
  assert.equal(byId.FAN1.frame.status, 'estimated');
  assert.deepEqual(byId.FAN1.frame.sourceIds, ['front']);
  assert.equal(byId.FAN1.polarization.code, 'synthetic-ramp');
  assert.equal(byId.MH1.contacts.gender.value, 'unknown');
  for (const i of asset.interfaces) {
    assert.notEqual(i.frame.status, 'verified');
    assert.notEqual(i.geometry.status, 'verified');
  }
  const lib = asset.sources.find(s => s.id === 'lib:synthetic-header-drawing');
  assert.equal(lib.scope, 'generic_candidate');
  assert.equal(lib.license, 'redistributable');
  assert.deepEqual(asset.sources.map(s => s.id), ['manual', 'front', 'side', 'lib:synthetic-header-drawing']);
});

await test('Instances sit at their placement, and bottom-side parts face down', async () => {
  const files = await build();
  const {[L.asset]: asset} = parsed(files);
  const byId = Object.fromEntries(asset.interfaces.map(i => [i.id, i]));
  near(byId.MH1.frame.positionMm, [5, 0, 5]);
  near(byId.MH1.insertion.outwardNormal, [0, 1, 0]);
  near(byId.MH2.frame.positionMm, [115, -1.6, 95]);
  near(byId.MH2.insertion.outwardNormal, [0, -1, 0]);
  near(byId.JHDR1.frame.positionMm, [20, 0, 15]);
  near(placementQuaternion({rotationDeg: 90, side: 'top'}).toArray(), [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  const geometry = readGeometry(files[L.glb]);
  const pin2 = geometry.nodes.find(n => n.extras.interfaceId === 'JHDR1' && n.extras.contactPosition === 2);
  assert.equal(pin2.name, 'JHDR1/pin2');
  const body = bounds(geometry.vertices(geometry.byName.get('body')));
  near([...body.min, ...body.max], [0, -0.0016, 0, 0.12, 0, 0.1], 1e-7);
});

await test('The build manifest pins the generator, part, job models, cited sources and every output', async () => {
  const files = await build();
  const {[L.manifest]: manifest, [L.model]: model, [L.inventory]: inventory} = parsed(files);
  assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.4.0'});
  assert.deepEqual(manifest.part, {file: L.part, sha256: 'f'.repeat(64)});
  // One entry per job model the instances place, by name; MH1 and MH2 place one model. The standards are unreleased here.
  assert.deepEqual(manifest.components, ['fan-4pin', 'mount-pad', 'pin-header-2x5'].map(name => {
    const c = components.get(name);
    return {name, implements: c.component.implements, componentSha256: c.componentSha256, modelSha256: c.modelSha256, standardReleaseSha256: null};
  }));
  assert.deepEqual(manifest.components.map(c => c.implements), ['fan-4pin@1', 'mount-pad@1', 'pin-header@1']);
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'side']);
  assert.deepEqual(Object.keys(manifest.outputs), [L.glb, L.asset, L.inventory, L.model]);
  assert.equal(manifest.threeRevision, '180');
  assert.deepEqual(model.layers, {appearance: ['body'], interfaces: ['interfaces']});
  assert.equal(model.units, 'metres');
  assert.equal(inventory.complete, true);
  assert.deepEqual(inventory.interfaces.map(i => i.id), ['JHDR1', 'FAN1', 'MH1', 'MH2']);
});

await test('A pinout override must cover exactly the populated positions', async () => {
  const part = syntheticPart();
  part.instances[0].pinout.pop();
  await assert.rejects(build(part), /JHDR1: pinout must cover exactly the populated positions 1,2,3,4,5,6,7,8,9,10/);
});

const released = resolveRoots(await createLibrary());
await releaseStandards(released);
const stateOf = async job => JSON.parse(await readFile(path.join(job, 'workflow.json'), 'utf8'));
const writeOutputs = async (job, files) => {
  for (const [name, bytes] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(job, name)), {recursive: true});
    await writeFile(path.join(job, name), bytes);
  }
};
const gatesOf = async (job, roots = released) => buildGates(job, await stateOf(job), roots);
const statuses = result => result.gates.map(g => g.id + ':' + g.status);
const issuesOf = (result, id) => result.gates.find(g => g.id === id).issues.join('; ');
// A job built and written the way part_build writes it.
const builtJob = async (roots = released, options) => {
  const job = await createBuildJob(roots, options);
  await writeOutputs(job, (await generateJob(job, await stateOf(job), roots)).files);
  return job;
};
const editGlb = async (job, edit) => {
  const file = path.join(job, L.glb);
  await writeFile(file, rewriteGlb(await readFile(file), edit));
};
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n');

await test('The measured placement agrees with the generator placement for every side and rotation', async () => {
  for (const side of ['top', 'bottom']) for (const rotationDeg of [0, 33, 90, 180, 270]) {
    const placement = {positionMm: [1, 2, 3], rotationDeg, side};
    near(placementMatrix(placement), fromTRS([1, 2, 3], placementQuaternion(placement).toArray()), 1e-12);
  }
});

await test('A built job whose models implement released standards passes its standards, conformance, measured and rebuild gates', async () => {
  const job = await createBuildJob(released);
  const {files} = await generateJob(job, await stateOf(job), released);
  assert.deepEqual(Object.keys(files), BUILD_OUTPUTS);
  await writeOutputs(job, files);
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['standards:pass', 'conformance:pass', 'measured:pass', 'rebuild:pass'], JSON.stringify(result.gates));
  const both = {contacts: 'pass', frames: 'pass'};
  assert.deepEqual(result.measured, {JHDR1: both, FAN1: both, MH1: both, MH2: both});
  const manifest = JSON.parse(files[L.manifest]);
  assert.ok(manifest.components.every(c => /^[0-9a-f]{64}$/.test(c.standardReleaseSha256)));
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'side', 'top']);
});

await test('The build manifest pins each job model by its component.json, its model.mjs and the release of its standard', async () => {
  const job = await builtJob();
  const manifest = await readJson(path.join(job, L.manifest));
  const expected = [];
  for (const name of ['fan-4pin', 'mount-pad', 'pin-header-2x5']) {
    const component = await readJson(path.join(job, componentFile(name, 'component')));
    const [id, version] = component.implements.split('@');
    expected.push({
      name, implements: component.implements, componentSha256: jsonDigest(component),
      modelSha256: hash(await readFile(path.join(job, componentFile(name, 'model')))),
      standardReleaseSha256: hash(await readFile(path.join(libraryPaths(released.libraryRoot).standardDir(id, version), STANDARD_LAYOUT.release)))
    });
  }
  assert.deepEqual(manifest.components, expected);
  assert.deepEqual(Object.keys(manifest.components[0]), ['name', 'implements', 'componentSha256', 'modelSha256', 'standardReleaseSha256']);
  // component.json is bound by its hash: a new title changes no geometry, but the manifest is stale.
  const file = path.join(job, componentFile('fan-4pin', 'component'));
  await writeJson(file, {...await readJson(file), title: 'SYNTHETIC retitled fan header model'});
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['standards:pass', 'conformance:pass', 'measured:pass', 'rebuild:fail']);
  assert.deepEqual(result.gates[3].issues, ['Regenerating ' + L.manifest + ' gives different bytes than the current file; run part_build']);
});

await test('A model implementing an unreleased or a deprecated standard builds and writes outputs, and only the standards gate fails', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseStandards(partial, ['fan-4pin@1', 'mount-pad@1']);
  const job = await builtJob(partial);
  for (const name of BUILD_OUTPUTS) await access(path.join(job, name));
  const manifest = await readJson(path.join(job, L.manifest));
  assert.equal(manifest.components.find(c => c.name === 'pin-header-2x5').standardReleaseSha256, null);
  const result = await gatesOf(job, partial);
  assert.deepEqual(statuses(result), ['standards:fail', 'conformance:pass', 'measured:pass', 'rebuild:pass']);
  assert.equal(issuesOf(result, 'standards'), 'pin-header-2x5: ' + NOT_RELEASED('pin-header@1'));
  await deprecateStandard(partial, 'fan-4pin@1', 'SYNTHETIC superseded');
  const deprecated = await gatesOf(job, partial);
  assert.deepEqual(statuses(deprecated), ['standards:fail', 'conformance:pass', 'measured:pass', 'rebuild:pass']);
  assert.deepEqual(deprecated.gates[0].issues, ['fan-4pin: fan-4pin@1 is deprecated: SYNTHETIC superseded; implement a newer version', 'pin-header-2x5: ' + NOT_RELEASED('pin-header@1')]);
});

await test('An instance naming a job model that is not in spec/components/ is refused by name, and every build gate reports why', async () => {
  const part = syntheticPart();
  part.instances[1].component = 'fan-4pin-missing';
  const job = await createBuildJob(released, {part});
  const refusal = /Unknown job model fan-4pin-missing: write spec\/components\/fan-4pin-missing\/component\.json and spec\/components\/fan-4pin-missing\/model\.mjs/;
  await assert.rejects(generateJob(job, await stateOf(job), released), refusal);
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['standards:fail', 'conformance:fail', 'measured:fail', 'rebuild:fail']);
  for (const gate of result.gates) assert.match(gate.issues[0], refusal);
});

await test('Moving a contact in model.glb fails the measured gate and is an integrity error', async () => {
  const job = await builtJob();
  await editGlb(job, gltf => {
    const pin = gltf.nodes.find(n => n.name === 'JHDR1/pin3');
    pin.translation = (pin.translation ?? [0, 0, 0]).map((v, axis) => (axis === 0 ? v + 0.0005 : v));
  });
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['standards:pass', 'conformance:pass', 'measured:fail', 'rebuild:fail']);
  assert.match(issuesOf(result, 'measured'), /JHDR1 contacts: Contact 3 is 0\.5000 mm from its grid cell/);
  assert.deepEqual(result.measured.JHDR1, {contacts: 'fail', frames: 'pass'});
  assert.equal(result.gates[3].integrityError, true);
  assert.match(issuesOf(result, 'rebuild'), /model\.glb does not match its hash in output\/build-manifest\.json; it was changed outside part_build/);
});

await test('A rotated interface node or a moved asset.json frame fails the frames check', async () => {
  const job = await builtJob();
  const glb = await readFile(path.join(job, L.glb));
  await editGlb(job, gltf => {
    const node = gltf.nodes.find(n => n.name === 'interface:FAN1');
    node.rotation = quatMultiply(node.rotation ?? [0, 0, 0, 1], quatFromAxisAngle([0, 1, 0], 1));
  });
  let result = await gatesOf(job);
  assert.match(issuesOf(result, 'measured'), /FAN1 frame: interface:FAN1 is rotated away from its expected orientation/);
  assert.deepEqual(result.measured.FAN1, {contacts: 'pass', frames: 'fail'});
  await writeFile(path.join(job, L.glb), glb);
  const asset = await readJson(path.join(job, L.asset));
  asset.interfaces.find(i => i.id === 'FAN1').frame.positionMm[0] += 1;
  await writeJson(path.join(job, L.asset), asset);
  result = await gatesOf(job);
  assert.equal(issuesOf(result, 'measured'), 'FAN1 frame: ' + L.asset + ' frame is 1.0000 mm from its expected position (tolerance 0.01 mm)');
  assert.equal(result.gates[3].integrityError, true);
  assert.match(issuesOf(result, 'rebuild'), /asset\.json does not match its hash in output\/build-manifest\.json/);
});

await test('Editing part.json without part_build fails only the rebuild gate, as stale rather than tampered', async () => {
  const job = await builtJob();
  const part = await readJson(path.join(job, L.part));
  part.instances[1].label = 'SYNTHETIC relabelled fan header';
  await writeJson(path.join(job, L.part), part);
  const result = await gatesOf(job);
  assert.deepEqual(statuses(result), ['standards:pass', 'conformance:pass', 'measured:pass', 'rebuild:fail']);
  assert.equal(result.gates[3].integrityError, undefined);
  const issues = result.gates[3].issues;
  assert.equal(issues[0], L.part + ' changed after the last part_build; run part_build');
  assert.ok(issues.includes('Regenerating ' + L.asset + ' gives different bytes than the current file; run part_build'), issues.join('; '));
});

await test('Missing outputs, a bad generator name and invalid model params are reported by the gates, never thrown', async () => {
  const job = await builtJob();
  await unlink(path.join(job, L.glb));
  let result = await gatesOf(job);
  assert.equal(issuesOf(result, 'measured'), L.glb + ' is missing; run part_build');
  assert.match(issuesOf(result, 'rebuild'), /model\.glb is missing; run part_build/);
  const state = await stateOf(job);
  result = await buildGates(job, {...state, build: {generator: '../motherboard'}}, released);
  assert.deepEqual(result.gates.map(g => g.issues[0]), Array(4).fill('workflow.json build.generator must name a generator directory'));
  const file = path.join(job, componentFile('pin-header-2x5', 'component'));
  await writeJson(file, {...await readJson(file), params: {rows: 3, cols: 5}});
  const refusal = 'spec/components/pin-header-2x5/component.json params are invalid for pin-header@1: Param rows must be one of 1, 2';
  await assert.rejects(generateJob(job, state, released), {message: refusal});
  assert.deepEqual((await gatesOf(job)).gates.map(g => g.issues.join('; ')), Array(4).fill(refusal));
});

const runBuild = (job, reason = 'SYNTHETIC build', roots = released) => executeTool('part_build', {job, reason, ...FIXTURE_AUTHOR}, {roots});
const hashOf = async (job, name) => hash(await readFile(path.join(job, name)));
const movePart = async (job, id, dx) => {
  const part = await readJson(path.join(job, L.part));
  part.instances.find(i => i.id === id).placement.positionMm[0] += dx;
  await writeJson(path.join(job, L.part), part);
};

await test('part_build writes the outputs and records one model revision; an identical rebuild records none', async () => {
  const job = await createBuildJob(released);
  const first = await runBuild(job, 'SYNTHETIC first build');
  assert.equal(first.built, true);
  assert.deepEqual(first.written, BUILD_OUTPUTS);
  assert.equal(first.revision, 1);
  assert.deepEqual([first.standardIssues, first.conformanceIssues], [[], []]);
  const [revision] = (await stateOf(job)).revisions;
  assert.equal(revision.modelSha256, await hashOf(job, L.glb));
  assert.equal(revision.buildManifestSha256, await hashOf(job, L.manifest));
  assert.equal(revision.reason, 'SYNTHETIC first build');
  const again = await runBuild(job);
  assert.deepEqual([again.written, again.revision], [[], null]);
  assert.equal((await stateOf(job)).revisions.length, 1);
  assert.deepEqual(statuses(await gatesOf(job)), ['standards:pass', 'conformance:pass', 'measured:pass', 'rebuild:pass']);
});

await test('A part.json change that leaves the GLB unchanged writes outputs without a revision', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const part = await readJson(path.join(job, L.part));
  part.instances[1].label = 'SYNTHETIC relabelled fan header';
  await writeJson(path.join(job, L.part), part);
  const result = await runBuild(job);
  assert.deepEqual(result.written, [L.asset, L.manifest]);
  assert.equal(result.revision, null);
  assert.deepEqual(statuses(await gatesOf(job)), ['standards:pass', 'conformance:pass', 'measured:pass', 'rebuild:pass']);
});

await test('A new GLB needs revision budget; when it is exhausted nothing is written until budget_extend', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await movePart(job, 'FAN1', 1);
  assert.equal((await runBuild(job)).revision, 2);
  await movePart(job, 'FAN1', 1);
  assert.equal((await runBuild(job)).revision, 3);
  const before = await hashOf(job, L.glb);
  await movePart(job, 'FAN1', 1);
  await assert.rejects(runBuild(job), /Revision budget exhausted \(3 of 3\); nothing was written/);
  assert.equal(await hashOf(job, L.glb), before);
  assert.equal((await stateOf(job)).revisions.length, 3);
  assert.match(issuesOf(await gatesOf(job), 'rebuild'), /part\.json changed after the last part_build/);
  await executeTool('budget_extend', {job, additional: 1, reason: 'SYNTHETIC reviewer asked for one more placement fix'});
  const extended = await runBuild(job);
  assert.equal(extended.revision, 4);
  assert.notEqual(await hashOf(job, L.glb), before);
});

await test('part_build builds a model of an unreleased standard for inspection and says why release stays blocked', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseStandards(partial, ['fan-4pin@1', 'mount-pad@1']);
  const job = await createBuildJob(partial);
  const result = await runBuild(job, 'SYNTHETIC inspect an unreleased standard', partial);
  assert.deepEqual(result.written, BUILD_OUTPUTS);
  assert.deepEqual([result.standardIssues, result.conformanceIssues], [['pin-header-2x5: ' + NOT_RELEASED('pin-header@1')], []]);
  assert.match(result.next, /^Built for inspection; release stays blocked/);
});

// The audit part_next and part_release run.
const verify = async (job, roots = released) => audit(job, await stateOf(job), roots);
const gateOf = (report, id) => report.gates.find(g => g.id === id);
const reviewedJob = async (roots = released, options = {}) => {
  const job = await createBuildJob(roots, options);
  await runBuild(job, 'SYNTHETIC first build', roots);
  await reviewTieredJob(job, options);
  return job;
};

// A SYNTHETIC job model of the 2 x 5 header that does not conform: the standard's contacts moved one pin width along x.
const SHIFTED_HEADER = `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model that does not conform: the contacts of pin-header@1 moved a pin width along x.
export function build({params, dims, core, colors}) {
  const face = core.matingFace(dims, params);
  const size = [face.max[0] - face.min[0], face.max[1], face.max[2] - face.min[2]], centre = [(face.min[0] + face.max[0]) / 2, face.max[1] / 2, (face.min[2] + face.max[2]) / 2];
  const contacts = core.buildCore(dims, params);
  contacts.position.x = dims.pinWidth;
  return group('pin-header', [mesh('mating-face', box(size, centre), hexMaterial('pin-header-housing', colors.housing)), contacts]);
}
`;

await test('A job model whose contacts sit beyond the standard\'s tolerance builds, fails the conformance gate by name and cannot be released', async () => {
  const models = {...FIXTURE_MODELS, 'pin-header-2x5': {...FIXTURE_MODELS['pin-header-2x5'], model: SHIFTED_HEADER}};
  const job = await createBuildJob(released, {models});
  const built = await runBuild(job, 'SYNTHETIC shifted contacts');
  assert.deepEqual(built.written, BUILD_OUTPUTS);
  assert.deepEqual(built.standardIssues, []);
  // Each issue names the model, the feature and the offset.
  const contacts = Array.from({length: 10}, (_, i) => 'Contact ' + (i + 1) + ' is 0.6400 mm from its grid cell (tolerance 0.05 mm)');
  assert.deepEqual(built.conformanceIssues, [...contacts, 'Pin 1 is not at its expected location'].map(issue => 'pin-header-2x5: contacts: ' + issue));
  assert.equal(built.next, 'Built for inspection; release stays blocked until every standard is released and every job model conforms: ' + built.conformanceIssues.join('; '));
  const gates = await gatesOf(job);
  assert.deepEqual(statuses(gates).slice(0, 2), ['standards:pass', 'conformance:fail']);
  assert.equal(issuesOf(gates, 'conformance'), built.conformanceIssues.join('; '));
  await reviewTieredJob(job);
  const report = await verify(job);
  assert.equal(report.ready, false);
  assert.equal(gateOf(report, 'conformance').status, 'fail');
  // The standard's interface judgments count only for a conforming model, so JHDR1 earns no tier.
  assert.equal(report.tiers.tiers.interfaces.JHDR1, null);
  assert.deepEqual(report.tiers.details.JHDR1.missing.T0, ['socket.matingFace not passed']);
  assert.ok(gateOf(report, 'tiers').issues.includes('JHDR1 has no tier; it needs for T0: socket.matingFace not passed'), gateOf(report, 'tiers').issues.join('; '));
  const release = await executeTool('part_release', {job}, {roots: released});
  assert.equal(release.released, false, JSON.stringify(release));
  await assert.rejects(access(path.join(job, L.release)));
});

// syntheticPart() with JHDR2, a second placement of the 2 x 5 header's job model that gives params of its own, at an
// invented free spot of the board. A 2 x 7 header: pin-header@1 declares cols an integer from 1 to 20.
const variantPart = params => {
  const part = syntheticPart(), header = part.instances[0];
  part.instances.push({id: 'JHDR2', component: 'pin-header-2x5', params, placement: {positionMm: [90, 0, 60], rotationDeg: 0, side: 'top'}, evidence: structuredClone(header.evidence), pinout: Array.from({length: 14}, (_, i) => ({pos: i + 1, function: i % 2 ? 'synthetic_signal_' + (i + 1) : 'ground', direction: i % 2 ? 'bidirectional' : 'reference'}))});
  return part;
};

await test('An instance may give params the standard declares: one job model builds a 2 x 5 and a 2 x 7 header, each conforming with its own params', async () => {
  const job = await createBuildJob(released, {part: variantPart({cols: 7}), measure: false});
  const built = await runBuild(job, 'SYNTHETIC 2 x 5 and 2 x 7 headers from one job model');
  assert.deepEqual([built.written, built.standardIssues, built.conformanceIssues], [BUILD_OUTPUTS, [], []]);
  // The core built each placement with its params: 10 contacts in JHDR1, 14 in JHDR2, each where its standard puts it.
  const geometry = readGeometry(await readFile(path.join(job, L.glb)));
  assert.deepEqual(['JHDR1', 'JHDR2'].map(id => contactCentres(geometry, id).length), [10, 14]);
  const asset = await readJson(path.join(job, L.asset));
  assert.equal(validateAsset(asset).valid, true, validateAsset(asset).errors.join('; '));
  assert.deepEqual(['JHDR1', 'JHDR2'].map(id => asset.interfaces.find(i => i.id === id).contacts.positions.value), [10, 14]);
  const gates = await gatesOf(job);
  assert.deepEqual(statuses(gates).slice(0, 2), ['standards:pass', 'conformance:pass']);
  assert.deepEqual([gates.measured.JHDR1.contacts, gates.measured.JHDR2.contacts], ['pass', 'pass']);
  // The model is listed once in the build manifest, whatever params its placements give.
  assert.deepEqual((await readJson(path.join(job, L.manifest))).components.map(c => c.name), ['fan-4pin', 'mount-pad', 'pin-header-2x5']);
});

await test('part_build refuses an instance param the standard does not declare, and writes nothing', async () => {
  const job = await createBuildJob(released, {part: variantPart({cols: 7, pitch: 2}), measure: false});
  await assert.rejects(runBuild(job), {message: 'JHDR2 params {"cols":7,"pitch":2} are invalid for pin-header@1: Unknown param pitch'});
  for (const name of BUILD_OUTPUTS) await assert.rejects(access(path.join(job, name)));
});

await test('part_build refuses an instance param outside the standard\'s enum, and part_next names it at step 3', async () => {
  const job = await createBuildJob(released, {part: variantPart({rows: 3}), measure: false});
  const refusal = 'JHDR2 params {"rows":3} are invalid for pin-header@1: Param rows must be one of 1, 2';
  await assert.rejects(runBuild(job), {message: refusal});
  for (const name of BUILD_OUTPUTS) await assert.rejects(access(path.join(job, name)));
  const next = await executeTool('part_next', {job}, {roots: released});
  assert.equal(next.stage, 3);
  assert.ok(next.reason.includes(refusal), next.reason);
});

// A SYNTHETIC job model of the 2 x 5 header that ignores its params: it always draws the 2 x 5 grid.
const FIXED_HEADER = `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model that ignores its params and draws the 2 x 5 grid of pin-header@1 whatever they are.
export function build({dims, core, colors}) {
  const params = {rows: 2, cols: 2 * 2 + 1}, face = core.matingFace(dims, params);
  const size = [face.max[0] - face.min[0], face.max[1], face.max[2] - face.min[2]], centre = [(face.min[0] + face.max[0]) / 2, face.max[1] / 2, (face.min[2] + face.max[2]) / 2];
  return group('pin-header', [mesh('mating-face', box(size, centre), hexMaterial('pin-header-housing', colors.housing)), core.buildCore(dims, params)]);
}
`;

await test('A job model that ignores its params conforms with component.json\'s, and fails conformance by name for an instance whose params differ', async () => {
  const models = {...FIXTURE_MODELS, 'pin-header-2x5': {...FIXTURE_MODELS['pin-header-2x5'], model: FIXED_HEADER}};
  const alone = await runBuild(await createBuildJob(released, {models, measure: false}));
  assert.deepEqual([alone.standardIssues, alone.conformanceIssues], [[], []]);
  const job = await createBuildJob(released, {part: variantPart({cols: 7}), models, measure: false});
  const built = await runBuild(job, 'SYNTHETIC 2 x 7 header from a model that ignores its params');
  const variant = 'pin-header-2x5 {"cols":7}: ';
  assert.equal(built.conformanceIssues[0], variant + 'contacts: Measured 10 contacts, expected 14');
  // Every issue is the 2 x 7 variant's; the 2 x 5 placement of the same model still conforms.
  assert.deepEqual(built.conformanceIssues.filter(issue => !issue.startsWith(variant)), [], built.conformanceIssues.join('; '));
  const gates = await gatesOf(job);
  assert.equal(gateOf(gates, 'conformance').status, 'fail');
  assert.deepEqual([gates.measured.JHDR1.contacts, gates.measured.JHDR2.contacts], ['pass', 'fail']);
});

await test('part_render writes three deterministic close-ups per interface with renderer metadata', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const {modelSha256, captures} = await executeTool('part_render', {job});
  assert.equal(modelSha256, await hashOf(job, L.glb));
  assert.deepEqual(captures.map(c => c.interfaceId + ':' + c.mode).slice(0, 3), ['JHDR1:mating_face', 'JHDR1:oblique', 'JHDR1:geometry_only']);
  assert.equal(captures.length, 12);
  for (const c of captures) {
    assert.equal(await hashOf(job, c.renderFile), c.renderSha256);
    assert.deepEqual(imageInfo(await readFile(path.join(job, c.renderFile))), {format: 'png', width: 384, height: 384});
    assert.deepEqual(c.renderer.viewport, [384, 384]);
    assert.equal(c.framing, 'interface');
  }
  assert.ok(captures.find(c => c.interfaceId === 'JHDR1' && c.mode === 'mating_face').interfacePixels >= 128);
  const again = await executeTool('part_render', {job, interfaces: ['FAN1']});
  assert.deepEqual(again.captures, captures.filter(c => c.interfaceId === 'FAN1'));
  await assert.rejects(executeTool('part_render', {job, interfaces: ['NOPE']}), /model\.glb has no interface NOPE/);
});

await test('part_build refuses a job without a generator', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await updateWorkflow(job, state => {
    delete state.build;
  });
  await assert.rejects(runBuild(job), /This job has no build\.generator; part_build runs only for generated jobs/);
});

await test('Switching a built job to another target fails configuration, part_build and part_render', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await updateWorkflow(job, state => { state.target = 'synthetic-old'; });
  const report = await audit(job, await stateOf(job), released);
  assert.deepEqual([report.ready, report.gates[0].id, report.gates[0].status], [false, 'configuration', 'fail']);
  assert.match(report.gates[0].issues.join('; '), /^Unsupported quality target "synthetic-old": every job is target tiered, generated by part_build/);
  await assert.rejects(runBuild(job), /part_build runs only for target tiered/);
  await assert.rejects(executeTool('part_render', {job}), /part_render runs only for target tiered/);
});

await test('The CLI refuses an unknown job model with exit 1, naming it', async () => {
  const part = syntheticPart();
  part.instances[1].component = 'fan-4pin-missing';
  const job = await createBuildJob(released, {part});
  const cli = fileURLToPath(new URL('./agent-tools.mjs', import.meta.url));
  let status = 0, out = '';
  try {
    execFileSync(process.execPath, [cli, 'call', 'part_build', '--input', '-'], {input: JSON.stringify({job, reason: 'SYNTHETIC', ...FIXTURE_AUTHOR}), encoding: 'utf8', stdio: 'pipe'});
  } catch (e) {
    status = e.status;
    out = e.stdout;
  }
  assert.equal(status, 1);
  assert.match(JSON.parse(out).error, /^Unknown job model fan-4pin-missing: write spec\/components\/fan-4pin-missing\/component\.json and spec\/components\/fan-4pin-missing\/model\.mjs/);
  for (const name of BUILD_OUTPUTS) await assert.rejects(access(path.join(job, name)));
});

await test('part_init creates a tiered job with its generator and the release floor; bad options are refused', async () => {
  const init = (job, extra) => executeTool('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC init board', ...extra}, {roots: released});
  const job = path.join(released.jobsRoot, 'motherboard', 'synthetic-init');
  // Target tiered is the default and the only target.
  await init(job, {generator: 'motherboard'});
  const state = await stateOf(job);
  assert.deepEqual([state.target, state.build, state.requiredTiers], ['tiered', {generator: 'motherboard'}, {appearance: 'T0', interfaces: 'T1'}]);
  // The job layout is fixed (paths.mjs): workflow.json names no files.
  assert.equal('files' in state, false);
  const other = name => path.join(released.jobsRoot, 'motherboard', name);
  await assert.rejects(init(other('a'), {}), /Missing required argument: generator/);
  await assert.rejects(init(other('b'), {generator: 'synthetic-missing'}), /Cannot load generator synthetic-missing/);
  await assert.rejects(init(other('c'), {generator: 'motherboard', asset: 'other.json'}), /Unknown argument: asset/);
  await assert.rejects(init(other('d'), {target: 'synthetic-old', generator: 'motherboard'}), /^Error: Target must be tiered: every job is generated from spec\/part\.json by its generator/);
  for (const name of ['a', 'b', 'c', 'd']) await assert.rejects(access(path.join(other(name), 'workflow.json')));
});

await test('Tiered configuration needs a generator and requiredTiers at or above the floor', async () => {
  const job = await createBuildJob(released);
  const state = await stateOf(job);
  const config = async edited => (await audit(job, edited, released)).gates[0];
  assert.match((await config({...state, requiredTiers: {appearance: 'T0', interfaces: 'T0'}})).issues.join('; '), /requiredTiers\.interfaces must be a tier from T1 to T3/);
  assert.match((await config({...state, build: undefined})).issues.join('; '), /Target tiered needs build\.generator/);
});

await test('A reviewed tiered job releases on agent verdicts alone, with achieved tiers and its tier gap', async () => {
  const job = await reviewedJob();
  const report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.deepEqual(report.gates.map(g => g.id), ['identity', 'references', 'inventory', 'semantics', 'format', 'model', 'review', 'knowledge', 'appearance', 'findings', 'escapes', 'standards', 'conformance', 'measured', 'rebuild', 'tiers']);
  // Every position is measured on the SYNTHETIC top photo, so every placement is T0 (D9) and no interface reaches T2.
  assert.deepEqual(report.tiers.tiers, {appearance: 'T0', interfaces: {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'}});
  assert.match(report.tiers.details.JHDR1.missing.T2.join('; '), /instance tier T0 is below T2 \(shape T2, placement T0\)/);
  await updateWorkflow(job, state => {
    state.requiredTiers = {appearance: 'T0', interfaces: 'T2'};
  });
  const released1 = await executeTool('part_release', {job}, {roots: released});
  assert.equal(released1.released, true, JSON.stringify(released1));
  // The release record is committed evidence, in evidence/; output/ holds only what part_build regenerates.
  assert.equal(L.release, 'evidence/release.json');
  const receipt = await readJson(path.join(job, L.release));
  await assert.rejects(access(path.join(job, L.output, 'release.json')));
  assert.equal((await executeTool('release_verify', {job}, {roots: released})).current, true);
  assert.equal(receipt.qualityTarget, 'tiered');
  assert.deepEqual(receipt.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'});
  const gap = {required: 'T2', achieved: 'T1'};
  assert.deepEqual(receipt.tierGap, {interfaces: {JHDR1: gap, FAN1: gap, MH1: gap, MH2: gap}});
  assert.deepEqual(receipt.requiredTiers, {appearance: 'T0', interfaces: 'T2'});
  for (const file of [L.part, L.manifest, L.glb]) assert.ok(receipt.inputs[file], file + ' is bound by the release');
});

await test('The instance review needs stamped verdicts, and a later human fail overrides an agent pass', async () => {
  const unstamped = {status: 'pass', reason: 'SYNTHETIC unstamped verdict'};
  const humanFail = [{status: 'pass', reason: 'SYNTHETIC agent pass', reviewer: AGENT_REVIEWER}, {status: 'fail', reason: 'SYNTHETIC header sits 2 mm too far left', reviewer: HUMAN_REVIEWER}];
  const job = await reviewedJob(released, {overrides: {'JHDR1/orientation': unstamped, 'FAN1/position': humanFail}});
  const report = await verify(job);
  assert.equal(report.ready, false);
  const review = gateOf(report, 'review').issues.join('; ');
  assert.match(review, /JHDR1\/orientation: each verdict needs reviewer/);
  assert.match(review, /FAN1: position not passed/);
  assert.equal(report.tiers.tiers.interfaces.JHDR1, null);
  assert.match(gateOf(report, 'tiers').issues.join('; '), /JHDR1 has no tier; it needs for T0: socket\.orientation not passed; review\.orientation not passed; FAN1 has no tier; it needs for T0: review\.position not passed/);
});

await test('Without a current housing verdict for its job model an interface lacks socket.housingProfile and earns no tier', async () => {
  const job = await reviewedJob();
  const file = path.join(job, L.review), review = await readJson(file);
  assert.deepEqual(review.models.map(m => m.component), ['fan-4pin', 'mount-pad', 'pin-header-2x5']);
  review.models = review.models.filter(m => m.component !== 'fan-4pin');
  await writeJson(file, review);
  let report = await verify(job);
  assert.equal(report.ready, false);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: null, MH1: 'T1', MH2: 'T1'});
  assert.deepEqual(report.tiers.details.FAN1.missing.T0, ['socket.housingProfile not passed']);
  assert.deepEqual(gateOf(report, 'tiers').issues, ['FAN1 has no tier; it needs for T0: socket.housingProfile not passed']);
  // A verdict on another component.json or model.mjs is not current: both mounts lose the judgment.
  const stale = await readJson(file);
  stale.models.find(m => m.component === 'mount-pad').modelSha256 = '0'.repeat(64);
  await writeJson(file, stale);
  report = await verify(job);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: null, MH1: null, MH2: null});
  assert.match(gateOf(report, 'tiers').issues.join('; '), /MH1 has no tier; it needs for T0: socket\.housingProfile not passed; MH2 has no tier; it needs for T0: socket\.housingProfile not passed/);
});

await test('A model of an unreleased standard builds and reviews, but the standards and tiers gates block release', async () => {
  const partial = resolveRoots(await createLibrary());
  await releaseStandards(partial, ['fan-4pin@1', 'mount-pad@1']);
  const job = await reviewedJob(partial);
  const report = await verify(job, partial);
  assert.deepEqual(report.gates.filter(g => g.status !== 'pass').map(g => g.id), ['standards', 'tiers']);
  assert.equal(report.status, 'needs_work');
  // The housing verdict counts, but the interface judgments come only from a usable standard.
  assert.deepEqual(report.tiers.details.JHDR1.missing.T0, ['socket.matingFace not passed']);
  assert.ok(gateOf(report, 'tiers').issues.includes('JHDR1 has no tier; it needs for T0: socket.matingFace not passed'), gateOf(report, 'tiers').issues.join('; '));
  assert.equal((await executeTool('part_release', {job}, {roots: partial})).released, false);
});

await test('An open T2 finding does not block release; an open T1 finding blocks it', async () => {
  const job = await reviewedJob();
  const finding = await executeTool('observation_record', {job, interfaceId: 'JHDR1', feature: 'dimensions', verdict: 'defect', note: 'SYNTHETIC housing 0.2 mm too long'});
  let report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  // The measured T0 placement already holds JHDR1 at T1, so the T2 cap changes nothing (check-tiers tests the cap).
  assert.equal(report.tiers.tiers.interfaces.JHDR1, 'T1');
  assert.deepEqual(report.tiers.details.JHDR1.cappedBy, []);
  assert.ok(gateOf(report, 'findings').capping[0].startsWith(finding.payload.id + ': JHDR1/dimensions caps the tier'), gateOf(report, 'findings').capping[0]);
  await executeTool('observation_record', {job, interfaceId: 'FAN1', feature: 'keying', verdict: 'defect', note: 'SYNTHETIC ramp on the wrong side'});
  report = await verify(job);
  assert.equal(report.ready, false);
  assert.match(gateOf(report, 'findings').issues.join('; '), /FAN1\/keying defect/);
  assert.equal(report.tiers.tiers.interfaces.FAN1, 'T0');
});

await test('A hand-edited generated output needs review, and changed part.json makes a release stale', async () => {
  const job = await reviewedJob();
  assert.equal((await executeTool('part_release', {job}, {roots: released})).released, true);
  const part = await readFile(path.join(job, L.part), 'utf8');
  await writeFile(path.join(job, L.part), part + '\n');
  const stale = await executeTool('release_verify', {job});
  assert.equal(stale.current, false);
  assert.ok(stale.changedFiles.includes(L.part), stale.changedFiles.join(', '));
  await writeFile(path.join(job, L.part), part);
  const inventory = await readJson(path.join(job, L.inventory));
  inventory.interfaces.pop();
  await writeJson(path.join(job, L.inventory), inventory);
  const report = await verify(job);
  assert.equal(report.status, 'needs_review');
  assert.equal(gateOf(report, 'rebuild').integrityError, true);
  assert.equal(report.next, 'Run part_build; never edit generated outputs by hand');
  // A rebuild integrityError does not stop model generation: re-running part_build fixes it.
  const nextResult = await executeTool('part_next', {job}, {roots: released});
  assert.equal(nextResult.stopModelGeneration, false);
  assert.match(nextResult.next, /Run part_build/);
  await runBuild(job);
  assert.equal(gateOf(await gatesOf(job), 'rebuild').status, 'pass');
});

await test('Library sources count as receipts only while their bytes at library/sources/<id>.<ext> are intact', async () => {
  const fresh = resolveRoots(await createLibrary());
  await releaseStandards(fresh);
  const job = await reviewedJob(fresh);
  assert.equal((await verify(job, fresh)).ready, true);
  const library = libraryPaths(fresh.libraryRoot), [source] = (await readJson(library.sourceIndex)).sources;
  await writeFile(library.sourceFile(source.file), 'SYNTHETIC corrupted bytes');
  const report = await verify(job, fresh);
  assert.match(gateOf(report, 'references').issues.join('; '), /Library source lib:synthetic-header-drawing: library\/sources\/synthetic-header-drawing\.txt does not match its sha256/);
  assert.match(gateOf(report, 'standards').issues.join('; '), /lib:synthetic-header-drawing/);
  assert.equal(report.ready, false);
});

await test('The whole loop runs through agent tools, and its release still reports deprecation and tampering', async () => {
  const roots = resolveRoots(await createLibrary());
  const job = path.join(roots.jobsRoot, 'motherboard', 'synthetic-loop');
  const call = (name, input) => executeTool(name, input, {roots});
  const loop = await runSyntheticLoop(roots, job);
  // pin-header@1 renders two param combinations, the others one, in three close-up modes each.
  assert.deepEqual(loop.standards.map(s => [s.ref, s.renders, s.release.released]), [['pin-header@1', 6, true], ['fan-4pin@1', 3, true], ['mount-pad@1', 3, true]]);
  assert.deepEqual(loop.steps, [
    {step: 'attached', status: 'needs_evidence', next: 'Write ' + L.part + ' from cited sources: identity, body, inventory, and instances pinned to job models in ' + L.components + '/ with placement evidence; then run part_build'},
    {step: L.part, status: 'needs_work', next: 'Run part_build to generate ' + L.asset + ', ' + L.glb + ' and the other outputs from ' + L.part},
    // part_build ran the Khronos glTF Validator and recorded its report, so the format gate does not hold the job.
    {step: 'built', status: 'needs_work', next: 'Run part_render, compare each interface close-up with cited sources, and record stamped type, position and orientation verdicts'},
    {step: 'reviewed', status: 'ready', next: 'Package verified artifacts'}
  ]);
  assert.deepEqual([loop.build.revision, loop.build.next], [1, 'Run part_render for interface close-ups, then part_next']);
  assert.equal(loop.release.released, true, JSON.stringify(loop.release));
  assert.deepEqual(loop.release.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T1'});
  assert.equal((await call('release_verify', {job})).current, true);

  // Deprecation blocks the next release through the standards gate; the existing release still describes its files.
  await call('standard_deprecate', {standard: 'fan-4pin@1', reason: 'SYNTHETIC ramp on the wrong side'});
  const deprecated = await verify(job, roots);
  assert.deepEqual(deprecated.gates.filter(g => g.status !== 'pass').map(g => g.id), ['standards', 'tiers']);
  assert.match(gateOf(deprecated, 'standards').issues.join('; '), /fan-4pin: fan-4pin@1 is deprecated: SYNTHETIC ramp on the wrong side; implement a newer version/);
  assert.equal((await call('part_release', {job})).released, false);
  assert.equal((await call('release_verify', {job})).current, true);

  // A contact moved by hand makes the release stale and is an integrity error.
  await editGlb(job, gltf => {
    const pin = gltf.nodes.find(n => n.name === 'JHDR1/pin3');
    pin.translation = (pin.translation ?? [0, 0, 0]).map((v, axis) => (axis === 0 ? v + 0.0005 : v));
  });
  const stale = await call('release_verify', {job});
  assert.deepEqual([stale.current, stale.changedFiles], [false, [L.glb]]);
  const tampered = await verify(job, roots);
  assert.equal(tampered.status, 'needs_review');
  assert.equal(tampered.next, 'Run part_build; never edit generated outputs by hand');
  assert.match(tampered.gates.find(g => g.id === 'measured').issues.join('; '), /JHDR1 contacts: Contact 3 is 0\.5000 mm from its grid cell/);
});

await test('Outputs copied into a job by hand fail the model and build gates until part_build generates and records them', async () => {
  // Unmeasured, so the copied part.json cites only the receipts copied below.
  const generated = await builtJob(released, {measure: false});
  const job = path.join(released.jobsRoot, 'motherboard', 'synthetic-hand-made');
  await executeTool('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard'}, {roots: released});
  await mkdir(path.join(job, L.resources));
  for (const receipt of SYNTHETIC_RECEIPTS) {
    await writeFile(path.join(job, receipt.file), await readFile(path.join(generated, receipt.file)));
    await executeTool('source_attach', {job, id: receipt.id, kind: receipt.kind, file: receipt.file, locator: receipt.locator, ...(receipt.view ? {view: receipt.view} : {})});
  }
  await mkdir(path.join(job, L.output));
  for (const name of [L.glb, L.asset, L.inventory, L.model]) await writeFile(path.join(job, name), await readFile(path.join(generated, name)));
  const report = await audit(job, await stateOf(job), released);
  assert.equal(report.ready, false);
  assert.ok(gateOf(report, 'model').issues.includes('Current GLB is not a recorded model revision; run part_build, which records one'), gateOf(report, 'model').issues.join('; '));
  for (const id of ['standards', 'conformance', 'measured', 'rebuild']) assert.match(gateOf(report, id).issues.join('; '), /part\.json is missing or unreadable/, id);
  // The job models come with part.json, copied as the author would write them. part_build makes the same GLB bytes,
  // so it writes only the missing build manifest, and records the GLB as the job's first revision.
  await mkdir(path.join(job, L.spec));
  await writeFile(path.join(job, L.part), await readFile(path.join(generated, L.part)));
  for (const name of Object.keys(FIXTURE_MODELS)) {
    await mkdir(path.join(job, componentFile(name, 'component'), '..'), {recursive: true});
    for (const file of ['component', 'model']) await writeFile(path.join(job, componentFile(name, file)), await readFile(path.join(generated, componentFile(name, file))));
  }
  const result = await runBuild(job, 'SYNTHETIC first generated build');
  assert.deepEqual([result.revision, result.written], [1, [L.manifest]]);
  const rebuilt = await verify(job);
  assert.deepEqual([gateOf(rebuilt, 'rebuild').status, gateOf(rebuilt, 'model').status], ['pass', 'pass']);
});

await test('A stale inventory or knowledge review counts toward no tier, and on the last revision it asks for a re-review', async () => {
  const job = await createBuildJob(released);
  await updateWorkflow(job, state => {
    state.maxModelRevisions = 1;
  });
  await runBuild(job, 'SYNTHETIC only build');
  await reviewTieredJob(job);
  assert.equal((await verify(job)).ready, true);
  const knowledge = await readJson(path.join(job, L.knowledge));
  knowledge.facts.push({id: 'fan1-pins', subject: 'FAN1', predicate: 'pin_count', value: 4, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']});
  await writeJson(path.join(job, L.knowledge), knowledge);
  const report = await verify(job);
  assert.deepEqual(gateOf(report, 'review').issues, ['Inventory/knowledge review missing or stale']);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: null, FAN1: null, MH1: null, MH2: null});
  // The revision budget is spent, but only the review is stale: re-review, do not stop.
  assert.equal(report.status, 'needs_work');
  assert.match(report.next, /Run part_render, compare each interface close-up/);
});

await test('An interface missing from the instance review loses its tier while the others keep theirs', async () => {
  const job = await reviewedJob();
  const review = await readJson(path.join(job, L.review));
  review.sockets = review.sockets.filter(s => s.interfaceId !== 'FAN1');
  await writeJson(path.join(job, L.review), review);
  const report = await verify(job);
  assert.deepEqual(gateOf(report, 'review').issues, ['No instance review: FAN1']);
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: null, MH1: 'T1', MH2: 'T1'});
  assert.match(gateOf(report, 'tiers').issues.join('; '), /FAN1 has no tier; it needs for T0: socket\.orientation not passed; review\.type not passed; review\.position not passed; review\.orientation not passed/);
});

await test('A sources index entry changed after part_build fails the references and standards gates', async () => {
  const fresh = resolveRoots(await createLibrary());
  await releaseStandards(fresh);
  const job = await reviewedJob(fresh);
  assert.equal((await verify(job, fresh)).ready, true);
  const indexFile = libraryPaths(fresh.libraryRoot).sourceIndex;
  const index = await readJson(indexFile);
  Object.assign(index.sources[0], await writeLibrarySourceBytes(fresh.libraryRoot, 'synthetic-header-drawing', Buffer.from('SYNTHETIC revised header drawing')));
  await writeJson(indexFile, index);
  const report = await verify(job, fresh);
  assert.match(gateOf(report, 'references').issues.join('; '), /Library source lib:synthetic-header-drawing changed after part_build; run part_build/);
  assert.match(gateOf(report, 'standards').issues.join('; '), /Library source lib:synthetic-header-drawing changed since release; release a new standard version/);
  assert.equal(report.ready, false);
});

await test('A segmented connector gets a segmented contract, and its contacts are measured', async () => {
  const part = syntheticPart();
  part.instances.push({id: 'SLOT1', component: 'edge-slot', placement: {positionMm: [30, 0, 60], rotationDeg: 90, side: 'top'}, evidence: structuredClone(part.instances[0].evidence)});
  const job = await builtJob(released, {part, models: {...FIXTURE_MODELS, ...SEGMENTED_MODELS}});
  const asset = await readJson(path.join(job, L.asset));
  assert.deepEqual(validateAsset(asset).errors, []);
  const slot = asset.interfaces.find(i => i.id === 'SLOT1');
  assert.equal(slot.component, 'edge-slot');
  assert.equal(slot.contacts.positions.value, 14);
  assert.deepEqual(slot.contacts.layout, {
    rows: null, columns: null, numbering: 'segmented', missingPositions: [], status: 'verified', sourceIds: ['manual', 'lib:synthetic-header-drawing'],
    segments: [[1, 3], [4, 4], [8, 3], [11, 4]].map(([firstPosition, columns]) => ({firstPosition, rows: 1, columns, numbering: 'row_major'}))
  });
  // The frame origin is the slot centre: the 7.5 mm span runs from x -3.75 mm, and the -z row sits 1 mm off centre.
  assert.deepEqual(slot.contacts.pin1.localMm, [-3.75, 2, -1]);
  assert.deepEqual(slot.contacts.gender, {value: 'spring_contact', status: 'verified', sourceIds: ['manual', 'lib:synthetic-header-drawing']});
  assert.equal(slot.polarization.code, 'synthetic-key-gap');
  const result = await gatesOf(job);
  assert.equal(result.gates.find(g => g.id === 'conformance').status, 'pass', issuesOf(result, 'conformance'));
  assert.equal(result.gates.find(g => g.id === 'measured').status, 'pass', issuesOf(result, 'measured'));
  assert.equal(result.measured.SLOT1.contacts, 'pass');
  // edge-slot@1 is unreleased in this library, so only the standards gate stops the job.
  assert.equal(issuesOf(result, 'standards'), 'edge-slot: ' + NOT_RELEASED('edge-slot@1'));
});

await test('Job receipts appear in asset.json by their files in resources/, and every job source states its license', async () => {
  const sources = SYNTHETIC_RECEIPTS.map(r => (r.id === 'side' ? {...r, title: 'SYNTHETIC side photo title', license: 'redistributable'} : r));
  const files = await generate({part: syntheticPart(), partSha256: 'f'.repeat(64), layout: L, sources, components});
  const asset = JSON.parse(files[L.asset].toString('utf8'));
  assert.deepEqual(validateAsset(asset).errors, []);
  const byId = Object.fromEntries(asset.sources.map(s => [s.id, s]));
  assert.deepEqual(byId.side, {id: 'side', kind: 'manufacturer_photo', title: 'SYNTHETIC side photo title', file: resourceFile('side', '.png'), locator: 'SYNTHETIC side photo', view: 'side', license: 'redistributable'});
  assert.deepEqual([byId.manual.file, byId.manual.license], [resourceFile('manual', '.pdf'), 'restricted']);
});

await test('A look dimension measured on a photo lowers the housing geometry to estimated, while the frame and critical dimensions keep the standard\'s tier', async () => {
  // Unmeasured placements, so JHDR1 keeps its T2 position from the SYNTHETIC board drawing.
  const job = await createBuildJob(released, {measure: false});
  await registerFixturePhoto(job, {roots: released});
  // The JHDR1 housing in the SYNTHETIC top photo spans px rows 27 to 53 at 0.5 mm per px.
  const measured = await executeTool('photo_measure', {job, registrationId: 'top-board', aPx: [50, 27], bPx: [50, 53], name: 'jhdr1-housing-length', note: 'SYNTHETIC JHDR1 housing, end to end', author: FIXTURE_AUTHOR.author, session: FIXTURE_AUTHOR.session}, {roots: released});
  near([measured.distanceMm], [13], 1e-6);
  const file = path.join(job, componentFile('pin-header-2x5', 'component'));
  await writeJson(file, {...await readJson(file), look: {housingLength: {valueMm: measured.distanceMm, measurement: 'jhdr1-housing-length'}}});
  const {files, resolved} = await generateJob(job, await stateOf(job), released);
  const model = resolved.components.get('pin-header-2x5');
  assert.deepEqual([model.component.shapeTier, model.component.interfaceTier], ['T1', 'T2']);
  assert.deepEqual(resolved.conformanceIssues, []);
  const byId = Object.fromEntries(JSON.parse(files[L.asset].toString('utf8')).interfaces.map(i => [i.id, i]));
  // The housing is the job model's: its photo-measured look dimension (T1) caps it below nominal.
  assert.deepEqual([byId.JHDR1.geometry.status, byId.JHDR1.geometry.sourceIds], ['estimated', ['manual']]);
  // The frame, insertion and critical dimensions are the standard's, T2 like the drawing position: nominal.
  assert.deepEqual([byId.JHDR1.frame.status, byId.JHDR1.insertion.status], ['nominal', 'nominal']);
  assert.deepEqual(byId.JHDR1.frame.sourceIds, ['manual', 'lib:synthetic-header-drawing']);
  assert.deepEqual(byId.JHDR1.geometry.criticalDimensions.map(d => d.name + ':' + d.status), ['pitch:nominal', 'pinLength:nominal', 'pinWidth:nominal', 'housingHeight:nominal']);
  // Other models keep their shape tier.
  assert.deepEqual([byId.MH1.geometry.status, byId.MH1.frame.status], ['nominal', 'nominal']);
  // A look dimension outside its measurement is a conformance issue, and counts as T0.
  await writeJson(file, {...await readJson(file), look: {housingLength: {valueMm: measured.distanceMm + 1, measurement: 'jhdr1-housing-length'}}});
  const refused = await generateJob(job, await stateOf(job), released);
  assert.equal(refused.resolved.components.get('pin-header-2x5').component.shapeTier, 'T0');
  assert.deepEqual(refused.resolved.conformanceIssues, ['pin-header-2x5: look housingLength is ' + (measured.distanceMm + 1) + ' mm, outside measurement jhdr1-housing-length, which measures ' + measured.distanceMm + ' ± ' + measured.uncertaintyMm + ' mm']);
});

await test('part_build embeds the photo from its receipt\'s file in resources/, attached or imported, and stops when the file changed', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  const job = await createBuildJob(released, {part});
  const embedded = async () => {
    const {gltf, bin} = readGlb(await readFile(path.join(job, L.glb)));
    const view = gltf.bufferViews[gltf.images[0].bufferView];
    return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  };
  assert.equal((await runBuild(job, 'SYNTHETIC textured build')).built, true);
  assert.deepEqual(await embedded(), await readFile(path.join(job, resourceFile('front', '.png'))));
  const photo = syntheticPng(16, 16, 'SYNTHETIC imported top photo'), file = path.join(await tempRoot('pc-photo-import-'), 'top.png');
  await writeFile(file, photo);
  await executeTool('source_import', {job, id: 'top-imported', kind: 'manufacturer_photo', path: file, locator: 'SYNTHETIC imported top photo'}, {roots: released});
  const fromImport = structuredClone(part);
  fromImport.appearance.views[0].source = 'top-imported';
  await writeJson(path.join(job, L.part), fromImport);
  assert.equal((await runBuild(job, 'SYNTHETIC imported photo')).built, true);
  assert.deepEqual(await embedded(), photo);
  await writeJson(path.join(job, L.part), part);
  await writeFile(path.join(job, resourceFile('front', '.png')), syntheticPng(32, 32, 'SYNTHETIC changed front'));
  await assert.rejects(runBuild(job, 'SYNTHETIC changed photo'), /Appearance source front is unreadable: Source front bytes changed since its receipt: resources\/front\.png does not match its sha256/);
  // A view image with zero dimensions is refused before generation.
  await writeFile(path.join(job, resourceFile('front', '.png')), syntheticPng(32, 32, 'front'));
  const zeroPng = syntheticPng(0, 32, 'SYNTHETIC zero-width photo');
  const zeroFile = path.join(await tempRoot('pc-zero-ph-'), 'zero.png');
  await writeFile(zeroFile, zeroPng);
  await executeTool('source_import', {job, id: 'zero-src', kind: 'manufacturer_photo', path: zeroFile, locator: 'SYNTHETIC zero-width photo'}, {roots: released});
  const zeroPart = structuredClone(part);
  zeroPart.appearance.views[0].source = 'zero-src';
  await writeJson(path.join(job, L.part), zeroPart);
  await assert.rejects(runBuild(job, 'SYNTHETIC zero-width'), /View source zero-src has invalid image dimensions/);
  // A view pointing at a non-photo receipt gets the kind error, not the bytes error.
  const manualPart = structuredClone(part);
  manualPart.appearance.views[0].source = 'manual';
  await writeJson(path.join(job, L.part), manualPart);
  await assert.rejects(runBuild(job, 'SYNTHETIC manual as photo'), /must be a manufacturer_photo receipt/);
});

await test('The generator textures the board top from the registered photo and pins the photo in the manifest', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  part.appearance.views[0].source = 'rear';
  await assert.rejects(build(part), /Appearance view top-photo needs the image bytes of source rear/);
  const textured = () => generate({part, partSha256: 'f'.repeat(64), layout: L, sources: SYNTHETIC_RECEIPTS, components, images: syntheticImages('rear')});
  const files = await textured();
  assert.deepEqual((await textured())[L.glb], files[L.glb]);
  const {gltf, bin} = readGlb(files[L.glb]);
  const view = gltf.bufferViews[gltf.images[0].bufferView];
  assert.deepEqual(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength), syntheticPng(32, 32, 'rear'));
  const body = gltf.meshes[gltf.nodes.find(n => n.name === 'body').mesh].primitives;
  assert.deepEqual(body.map(p => gltf.materials[p.material].name), ['pcb-solder-mask', 'board-top-photo', 'pcb-solder-mask']);
  assert.deepEqual(gltf.materials.find(m => m.name === 'board-top-photo').pbrMetallicRoughness.baseColorTexture, {index: 0});
  // Every top-face vertex lies at y = 0 and takes its UV from the registration: x 0..120 mm -> 2..30 px, z 0..100 mm -> 4..28 px of 32.
  const top = body[1], positions = readAccessor(gltf, bin, top.attributes.POSITION), uvs = readAccessor(gltf, bin, top.attributes.TEXCOORD_0);
  for (const index of readAccessor(gltf, bin, top.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([y], [0], 1e-6);
    near(uvs[index], [(2 + (28 * x) / 120) / 32, (4 + (24 * z) / 100) / 32], 1e-6);
  }
  const {[L.manifest]: manifest} = parsed(files);
  assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.4.0'});
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'rear', 'side']);
  assert.equal(readGlb((await build())[L.glb]).gltf.images, undefined);
  // A perspective (keystone) registration is refused: the top image edge is much narrower than the bottom
  const keystoneApp = structuredClone(syntheticAppearance());
  keystoneApp.views[0].registration.imagePx = [[14, 4], [18, 4], [30, 28], [2, 28]];
  const keystonePart = {...syntheticPart(), appearance: keystoneApp};
  await assert.rejects(
    generate({part: keystonePart, partSha256: 'f'.repeat(64), layout: L, sources: SYNTHETIC_RECEIPTS, components, images: syntheticImages('front')}),
    /Appearance view top-photo needs perspective/
  );
});

await test('Appearance views need a photo receipt, one view per target, four spread point pairs and a method', async () => {
  const issues = edit => {
    const part = {...syntheticPart(), appearance: syntheticAppearance()};
    edit(part.appearance.views);
    return validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
  };
  assert.equal(issues(() => {}), '');
  assert.match(issues(v => (v[0].source = 'manual')), /appearance\.views\[0\] top-photo: source manual must be a manufacturer_photo receipt/);
  assert.match(issues(v => (v[0].source = 'synthetic-missing')), /appearance\.views\[0\] top-photo: cites unknown source receipt synthetic-missing/);
  assert.match(issues(v => (v[0].target = 'bottom')), /target must be one of top/);
  assert.match(issues(v => v.push({...structuredClone(v[0]), id: 'top-photo-2'})), /appearance\.views\[1\] top-photo-2: only one view may project onto top/);
  assert.match(issues(v => v[0].registration.imagePx.pop()), /registration needs four imagePx and four boardMm points/);
  assert.match(issues(v => (v[0].registration.boardMm[1] = [60, 50])), /registration target points must not have three on one line/);
  assert.match(issues(v => delete v[0].method), /method must say how the registration points were measured/);
  assert.match(validatePart({...syntheticPart(), appearance: {}}, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; '), /appearance\.views must be a list/);
  assert.match(issues(v => { v[0].registration.imagePx = [[2, 4], [30, 4], [2, 28], [30, 28]]; }), /registration points are crossed or mirrored/);
  assert.match(issues(v => { v[0].registration.imagePx = [[30, 4], [2, 4], [2, 28], [30, 28]]; }), /registration points are crossed or mirrored/);
});

await test('embedImages adds one image, texture and sampler per distinct image, and refuses materials it cannot texture', async () => {
  const photoMaterial = material('SYNTHETIC photo', [1, 1, 1]), copyMaterial = material('SYNTHETIC photo copy', [1, 1, 1]), plain = material('SYNTHETIC plain', [0.2, 0.2, 0.2]);
  const model = group('SYNTHETIC textured', [mesh('a', box([1, 1, 1]), photoMaterial), mesh('b', box([1, 1, 1], [2, 0, 0]), copyMaterial), mesh('c', box([1, 1, 1], [4, 0, 0]).deleteAttribute('uv'), plain)]);
  const glb = await exportGlb(model), png = syntheticPng(8, 8, 'SYNTHETIC texture');
  const both = [{material: 'SYNTHETIC photo', mimeType: 'image/png', bytes: png}, {material: 'SYNTHETIC photo copy', mimeType: 'image/png', bytes: png}];
  const out = embedImages(glb, both);
  assert.deepEqual(embedImages(glb, both), out);
  const {gltf, bin} = readGlb(out);
  assert.deepEqual([gltf.images.length, gltf.textures.length, gltf.samplers.length], [1, 1, 1]);
  assert.deepEqual(gltf.samplers[0], {magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071});
  assert.deepEqual(gltf.images[0].mimeType, 'image/png');
  const view = gltf.bufferViews[gltf.images[0].bufferView];
  assert.deepEqual(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength), png);
  for (const name of ['SYNTHETIC photo', 'SYNTHETIC photo copy']) assert.deepEqual(gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorTexture, {index: 0});
  assert.equal(gltf.materials.find(m => m.name === 'SYNTHETIC plain').pbrMetallicRoughness.baseColorTexture, undefined);
  const before = readGeometry(glb), after = readGeometry(out);
  assert.deepEqual(after.vertices(after.byName.get('b')), before.vertices(before.byName.get('b')));
  const one = material => [{material, mimeType: 'image/png', bytes: png}];
  assert.throws(() => embedImages(glb, one('SYNTHETIC missing')), /exactly one material named SYNTHETIC missing, not 0/);
  assert.throws(() => embedImages(glb, one('SYNTHETIC plain')), /Every primitive with material SYNTHETIC plain needs TEXCOORD_0/);
  assert.throws(() => embedImages(out, one('SYNTHETIC photo')), /Material SYNTHETIC photo already has a base colour texture/);
  assert.throws(() => embedImages(glb, [...one('SYNTHETIC photo'), ...one('SYNTHETIC photo')]), /Material SYNTHETIC photo is listed twice/);
  assert.throws(() => embedImages(glb, [{material: 'SYNTHETIC photo', mimeType: 'image/jpeg', bytes: png}]), /the bytes are not image\/jpeg/);
  assert.throws(() => embedImages(glb, [{material: 'SYNTHETIC photo', mimeType: 'image/webp', bytes: png}]), /only image\/png and image\/jpeg can be embedded/);
});

await test('A registration homography maps the four board points onto their photo points, and refuses three on one line', async () => {
  // SYNTHETIC: a projective map with a perspective term, sampled at four points and recovered from them.
  const truth = [2, 0.5, 10, -0.3, 1.5, 20, 0.001, 0.002, 1];
  const board = [[0, 0], [100, 0], [100, 80], [0, 80]], photo = board.map(p => projectPoint(truth, p));
  const h = homography(board, photo);
  near(h, truth, 1e-9);
  near(projectPoint(h, [37, 51]), projectPoint(truth, [37, 51]), 1e-9);
  const uv = viewUv({boardMm: board, imagePx: photo}, {width: 400, height: 200});
  near(uv(100, 80), [photo[2][0] / 400, photo[2][1] / 200], 1e-12);
  assert.throws(() => homography([[0, 0], [50, 0], [100, 0], [0, 80]], photo), /registration target points must not have three on one line/);
  assert.throws(() => homography(board, [photo[0], photo[0], photo[2], photo[3]]), /registration image points must not have three on one line/);
  assert.throws(() => homography(board.slice(0, 3), photo.slice(0, 3)), /registration needs exactly four point pairs/);
});

await test('part_render renders whole-part views and lists every capture under its model hash in evidence/renders.json', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const rendered = await executeTool('part_render', {job, views: ['front', 'side', 'rear_io']}, {roots: released});
  assert.deepEqual(rendered.captures.map(c => c.view + '/' + c.mode), ['front/beauty', 'front/geometry_only', 'side/beauty', 'side/geometry_only', 'rear_io/beauty', 'rear_io/geometry_only']);
  for (const c of rendered.captures) {
    const bytes = await readFile(path.join(job, c.renderFile));
    assert.equal(c.framing, 'whole_part');
    assert.equal(hash(bytes), c.renderSha256);
    assert.deepEqual([imageInfo(bytes).width, imageInfo(bytes).height, ...c.renderer.viewport], [1024, 1024, 1024, 1024]);
  }
  assert.equal(new Set(rendered.captures.map(c => c.renderSha256)).size, 6);
  const index = async () => readJson(path.join(job, L.renders));
  assert.equal((await index()).modelSha256, rendered.modelSha256);
  await executeTool('part_render', {job, interfaces: ['FAN1']}, {roots: released});
  assert.equal((await index()).captures.length, 9);
  const again = await executeTool('part_render', {job, views: ['front']}, {roots: released});
  assert.deepEqual(again.captures.map(c => c.renderSha256), rendered.captures.slice(0, 2).map(c => c.renderSha256));
  assert.equal((await index()).captures.length, 9);
  await assert.rejects(executeTool('part_render', {job, views: ['top']}, {roots: released}), /A motherboard has whole-part views front, side, rear_io, not top/);
});

// knowledge.json for the SYNTHETIC board, written before the review the way an agent would.
const writeKnowledge = async job => {
  const asset = await readJson(path.join(job, L.asset));
  await writeJson(path.join(job, L.knowledge), {assetId: asset.assetId, facts: [{id: 'jhdr1-pins', subject: 'JHDR1', predicate: 'pin_count', value: 10, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']}]});
  return asset;
};
// An answer to every rubric item of the verdict's target and feature, as a reviewer gives them. The fixture models'
// look dimensions cite no source at T2, so no item asked once per source (appliesWhen cited) applies.
const rubricAnswers = async ({target, feature}) => Object.fromEntries((await loadRubric()).filter(item => item.target === target && item.feature === feature && item.appliesWhen !== 'cited').map(item => [item.id, 'SYNTHETIC answer to ' + item.id]));
const partReview = async (job, input) => executeTool('part_review', {job, status: 'pass', reason: 'SYNTHETIC ' + input.feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-4', rubric: await rubricAnswers(input), ...input}, {roots: released});

await test('part_review records stamped verdicts on current renders, and the review and appearance gates pass on them alone', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  const ids = ['JHDR1', 'MH1', 'MH2'];
  await assert.rejects(partReview(job, {target: 'instance', feature: 'type', interfaceIds: ids, referenceSourceIds: ['front']}), /spec\/knowledge\.json is missing; run part_build and write spec\/knowledge\.json before the review/);
  await writeKnowledge(job);
  await assert.rejects(partReview(job, {target: 'instance', feature: 'type', interfaceIds: ids, referenceSourceIds: ['front']}), /Render work\/closeups\/JHDR1-mating_face\.png is not a part_render capture of the current output\/model\.glb; run part_render/);
  await executeTool('part_render', {job}, {roots: released});
  // FAN1 states a keying, so it is judged in a verdict of its own.
  for (const feature of ['type', 'position', 'orientation']) for (const interfaceIds of [ids, ['FAN1']]) await partReview(job, {target: 'instance', feature, interfaceIds, referenceSourceIds: ['front']});
  // Each job model's housing, with every feature its component.json lists, on the close-ups of the instances placing it.
  for (const [name, {component}] of Object.entries(FIXTURE_MODELS)) await partReview(job, {target: 'model', feature: 'housing', component: name, features: component.housingProfile.features, referenceSourceIds: ['front']});
  let report = await verify(job);
  assert.equal(gateOf(report, 'review').status, 'pass', gateOf(report, 'review').issues.join('; '));
  assert.match(gateOf(report, 'appearance').issues.join('; '), /Appearance review missing or stale/);
  await assert.rejects(partReview(job, {target: 'appearance', feature: 'silhouette', referenceSourceIds: ['front', 'side', 'rear']}), /Render work\/views\/front-beauty\.png is not a part_render capture/);
  await executeTool('part_render', {job, views: ['front', 'side', 'rear_io']}, {roots: released});
  await assert.rejects(partReview(job, {target: 'appearance', feature: 'silhouette', referenceSourceIds: ['front', 'side']}), /Cite a manufacturer_photo receipt with view rear_io for the rear_io comparison/);
  for (const feature of ['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness']) await partReview(job, {target: 'appearance', feature, referenceSourceIds: ['front', 'side', 'rear']});
  await assert.rejects(partReview(job, {target: 'detail', feature: 'markings', referenceSourceIds: ['front'], implementedBy: 'synthetic-missing'}), /implementedBy must name a node or material in model\.glb; synthetic-missing is neither/);
  let last;
  for (const feature of ['markings', 'surfacePattern', 'smallComponents', 'materialFinish']) last = await partReview(job, {target: 'detail', feature, referenceSourceIds: ['front'], implementedBy: 'body'});
  assert.deepEqual(last.pending, {instances: [], models: [], appearance: [], details: [], views: []});
  report = await verify(job);
  for (const id of ['review', 'appearance']) assert.equal(gateOf(report, id).status, 'pass', gateOf(report, id).issues.join('; '));
  const saved = await readJson(path.join(job, L.review));
  assert.deepEqual(saved.sockets.find(s => s.interfaceId === 'FAN1').features.type[0].reviewer, {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-4'});
  assert.deepEqual(saved.models.map(m => m.component + ':' + m.features.housing[0].features.map(f => f.modelledAs).join(',')), ['pin-header-2x5:mating-face', 'fan-4pin:mating-face,polarizing-ramp', 'mount-pad:mating-face']);
  assert.deepEqual(saved.appearance.comparisons.map(c => c.view + '/' + c.mode + ':' + c.referenceSourceId), ['front/beauty:front', 'front/geometry_only:front', 'side/beauty:side', 'side/geometry_only:side', 'rear_io/beauty:rear', 'rear_io/geometry_only:rear']);
  // A failing detail verdict withdraws the claim, so the appearance gate fails again.
  await partReview(job, {target: 'detail', feature: 'markings', status: 'fail', referenceSourceIds: ['front'], implementedBy: 'body'});
  assert.match(gateOf(await verify(job), 'appearance').issues.join('; '), /Detail missing source or implemented node\/material: markings/);
});

await test('part_review starts a new review when the model changes, and refuses what it cannot record', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await writeKnowledge(job);
  await executeTool('part_render', {job, interfaces: ['FAN1', 'JHDR1']}, {roots: released});
  const fan = extra => partReview(job, {target: 'instance', feature: 'type', interfaceIds: ['FAN1'], referenceSourceIds: ['front'], ...extra});
  const first = await fan();
  assert.equal(first.replacedStaleReview, false);
  assert.equal(first.pending.instances.length, 11);
  // A renders index of {} is treated as empty, so the citation is refused as not a current render.
  await writeFile(path.join(job, L.renders), JSON.stringify({}));
  await assert.rejects(fan(), /is not a part_render capture/);
  await executeTool('part_render', {job, interfaces: ['FAN1', 'JHDR1']}, {roots: released});
  // Empty renderFiles and close-ups of another interface are refused.
  await assert.rejects(fan({renderFiles: []}), /renderFiles must cite at least one close-up/);
  await assert.rejects(fan({renderFiles: ['work/closeups/JHDR1-mating_face.png']}), /JHDR1-mating_face\.png is a close-up of JHDR1, not FAN1/);
  await assert.rejects(fan({feature: 'pinCount'}), /An instance feature is one of type, position, orientation/);
  await assert.rejects(fan({interfaceIds: ['FAN9']}), /Unknown interface ID: FAN9/);
  await assert.rejects(fan({referenceSourceIds: ['synthetic-missing']}), /Cite the source receipts the renders were compared with; unknown: synthetic-missing/);
  await assert.rejects(fan({interfaceIds: ['FAN1', 'JHDR1'], renderFiles: ['work/closeups/FAN1-oblique.png']}), /renderFiles applies to one interface/);
  await assert.rejects(fan({status: 'not_applicable'}), /status must be pass or fail/);
  await assert.rejects(fan({target: 'skins'}), /target must be one of instance, appearance, detail, model/);
  await assert.rejects(executeTool('part_review', {job, target: 'instance', feature: 'type', status: 'pass', reason: 'x', reviewer: 'r', referenceSourceIds: ['front']}, {roots: released}), /Missing required argument: session/);
  await writeFile(path.join(job, closeupFile('FAN1', 'oblique')), syntheticPng(8, 8, 'SYNTHETIC changed render'));
  await assert.rejects(fan(), /Render work\/closeups\/FAN1-oblique\.png changed after part_render; run part_render/);
  // A rebuilt model makes the old review stale: the next verdict starts a new one.
  const part = syntheticPart();
  part.instances[1].placement.positionMm = [61, 0, 20];
  await writeJson(path.join(job, L.part), part);
  await runBuild(job, 'SYNTHETIC moved FAN1');
  await executeTool('part_render', {job, interfaces: ['FAN1']}, {roots: released});
  const second = await fan({feature: 'position'});
  assert.equal(second.replacedStaleReview, true);
  // The review lock prevents concurrent writes: review.json is unchanged while the lock is held.
  await writeFile(path.join(job, L.reviewLock), '');
  const reviewBefore = await readFile(path.join(job, L.review), 'utf8');
  await assert.rejects(fan({feature: 'orientation'}), /Job review for .* is locked; retry/);
  assert.equal(await readFile(path.join(job, L.review), 'utf8'), reviewBefore);
  await unlink(path.join(job, L.reviewLock));
  await fan({feature: 'orientation'});
  const saved = await readJson(path.join(job, L.review));
  assert.deepEqual(saved.sockets.map(s => s.interfaceId + ':' + Object.keys(s.features).join(',')), ['FAN1:position,orientation']);
});

// SYNTHETIC body parts for the 120 x 100 mm test board, and helpers for reading them back.
const syntheticHoles = (sources = ['manual']) => ({instances: ['MH1', 'MH2'], diameterMm: 3.2, method: 'SYNTHETIC drill table', sources});
const buildWith = (part, images = new Map()) => generate({part, partSha256: 'f'.repeat(64), layout: L, sources: SYNTHETIC_RECEIPTS, components, images});
const partIssues = part => validatePart(part, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).join('; ');
const boundsMm = (geometry, name) => {
  const box = bounds(geometry.vertices(geometry.byName.get(name)));
  return [...box.min, ...box.max].map(v => v * 1000);
};
const shoelace = points => Math.abs(points.reduce((sum, [x, z], i) => sum + x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * z, 0)) / 2;
const triangleArea = ([a, b, c]) => {
  const [ux, uz, vx, vz] = [b[0] - a[0], b[2] - a[2], c[0] - a[0], c[2] - a[2]].map(v => v * 1000);
  return Math.abs(ux * vz - uz * vx) / 2;
};

await test('The board outline takes rounded corners and holes drilled at named instances, and refuses holes off the board', async () => {
  const part = syntheticPart();
  part.body.outlineMm.cornerRadiusMm = 3;
  part.body.holes = syntheticHoles();
  assert.equal(partIssues(part), '');
  const geometry = readGeometry((await buildWith(part))[L.glb]);
  near(boundsMm(geometry, 'body'), [0, -1.6, 0, 120, 0, 100], 1e-4);
  // The top face is the rounded outline less two 32-sided holes of radius 1.6 mm, one at each instance's (x, z).
  const body = geometry.byName.get('body');
  const topFace = geometry.triangles(body).filter(t => t.vertices.every(v => Math.abs(v[1]) < 1e-9));
  near([topFace.reduce((sum, t) => sum + triangleArea(t.vertices), 0)], [shoelace(roundedRect(60, 50, 120, 100, 3)) - 2 * shoelace(circle(0, 0, 1.6))], 0.01);
  for (const [x, z] of [[5, 5], [115, 95]]) {
    const distances = geometry.vertices(body).map(v => Math.hypot(v[0] * 1000 - x, v[2] * 1000 - z));
    assert.ok(distances.every(d => d > 1.6 - 1e-4), 'a body vertex lies inside the hole at ' + x + ', ' + z);
    assert.ok(distances.some(d => Math.abs(d - 1.6) < 1e-4), 'no hole wall at ' + x + ', ' + z);
  }
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited.body);
    return partIssues(edited);
  };
  assert.match(issues(b => (b.outlineMm.cornerRadiusMm = 50)), /body\.outlineMm\.cornerRadiusMm must be at least 0 and less than half the width and the depth/);
  assert.match(issues(b => (b.holes.instances = ['MH9'])), /body\.holes names unknown instance MH9/);
  assert.match(issues(b => (b.holes.instances = ['MH1', 'MH1'])), /body\.holes\.instances must not repeat an instance/);
  assert.match(issues(b => (b.holes.diameterMm = 12)), /body\.holes: the hole at MH1 runs off the board outline/);
  assert.match(issues(b => (b.holes.diameterMm = 0)), /body\.holes\.diameterMm must be positive/);
  assert.match(issues(b => delete b.holes.method), /body\.holes\.method must say how the holes were measured/);
  assert.match(issues(b => (b.holes.sources = [])), /body\.holes\.sources needs at least one source receipt ID/);
});

const syntheticFeatures = () => [
  {id: 'BLOCK1', outlineMm: [[70, 40], [90, 40], [90, 60], [70, 60]], baseMm: 0, heightMm: 4, material: 'epoxy', method: 'SYNTHETIC outline', sources: ['front']},
  {id: 'SINK1', outlineMm: [[20, 60], [50, 60], [50, 90], [20, 90]], baseMm: 0, heightMm: 10, material: 'aluminum', method: 'SYNTHETIC outline', sources: ['front'],
    fins: {pitchMm: 2, thicknessMm: 0.5, capMm: 3, coreScale: [0.9, 0.8], coreHeightMm: 9}}
];
const materialsOf = (gltf, name) => gltf.meshes[gltf.nodes.find(n => n.name === name).mesh].primitives.map(p => gltf.materials[p.material].name);
const primitive = (gltf, name, index) => gltf.meshes[gltf.nodes.find(n => n.name === name).mesh].primitives[index];

await test('Body features rise from the board with material sides, photo tops and optional fins', async () => {
  const part = {...syntheticPart(), appearance: syntheticAppearance()};
  part.body.features = syntheticFeatures();
  assert.equal(partIssues(part), '');
  const files = await buildWith(part, syntheticImages('front'));
  const {gltf, bin} = readGlb(files[L.glb]);
  const geometry = readGeometry(files[L.glb]);
  near(boundsMm(geometry, 'feature:BLOCK1'), [70, 0, 40, 90, 4, 60], 1e-4);
  near(boundsMm(geometry, 'feature:SINK1'), [20, 7, 60, 50, 10, 90], 1e-4);
  // SINK1's core is its outline scaled by 0.9 and 0.8 about the vertex average (35, 75), 9 mm tall; fins sit at 2, 4 and 6 mm.
  const fins = geometry.vertices(geometry.byName.get('feature:SINK1:fins')).map(v => v.map(c => c * 1000));
  assert.deepEqual([...new Set(fins.map(v => Math.round(v[1] * 1000) / 1000))].sort((a, b) => a - b), [0, 2, 2.5, 4, 4.5, 6, 6.5, 9]);
  const coreTop = bounds(fins.filter(v => Math.abs(v[1] - 9) < 1e-4));
  near([...coreTop.min, ...coreTop.max], [21.5, 9, 63, 48.5, 9, 87], 1e-4);
  assert.deepEqual(materialsOf(gltf, 'feature:BLOCK1'), ['package-encapsulant', 'feature-top-photo', 'package-encapsulant']);
  assert.deepEqual(materialsOf(gltf, 'feature:SINK1:fins'), ['machined-aluminum']);
  // The front photo is embedded once and shared by the board top and the feature tops, which take the same UVs.
  assert.equal(gltf.images.length, 1);
  for (const name of ['board-top-photo', 'feature-top-photo']) assert.deepEqual(gltf.materials.find(m => m.name === name).pbrMetallicRoughness.baseColorTexture, {index: 0});
  const top = primitive(gltf, 'feature:BLOCK1', 1), positions = readAccessor(gltf, bin, top.attributes.POSITION), uvs = readAccessor(gltf, bin, top.attributes.TEXCOORD_0);
  for (const index of readAccessor(gltf, bin, top.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([y], [4], 1e-5);
    near(uvs[index], [(2 + (28 * x) / 120) / 32, (4 + (24 * z) / 100) / 32], 1e-6);
  }
  assert.deepEqual(parsed(files)[L.model].layers, {appearance: ['body', 'features'], interfaces: ['interfaces']});
  // Without a photo a feature keeps its material on every face.
  const plain = syntheticPart();
  plain.body.features = syntheticFeatures();
  assert.deepEqual(materialsOf(readGlb((await buildWith(plain))[L.glb]).gltf, 'feature:BLOCK1'), ['package-encapsulant']);
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited.body.features);
    return partIssues(edited);
  };
  assert.match(issues(f => (f[0].material = 'chrome')), /body\.features\[0\] BLOCK1: material must be one of aluminum, can, epoxy, nickel/);
  assert.match(issues(f => (f[1].id = 'BLOCK1')), /body\.features\[1\] BLOCK1: duplicate feature id/);
  assert.match(issues(f => f[0].outlineMm.splice(2)), /body\.features\[0\] BLOCK1: outlineMm needs at least three \[x, z\] points/);
  assert.match(issues(f => (f[0].heightMm = 0)), /body\.features\[0\] BLOCK1: baseMm must be a number and heightMm positive/);
  assert.match(issues(f => (f[1].fins.capMm = 10)), /body\.features\[1\] SINK1: fins need positive pitchMm, thicknessMm below pitchMm, capMm below heightMm/);
  assert.match(issues(f => delete f[0].method), /body\.features\[0\] BLOCK1: method must say how the feature was measured/);
  assert.match(issues(f => (f[0].sources = ['synthetic-missing'])), /body\.features\[0\] BLOCK1\.sources cites unknown source receipt synthetic-missing/);
  // Every FEATURE_MATERIALS entry must have a side material in the generator; they must not diverge.
  for (const m of FEATURE_MATERIALS) assert.ok(m in SIDE_MATERIALS, 'No side material for FEATURE_MATERIALS entry: ' + m);
});

const syntheticShield = (sources = ['rear']) => ({
  faceXMm: -2, thicknessMm: 0.5, outlineMm: [[10, -12], [90, -12], [90, 2], [10, 2]],
  apertures: [{id: 'J1', outlineMm: [[20, -8], [30, -8], [30, -2], [20, -2]]}], method: 'SYNTHETIC shield outline', sources
});
const syntheticRearView = () => ({
  id: 'rear-photo', source: 'rear', target: 'rear', method: 'SYNTHETIC: shield corners picked in the synthetic rear photo',
  registration: {imagePx: [[2, 8], [30, 8], [30, 24], [2, 24]], boardMm: [[10, -12], [90, -12], [90, 2], [10, 2]]}
});

await test('A rear view textures the outer face of the rear I/O shield, which has the port apertures cut through it', async () => {
  const part = {...syntheticPart(), appearance: {views: [syntheticRearView()]}};
  part.body.rearShield = syntheticShield();
  assert.equal(partIssues(part), '');
  const files = await buildWith(part, syntheticImages('rear'));
  const {gltf, bin} = readGlb(files[L.glb]);
  near(boundsMm(readGeometry(files[L.glb]), 'rear-shield'), [-2, -2, 10, -1.5, 12, 90], 1e-4);
  assert.deepEqual(materialsOf(gltf, 'rear-shield'), ['nickel-plating', 'rear-shield-photo', 'nickel-plating']);
  // The outer face lies at x = faceXMm and maps (z, -y) through the registration: z 10..90 -> 2..30 px, -y -12..2 -> 8..24 px of 32.
  const face = primitive(gltf, 'rear-shield', 1), positions = readAccessor(gltf, bin, face.attributes.POSITION), uvs = readAccessor(gltf, bin, face.attributes.TEXCOORD_0);
  const outer = [];
  for (const index of readAccessor(gltf, bin, face.indices)) {
    const [x, y, z] = positions[index].map(v => v * 1000);
    near([x], [-2], 1e-5);
    near(uvs[index], [(2 + (28 * (z - 10)) / 80) / 32, (8 + (16 * (12 - y)) / 14) / 32], 1e-6);
    outer.push([z, -y]);
  }
  // Aperture J1 (z 20..30, -y -8..-2) is open: its corners are on the face and no face vertex lies inside it.
  for (const [s, t] of [[20, -8], [30, -8], [30, -2], [20, -2]]) assert.ok(outer.some(p => Math.hypot(p[0] - s, p[1] - t) < 1e-4), 'aperture corner ' + s + ', ' + t);
  assert.ok(outer.every(([s, t]) => !(s > 20 + 1e-4 && s < 30 - 1e-4 && t > -8 + 1e-4 && t < -2 - 1e-4)));
  assert.deepEqual(parsed(files)[L.model].layers, {appearance: ['body', 'rear-shield'], interfaces: ['interfaces']});
  // With a top view as well, the front and rear photos are two images.
  const both = {...part, appearance: {views: [...syntheticAppearance().views, syntheticRearView()]}};
  assert.equal(readGlb((await buildWith(both, new Map([...syntheticImages('front'), ...syntheticImages('rear')])))[L.glb]).gltf.images.length, 2);
  // A keystone registration of the rear photo is refused, as for the top photo.
  const keystone = structuredClone(part);
  keystone.appearance.views[0].registration.imagePx = [[14, 8], [18, 8], [30, 24], [2, 24]];
  await assert.rejects(buildWith(keystone, syntheticImages('rear')), /Appearance view rear-photo needs perspective/);
  const issues = edit => {
    const edited = structuredClone(part);
    edit(edited);
    return partIssues(edited);
  };
  assert.match(issues(p => delete p.body.rearShield), /appearance\.views\[0\] rear-photo: target rear needs body\.rearShield/);
  assert.match(issues(p => p.body.rearShield.apertures.push(structuredClone(p.body.rearShield.apertures[0]))), /body\.rearShield\.apertures\[1\] J1: duplicate aperture id/);
  assert.match(issues(p => (p.body.rearShield.thicknessMm = 0)), /body\.rearShield needs a faceXMm, a positive thicknessMm and an outlineMm of at least three \[z, -y\] points/);
  assert.match(issues(p => (p.body.rearShield.sources = ['synthetic-missing'])), /body\.rearShield\.sources cites unknown source receipt synthetic-missing/);
});

await test('asset.json lists every source the part cites, the photos embedded in model.glb among them', async () => {
  const sourceIds = async (part, images) => JSON.parse((await buildWith(part, images))[L.asset].toString('utf8')).sources.map(s => s.id).filter(id => !id.startsWith('lib:'));
  assert.deepEqual(await sourceIds(syntheticPart()), ['manual', 'front', 'side']);
  const viewed = {...syntheticPart(), appearance: syntheticAppearance()};
  viewed.appearance.views[0].source = 'rear';
  const featured = syntheticPart(), drilled = syntheticPart(), shielded = syntheticPart();
  featured.body.features = [{...syntheticFeatures()[0], sources: ['rear']}];
  drilled.body.holes = syntheticHoles(['rear']);
  shielded.body.rearShield = syntheticShield(['rear']);
  for (const [part, images] of [[viewed, syntheticImages('rear')], [featured], [drilled], [shielded]]) {
    assert.deepEqual(await sourceIds(part, images), ['manual', 'front', 'rear', 'side']);
  }
});

await test('View UVs must be finite wherever they are assigned', async () => {
  const uv = viewUv(syntheticAppearance().views[0].registration, {width: 0, height: 32});
  assert.throws(() => uv(60, 50), /Appearance UV at \(60, 50\) is not finite; check the registration and the image size/);
  const side = material('SYNTHETIC side', [0.1, 0.1, 0.1]), photo = material('SYNTHETIC photo', [1, 1, 1]);
  const top = {material: photo, uv: () => [Number.NaN, 0], viewId: 'top-photo'};
  assert.throws(() => boardBody({width: 120, depth: 100, thickness: 1.6, sideMaterial: side, top}), /Appearance view top-photo gives a non-finite UV on body; check its registration and image size/);
});

// This test pins the rule's constants, so it uses the real ATX 2.2 Figure 3 numbers. It is the one stated exception
// to the synthetic-only suite. The PDF itself is never used; the gate tests below use a SYNTHETIC stand-in.
await test('The ATX rule takes the Figure 3 holes from datum A and passes a board built to 3.1 in inches or in millimetres', async () => {
  // Hand-computed from ATX 2.2 Figure 3: datum A is 0.400 in from the rear edge and 0.650 in from the slot-end edge.
  const expected = {A: [10.16, 288.29], C: [10.16, 163.83], F: [33.02, 6.35], G: [165.1, 288.29], H: [165.1, 163.83], J: [165.1, 6.35], K: [237.49, 288.29], L: [237.49, 163.83], M: [237.49, 6.35]};
  const centres = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 304.8});
  assert.deepEqual(Object.keys(centres), Object.keys(expected));
  for (const [letter, centre] of Object.entries(expected)) near(centres[letter], centre, 1e-9);
  const board = (width, depth) => ({min: [0, -1.6, 0], max: [width, 0, depth]});
  const on = (holes, letters) => letters.map(letter => ({id: 'MH_' + letter, centreMm: holes[letter]}));
  const letters = Object.keys(expected);
  assert.deepEqual(measureAtx({outline: board(243.84, 304.8), claims: on(centres, letters)}), {issues: [], verified: letters.map(l => 'MH_' + l), holes: Object.fromEntries(letters.map(l => [l, 'MH_' + l]))});
  assert.deepEqual(measureAtx({outline: board(244, 305), claims: on(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 305}), ['A', 'M'])}).verified, ['MH_A', 'MH_M']);
  // Bypass attempts: 0.05 mm off its hole, on hole B (no longer used), two on one hole, and a board 4.8 mm short.
  const atx = claims => measureAtx({outline: board(243.84, 304.8), claims});
  assert.deepEqual(atx([{id: 'MH1', centreMm: [centres.A[0] + 0.05, centres.A[1]]}]), {issues: ['MH1 is 0.0500 mm from ATX hole A (tolerance 0.01 mm)'], verified: [], holes: {}});
  assert.deepEqual(atx([{id: 'MH1', centreMm: [10.16, 304.8 - 25.4 * (0.65 + 3.1)]}]).issues, ['MH1 is 45.7200 mm from ATX hole C (tolerance 0.01 mm)']);
  assert.deepEqual(atx([{id: 'MH1', centreMm: centres.M}, {id: 'MH2', centreMm: centres.M}]).issues, ['MH2 and MH1 both sit on ATX hole M']);
  assert.deepEqual(atx([{id: 'MH1', centreMm: null}]).issues, ['MH1 has no interface node to measure']);
  const short = measureAtx({outline: board(243.84, 300), claims: on(atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: 300}), ['A'])});
  assert.deepEqual(short, {issues: ['ATX board depth (z) is 300.0000 mm, expected 304.8 mm (tolerance 0.25 mm)'], verified: [], holes: {A: 'MH_A'}});
  assert.deepEqual(kindRules.map(rule => [rule.id, rule.source]), [['atx', 'lib:atx-specification-2-2']]);
  assert.equal(ATX.source, 'lib:atx-specification-2-2');
});

// A SYNTHETIC ATX board in its own library: the syntheticPart headers on a 243.84 x 304.8 mm board, MH1 on ATX hole
// A and MH2, on the bottom side, on M. The outline and both mounts cite the job receipt atx, a copy in resources/ of
// the library's stand-in for lib:atx-specification-2-2. The stand-in is a sentence, not the specification.
const atxRoots = resolveRoots(await createLibrary());
await releaseStandards(atxRoots);
const atxStandIn = path.join(path.dirname(atxRoots.libraryRoot), 'atx-stand-in.pdf');
await writeFile(atxStandIn, 'SYNTHETIC stand-in for lib:atx-specification-2-2 in software tests; not the ATX specification');
await executeTool('library_source_import', {id: 'atx-specification-2-2', kind: 'standard', title: 'SYNTHETIC ATX specification stand-in', locator: 'SYNTHETIC Figure 3', license: 'restricted', path: atxStandIn}, {roots: atxRoots});
function atxPart({formFactor = 'ATX', depth = 304.8, offsetMm = 0} = {}) {
  const part = syntheticPart();
  part.identity.formFactor = formFactor;
  Object.assign(part.body.outlineMm, {width: 243.84, depth, tier: 'T2', sources: ['atx', 'manual']});
  const holes = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: depth});
  const [mh1, mh2] = part.instances.filter(i => i.id.startsWith('MH'));
  mh1.placement.positionMm = [holes.A[0] + offsetMm, 0, holes.A[1]];
  mh2.placement.positionMm = [holes.M[0], -1.6, holes.M[1]];
  for (const mount of [mh1, mh2]) mount.evidence.position = {tier: 'T2', sources: ['atx'], locator: 'SYNTHETIC ATX Figure 3'};
  return part;
}
async function atxJob(part, {roots = atxRoots, file = atxStandIn} = {}) {
  const job = await createBuildJob(roots, {part, measure: false});
  await executeTool('source_import', {job, id: 'atx', kind: 'standard', path: file, locator: 'SYNTHETIC ATX Figure 3'}, {roots});
  // The headers are measured on the photo; the mounts cite the standard, so the kind rule places them.
  await measureFixturePlacements(job, {roots});
  await runBuild(job, 'SYNTHETIC ATX build', roots);
  return job;
}

await test('A position citing the ATX specification counts as T2 only while the measured gate finds it on its ATX hole', async () => {
  const onHoles = await atxJob(atxPart());
  assert.deepEqual((await gatesOf(onHoles, atxRoots)).measured, {
    JHDR1: {contacts: 'pass', frames: 'pass'}, FAN1: {contacts: 'pass', frames: 'pass'},
    MH1: {contacts: 'pass', frames: 'pass', placement: 'pass'}, MH2: {contacts: 'pass', frames: 'pass', placement: 'pass'}
  });
  await reviewTieredJob(onHoles);
  const passing = await verify(onHoles, atxRoots);
  assert.equal(passing.ready, true, JSON.stringify(passing.gates.filter(g => g.status !== 'pass')));
  // The kind rule dimensions the mounts from the standard (T2); the headers are measured on the photo (T0, D9).
  assert.deepEqual(passing.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T2', MH2: 'T2'});
  // Bypass attempt: MH1 claims the standard from 0.05 mm away. Its placement counts as T0 and the measured gate fails.
  const off = await atxJob(atxPart({offsetMm: 0.05}));
  await reviewTieredJob(off);
  const failing = await verify(off, atxRoots);
  assert.deepEqual(gateOf(failing, 'measured').issues, ['kind rule atx: MH1 is 0.0500 mm from ATX hole A (tolerance 0.01 mm)']);
  assert.deepEqual(failing.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T1', MH1: 'T1', MH2: 'T2'});
  assert.match(failing.tiers.details.MH1.missing.T2.join('; '), /instance tier T0 is below T2 \(shape T2, placement T0\)/);
  assert.equal(failing.ready, false);
});

await test('The ATX rule fails a citation from a board that is not ATX, a board of the wrong size and a library without the standard', async () => {
  const measuredIssues = async job => issuesOf(await gatesOf(job, atxRoots), 'measured');
  const outside = what => 'kind rule atx: ' + what + ' cites lib:atx-specification-2-2, but the rule covers only boards with identity.formFactor "ATX"';
  assert.equal(await measuredIssues(await atxJob(atxPart({formFactor: null}))), ['body.outlineMm', 'MH1 position', 'MH2 position'].map(outside).join('; '));
  const short = await atxJob(atxPart({depth: 300}));
  assert.equal(await measuredIssues(short), 'kind rule atx: ATX board depth (z) is 300.0000 mm, expected 304.8 mm (tolerance 0.25 mm)');
  assert.equal((await gatesOf(short, atxRoots)).measured.MH1.placement, 'fail');
  // A receipt is the standard by its bytes, not its name: other bytes under the ID atx make no ATX claim.
  const otherBytes = path.join(path.dirname(atxRoots.libraryRoot), 'not-atx.pdf');
  await writeFile(otherBytes, 'SYNTHETIC document that is not the ATX stand-in');
  // With no kind rule to dimension them, the mounts' positions are unmeasured, so they fail the gate and count as T0.
  const unrelated = await atxJob(atxPart({offsetMm: 0.05}), {file: otherBytes});
  assert.equal(await measuredIssues(unrelated), ['MH1', 'MH2'].map(id => id + ' position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard').join('; '));
  assert.equal((await gatesOf(unrelated, atxRoots)).measured.MH1.placement, 'fail');
  // The rule cannot run, so nothing dimensions the mounts either.
  const missing = await atxJob(atxPart(), {roots: released});
  assert.equal(issuesOf(await gatesOf(missing), 'measured'), ['kind rule atx: Library source lib:atx-specification-2-2 is not in library/sources/index.json', ...['MH1', 'MH2'].map(id => id + ' position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard')].join('; '));
});

await test('A tiered appearance verdict or detail with a malformed stamp fails the appearance gate', async () => {
  const job = await reviewedJob();
  const appearanceGate = async () => gateOf(await audit(job, await stateOf(job), released), 'appearance');
  assert.equal((await appearanceGate()).status, 'pass', (await appearanceGate()).issues.join('; '));
  const file = path.join(job, L.review);
  const review = await readJson(file);
  // Bypass attempts: a hand-written pass without a session, and a detail claimed by an unknown reviewer type.
  review.appearance.features.silhouette = {status: 'pass', reason: 'SYNTHETIC hand-written pass', reviewer: {type: 'human', id: 'synthetic-forger'}};
  review.appearance.details[0].reviewer = {type: 'synthetic-robot', id: 'x', session: 'y'};
  await writeJson(file, review);
  const gate = await appearanceGate();
  assert.equal(gate.status, 'fail');
  assert.match(gate.issues.join('; '), /appearance\/silhouette: each verdict needs reviewer \{type: human\|agent, id, session\}/);
  assert.match(gate.issues.join('; '), /appearance detail markings: each verdict needs reviewer \{type: human\|agent, id, session\}/);
});

await test('A kind rule that throws, or a body with no vertices, fails the measured gate instead of throwing', async () => {
  // SYNTHETIC generator: the motherboard generator with three invented kind rules on the fixture library source.
  // Generator code in a tempRoot in the OS temp folder: loadGenerator registers the resolve hook for its imports.
  const generatorsRoot = await tempRoot('pc-synthetic-generators-');
  await mkdir(path.join(generatorsRoot, 'motherboard'));
  const real = new URL('../generators/motherboard/generate.mjs', import.meta.url).href;
  const rule = (id, applies, measure) => '{id: ' + JSON.stringify(id) + ", source: 'lib:synthetic-header-drawing', scope: 'SYNTHETIC boards', applies: " + applies + ', measure: ' + measure + '}';
  await writeFile(path.join(generatorsRoot, 'motherboard', 'generate.mjs'), [
    '// SYNTHETIC test generator: the motherboard generator with kind rules that fail in every way.',
    'export {generator, generate} from ' + JSON.stringify(real) + ';',
    'export const kindRules = [',
    '  ' + rule('synthetic-measure-throws', '() => true', "() => { throw Error('SYNTHETIC measure failure'); }") + ',',
    '  ' + rule('synthetic-applies-throws', "() => { throw Error('SYNTHETIC applies failure'); }", '() => ({issues: [], verified: []})') + ',',
    '  ' + rule('synthetic-ok', '() => true', '() => ({issues: [], verified: []})'),
    '];',
    ''
  ].join('\n'));
  const roots = {...released, generatorsRoot};
  const job = await builtJob();
  const measured = async () => (await buildGates(job, await stateOf(job), roots)).gates.find(g => g.id === 'measured');
  assert.deepEqual((await measured()).issues, ['kind rule synthetic-measure-throws: measure() failed: SYNTHETIC measure failure', 'kind rule synthetic-applies-throws: applies() failed: SYNTHETIC applies failure']);
  // Strip every mesh from the body subtree: the rules that apply have no outline to measure.
  await editGlb(job, gltf => {
    const strip = index => {
      delete gltf.nodes[index].mesh;
      for (const child of gltf.nodes[index].children ?? []) strip(child);
    };
    strip(gltf.nodes.findIndex(n => n.name === 'body'));
  });
  const empty = await measured();
  assert.equal(empty.status, 'fail');
  assert.deepEqual(empty.issues.filter(i => /^kind rule/.test(i)), [
    'kind rule synthetic-measure-throws: ' + L.glb + ' body has no vertices to measure',
    'kind rule synthetic-applies-throws: applies() failed: SYNTHETIC applies failure',
    'kind rule synthetic-ok: ' + L.glb + ' body has no vertices to measure'
  ]);
});

await test('A recorded appearance detail cites the first manufacturer_photo among the cited receipts', async () => {
  const job = await createBuildJob(released);
  await runBuild(job);
  await writeKnowledge(job);
  await executeTool('part_render', {job, views: ['front', 'side', 'rear_io']}, {roots: released});
  await partReview(job, {target: 'detail', feature: 'markings', referenceSourceIds: ['manual', 'side', 'front'], implementedBy: 'body'});
  const saved = await readJson(path.join(job, L.review));
  assert.equal(saved.appearance.verdicts.markings[0].referenceSourceId, 'side');
  assert.equal(saved.appearance.details.find(d => d.kind === 'markings').referenceSourceId, 'side');
  await assert.rejects(partReview(job, {target: 'detail', feature: 'surfacePattern', referenceSourceIds: ['manual'], implementedBy: 'body'}), /Cite the manufacturer_photo receipt that shows the surfacePattern detail/);
});

await test('A position citing a reconstruction is a measured issue, and its placement counts as T0', async () => {
  const job = await createBuildJob(released);
  await writeFile(path.join(job, L.resources, 'old-model.json'), 'SYNTHETIC earlier model registration; not evidence');
  await executeTool('source_attach', {job, id: 'old-model', kind: 'reconstruction', file: resourceFile('old-model', '.json'), locator: 'SYNTHETIC earlier model'});
  // FAN1 keeps its placement measurement and also cites the earlier model.
  const file = path.join(job, L.part), part = await readJson(file);
  part.instances[1].evidence.position.sources.push('old-model');
  await writeJson(file, part);
  const built = await runBuild(job);
  assert.equal(built.built, true);
  const gates = await gatesOf(job);
  assert.equal(issuesOf(gates, 'measured'), 'FAN1 position cites old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension');
  assert.deepEqual(gates.measured.FAN1, {contacts: 'pass', frames: 'pass', placement: 'fail'});
  assert.equal(gates.measured.JHDR1.placement, undefined);
});

await test('An appearance view may cite a photo_register registration: the build takes its fitted quad and pins the file in the manifest', async () => {
  const job = await createBuildJob(released, {measure: false});
  const registration = await registerFixturePhoto(job, {roots: released});
  const writePart = views => writeJson(path.join(job, L.part), {...syntheticPart(), appearance: {views}});
  const view = {id: 'top-photo', source: 'top', target: 'top', method: 'SYNTHETIC: photo_register top-board', registrationId: 'top-board'};
  await writePart([view]);
  assert.equal((await runBuild(job, 'SYNTHETIC registered top photo')).built, true);
  const manifest = () => readJson(path.join(job, L.manifest));
  const registrationFile = path.join(job, L.registrations, 'top-board.json');
  assert.deepEqual((await manifest()).registrations, [{id: 'top-board', sha256: hash(await readFile(registrationFile))}]);
  // The same quad given inline builds the same model.glb, and a manifest with no registrations key.
  const glb = hash(await readFile(path.join(job, L.glb)));
  const {registrationId, ...inline} = view;
  await writePart([{...inline, registration: registrationQuad(registration)}]);
  await runBuild(job, 'SYNTHETIC inline quad');
  assert.equal(hash(await readFile(path.join(job, L.glb))), glb);
  assert.equal('registrations' in await manifest(), false);
  for (const [views, pattern] of [
    [[{...view, source: 'front'}], /Appearance view top-photo cites registration top-board, which registers top onto top, not front onto top/],
    [[{...view, registrationId: 'elsewhere'}], /Registration elsewhere is not in evidence\/registrations\/; register the photo with photo_register/],
    [[{...view, registration: registrationQuad(registration)}], /Appearance view top-photo gives both registration and registrationId; cite the registration only/]
  ]) {
    await writePart(views);
    await assert.rejects(runBuild(job, 'SYNTHETIC refused view'), pattern);
  }
  // A registration file changed after part_build: the rebuild gate names it.
  await writePart([view]);
  await runBuild(job, 'SYNTHETIC registered again');
  await writeJson(registrationFile, {...await readJson(registrationFile), note: 'SYNTHETIC hand edit'});
  assert.match(issuesOf(await gatesOf(job), 'rebuild'), /registrations\/top-board\.json changed after the last part_build; run part_build/);
});

await test('part_build checks each position against its placement measurement, and a position measured on a photo is T0', async () => {
  const job = await createBuildJob(released);
  assert.equal((await runBuild(job)).built, true);
  const file = path.join(job, L.part), measuredPart = await readJson(file);
  assert.deepEqual(measuredPart.instances.map(i => [i.id, i.evidence.position.tier, i.evidence.position.measurementId]), [['JHDR1', 'T0', 'pm-1'], ['FAN1', 'T0', 'pm-2'], ['MH1', 'T0', 'pm-3'], ['MH2', 'T0', 'pm-4']]);
  assert.equal(gateOf(await gatesOf(job), 'measured').status, 'pass');
  // The rules on edited copies of part.json, against the built model and the recorded measurements.
  const geometry = readGeometry(await readFile(path.join(job, L.glb)));
  const check = async (edit, kindRuled = new Set()) => {
    const part = structuredClone(measuredPart);
    edit(Object.fromEntries(part.instances.map(i => [i.id, i])));
    return placementIssues({root: job, state: await stateOf(job), resolved: {part}, geometry, kindRuled});
  };
  assert.deepEqual(await check(() => {}), {issues: [], failed: []});
  // D9: a measured position is T0 whatever tier it states, and stating more is a measured issue.
  assert.deepEqual(await check(p => { p.JHDR1.evidence.position.tier = 'T2'; }), {issues: ['JHDR1 position is measured on a photo, so its tier is T0, not T2'], failed: ['JHDR1']});
  assert.deepEqual((await check(p => { p.JHDR1.placement.positionMm = [20.5, 0, 15]; })).issues, ['JHDR1 position (x, z) [20.5, 15] is 0.5000 mm from placement measurement pm-1 centre [20, 15] (tolerance 0.01 mm)']);
  // A rectangle cannot tell 0° from 180°, and the rotation may round to the board grid within the axis uncertainty.
  assert.deepEqual((await check(p => { p.JHDR1.placement.rotationDeg = 270; })).issues, []);
  assert.deepEqual((await check(p => { p.FAN1.placement.rotationDeg = 3; })).issues, []);
  assert.deepEqual((await check(p => { p.FAN1.placement.rotationDeg = 90; })).issues, ['FAN1 rotation 90° does not match placement measurement pm-2: its long axis (local x) is at 0° ± 5.7106°, so rotationDeg is 0 or 180']);
  // A round hole has no long axis, so any rotation matches.
  assert.deepEqual((await check(p => { p.MH1.placement.rotationDeg = 45; })).issues, []);
  const unmeasured = p => { delete p.JHDR1.evidence.position.measurementId; };
  assert.deepEqual((await check(unmeasured)).issues, ['JHDR1 position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard']);
  assert.deepEqual(await check(unmeasured, new Set(['JHDR1'])), {issues: [], failed: []}, 'a kind rule dimensions it');
  assert.deepEqual((await check(p => { p.JHDR1.evidence.position.measurementId = 'pm-9'; })).issues, ['JHDR1 position cites placement measurement pm-9, which is not in ' + L.placements]);
  assert.deepEqual((await check(p => { p.JHDR1.evidence.position.measurementId = 'pm-2'; })).issues, ['JHDR1 position cites placement measurement pm-2, which measures FAN1']);
  // A malformed measurements file is a gate issue, never a throw (spec §10).
  const placementsFile = path.join(job, L.placements), recorded = await readFile(placementsFile);
  await writeFile(placementsFile, '{SYNTHETIC not json');
  const broken = await check(() => {});
  assert.match(broken.issues[0], /^evidence\/measurements\/placements\.json cannot be read: /);
  assert.deepEqual(broken.failed, ['JHDR1', 'FAN1', 'MH1', 'MH2']);
  await writeFile(placementsFile, recorded);
  // A registration that cannot be read is reported as such, not as a registration made on another version.
  const registrationId = JSON.parse(recorded).placements[0].registrationId;
  const registrationAt = path.join(job, L.registrations, registrationId + '.json'), registration = await readFile(registrationAt);
  await writeFile(registrationAt, '{SYNTHETIC not json');
  assert.match((await check(() => {})).issues.find(i => i.startsWith('JHDR1 ')), new RegExp('^JHDR1 placement measurement pm-1 cites registration ' + registrationId + ', which cannot be read: '));
  await writeFile(registrationAt, registration);
  // In the build: the stated T2 is a measured issue, and the placement counts as T0.
  await writeJson(file, {...measuredPart, instances: measuredPart.instances.map(i => (i.id === 'JHDR1' ? {...i, evidence: {...i.evidence, position: {...i.evidence.position, tier: 'T2'}}} : i))});
  const gates = await gatesOf(job);
  assert.equal(issuesOf(gates, 'measured'), 'JHDR1 position is measured on a photo, so its tier is T0, not T2');
  assert.equal(gates.measured.JHDR1.placement, 'fail');
});

// syntheticPart() with GAP1, the gap-header model of gap-header@1, at an empty spot of the SYNTHETIC top photo. Its
// standard derives the landmark missing_contact:10 at local [5.08, 3, 1.27], which is board (90.16, 72.54) mm and photo
// px (190.32, 155.08) at 0.5 mm per px, and declares the key rib over pin 1 at local [-5.08, 2.75, -1.27], board
// (80, 70) mm and px (170, 150): where a 180° turn would put the missing contact.
const GAP_MODELS = {...FIXTURE_MODELS, ...LANDMARK_MODELS};
const gapPart = () => {
  const part = syntheticPart();
  part.instances.push({id: 'GAP1', component: 'gap-header', placement: {positionMm: [85.08, 0, 71.27], rotationDeg: 0, side: 'top'}, evidence: structuredClone(part.instances[0].evidence)});
  return part;
};
const gapJob = (roots, options = {}) => createBuildJob(roots, {part: gapPart(), models: GAP_MODELS, ...options});
const observe = (subject, job, roots, extra) => executeTool('photo_observe', {job, sourceId: 'top', subject: 'GAP1 ' + subject, crop: 'work/crops/top-0-0-260-220.png', ...FIXTURE_OBSERVER, ...extra}, {roots});
const observeGap = (job, roots, extra) => observe('missing_contact:10', job, roots, extra);
const observeKey = (job, roots, extra) => observe('key', job, roots, extra);

await test('The landmark gate compares each landmark with the blind observation, and names a 180° turn or mirrored numbering that matches', async () => {
  const roots = released;
  const job = await gapJob(roots);
  assert.equal((await runBuild(job, 'SYNTHETIC landmark build', roots)).built, true);
  const landmarks = async () => {
    const result = await gatesOf(job, roots);
    const gate = result.gates.find(g => g.id === 'measured');
    return {status: gate.status, issues: gate.issues, unknowns: gate.unknowns, GAP1: result.measured.GAP1.landmarks, JHDR1: result.measured.JHDR1.landmarks};
  };
  // Not observed yet: unknown, listed without failing the gate (D6). Only GAP1's standard has landmarks.
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: ['GAP1 landmark key not observed', 'GAP1 landmark missing_contact:10 not observed'], GAP1: 'unknown', JHDR1: undefined});
  await observeGap(job, roots, {imagePx: [190, 155]});
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: ['GAP1 landmark key not observed'], GAP1: 'unknown', JHDR1: undefined});
  await observeKey(job, roots, {imagePx: [170, 150]});
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: undefined, GAP1: 'pass', JHDR1: undefined});
  // A model turned 180° misses both observed landmarks, and the gate names the turn.
  const {resolved} = await gatesOf(job, roots);
  const turned = structuredClone(resolved.part);
  turned.instances.find(i => i.id === 'GAP1').placement.rotationDeg = 180;
  const turnedKey = 'GAP1 key lands 20.9 px from the observed key on top (limit 3.0 px); a 180° turn matches the photo';
  const turnedMiss = 'GAP1 missing_contact:10 lands 20.6 px from the observed gap on top (limit 3.0 px); a 180° turn matches the photo';
  assert.deepEqual(await landmarkGate({root: job, state: await stateOf(job), resolved: {...resolved, part: turned}}), {issues: [turnedKey, turnedMiss], unknowns: [], byInterface: {GAP1: 'fail'}, notAssessable: {}});
  // The latest observation counts. The gap at the turned place, then in the other row (the numbering mirrored
  // across the outline's long axis, local z = 0), then somewhere else; the key stays where it was observed.
  const atTurned = 'GAP1 missing_contact:10 lands 20.9 px from the observed gap on top (limit 3.0 px); a 180° turn matches the photo';
  await observeGap(job, roots, {imagePx: [170, 150]});
  assert.deepEqual(await landmarks(), {status: 'fail', issues: [atTurned], unknowns: undefined, GAP1: 'fail', JHDR1: undefined});
  await observeGap(job, roots, {imagePx: [190, 150]});
  assert.deepEqual((await landmarks()).issues, ['GAP1 missing_contact:10 lands 5.1 px from the observed gap on top (limit 3.0 px); mirrored numbering matches the photo']);
  await observeGap(job, roots, {imagePx: [100, 100]});
  assert.deepEqual((await landmarks()).issues, ['GAP1 missing_contact:10 lands 105.8 px from the observed gap on top (limit 3.0 px); neither a 180° turn nor mirrored numbering matches the photo']);
  // A landmark every photo hides is not assessable, with the observer's reason: never passed, and not pending either.
  await observeGap(job, roots, {hidden: 'SYNTHETIC cable over the header'});
  assert.deepEqual(await landmarks(), {status: 'pass', issues: [], unknowns: undefined, GAP1: 'not_assessable', JHDR1: undefined});
  assert.equal((await gatesOf(job, roots)).measured.GAP1.landmarkReason, 'GAP1 landmark missing_contact:10 is hidden on top: SYNTHETIC cable over the header');
  // A job with no registered top photo cannot place the landmarks at all.
  const bare = await gapJob(roots, {measure: false});
  const bareState = await stateOf(bare);
  const unregistered = id => 'GAP1 landmark ' + id + ' has no registered top photo; register one with photo_register';
  assert.deepEqual(await landmarkGate({root: bare, state: bareState, resolved: (await generateJob(bare, bareState, roots)).resolved}), {issues: [], unknowns: [unregistered('key'), unregistered('missing_contact:10')], byInterface: {GAP1: 'unknown'}, notAssessable: {}});
  // A malformed observations file is a gate issue, never a throw.
  const obsOriginalBytes = await readFile(path.join(job, L.observations));
  await writeFile(path.join(job, L.observations), '{SYNTHETIC not json');
  const broken = await landmarks();
  assert.match(broken.issues[0], /^evidence\/observations\.json cannot be read: /);
  assert.deepEqual([broken.status, broken.unknowns, broken.GAP1], ['fail', ['GAP1 landmark key not observed', 'GAP1 landmark missing_contact:10 not observed'], 'unknown']);
  // A non-array observations list and malformed entries are gate issues, never throws.
  await writeFile(path.join(job, L.observations), '{"observations": 5}');
  assert.ok((await landmarks()).issues.some(i => /evidence\/observations\.json has no observations list/.test(i)));
  await writeFile(path.join(job, L.observations), '{"observations": [null, {"sourceId": "top"}]}');
  const obsMalformed = await landmarks();
  assert.ok(obsMalformed.issues.some(i => i === L.observations + ' entry 1 is malformed, so it is not used'));
  assert.ok(obsMalformed.issues.some(i => i === L.observations + ' entry 2 is malformed, so it is not used'));
  assert.equal(obsMalformed.GAP1, 'unknown');
  // A registration missing its homography is a gate issue; without it the landmark is unknown.
  const registrationFile = path.join(job, L.registrations, 'top-board.json');
  const registrationBytes = await readFile(registrationFile);
  const {homography: _hom, ...regNoHomography} = JSON.parse(registrationBytes.toString('utf8'));
  await writeJson(registrationFile, regNoHomography);
  const {resolved: resolvedForReg} = await gatesOf(job, roots);
  const noHomography = await landmarkGate({root: job, state: await stateOf(job), resolved: resolvedForReg});
  assert.ok(noHomography.issues.some(i => i === 'Registration top-board is malformed, so it is not used'));
  assert.ok(noHomography.unknowns.some(u => u === unregistered('missing_contact:10')));
  await writeFile(registrationFile, registrationBytes);
  await writeFile(path.join(job, L.observations), obsOriginalBytes);
  // A coarse photo cannot tell the orientations apart: an alternative within the limit makes the landmark not
  // assessable, unless it is the same point (a single row mirrored onto itself).
  const coarse = {id: 'coarse', registration: {target: 'top', sourceId: 'p', sourceSha256: 's', homography: [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1]}};
  const gapLandmark = {id: 'missing_contact:10', kind: 'missing_contact', view: 'top', toleranceMm: 1.27};
  const seenCoarse = [{id: 'obs-1', sourceId: 'p', sourceSha256: 's', subject: 'GAP9 missing_contact:10', imagePx: [5, 5]}];
  const judgeCoarse = points => judgeLandmark({interfaceId: 'GAP9', landmark: gapLandmark, points, registrations: [coarse], observations: seenCoarse});
  assert.deepEqual(judgeCoarse({modelled: [10, 0, 10], turned: [14, 0, 10], mirrored: [10, 0, 10]}), {status: 'not_assessable', issues: [], unknowns: [], reason: 'GAP9 landmark missing_contact:10 is ambiguous on p: a 180° turn also lands within 3.0 px of the observed gap; observe it on a sharper photo'});
  assert.equal(judgeCoarse({modelled: [10, 0, 10], turned: [40, 0, 10], mirrored: [10, 0, 10]}).status, 'pass');
});

await test('An interface whose standard has landmarks reaches T0 only while its landmark gate passes', async () => {
  const roots = resolveRoots(await createLibrary());
  await releaseStandards(roots, ['pin-header@1', 'fan-4pin@1', 'mount-pad@1', 'gap-header@1']);
  const job = await gapJob(roots);
  await runBuild(job, 'SYNTHETIC first build', roots);
  await reviewTieredJob(job);
  let report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, null);
  assert.deepEqual(report.tiers.details.GAP1.missing.T0, ['measured.landmarks not passed']);
  assert.equal(report.ready, false);
  await observeGap(job, roots, {imagePx: [190, 155]});
  report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, null, 'the key is not observed yet');
  await observeKey(job, roots, {imagePx: [170, 150]});
  report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, 'T1');
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  // C: a landmark miss is a check that ran and failed, so it blocks.
  await observeGap(job, roots, {imagePx: [170, 150]});
  report = await verify(job, roots);
  assert.equal(report.tiers.tiers.interfaces.GAP1, null);
  assert.equal(gateOf(report, 'measured').status, 'fail');
  assert.equal(report.ready, false);
  // A: a landmark every photo hides is not assessable: GAP1 is capped at T0, listed under unknowns, and released.
  await observeGap(job, roots, {hidden: 'SYNTHETIC cable over the header'});
  report = await verify(job, roots);
  const reason = 'GAP1 landmark missing_contact:10 is hidden on top: SYNTHETIC cable over the header';
  assert.deepEqual([report.tiers.tiers.interfaces.GAP1, report.tiers.details.GAP1.missing.T1], ['T0', ['landmarks not assessable: ' + reason]]);
  assert.deepEqual(report.tiers.unknowns, [{interfaceId: 'GAP1', check: 'landmarks', reason}]);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  const next = await executeTool('part_next', {job}, {roots});
  assert.deepEqual([next.stage, next.unknowns], [9, [{interfaceId: 'GAP1', check: 'landmarks', reason}]]);
  const release = await executeTool('part_release', {job}, {roots});
  assert.deepEqual([release.released, release.tierGap, release.unknowns], [true, {interfaces: {GAP1: {required: 'T1', achieved: 'T0'}}}, [{interfaceId: 'GAP1', check: 'landmarks', reason}]]);
});

await test('part_render mode overlay draws the outline, contacts and landmarks of each instance on every registered photo', async () => {
  const roots = released;
  const job = await gapJob(roots);
  await runBuild(job, 'SYNTHETIC overlay build', roots);
  const render = args => executeTool('part_render', {job, mode: 'overlay', ...args}, {roots});
  const {modelSha256, captures} = await render({});
  // MH2 is on the bottom side, so the top photo does not show it.
  assert.deepEqual(captures.map(c => c.renderFile), ['JHDR1', 'FAN1', 'MH1', 'GAP1'].map(id => 'work/overlays/' + id + '-top-board.png'));
  const gap = captures.find(c => c.interfaceId === 'GAP1');
  assert.deepEqual([gap.framing, gap.mode, gap.registrationId, gap.sourceId, gap.boxPx, gap.scale], ['overlay', 'overlay', 'top-board', 'top', [144, 124, 215, 180], 7]);
  assert.equal(gap.registrationSha256, hash(await readFile(path.join(job, L.registrations, 'top-board.json'))));
  const png = await readFile(path.join(job, gap.renderFile));
  assert.equal(gap.renderSha256, hash(png));
  // Crop px = margin + (full-image px - box corner) x scale, with the 48 x 16 px ruler margin. Contact 1 at photo
  // (170, 150) is crop (230, 198) and contact 2 at (170, 155.08) is crop (230, 233.56). The missing contact at
  // (190.32, 155.08) is crop (372.24, 233.56), its ring at the 3 px limit is 21 crop px out, and the outline's near
  // edge is at photo y 147.46, crop y 180.22. The key's ring circles contact 1. Away from the marks the photo shows through.
  const image = decodePng(png), at = (x, y) => [...image.rgb.subarray((y * image.width + x) * 3, (y * image.width + x) * 3 + 3)];
  assert.deepEqual([image.width, image.height], [48 + 71 * 7, 16 + 56 * 7]);
  assert.deepEqual([at(230, 198), at(230, 234), at(393, 234), at(251, 198), at(301, 180), at(86, 54)], [[0, 255, 0], [255, 220, 0], [255, 0, 0], [255, 0, 0], [0, 200, 255], [40, 90, 60]]);
  const index = await readJson(path.join(job, L.renders));
  assert.equal(index.modelSha256, modelSha256);
  assert.deepEqual(index.captures.map(c => c.renderFile), captures.map(c => c.renderFile));
  // The same photo, registration and model give the same bytes.
  assert.deepEqual((await render({interfaces: ['GAP1']})).captures.map(c => c.renderSha256), [gap.renderSha256]);
  await assert.rejects(render({interfaces: ['MH2']}), /MH2 lies in no registered photo; register a photo of its view with photo_register/);
  await assert.rejects(render({interfaces: ['NOPE']}), /part\.json has no instance NOPE/);
  await assert.rejects(render({views: ['front']}), /mode overlay draws on registered photos; leave views out/);
  await assert.rejects(render({mode: 'xray'}), /mode must be overlay, or left out for close-ups and views/);
  const bare = await gapJob(roots, {measure: false});
  await runBuild(bare, 'SYNTHETIC unregistered build', roots);
  await assert.rejects(executeTool('part_render', {job: bare, mode: 'overlay'}, {roots}), /This job has no registration; register a photo with photo_register before rendering overlays/);
  // An instance verdict may cite an overlay of its interface next to a close-up, never alone or of another interface.
  await executeTool('part_render', {job, interfaces: ['GAP1']}, {roots});
  await writeJson(path.join(job, L.knowledge), {assetId: 'synthetic', facts: []});
  const rubric = {'R-ORIENT-1': 'SYNTHETIC the same rows and columns, and the same missing contact, in both', 'R-ORIENT-2': 'SYNTHETIC the gap is at contact 10 and the key over contact 1 in both', 'R-ORIENT-3': 'SYNTHETIC up in both'};
  const review = renderFiles => executeTool('part_review', {job, target: 'instance', feature: 'orientation', status: 'pass', reason: 'SYNTHETIC gap and key match the overlay', reviewer: 'synthetic-reviewer', session: 'synthetic-review-1', referenceSourceIds: ['top'], interfaceIds: ['GAP1'], renderFiles, rubric}, {roots});
  await review(['work/closeups/GAP1-mating_face.png', gap.renderFile]);
  const reviewed = await readJson(path.join(job, L.review));
  assert.equal(reviewed.renderSha256[gap.renderFile], gap.renderSha256);
  await assert.rejects(review([gap.renderFile]), /renderFiles must cite at least one close-up of GAP1/);
  await assert.rejects(review(['work/closeups/GAP1-mating_face.png', 'work/overlays/JHDR1-top-board.png']), /work\/overlays\/JHDR1-top-board\.png is an overlay of JHDR1, not GAP1/);
});

await test('part_review judges a part with landmarks or a stated keying in a verdict of its own, and needs an answer to every rubric item that applies', async () => {
  const roots = released;
  const job = await gapJob(roots);
  await runBuild(job, 'SYNTHETIC rubric build', roots);
  await writeKnowledge(job);
  await executeTool('part_render', {job}, {roots});
  const answers = ids => Object.fromEntries(ids.map(id => [id, 'SYNTHETIC answer to ' + id]));
  const review = (interfaceIds, rubric, feature = 'orientation') => executeTool('part_review', {job, target: 'instance', feature, status: 'pass', reason: 'SYNTHETIC ' + feature + ' compared with the photo', reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric', referenceSourceIds: ['front'], interfaceIds, ...(rubric ? {rubric} : {})}, {roots});
  const orientation = answers(['R-ORIENT-1', 'R-ORIENT-2', 'R-ORIENT-3']);
  // FAN1 states a keying and GAP1's standard has landmarks, so neither shares a verdict.
  await assert.rejects(review(['JHDR1', 'FAN1', 'GAP1', 'MH1'], orientation), {message: 'One part per verdict: FAN1 has keying "synthetic-ramp"; GAP1 has landmarks key, missing_contact:10. Judge each of them in a part_review verdict of its own; only symmetric parts may share one'});
  // Symmetric parts may share one, answering the items that always apply.
  await assert.rejects(review(['JHDR1', 'MH1']), {message: 'Answer rubric item R-ORIENT-3: Which way does the mating face point in the photo, up or to a side, and which way in the close-up?'});
  assert.deepEqual((await review(['JHDR1', 'MH1'], answers(['R-ORIENT-3']))).verdict.rubric, answers(['R-ORIENT-3']));
  // A part with landmarks or a keying also counts its contacts and places its keys.
  const keyed = 'Answer rubric item R-ORIENT-1: Count the contacts per row and per column in the photo and in the render, including every missing contact. Give both counts.; Answer rubric item R-ORIENT-2: Where is each key, gap, ramp or latch in the photo, and where in the render? Name the side or the contact positions.';
  await assert.rejects(review(['GAP1'], answers(['R-ORIENT-3'])), {message: keyed});
  await assert.rejects(review(['FAN1'], answers(['R-ORIENT-3'])), {message: keyed});
  for (const id of ['GAP1', 'FAN1']) await review([id], orientation);
  const saved = await readJson(path.join(job, L.review));
  assert.deepEqual(saved.sockets.find(s => s.interfaceId === 'GAP1').features.orientation[0].rubric, orientation);
  // An interface with no instance in part.json is treated as unresolvable and counts as keyed.
  const partFile = path.join(job, L.part);
  const partData = await readJson(partFile);
  await writeFile(partFile, JSON.stringify({...partData, instances: partData.instances.filter(i => i.id !== 'JHDR1')}));
  await assert.rejects(review(['JHDR1', 'MH1'], answers(['R-ORIENT-3'])), /One part per verdict: JHDR1 has a job model that cannot be resolved/);
  await writeFile(partFile, JSON.stringify(partData));
  // An answer is in words, to an item of this target and feature.
  await assert.rejects(review(['FAN1'], {'R-TYPE-1': ' '}, 'type'), {message: 'rubric item R-TYPE-1 needs an answer in words'});
  await assert.rejects(review(['FAN1'], {...answers(['R-TYPE-1']), 'R-POS-1': 'SYNTHETIC'}, 'type'), {message: 'rubric item R-POS-1 is for instance position, not instance type'});
  await assert.rejects(review(['FAN1'], {...answers(['R-TYPE-1']), 'R-SYNTHETIC-1': 'SYNTHETIC'}, 'type'), {message: 'rubric item R-SYNTHETIC-1 is not in the review rubric'});
  await assert.rejects(review(['FAN1'], ['SYNTHETIC'], 'type'), {message: 'rubric must be a JSON object'});
  await assert.rejects(executeTool('part_review', {job, target: 'appearance', feature: 'silhouette', status: 'pass', reason: 'SYNTHETIC', reviewer: 'synthetic-reviewer', session: 'synthetic-session-rubric', referenceSourceIds: ['front'], rubric: answers(['R-TYPE-1'])}, {roots}), {message: 'rubric item R-TYPE-1 is for instance type, not appearance silhouette'});
});
// ---- Outline-only standards and parts every photo hides ----

// A SYNTHETIC library where outline-socket@1 is released beside the fixture standards, and syntheticPart() with SOC1,
// an outline-only socket at an invented free spot of the board, its housing measured on the top photo.
const outlineRoots = resolveRoots(await createLibrary({standards: {...FIXTURE_STANDARDS, ...OUTLINE_STANDARDS}}));
await releaseStandards(outlineRoots, [...Object.keys(FIXTURE_STANDARDS), 'outline-socket@1']);
const outlinePart = () => {
  const part = syntheticPart();
  part.instances.push({id: 'SOC1', component: 'outline-socket', placement: {positionMm: [90, 0, 60], rotationDeg: 0, side: 'top'}, evidence: structuredClone(part.instances[1].evidence)});
  return part;
};

await test('A job model of an outline-only standard builds and conforms; its interface caps at T1, and the release lists it under unknowns, to upgrade when a drawing is found', async () => {
  const job = await createBuildJob(outlineRoots, {part: outlinePart(), models: {...FIXTURE_MODELS, ...OUTLINE_MODELS}});
  for (const [name, [aPx, bPx]] of Object.entries(OUTLINE_MEASUREMENTS)) await executeTool('photo_measure', {job, registrationId: 'top-board', aPx, bPx, name, note: 'SYNTHETIC SOC1 housing ' + name, ...FIXTURE_AUTHOR}, {roots: outlineRoots});
  const built = await runBuild(job, 'SYNTHETIC outline-only socket', outlineRoots);
  assert.deepEqual([built.standardIssues, built.conformanceIssues], [[], []], built.next);
  // No contact is modelled: the contract states the sourced count, and the layout and pin 1 stay unknown.
  const asset = await readJson(path.join(job, L.asset)), soc1 = asset.interfaces.find(i => i.id === 'SOC1');
  assert.deepEqual([soc1.outlineOnly, soc1.contacts.positions.value, soc1.contacts.modeledCount, soc1.contacts.layout.status, soc1.contacts.pin1.status], [{reason: 'no public drawing; contacts not modelled', upgrade: 'upgrade when a drawing is found'}, 24, 0, 'unknown', 'unknown']);
  assert.equal(validateAsset(asset).valid, true, JSON.stringify(validateAsset(asset).errors));
  const gates = await gatesOf(job, outlineRoots);
  assert.equal(gateOf(gates, 'measured').status, 'pass', issuesOf(gates, 'measured'));
  await reviewTieredJob(job);
  const report = await verify(job, outlineRoots);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.equal(report.tiers.tiers.interfaces.SOC1, 'T1');
  assert.ok(report.tiers.details.SOC1.missing.T2.includes('contacts not assessable: no public drawing; contacts not modelled'));
  const unknowns = [{interfaceId: 'SOC1', check: 'contacts', reason: 'no public drawing; contacts not modelled', upgrade: 'upgrade when a drawing is found', standard: 'outline-socket@1'}];
  assert.deepEqual(report.tiers.unknowns, unknowns);
  assert.deepEqual((await executeTool('part_next', {job}, {roots: outlineRoots})).unknowns, unknowns);
  const release = await executeTool('part_release', {job}, {roots: outlineRoots});
  assert.equal(release.released, true, JSON.stringify(release));
  assert.deepEqual((await readJson(path.join(job, L.release))).unknowns, unknowns);
});

// The SYNTHETIC layout drawing: the manual's board page rendered to PNG, the synthetic top photo's board, at 0.5 mm
// per px, with nothing drawn on it.
const attachDrawing = async (job, extra = {}) => {
  await writeFile(path.join(job, 'work', 'layout-p2.png'), syntheticPng(SYNTHETIC_TOP.width, SYNTHETIC_TOP.height, 'layout drawing'));
  return executeTool('source_attach', {job, id: 'layout', kind: 'manufacturer_manual', file: 'work/layout-p2.png', locator: 'SYNTHETIC manual p.2, board layout', derivedFrom: 'manual', ...extra}, {roots: released});
};

await test('source_attach records a manual page rendered to PNG as a layout drawing derived from the manual, bound in the ledger; a looser license, another kind or no PNG is refused', async () => {
  const job = await createBuildJob(released, {measure: false});
  await mkdir(path.join(job, 'work'), {recursive: true});
  await assert.rejects(attachDrawing(job, {derivedFrom: 'front'}), {message: 'A file rendered from front keeps its kind, manufacturer_photo, not manufacturer_manual'});
  await assert.rejects(attachDrawing(job, {derivedFrom: 'nothing'}), {message: 'derivedFrom must be the receipt ID of the document the file was rendered from; nothing is not one'});
  await assert.rejects(attachDrawing(job, {license: 'redistributable'}), {message: 'A file rendered from manual, which is restricted, is restricted too'});
  await writeFile(path.join(job, 'work', 'page.txt'), 'SYNTHETIC page text');
  await assert.rejects(executeTool('source_attach', {job, id: 'layout', kind: 'manufacturer_manual', file: 'work/page.txt', locator: 'SYNTHETIC p.2', derivedFrom: 'manual'}, {roots: released}), {message: 'A manual or drawing page attached with derivedFrom is a layout drawing, so it must be PNG bytes, which photo_crop reads'});
  const receipt = await attachDrawing(job);
  const manual = (await stateOf(job)).sources.find(s => s.id === 'manual');
  assert.deepEqual([receipt.kind, receipt.file, receipt.license, receipt.derivedFrom], ['manufacturer_manual', 'resources/layout.png', 'restricted', {id: 'manual', sha256: manual.sha256}]);
  // The binding covers derivedFrom: a receipt changed by hand fails the references gate.
  await updateWorkflow(job, state => { state.sources.find(s => s.id === 'layout').derivedFrom = null; });
  assert.match(receiptBindingIssues(await readLedger(job), (await stateOf(job)).sources).join('; '), /Source layout changed by hand since source_attach recorded it .*derivedFrom is null, not \{"id":"manual"/);
});

await test('A part every photo hides is placed from the layout drawing: refused while a photo shows it, measured once each PNG photo records it hidden, and released below the T1 floor, listed in the tier gap and the unknowns', async () => {
  const part = syntheticPart();
  part.instances.find(i => i.id === 'FAN1').hidden = 'SYNTHETIC under its pre-installed heatsink';
  const job = await createBuildJob(released, {part});
  const call = (tool, input) => executeTool(tool, {job, ...input}, {roots: released});
  await attachDrawing(job);
  // The observer marks the check points on the drawing blind, as on a photo, and the author registers it on the corners.
  const crop = await call('photo_crop', {sourceId: 'layout', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]});
  for (const imagePx of [[20, 20], [240, 200]]) await call('photo_observe', {sourceId: 'layout', subject: 'mounting-hole', imagePx, crop: crop.file, ...FIXTURE_OBSERVER});
  const drawing = (name, boardMm, what) => ({name, boardMm, sourceId: 'manual', locator: 'SYNTHETIC board drawing p.2: ' + what});
  const corner = (name, boardMm, imagePx) => ({...drawing(name, boardMm, 'board outline'), imagePx});
  const register = id => call('photo_register', {id, sourceId: 'layout', target: 'top', ...FIXTURE_AUTHOR, points: [corner('A', [0, 0], [10, 10]), corner('B', [120, 0], [250, 10]), corner('C', [120, 100], [250, 210]), corner('D', [0, 100], [10, 210])], checkPoints: [drawing('MH1', [5, 5], 'mounting holes'), drawing('MH2', [115, 95], 'mounting holes')]});
  const registration = await register('layout-board');
  assert.equal(registration.basis, 'layout_drawing');
  // A layout drawing is not to scale: photo_measure never measures it.
  await assert.rejects(call('photo_measure', {registrationId: 'layout-board', aPx: [20, 20], bPx: [40, 20], name: 'fan1-length', note: 'SYNTHETIC', ...FIXTURE_AUTHOR}), {message: 'layout-board registers the layout drawing layout, which is not to scale; measure dimensions on a registered photo'});
  const cornersPx = [[120, 44], [140, 44], [140, 56], [120, 56]];
  const measure = () => call('placement_measure', {interfaceId: 'FAN1', registrationId: 'layout-board', cornersPx, ...FIXTURE_AUTHOR});
  // The observer looks for the housing on every PNG photo it can crop: here the top photo, since the 32 px front, rear
  // and side photos are too small to observe.
  await assert.rejects(measure(), {message: 'layout-board registers the layout drawing layout, which places only an instance every photo hides: the observer has not recorded "FAN1 housing" on top; measure FAN1 on a photo instead'});
  // A photo that shows it refutes the record: the observer marked it on the top photo.
  const topCrop = (await call('photo_crop', {sourceId: 'top', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]})).file;
  await call('photo_observe', {sourceId: 'top', subject: 'FAN1 housing', imagePx: [130, 50], crop: topCrop, ...FIXTURE_OBSERVER});
  await assert.rejects(measure(), {message: 'layout-board registers the layout drawing layout, which places only an instance every photo hides: the observer marked "FAN1 housing" on top, so that photo shows it; measure FAN1 on a photo instead'});
  // In a copy where the top photo hides it too, every photo records it hidden, so the drawing places it.
  const hiddenJob = await createBuildJob(released, {part});
  const hiddenCall = (tool, input) => executeTool(tool, {job: hiddenJob, ...input}, {roots: released});
  await attachDrawing(hiddenJob);
  const hiddenCrop = await hiddenCall('photo_crop', {sourceId: 'layout', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]});
  for (const imagePx of [[20, 20], [240, 200]]) await hiddenCall('photo_observe', {sourceId: 'layout', subject: 'mounting-hole', imagePx, crop: hiddenCrop.file, ...FIXTURE_OBSERVER});
  await hiddenCall('photo_register', {id: 'layout-board', sourceId: 'layout', target: 'top', ...FIXTURE_AUTHOR, points: [corner('A', [0, 0], [10, 10]), corner('B', [120, 0], [250, 10]), corner('C', [120, 100], [250, 210]), corner('D', [0, 100], [10, 210])], checkPoints: [drawing('MH1', [5, 5], 'mounting holes'), drawing('MH2', [115, 95], 'mounting holes')]});
  const hiddenTop = (await hiddenCall('photo_crop', {sourceId: 'top', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]})).file;
  await hiddenCall('photo_observe', {sourceId: 'top', subject: 'FAN1 housing', hidden: 'SYNTHETIC covered by the heatsink', crop: hiddenTop, ...FIXTURE_OBSERVER});
  const placed = await hiddenCall('placement_measure', {interfaceId: 'FAN1', registrationId: 'layout-board', cornersPx, ...FIXTURE_AUTHOR});
  assert.deepEqual([placed.basis, placed.sourceId, placed.centreMm], ['layout_drawing', 'layout', [60, 20]]);
  const partFile = path.join(hiddenJob, L.part), placedPart = await readJson(partFile);
  placedPart.instances.find(i => i.id === 'FAN1').evidence.position = {tier: 'T0', sources: ['layout'], locator: 'SYNTHETIC manual p.2, placement_measure ' + placed.id, measurementId: placed.id};
  await writeJson(partFile, placedPart);
  const built = await runBuild(hiddenJob, 'SYNTHETIC FAN1 placed from the layout drawing');
  assert.deepEqual([built.standardIssues, built.conformanceIssues], [[], []], built.next);
  await reviewTieredJob(hiddenJob);
  const report = await verify(hiddenJob);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', FAN1: 'T0', MH1: 'T1', MH2: 'T1'});
  assert.deepEqual(report.tiers.details.FAN1.missing.T1, ['position not assessable: hidden in every photo; placed from the layout drawing']);
  const release = await executeTool('part_release', {job: hiddenJob}, {roots: released});
  assert.equal(release.released, true, JSON.stringify(release));
  const receipt = await readJson(path.join(hiddenJob, L.release));
  assert.deepEqual([receipt.tierGap, receipt.unknowns], [{interfaces: {FAN1: {required: 'T1', achieved: 'T0'}}}, [{interfaceId: 'FAN1', check: 'position', reason: 'hidden in every photo; placed from the layout drawing'}]]);
  // Any instance a photo may show is measured on a photo: JHDR1, with no hidden record, is refused on the drawing.
  await assert.rejects(hiddenCall('placement_measure', {interfaceId: 'JHDR1', registrationId: 'layout-board', cornersPx: [[45, 27], [55, 27], [55, 53], [45, 53]], ...FIXTURE_AUTHOR}), /which places only an instance every photo hides: the observer has not recorded "JHDR1 housing" on top/);
  // C: a check that ran and failed still blocks. A later observation that shows FAN1 fails its placement in the build.
  const later = await hiddenCall('photo_crop', {sourceId: 'top', boxPx: [100, 30, 160, 70]});
  await hiddenCall('photo_observe', {sourceId: 'top', subject: 'FAN1 housing', imagePx: [130, 50], crop: later.file, ...FIXTURE_OBSERVER});
  const shown = await gatesOf(hiddenJob);
  assert.match(issuesOf(shown, 'measured'), /FAN1 is placed from the layout drawing layout, which places only an instance every photo hides: the observer marked "FAN1 housing" on top, so that photo shows it/);
});

await test('An instance every photo hides may be left unplaced: inventoried, not modelled, released with no tier and listed under unknowns; a photo that shows it fails the build', async () => {
  // FAN1 is moved to unplaced: no placement, no job model, its identity still cited.
  const part = syntheticPart(), fan = part.instances.find(i => i.id === 'FAN1');
  part.instances = part.instances.filter(i => i.id !== 'FAN1');
  part.unplaced = [{id: 'FAN1', component: 'fan-header', hidden: 'SYNTHETIC under its pre-installed heatsink', evidence: {identity: fan.evidence.identity}}];
  const job = await createBuildJob(released, {part});
  const call = (tool, input) => executeTool(tool, {job, ...input}, {roots: released});
  // Pending: until the observer has looked on every photo it can crop, the measured gate lists it, and part_next asks.
  const pending = await runBuild(job, 'SYNTHETIC FAN1 unplaced');
  assert.deepEqual([pending.standardIssues, pending.conformanceIssues], [[], []], pending.next);
  assert.deepEqual(gateOf(await gatesOf(job), 'measured').unknowns, ['FAN1 housing on top not observed']);
  const crop = (await call('photo_crop', {sourceId: 'top', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]})).file;
  await call('photo_observe', {sourceId: 'top', subject: 'FAN1 housing', hidden: 'SYNTHETIC covered by the heatsink', crop, ...FIXTURE_OBSERVER});
  const inventory = await readJson(path.join(job, L.inventory));
  assert.deepEqual(inventory.interfaces.find(i => i.id === 'FAN1'), {id: 'FAN1', component: 'fan-header', sourceIds: fan.evidence.identity.sources, unplaced: 'SYNTHETIC under its pre-installed heatsink'});
  assert.equal((await readJson(path.join(job, L.asset))).interfaces.some(i => i.id === 'FAN1'), false);
  await reviewTieredJob(job);
  const report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  assert.deepEqual(report.tiers.tiers.interfaces, {JHDR1: 'T1', MH1: 'T1', MH2: 'T1', FAN1: null});
  const release = await executeTool('part_release', {job}, {roots: released});
  assert.equal(release.released, true, JSON.stringify(release));
  const receipt = await readJson(path.join(job, L.release));
  assert.deepEqual([receipt.tierGap, receipt.unknowns], [{interfaces: {FAN1: {required: 'T1', achieved: null}}}, [{interfaceId: 'FAN1', check: 'position', reason: 'hidden in every photo; not placed or modelled'}]]);
  // C: a photo that shows it is a check that ran and failed.
  await call('photo_observe', {sourceId: 'top', subject: 'FAN1 housing', imagePx: [130, 50], crop, ...FIXTURE_OBSERVER});
  assert.match(issuesOf(await gatesOf(job), 'measured'), /^FAN1 is left unplaced as hidden in every photo, but the observer marked "FAN1 housing" on top, so that photo shows it: place it there with placement_measure and model it/);
  // part.json refuses an unplaced entry that is placed, unexplained or a duplicate.
  const bad = syntheticPart();
  bad.unplaced = [{id: 'JHDR1', component: 'pin-header', placement: {}, evidence: {identity: fan.evidence.identity}}];
  assert.deepEqual(validatePart(bad, {kind: 'motherboard', sources: SYNTHETIC_RECEIPTS, components}).filter(i => i.startsWith('unplaced')), ['unplaced[0] JHDR1: duplicate instance id', 'unplaced[0] JHDR1: hidden must say what covers the part in every photo', 'unplaced[0] JHDR1: an unplaced instance is not modelled, so it has no placement']);
});

await test('A view with no check points to mark is registered without the blind cross-check; what is measured through it is capped one tier lower and listed under unknowns, while a view with marked check points still needs them', async () => {
  const job = await createBuildJob(released);
  const call = (tool, input) => executeTool(tool, {job, ...input}, {roots: released});
  const cited = (name, boardMm, imagePx, what = 'board outline') => ({name, boardMm, imagePx, sourceId: 'manual', locator: 'SYNTHETIC board drawing p.2: ' + what});
  // The SYNTHETIC board is not ATX, so the kind rules give no rear check points: a rear photo registers unchecked.
  await writeFile(path.join(job, 'work', 'synthetic-rear.png'), syntheticPng(260, 60, 'SYNTHETIC rear photo'));
  await call('source_attach', {id: 'rear-big', kind: 'manufacturer_photo', file: 'work/synthetic-rear.png', locator: 'SYNTHETIC rear photo, 0.5 mm per px', view: 'rear_io'});
  const rear = await call('photo_register', {id: 'rear-board', sourceId: 'rear-big', target: 'rear', points: [cited('A', [0, 0], [10, 10]), cited('B', [100, 0], [210, 10]), cited('C', [100, 20], [210, 50]), cited('D', [0, 20], [10, 50])], ...FIXTURE_AUTHOR});
  assert.deepEqual([rear.basis, rear.crossCheck], ['unchecked', {subject: 'io-aperture-corner', status: 'not_assessable', reason: 'the kind rules give no check points for the rear view'}]);
  const measured = await call('photo_measure', {registrationId: 'rear-board', aPx: [20, 20], bPx: [40, 20], name: 'rear-gap', note: 'SYNTHETIC', ...FIXTURE_AUTHOR});
  assert.equal(measured.basis, 'unchecked');
  // C: the top photo, whose mounting holes the observer marked, still needs them as check points.
  const topCorners = [cited('A', [0, 0], [10, 10]), cited('B', [120, 0], [250, 10]), cited('C', [120, 100], [250, 210]), cited('D', [0, 100], [10, 210])];
  await assert.rejects(call('photo_register', {id: 'top-unchecked', sourceId: 'top', target: 'top', points: topCorners, ...FIXTURE_AUTHOR}), {message: 'Registration top-unchecked needs at least two check points: the kind rules give mounting-hole check points for the top view, and the observer marked 2 on top; give checkPoints where the cited source puts them'});
  // A second top photo whose holes the observer recorded hidden has no check points to mark: it registers unchecked.
  await writeFile(path.join(job, 'work', 'synthetic-top-2.png'), drawnPng(SYNTHETIC_TOP.width, SYNTHETIC_TOP.height, Object.entries(SYNTHETIC_TOP.boxes).map(([name, box]) => ({box, color: SYNTHETIC_TOP.colors[name]})), [200, 200, 205]));
  await call('source_attach', {id: 'top2', kind: 'manufacturer_photo', file: 'work/synthetic-top-2.png', locator: 'SYNTHETIC second top photo, 0.5 mm per px', view: 'front'});
  const crop = (await call('photo_crop', {sourceId: 'top2', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]})).file;
  for (let i = 0; i < 2; i++) await call('photo_observe', {sourceId: 'top2', subject: 'mounting-hole', hidden: 'SYNTHETIC under the standoffs', crop, ...FIXTURE_OBSERVER});
  const top2 = await call('photo_register', {id: 'top2-board', sourceId: 'top2', target: 'top', points: topCorners, ...FIXTURE_AUTHOR});
  assert.deepEqual([top2.basis, top2.crossCheck.reason], ['unchecked', 'the observer recorded the mounting-hole check points hidden on top2']);
  // JHDR1 is placed through it: the measurement records the basis, and the position is capped one tier lower.
  const placed = await call('placement_measure', {interfaceId: 'JHDR1', registrationId: 'top2-board', cornersPx: [[45, 27], [55, 27], [55, 53], [45, 53]], ...FIXTURE_AUTHOR});
  assert.equal(placed.basis, 'unchecked');
  const partFile = path.join(job, L.part), part = await readJson(partFile);
  part.instances.find(i => i.id === 'JHDR1').evidence.position = {tier: 'T0', sources: ['top2'], locator: 'SYNTHETIC second top photo, placement_measure ' + placed.id, measurementId: placed.id};
  await writeJson(partFile, part);
  const built = await runBuild(job, 'SYNTHETIC JHDR1 placed on the unchecked top registration');
  assert.deepEqual([built.standardIssues, built.conformanceIssues], [[], []], built.next);
  await reviewTieredJob(job);
  const report = await verify(job);
  assert.equal(report.ready, true, JSON.stringify(report.gates.filter(g => g.status !== 'pass')));
  const reason = 'measured through registration top2-board, accepted without the blind cross-check: the observer recorded the mounting-hole check points hidden on top2';
  assert.deepEqual([report.tiers.tiers.interfaces.JHDR1, report.tiers.details.JHDR1.missing.T1], ['T0', ['position not assessable: ' + reason]]);
  assert.deepEqual(report.tiers.unknowns, [{interfaceId: 'JHDR1', check: 'position', reason}]);
  assert.deepEqual(report.tiers.tierGap, {interfaces: {JHDR1: {required: 'T1', achieved: 'T0'}}});
});

console.log(passed + ' generator and build tests passed; all parts, standards, job models and sources are synthetic.');

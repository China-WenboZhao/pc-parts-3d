// Generator, build and part_build tests. Every part, component and source here is synthetic.
import assert from 'node:assert/strict';
import {validateAsset} from './asset-contract.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {readGeometry, bounds} from './glb-reader.mjs';
import {createLibrary, fixtureComponents, syntheticPart, SYNTHETIC_RECEIPTS} from './test-library-fixture.mjs';
import {validatePart} from '../../../generators/shared/part.mjs';
import {placementQuaternion} from '../../../generators/shared/assemble.mjs';
import {generate, generator} from '../../../generators/motherboard/generate.mjs';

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
const build = (part = syntheticPart()) => generate({part, partSha256: 'f'.repeat(64), sources: SYNTHETIC_RECEIPTS, components});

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
  assert.match(issues(p => (p.instances[1].component = 'fan-header@2.0.0')), /component fan-header@2\.0\.0 was not resolved/);
  assert.match(issues(p => (p.instances[1].placement.side = 'left')), /side top\|bottom/);
  assert.match(issues(p => (p.instances[1].evidence.position.tier = 'T5')), /evidence\.position\.tier must be one of/);
  assert.match(issues(p => (p.instances[1].pinout = [{pos: 1, function: 'ground', direction: 'reference'}])), /pinout override is only for pinoutRequired components without a static pinout/);
  assert.equal(syntheticPart().instances.length, 4);
  await assert.rejects(build({...syntheticPart(), schemaVersion: '2.0'}), /part\.json is invalid: part\.json schemaVersion must be 1\.0/);
});

await test('The motherboard generator writes five files, with identical bytes on every run', async () => {
  const first = await build();
  assert.deepEqual(Object.keys(first), ['model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json']);
  const again = await build();
  for (const name of Object.keys(first)) assert.deepEqual(again[name], first[name], name + ' differs between runs');
  assert.deepEqual(generator, {id: 'motherboard', version: '0.1.0'});
});

await test('The generated contract validates and every interface has its tagged contacts', async () => {
  const files = await build();
  const {['asset.json']: asset} = parsed(files);
  const result = validateAsset(asset);
  assert.equal(result.valid, true, result.errors.join('; '));
  const geometry = readGeometry(files['model.glb']);
  for (const i of asset.interfaces) {
    assert.ok(geometry.byName.has(i.nodeName), i.nodeName);
    const evidence = contactEvidence(geometry.gltf, i);
    assert.deepEqual(evidence.issues, [], i.id);
  }
  assert.deepEqual(asset.interfaces.map(i => i.id + ':' + i.contacts.populated.value), ['JHDR1:10', 'FAN1:4', 'MH1:0', 'MH2:0']);
});

await test('Evidence tiers map to contract states, and generic component geometry is never verified', async () => {
  const {['asset.json']: asset} = parsed(await build());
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
  const {['asset.json']: asset} = parsed(files);
  const byId = Object.fromEntries(asset.interfaces.map(i => [i.id, i]));
  near(byId.MH1.frame.positionMm, [5, 0, 5]);
  near(byId.MH1.insertion.outwardNormal, [0, 1, 0]);
  near(byId.MH2.frame.positionMm, [115, -1.6, 95]);
  near(byId.MH2.insertion.outwardNormal, [0, -1, 0]);
  near(byId.JHDR1.frame.positionMm, [20, 0, 15]);
  near(placementQuaternion({rotationDeg: 90, side: 'top'}).toArray(), [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  const geometry = readGeometry(files['model.glb']);
  const pin2 = geometry.nodes.find(n => n.extras.interfaceId === 'JHDR1' && n.extras.contactPosition === 2);
  assert.equal(pin2.name, 'JHDR1/pin2');
  const body = bounds(geometry.vertices(geometry.byName.get('body')));
  near([...body.min, ...body.max], [0, -0.0016, 0, 0.12, 0, 0.1], 1e-7);
});

await test('The build manifest pins the generator, part, components, cited sources and every output', async () => {
  const files = await build();
  const {['build-manifest.json']: manifest, ['model.json']: model, ['inventory.json']: inventory} = parsed(files);
  assert.deepEqual(manifest.generator, {id: 'motherboard', version: '0.1.0'});
  assert.deepEqual(manifest.part, {file: 'part.json', sha256: 'f'.repeat(64)});
  assert.deepEqual(manifest.components.map(c => c.ref), ['fan-header@1.0.0', 'mount-hole@1.0.0', 'pin-header@1.0.0']);
  assert.equal(manifest.components[0].componentSha256, components.get('fan-header@1.0.0').componentSha256);
  assert.deepEqual(manifest.sources.map(s => s.id), ['manual', 'front', 'side']);
  assert.deepEqual(Object.keys(manifest.outputs), ['model.glb', 'asset.json', 'inventory.json', 'model.json']);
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

console.log(passed + ' generator and build tests passed; all parts, components and sources are synthetic.');

// part_build on the synthetic ATX board: placement from at, the default housings, the position and shape labels,
// every check that can fail, the library digest and the known issues. Every job, library and photo is SYNTHETIC, in
// the OS temp folder.
import assert from 'node:assert/strict';
import {cp, readFile, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {readGeometry, bounds} from './glb.mjs';
import {LAYOUT, componentFile, jobConnectorDir, viewFile} from './paths.mjs';
import {hash} from './files.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
import {createLibrary, createJob, register, builtJob, copyJob, call, readJson, editJson, review, writeStandard, writeConnector, writeJobModel, addJobConnector, px, rearPx, syntheticPart, HOLES, PLACED, STANDARDS, REGISTRATION_POINTS, JOB_CONNECTOR, PHOTO, REAR_PHOTO, ATX_SOURCE, drawnPng, tempRoot} from './test-fixture.mjs';
import {validatePart} from '../generators/shared/part.mjs';
import {validateAsset} from './asset-contract.mjs';
import {FINISHES, NEUTRAL_HEX, CAVITY, resolveFinish} from '../generators/shared/finishes.mjs';
import {holeCentres, registrationPoints, FORM_FACTORS} from '../generators/motherboard/kind-rules.mjs';
import {PIN1_CUE} from './build.mjs';
import {accessoryGroups} from '../generators/shared/accessories.mjs';

// A SYNTHETIC expansion slot: two contacts in a 40 mm long housing along x, for the slot-pitch rule.
const CARD_SLOT = {
  standard: {
    id: 'card-slot', version: '1', title: 'SYNTHETIC card slot (test fixture, not real hardware)', family: 'synthetic-pcie-slot', matingRole: 'edge_card_receptacle', gender: 'spring_contact', pinoutRequired: false, keying: null,
    sources: ['lib:synthetic-drawing'], insertionAxis: [0, 1, 0], toleranceMm: 0.05,
    dimensions: {length: {valueMm: 40, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 2, length'}, depth: {valueMm: 6, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 2, depth'}, height: {valueMm: 8, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 2, height'}}
  },
  core: `// SYNTHETIC test connector: an invented card slot, not a real connector, centred on the frame origin.
export const contacts = ({length, height}) => ({positions: [{position: 1, mm: [-length / 2 / 2, height / 2, 0]}, {position: 2, mm: [length / 2 / 2, height / 2, 0]}], populated: 2, rows: 1, cols: 2, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: length / 2}, pin1Mm: [-length / 2 / 2, height / 2, 0]});
export const envelope = ({length, depth, height}) => ({min: [-length / 2, 0, -depth / 2], max: [length / 2, height, depth / 2]});
export const matingFace = ({length, depth, height}) => ({min: [-length / 2, height, -depth / 2], max: [length / 2, height, depth / 2]});
`
};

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

await test('Supplied items have independent GLBs with the same mating frames; rendering, review and status follow their bytes', async () => {
  const cable = 'Fan kit lead to the board fan header. Unplugged pose estimated.';
  const {job, report: r} = await rebuilt('loose-kit', folder => editJson(path.join(folder, LAYOUT.part), p => {
    p.instances.find(i => i.id === 'FAN1').cable = cable;
    p.instances.push({...p.instances.find(i => i.id === 'MH_A'), id: 'CAP', lookOnly: true});
    p.accessories = [{id: 'header-kit', label: 'Header and cap', members: ['FAN1', 'CAP']}];
  }));
  const asset = await readJson(path.join(job, LAYOUT.asset)), [kit] = asset.accessories;
  assert.deepEqual((await readJson(path.join(job, LAYOUT.model))).cableNotes, {FAN1: cable});
  assert.equal((await readJson(path.join(base, LAYOUT.model))).cableNotes, undefined);
  assert.deepEqual(kit.members, ['FAN1', 'CAP']);
  const file = path.join(job, kit.glb), bytes = await readFile(file);
  const primary = readGeometry(await readFile(path.join(job, LAYOUT.glb))), child = readGeometry(bytes);
  assert.equal(kit.glb, 'output/accessories/header-kit.glb');
  assert.equal(hash(bytes), kit.sha256);
  assert.equal(primary.byName.has('instance:FAN1'), false);
  assert.equal(primary.byName.has('instance:CAP'), false);
  assert.equal(child.byName.has('instance:CAP'), true);
  assert.equal(child.byName.has('body') || child.byName.has('instance:JHDR1'), false);
  const frame = child.byName.get('interface:FAN1').world;
  near(frame.slice(12, 15).map(v => v * 1000), asset.interfaces.find(i => i.id === 'FAN1').frame.positionMm, 0.0001);
  assert.equal(child.nodes.filter(n => n.extras.featureType === 'contact').length, 4);
  assert.equal(checkOf(r, 'format').status, 'pass');
  assert.equal(checkOf(r, 'frames').status, 'pass');
  await review(roots, job);
  const renders = await readJson(path.join(job, LAYOUT.renderIndex));
  assert.equal(renders.accessories[0].sha256, kit.sha256);
  assert.ok((await readFile(path.join(job, renders.accessories[0].file))).length > 0);
  const status = () => call(roots, 'part_status', {job});
  assert.equal((await status()).phase, 'done');
  for (const change of [() => writeFile(file, 'torn accessory'), () => rm(file)]) {
    await change();
    assert.equal((await status()).phase, 'build');
    await assert.rejects(call(roots, 'part_review', {job, by: 'new-reviewer', verdict: 'ship'}), /part_build/);
    await call(roots, 'part_build', {job});
    assert.equal((await status()).phase, 'done');
  }
  await editJson(path.join(job, LAYOUT.part), p => {p.instances.find(i => i.id === 'FAN1').at.mm[0] += 2;});
  await call(roots, 'part_build', {job});
  assert.equal((await report(job)).modelSha256, r.modelSha256);
  assert.match((await status()).next, /part_render/);
  await assert.rejects(call(roots, 'part_review', {job, by: 'new-reviewer', verdict: 'ship'}), /renders are missing or show another/);
  await editJson(path.join(job, LAYOUT.part), p => {delete p.accessories;});
  await call(roots, 'part_build', {job});
  await assert.rejects(readFile(file), {code: 'ENOENT'});
});

await test('Modular PSU cables, AC cords and single loose items split while attached cables stay installed', () => {
  const ids = ['PLUG', 'END', 'LOOM', 'AC', 'WALL', 'FIXED', 'SHIELD'];
  const cable = (id, members) => ({id, label: id, ends: members.map(([side, interfaceId]) => ({side, interfaceId}))});
  const part = {identity: {kind: 'psu'}, instances: ids.map(id => ({id, ...(id === 'SHIELD' && {accessory: 'Supplied chassis plate'})})), cableAssemblies: [
    {...cable('MOD_A', [['psu', 'PLUG'], ['device', 'END']]), bodies: ['LOOM']},
    cable('AC', [['psu', 'AC'], ['wall', 'WALL']]), cable('FIXED', [['device', 'FIXED']])
  ]};
  assert.deepEqual(accessoryGroups(part).map(g => [g.id, g.members]), [['mod-a', ['PLUG', 'END', 'LOOM']], ['ac', ['AC', 'WALL']], ['shield', ['SHIELD']]]);
  for (const bad of [
    [{id: '../loose', label: 'Loose', members: ['END']}],
    [{id: 'loose', label: 'Loose', members: ['MISSING']}],
    [{id: 'loose', label: 'Loose', members: ['LOOM', 'FIXED']}]
  ]) assert.throws(() => accessoryGroups({...part, accessories: bad}), /accessory/);
});

await test('A case exports elevated, rolled mounts and associates alternate layouts with the installed hardware', async () => {
  const job = await copyJob(base, 'case-mounts');
  await editJson(path.join(job, LAYOUT.job), spec => {
    spec.part.kind = 'case';
    spec.generator = 'case';
  });
  const at = {xyzMm: [60, 80, 100], source: 'manual', locator: 'SYNTHETIC upright case drawing.'};
  const option = {id: 'single', kind: 'fan', format: '120 mm', count: 1, sources: ['manual'], locator: at.locator};
  await editJson(path.join(job, LAYOUT.part), part => {
    part.identity.kind = 'case';
    part.body = {pcb: false, outlineMm: {width: 180, depth: 200}, envelopeMm: {min: [0,0,0], max: [180,160,200], sources: ['manual'], locator: at.locator}};
    const header = part.instances.find(row => row.id === 'JHDR1');
    const mount = part.instances.find(row => row.id === 'MH_A');
    part.instances = [{...header, at: {...at, quaternion: [0, 0, Math.SQRT1_2, Math.SQRT1_2]}, rotationDeg: 0},
      {...mount, at: {...at, xyzMm: [60, 16, 100]}, rotationDeg: 0}];
    part.unplaced = [];
    part.caseAssembly = {removablePanels: ['JHDR1'], locations: [{interfaceId: 'JHDR1', options: [option], installed: ['MH_A']}],
      limits: [{kind: 'gpu', dimension: 'length', valueMm: null, conditions: 'Source omits installed clearance.', sources: ['manual'], locator: at.locator}]};
  });
  await call(roots, 'part_build', {job});
  const asset = await readJson(path.join(job, LAYOUT.asset));
  await call(roots, 'part_render', {job});
  const renders = await readJson(path.join(job, LAYOUT.renderIndex));
  for (const name of ['interior', 'service']) {
    const file = viewFile(name, 'beauty');
    assert.ok(renders.views.includes(file));
    assert.ok((await readFile(path.join(job, file))).length > 0);
  }
  assert.deepEqual(asset.caseAssembly.locations[0].options, [option]);
  assert.equal(asset.caseAssembly.limits[0].valueMm, null);
  const header = asset.interfaces.find(row => row.id === 'JHDR1');
  near(header.frame.positionMm, at.xyzMm);
  near(header.insertion.outwardNormal, [-1,0,0]);
  const r = await report(job);
  for (const id of ['contacts', 'frames']) assert.equal(checkOf(r, id).status, 'pass', id);
  // This fixture places two mounts inside a 180 mm case, without modeling the case walls.
  assert.match(checkOf(r, 'outline').issues.join(' '), /Rigid exterior on x: mesh measures .* source gives 180 mm .*short/);
  assert.deepEqual(validateAsset(asset).errors, []);
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances[0].evidence.pin1 = {status: 'unknown', locator: 'Synthetic photo shows terminals but hides numbering.'};
  });
  await call(roots, 'part_build', {job});
  const counted = (await readJson(path.join(job, LAYOUT.asset))).interfaces.find(i => i.id === 'JHDR1').contacts;
  assert.deepEqual(counted.populated, header.contacts.populated);
  assert.equal(counted.pin1.status, 'unknown');
  assert.equal(counted.pin1.localMm, undefined);
  asset.caseAssembly.locations[0].installed = ['MISSING'];
  assert.match(validateAsset(asset).errors.join(' '), /missing interface MISSING/);
});

await test('Memory and storage exports follow edits to the sourced product facts', async () => {
  for (const kind of ['memory', 'storage']) {
    const fact = {id: 'capacity', subject: 'Module', predicate: 'Capacity in GB', value: 16, status: 'nominal', sourceIds: ['manual'], locator: 'Synthetic specification, table 1.'};
    const {job} = await rebuilt(kind + '-facts', async job => {
      await editJson(path.join(job, LAYOUT.job), j => { j.part.kind = kind; j.generator = kind; });
      await editJson(path.join(job, LAYOUT.part), part => { part.identity.kind = kind; });
      await editJson(path.join(job, LAYOUT.knowledge), knowledge => { knowledge.facts = [fact]; });
    });
    assert.deepEqual((await readJson(path.join(job, LAYOUT.asset))).facts, [fact]);
    await editJson(path.join(job, LAYOUT.knowledge), knowledge => { knowledge.facts[0].value = 32; });
    assert.equal((await call(roots, 'part_status', {job})).phase, 'build');
    await call(roots, 'part_build', {job});
    assert.equal((await readJson(path.join(job, LAYOUT.asset))).facts[0].value, 32);
  }
});

await test('A visual-only component keeps its mesh and close-up without becoming a mating interface', async () => {
  const {job, report: r} = await rebuilt('visual-detail', async job => {
    await cp(path.join(job, LAYOUT.components, 'mount-pad'), path.join(job, LAYOUT.components, 'drill-detail'), {recursive: true});
    await editJson(path.join(job, LAYOUT.part), part => {
      const mount = part.instances.find(i => i.id === 'MH_A');
      part.instances.push({...mount, component: 'drill-detail', id: 'DETAIL', lookOnly: true, at: {mm: [80, 120], source: 'manual', locator: 'Synthetic board drilling detail.'}});
    });
  });
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb)));
  const detail = geometry.byName.get('instance:DETAIL');
  assert.equal(geometry.nodes[detail.parent].name, 'visual-details');
  assert.ok(geometry.subtree(detail).some(n => n.mesh !== null));
  assert.equal(geometry.byName.has('interface:DETAIL'), false);
  for (const file of [LAYOUT.asset, LAYOUT.inventory, LAYOUT.report]) {
    assert.equal((await readJson(path.join(job, file))).interfaces.some(i => i.id === 'DETAIL'), false, file);
  }
  assert.equal(r.visualDetails[0].id, 'DETAIL');
  assert.equal(checkOf(r, 'frames').status, 'pass');
  assert.deepEqual(checkOf(r, 'inventory'), checkOf(await report(base), 'inventory'));
  await call(roots, 'part_render', {job});
  const index = await readJson(path.join(job, LAYOUT.renderIndex));
  assert.ok(index.closeups.some(c => c.instance === 'DETAIL'));
  assert.ok(index.sheets.every(s => !s.instances.includes('DETAIL')));
  await editInstance('JHDR1', i => { i.lookOnly = true; })(job);
  await assert.rejects(call(roots, 'part_build', {job}), /lookOnly requires a contactless mount or relief/);
});

await test('A PSU and a cooler export spatial mounts and retain the stated basis of their envelope', async () => {
  for (const kind of ['psu', 'cooler']) {
    const job = await copyJob(base, kind + '-mount');
    const facts = [{id: 'size', subject: 'Mount', predicate: 'width', value: 100, status: 'nominal', sourceIds: ['manual'], locator: 'Synthetic page 1.'}];
    await editJson(path.join(job, LAYOUT.knowledge), k => { k.facts = facts; });
    await editJson(path.join(job, LAYOUT.job), spec => {
      spec.part.kind = kind;
      spec.generator = kind;
    });
    await editJson(path.join(job, LAYOUT.part), part => {
      part.identity.kind = kind;
      part.body = {pcb: false, outlineMm: {width: 180, depth: 200}, envelopeMm: {
        min: [0,0,0], max: [180,160,200], sources: ['manual'], locator: 'Synthetic mechanical example.',
        ...(kind === 'cooler' && {label: 'estimated'})
      }};
      const mount = part.instances.find(i => i.id === 'MH_A');
      part.instances = [{...mount, rotationDeg: 0, at: {xyzMm: [60,40,80], source: 'manual',
        locator: 'Synthetic mount position.', quaternion: [0,0,Math.SQRT1_2,Math.SQRT1_2]}}];
      if (kind === 'cooler') part.instances[0].evidence.identity.status = 'estimated';
      if (kind === 'psu') part.cableAssemblies = [{id: 'harness', label: 'Test harness', sources: ['manual'], locator: 'Synthetic bundle.',
        lengthMm: 600, ends: [{interfaceId: 'MH_A', side: 'psu'}]}];
      part.unplaced = [];
    });
    await call(roots, 'part_build', {job});
    const asset = await readJson(path.join(job, LAYOUT.asset));
    const mount = asset.interfaces.find(row => row.id === 'MH_A');
    near(mount.frame.positionMm, [60,40,80]);
    assert.equal(asset.dimensions.envelopeX.status, kind === 'cooler' ? 'estimated' : 'nominal');
    assert.deepEqual(asset.facts, facts);
    assert.equal(mount.identityStatus, kind === 'cooler' ? 'estimated' : 'verified');
    if (kind === 'cooler') {
      await call(roots, 'part_render', {job});
      assert.ok((await readJson(path.join(job, LAYOUT.renderIndex))).views.includes(viewFile('underside', 'beauty')));
    }
    assert.deepEqual(validateAsset(asset).errors, []);
    if (kind === 'psu') {
      assert.equal(asset.cableAssemblies[0].ends[0].interfaceId, 'MH_A');
      asset.cableAssemblies[0].bodies = ['MH_A'];
      assert.match(validateAsset(asset).errors.join(' '), /repeated member/);
    }
    const measured = await report(job);
    if (kind === 'psu') assert.match(checkOf(measured, 'outline').issues.join(' '), /Rigid exterior.*short/);
    else assert.equal(checkOf(measured, 'outline').status, 'pass');
  }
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
  assert.deepEqual(Object.fromEntries(r.checks.map(c => [c.id, c.status])), {sources: 'pass', inventory: 'not_assessable', connectors: 'pass', conformance: 'pass', contacts: 'pass', frames: 'pass', manual: 'pass', mating: 'pass', outline: 'pass', clearance: 'pass', registration: 'pass', 'kind-rules': 'pass', format: 'pass'});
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

await test('Surface finishes: the job gives each role its colour and finish, the old colors give the hex alone, a role left unset is grey and listed', async () => {
  const sourced = what => ({sourceId: 'front', locator: 'SYNTHETIC front photo, ' + what});
  const {job, report: r} = await rebuilt('finish-board', job => editJson(path.join(job, componentFile('pin-header-2x5', 'component')), c => {
    delete c.colors;
    c.finishes = {housing: {hex: '#20242a', finish: 'gloss-plastic', ...sourced('JHDR1 housing')}, contact: {finish: 'gold', sourceId: 'manual', locator: 'SYNTHETIC contact plating table, JHDR1'}};
  }));
  assert.equal(checkOf(r, 'conformance').status, 'pass');
  const {report: unpictured} = await rebuilt('finish-hex-without-photo', job => editJson(path.join(job, componentFile('pin-header-2x5', 'component')), c => {
    c.finishes = {contact: {hex: '#b3ad98', finish: 'gold', sourceId: 'manual', locator: 'SYNTHETIC plating table without a photo'}};
  }));
  assert.ok(checkOf(unpictured, 'conformance').issues.some(i => i.includes('finish contact') && i.includes('photo')));
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), material = name => geometry.triangles(geometry.byName.get(name))[0].material;
  const housing = material('JHDR1/mating-face'), gold = material('JHDR1/pin1');
  assert.equal(housing.name, 'role:housing gloss-plastic #20242a');
  near([...housing.color, housing.metalness, housing.roughness], [...hexMaterial('x', '#20242a').color.toArray(), 0, FINISHES['gloss-plastic'].roughness]);
  // A metal finish alone takes the metal's own colour.
  near([...gold.color, gold.metalness, gold.roughness], [...FINISHES.gold.f0, 1, FINISHES.gold.roughness], 0.01);
  // TPM1's colors give its housing the hex with the finish assumed; its contacts have no finish: neutral grey, listed.
  const byRole = list => [...list].sort((a, b) => a.role.localeCompare(b.role));
  assert.deepEqual(byRole(r.unsetFinishes.filter(u => u.component === 'gap-header')), [
    {component: 'gap-header', role: 'contact', missing: 'hex and finish (neutral grey)', instances: ['TPM1']},
    {component: 'gap-header', role: 'housing', missing: 'finish (matte-plastic assumed)', instances: ['TPM1']}
  ]);
  assert.equal(r.unsetFinishes.some(u => u.component === 'pin-header-2x5'), false);
  const grey = material('TPM1/pin1');
  assert.equal(grey.name, 'role:contact unset');
  near(grey.color, hexMaterial('x', NEUTRAL_HEX).color.toArray());
  // A role with no colour from the job takes its instance's photo region: the albedo part_build sampled, cited.
  const {job: sampledJob, report: sampled} = await rebuilt('sampled-board', job => editJson(path.join(job, componentFile('gap-header', 'component')), c => {
    delete c.colors;
  }));
  const evidence = sampled.photoEvidence.TPM1, tpm = readGeometry(await readFile(path.join(sampledJob, LAYOUT.glb)));
  assert.deepEqual([evidence.sourceId, evidence.albedo === evidence.palette[0], evidence.finishHint], ['front', true, 'matte-plastic']);
  assert.equal(tpm.triangles(tpm.byName.get('TPM1/housing'))[0].material.name, 'role:housing matte-plastic ' + evidence.albedo + ' (photo-sampled)');
  // A cavity needs no source: near-black.
  assert.deepEqual(resolveFinish('cavity', {}, null, 'housing'), {...CAVITY, missing: null});
});

await test('photoTop: the faces the top photo sees take it through the board registration; sides, pins and covered faces keep their finishes', async () => {
  const {job, report: r} = await rebuilt('phototop-board', editInstance('JHDR1', i => {
    i.photoTop = true;
  }));
  assert.equal(checkOf(r, 'format').status, 'pass');
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), triangles = geometry.subtree(geometry.byName.get('instance:JHDR1')).flatMap(n => geometry.triangles(n));
  const photo = triangles.filter(t => t.material.name === 'part-top-photo');
  assert.ok(photo.length >= 2 && photo.length < triangles.length / 2, photo.length + ' photo faces');
  // The UV of each vertex is the board-top registration at its (x, z): px = 20 + 2 mm on the synthetic photo.
  for (const t of photo) t.vertices.forEach(([x, , z], k) => near(t.uvs[k], [(20 + 2000 * x) / PHOTO.width, (20 + 2000 * z) / PHOTO.height], 1e-5));
  assert.ok(photo.every(t => Math.abs(t.vertices[0][1] - 0.0025) < 1e-6), 'only the housing top, at 2.5 mm');
  assert.equal(geometry.subtree(geometry.byName.get('JHDR1/pin1')).flatMap(n => geometry.triangles(n)).some(t => t.material.image !== null), false);
  const {report: bad} = await rebuilt('phototop-bad', editInstance('JHDR1', i => {
    i.photoTop = 'yes';
  }));
  assert.match(row(bad, 'JHDR1').notBuilt, /photoTop must be true or false/);
});

await test('An exposed motherboard port uses the rear image on its pierced shell and preserves its finish and socket', async () => {
  const {job, report: r} = await rebuilt('exposed-rear-port', async job => {
    await editInstance('REAR1', (port, part) => {
      port.photoTop = true;
      part.appearance.views.push({id: 'rear-shell', target: 'rear', source: 'rear', method: 'SYNTHETIC registered rear port face'});
    })(job);
    const plated = {hex: '#aaaaaa', finish: 'nickel', sourceId: 'rear', locator: 'SYNTHETIC rear port flange'};
    await editJson(path.join(job, componentFile('side-port', 'component')), c => { c.finishes = {shell: plated}; });
    await writeFile(path.join(job, componentFile('side-port', 'model')), `import {group, mesh, box, role} from '#shapes/geometry.mjs';
import {rectangle, extrude} from '#shapes/profile.mjs';
export function build({dims, core}) {
  const flange = extrude(rectangle(0,0,12,6), [rectangle(0,0,9,4)], 4.5, 0.5).rotateX(Math.PI / 2);
  return group('port', [
    mesh('flange', flange, role('shell'), {photoTargets: ['rear']}),
    mesh('recess', box([9,4,0.5], [0,0,-4.75]), role('cavity'), {photoTargets: ['rear']}),
    mesh('insert', box([6,0.5,5], [0,0,-1.75]), role('insert')),
    core.buildCore(dims)
  ]);
}`);
  });
  assert.equal(checkOf(r, 'format').status, 'pass');
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb)));
  // Multi-material exports can put the primitives below the owning node.
  const faces = name => geometry.subtree(geometry.byName.get('REAR1/' + name)).flatMap(n => geometry.triangles(n));
  const flange = faces('flange'), projected = flange.filter(t => t.material.image !== null);
  assert.ok(projected.length >= 4 && projected.length < flange.length);
  let projectedArea = 0;
  for (const t of projected) {
    const [a,b,c] = t.vertices;
    projectedArea += Math.abs((b[1]-a[1])*(c[2]-a[2]) - (b[2]-a[2])*(c[1]-a[1])) * 0.5e6;
    near([t.material.metalness, t.material.roughness], [1, 0.12]);
    t.vertices.forEach(([x,y,z], k) => {
      near([x], [0]);
      const [u,v] = rearPx([1000*z, -1000*y]);
      near(t.uvs[k], [u / REAR_PHOTO.width, v / REAR_PHOTO.height], 1e-5);
    });
  }
  near([projectedArea], [12*6 - 9*4], 1e-4);
  for (const name of ['recess','pin1']) assert.ok(faces(name).every(t => t.material.image === null), name);
  assert.ok(faces('insert').every(t => !t.material.name.startsWith('part-rear-photo')));
  assert.equal(geometry.byName.has('rear-shield'), false);
});

await test('photoTop: a registered edge photo textures the faces toward its edge, through the edge registration; the top photo keeps the tops', async () => {
  // SYNTHETIC: the +z edge seen from outside, edge-plane (x, -y) mm at [20 + 2x, 60 + 2(-y)] px.
  const edgePx = ([x, ny]) => [20 + 2 * x, 60 + 2 * ny];
  const {job, report: r} = await rebuilt('edge-photo-board', async job => {
    await editInstance('JHDR1', i => {
      i.photoTop = true;
    })(job);
    const scratch = await tempRoot();
    await writeFile(path.join(scratch, 'edge.png'), drawnPng(528, 100));
    await call(roots, 'source_add', {job, id: 'edge', file: path.join(scratch, 'edge.png'), kind: 'manufacturer_photo', license: 'redistributable', locator: 'SYNTHETIC gallery image 3', view: 'side'});
    const points = [[0, 0], [200, 0], [200, -20], [0, -20], [60, -15]].map((boardMm, i) => ({name: 'edge datum ' + (i + 1), imagePx: edgePx(boardMm), boardMm, sourceId: 'manual', locator: 'SYNTHETIC manual p.2, edge datum ' + (i + 1)}));
    await call(roots, 'photo_register', {job, sourceId: 'edge', target: 'edge+z', points});
  });
  assert.equal(checkOf(r, 'format').status, 'pass');
  assert.deepEqual(r.appearance.filter(a => a.target === 'edge+z').map(a => [a.id, a.source, a.default]), [['edge-plus-z-photo', 'edge', true]]);
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), triangles = geometry.subtree(geometry.byName.get('instance:JHDR1')).flatMap(n => geometry.triangles(n));
  const onEdge = triangles.filter(t => t.material.name === 'part-edge-plus-z-photo'), onTop = triangles.filter(t => t.material.name === 'part-top-photo');
  assert.ok(onEdge.length >= 2 && onTop.length >= 2, onEdge.length + ' edge faces, ' + onTop.length + ' top faces');
  // The edge faces are the housing's +z face, its UVs the edge registration at each vertex's (x, -y).
  const zs = onEdge.flatMap(t => t.vertices.map(v => v[2]));
  assert.ok(Math.max(...zs) - Math.min(...zs) < 1e-6, 'one face at one z');
  for (const t of onEdge) t.vertices.forEach(([x, y], k) => near(t.uvs[k], [(20 + 2000 * x) / 528, (60 - 2000 * y) / 100], 1e-5));
  assert.ok(onEdge.every(t => t.material.image !== null), 'the edge photo is embedded');
});

await test('Look parts: boxes read on the top photo become 3D capacitors, a heatsink and a fan, in the photo colour with the photo on top, look-only and estimated; one off the board or over a part fails the outline check', async () => {
  const unknown = what => ({valueMm: what === 'cap' ? 10 : what === 'fins' ? 8 : 6, unknown: 'SYNTHETIC: no source gives the ' + what + ' height'});
  const LOOKS = [
    {id: 'CAP', shape: 'cylinder', at: {view: 'front', boxes: [[px([140, 200]), px([148, 208])], [px([150, 200]), px([158, 208])]]}, height: unknown('cap'), locator: 'SYNTHETIC front photo, two capacitors'},
    {id: 'HS', shape: 'heatsink', fins: {count: 5}, at: {view: 'front', box: [px([140, 240]), px([170, 250])]}, height: unknown('fins'), locator: 'SYNTHETIC front photo, a finned heatsink'},
    {id: 'FAN', shape: 'fan', blades: 7, at: {view: 'front', box: [px([180, 200]), px([220, 240])]}, height: unknown('fan'), locator: 'SYNTHETIC front photo, a fan'}
  ];
  const withLooks = (looks, change = () => {}) => job => editJson(path.join(job, LAYOUT.part), part => {
    part.looks = structuredClone(looks);
    change(part);
  });
  const {job, build: b, report: r} = await rebuilt('looks-board', withLooks(LOOKS));
  assert.equal(b.checks.outline, 'pass', b.failing.join('; '));
  assert.deepEqual(r.looks.map(l => [l.id, l.shape, l.position, l.size]), [['CAP.1', 'cylinder', 'measured', 'estimated'], ['CAP.2', 'cylinder', 'measured', 'estimated'], ['HS', 'heatsink', 'measured', 'estimated'], ['FAN', 'fan', 'measured', 'estimated']]);
  assert.ok(r.unknowns.includes('CAP look height: SYNTHETIC: no source gives the cap height'), r.unknowns.join('; '));
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), box = name => bounds(geometry.subtree(geometry.byName.get(name)).flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)));
  near([...box('look:CAP.1').min, ...box('look:CAP.1').max], [140, 0, 200, 148, 10, 208], 1e-3);
  near([...box('look:CAP.2').min, ...box('look:CAP.2').max], [150, 0, 200, 158, 10, 208], 1e-3);
  near([...box('look:HS').min, ...box('look:HS').max], [140, 0, 240, 170, 8, 250], 1e-3);
  near([...box('look:FAN').min, ...box('look:FAN').max], [180, 0, 200, 220, 6, 240], 1e-3);
  // Five fins across the heatsink's short side, seven blades round the hub inside a ring.
  assert.deepEqual(['HS/fin4', 'HS/fin5', 'FAN/blade6', 'FAN/blade7', 'FAN/hub', 'FAN/frame'].map(n => geometry.byName.has(n)), [true, false, true, false, true, true]);
  // The photo on the tops; the sides in the colour sampled from the photo; a fan's blades never take the photo.
  const materials = name => new Set(geometry.triangles(geometry.byName.get(name)).map(t => t.material.name));
  assert.ok(materials('CAP.1/body').has('part-top-photo'));
  assert.ok([...materials('CAP.1/body')].some(m => /^role:body matte-plastic #[0-9a-f]{6} \(photo-sampled\)$/.test(m)), [...materials('CAP.1/body')].join(', '));
  assert.ok(materials('FAN/hub').has('part-top-photo'));
  assert.equal(materials('FAN/blade0').has('part-top-photo'), false);
  // A cylinder is round whatever its box: an upright can read 8 x 10 mm (its side seen in parallax) is 8 mm across,
  // centred in the box; one lying along x is round across y and z, resting on its base.
  const {job: round} = await rebuilt('looks-round', withLooks([
    {id: 'CAN', shape: 'cylinder', at: {view: 'front', box: [px([140, 200]), px([148, 210])]}, height: unknown('cap'), locator: 'SYNTHETIC front photo, a can seen in parallax'},
    {id: 'CELL', shape: 'cylinder', axis: 'x', at: {view: 'front', box: [px([150, 200]), px([170, 206])]}, height: unknown('fan'), locator: 'SYNTHETIC front photo, a cell lying down'},
    {id: 'MIRRORED', shape: 'fan', blades: 7, mirror: true, at: {view: 'front', box: [px([180, 200]), px([220, 240])]}, height: unknown('fan'), locator: 'SYNTHETIC front photo, a fan turning the other way'}
  ]));
  const g = readGeometry(await readFile(path.join(round, LAYOUT.glb))), boxOf = name => bounds(g.subtree(g.byName.get(name)).flatMap(n => g.vertices(n)).map(v => v.map(x => x * 1000)));
  near([...boxOf('look:CAN').min, ...boxOf('look:CAN').max], [140, 0, 201, 148, 10, 209], 1e-3);
  near([...boxOf('look:CELL').min, ...boxOf('look:CELL').max], [150, 0, 200, 170, 6, 206], 1e-3);
  // A mirrored fan's blades are the plain fan's reflected across the box's x centre line.
  const blade = (geometry, name) => bounds(geometry.vertices(geometry.byName.get(name)).map(v => v.map(x => x * 1000)));
  const plain = blade(geometry, 'FAN/blade0'), mirrored = blade(g, 'MIRRORED/blade0');
  near([mirrored.min[0], mirrored.max[0], mirrored.min[2] - 200, mirrored.max[2] - 200], [plain.min[0], plain.max[0], 240 - plain.max[2], 240 - plain.min[2]], 1e-3);
  // Off the board, over a part, or with a shape that is not one: each is listed, and the rest still builds.
  const {build: off, report: o} = await rebuilt('looks-off-board', withLooks([{...LOOKS[0], at: {view: 'front', box: [px([238, 296]), px([250, 304])]}}]));
  assert.ok(checkOf(o, 'outline').issues.includes('look CAP reaches outside the board outline 243.84 x 304.8 mm'), checkOf(o, 'outline').issues.join('; '));
  assert.equal(off.checks.outline, 'fail');
  const onHeader = [px([PLACED.JHDR1.at[0] - 2, PLACED.JHDR1.at[1] - 2]), px([PLACED.JHDR1.at[0] + 2, PLACED.JHDR1.at[1] + 2])];
  const {report: over} = await rebuilt('looks-over', withLooks([{...LOOKS[0], at: {view: 'front', box: onHeader}}]));
  assert.ok(checkOf(over, 'outline').issues.some(i => /^JHDR1 and look CAP overlap by 4 mm/.test(i)), checkOf(over, 'outline').issues.join('; '));
  const {build: declared} = await rebuilt('looks-declared', withLooks([{...LOOKS[0], at: {view: 'front', box: onHeader}, overlaps: ['JHDR1']}]));
  assert.equal(declared.checks.outline, 'pass', declared.failing.join('; '));
  const {build: bad, report: w} = await rebuilt('looks-bad', withLooks([{...LOOKS[0], shape: 'sphere'}, LOOKS[2]]));
  assert.ok(checkOf(w, 'outline').issues.some(i => /^look CAP: shape must be one of block, choke, cylinder, heatsink, fan/.test(i)), checkOf(w, 'outline').issues.join('; '));
  assert.deepEqual([bad.built, w.looks.map(l => l.id)], [7, ['FAN']]);
});

await test('A part with no PCB: body.pcb false draws no board, the outline is its footprint, and a plug on a cable may lie outside it', async () => {
  const fan = cable => job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.pcb = false;
    part.looks = [{id: 'ROTOR', shape: 'fan', blades: 9, frame: 'square', at: {view: 'front', box: [px([140, 170]), px([220, 250])]}, height: {valueMm: 25, unknown: 'SYNTHETIC: no source gives the frame depth'}, locator: 'SYNTHETIC front photo, the fan'}];
    const plug = part.instances.find(i => i.id === 'FAN1');
    plug.at.mm = [260, 100];
    if (cable) plug.cable = 'SYNTHETIC: the plug on its 300 mm lead, laid beside the frame';
  });
  const {job, build: b, report: r} = await rebuilt('no-pcb', fan(true));
  assert.equal(b.checks.outline, 'pass', b.failing.join('; '));
  assert.equal(r.unknowns.some(u => u.startsWith('body thickness')), false, r.unknowns.join('; '));
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb)));
  assert.deepEqual([geometry.byName.has('body'), geometry.byName.has('ROTOR/blade8'), geometry.byName.has('ROTOR/frame')], [false, true, true]);
  const {build: loose} = await rebuilt('no-pcb-loose', fan(false));
  assert.match(loose.failing.join('\n'), /outline: FAN1 reaches outside the board outline/);
  const {build: accessory, job: accessoryJob} = await rebuilt('loose-accessory', job =>
    fan(false)(job).then(() => editJson(path.join(job, LAYOUT.part), part => {
      const item = part.instances.find(i => i.id === 'FAN1');
      item.accessory = 'Separately supplied replacement clip';
      item.at = {xyzMm: [260, 8, 100], source: 'manual', locator: 'Independent loose pose.'};
    })));
  assert.equal(accessory.checks.outline, 'pass', accessory.failing.join('; '));
  const accessoryAsset = JSON.parse(await readFile(path.join(accessoryJob, LAYOUT.asset), 'utf8'));
  assert.equal(accessoryAsset.interfaces.find(i => i.id === 'FAN1').accessory, 'Separately supplied replacement clip');
  // The fan and CPU generators use the shared generator for their kind.
  for (const kind of ['fan', 'cpu']) {
    const {build: own, report: k} = await rebuilt('kind-' + kind, job => fan(true)(job).then(async () => {
      await editJson(path.join(job, LAYOUT.job), j => {
        Object.assign(j, {generator: kind, part: {...j.part, kind}});
      });
      await editJson(path.join(job, LAYOUT.part), part => {
        part.identity.kind = kind;
      });
    }));
    assert.deepEqual([kind, own.checks.outline, own.checks['kind-rules']], [kind, 'pass', 'pass'], own.failing.join('; '));
    assert.equal(k.modelSha256.length, 64);
  }
});

await test('Plug clearance: a part within 10 mm of a connector\'s mating face along its insertion axis blocks its mate, declared overlap or not; one higher up or removable leaves room', async () => {
  const cover = baseMm => job => editJson(path.join(job, LAYOUT.part), part => {
    part.looks = [{id: 'COVER', shape: 'block', at: {view: 'front', box: [px([PLACED.JHDR1.at[0] - 8, PLACED.JHDR1.at[1] - 4]), px([PLACED.JHDR1.at[0] + 8, PLACED.JHDR1.at[1] + 4])]}, base: {valueMm: baseMm, unknown: 'SYNTHETIC: a cover on standoffs'}, height: {valueMm: 2, unknown: 'SYNTHETIC: no source gives the cover'}, overlaps: ['JHDR1'], locator: 'SYNTHETIC front photo, a cover over the header'}];
  });
  assert.equal(first.checks.clearance, 'pass');
  const {build: low, report: r} = await rebuilt('clearance-low', cover(8));
  assert.deepEqual([low.checks.outline, low.checks.clearance], ['pass', 'fail']);
  assert.deepEqual(checkOf(r, 'clearance').issues, ['JHDR1: look COVER lies 5.5 mm out from its mating face along its insertion axis, within the 10 mm its mate needs']);
  const {build: high} = await rebuilt('clearance-high', cover(13));
  assert.equal(high.checks.clearance, 'pass', high.failing.join('; '));
  // A part that comes off before the mate goes in (a pick-and-place cap) says so, and leaves room.
  const {build: cap} = await rebuilt('clearance-removable', job => cover(8)(job).then(() => editJson(path.join(job, LAYOUT.part), part => {
    part.looks[0].removable = 'SYNTHETIC: a dust cover, removed before the header is used';
  })));
  assert.equal(cap.checks.clearance, 'pass', cap.failing.join('; '));
});

await test('The assembled rear opening stays clear to the recessed port surface and the top photo can locate its tip', async () => {
  const recessed = async (job, blocked) => {
    // The two side walls define the front tip. A separate plate inside the bore must be detected
    // even when the centre hits the connector's tongue first, as on a USB socket.
    const module = `import {box, group, mesh, role} from '#shapes/geometry.mjs';
export function build({dims, params, core}) {
  const {width, depth, height, pinWidth} = dims;
  const wall = (name, size, pos) => mesh(name, box(size, pos), role('housing'));
  const x = (width - pinWidth) / 2;
  return group('port', [core.buildCore(dims, params),
    wall('left', [pinWidth,height,depth], [-x,0,0]), wall('right', [pinWidth,height,depth], [x,0,0]),
    wall('tongue', [width,pinWidth,depth], [0,0,0]), wall('back', [width,height,pinWidth], [0,0,(pinWidth-depth)/2])]);
}`;
    await writeFile(path.join(job, componentFile('side-port', 'model')), module);
    await editJson(path.join(job, LAYOUT.part), part => {
      const port = part.instances.find(i => i.id === 'REAR1');
      port.at.tip = {view: 'front', px: px([-2, 50])};
      if (blocked) part.looks = [{id: 'CAGE', shape: 'block', at: {view: 'front', box: [px([2,45]), px([3,55])]}, height: {valueMm: 6, unknown: 'SYNTHETIC assembled cage'}, overlaps: ['REAR1'], locator: 'SYNTHETIC port backing'}];
    });
  };
  const {report: blocked} = await rebuilt('rear-backing', job => recessed(job, true));
  assert.deepEqual(checkOf(blocked, 'clearance').issues, ['REAR1: look CAGE obstructs its rear opening before the port surface']);
  const {job, build} = await rebuilt('rear-open', job => recessed(job, false));
  assert.equal(build.checks.clearance, 'pass');
  const port = (await readJson(path.join(job, LAYOUT.asset))).interfaces.find(i => i.id === 'REAR1');
  near(port.frame.positionMm, [3,3,50], 1e-4);
});

await test('Sourced inventory counts independent GLB interfaces and their contacts per connector', async () => {
  const expected = {connector: 'side-port', count: 1, contactsEach: 4, sources: ['manual'], locator: 'SYNTHETIC p.3'};
  const tally = rows => job => editJson(path.join(job, LAYOUT.part), part => { part.inventory.expected = rows; });
  const {report: good} = await rebuilt('inventory-match', tally([expected]));
  assert.deepEqual(checkOf(good, 'inventory').counts[0].built, ['REAR1']);
  assert.equal(checkOf(good, 'inventory').status, 'not_assessable');
  assert.match(checkOf(good, 'inventory').reasons[0], /No source tally covers/);
  const {report: unavailable} = await rebuilt('inventory-unverified', async job => {
    await tally([expected])(job);
    await editJson(path.join(job, LAYOUT.job), input => { input.sources.find(s => s.id === 'manual').sha256 = '0'.repeat(64); });
    await editJson(path.join(job, LAYOUT.part), part => { part.inventory.complete = false; });
  });
  const unverified = checkOf(unavailable, 'inventory');
  assert.equal(unverified.status, 'not_assessable');
  assert.ok(unverified.reasons.some(r => r.includes('could not be verified: manual')));
  assert.ok(unverified.reasons.some(r => r.includes('incomplete')));
  const invalid = await copyJob(base, 'invalid-tally');
  await tally([{...expected, sources: ['unrecorded']}])(invalid);
  await assert.rejects(call(roots, 'part_build', {job: invalid}), /expected count cites unknown source receipt/);
  const {report: bad} = await rebuilt('inventory-mismatch', tally([{...expected, count: 2, contactsEach: 2}, {...expected, connector: 'different-port'}]));
  const issues = checkOf(bad, 'inventory').issues;
  assert.equal(issues.length, 3);
  assert.match(issues[0], /side-port: expected 2 .*built 1/);
  assert.match(issues[1], /REAR1: expected 2 contacts .*built 4/);
  assert.match(issues[2], /different-port: expected 1 .*built 0/);
  assert.equal(first.checks.inventory, 'not_assessable');
});

await test('A sculpted relief: its model.mjs draws the body inside its traced outline\'s prism, linted as any model.mjs; one reaching outside fails conformance', async () => {
  // SYNTHETIC sculpted relief: a frame block over the outline and a hub look.hubHeight high on half of it.
  const sculpt = scale => `import {box, mesh, group, role} from '#shapes/geometry.mjs';
// SYNTHETIC sculpted relief (test fixture): role hub is the raised centre.
export function build({relief, look}) {
  const xs = relief.outlineMm.map(p => p[0]), zs = relief.outlineMm.map(p => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], top = relief.baseMm + relief.heightMm, frameTop = top - look.hubHeight;
  const frame = mesh('frame', box([x1 - x0, frameTop - relief.baseMm, z1 - z0], [(x0 + x1) / 2, (relief.baseMm + frameTop) / 2, (z0 + z1) / 2]), role('body'));
  const hub = mesh('hub', box([(x1 - x0) * ${scale}, look.hubHeight, (z1 - z0) / 2], [(x0 + x1) / 2, frameTop + look.hubHeight / 2, (z0 + z1) / 2]), role('hub'));
  return group('sculpted', [frame, hub]);
}
`;
  const sculpted = scale => async job => {
    await addJobConnector(job, {standard: {...structuredClone(JOB_CONNECTOR.standard), id: 'board-fan', title: 'SYNTHETIC sculpted fan', kind: 'relief', dimensions: undefined}, core: '// SYNTHETIC relief\n'});
    await writeJobModel(job, 'fan-body', {component: {implements: 'board-fan@1', title: 'SYNTHETIC fan body', look: {hubHeight: {valueMm: 3, unknown: 'SYNTHETIC: no source gives the hub'}}, relief: {
      outline: {view: 'front', px: [[140, 170], [150, 170], [150, 190], [140, 190]].map(px)},
      height: {valueMm: 12, unknown: 'SYNTHETIC: no source gives the height'}
    }}, model: sculpt(scale)});
    await editJson(path.join(job, LAYOUT.part), part => {
      part.instances = part.instances.filter(i => i.id !== 'LED1');
      part.instances.push({id: 'FAN_BODY', component: 'fan-body', evidence: {identity: {sources: ['front'], locator: 'SYNTHETIC front photo, the fan'}}});
    });
  };
  const {job, report: r} = await rebuilt('sculpted-board', sculpted('0.5'));
  assert.deepEqual([row(r, 'FAN_BODY').position, row(r, 'FAN_BODY').shape, row(r, 'FAN_BODY').housing], ['measured', 'estimated', 'sculpted']);
  assert.equal(checkOf(r, 'conformance').status, 'pass', JSON.stringify(checkOf(r, 'conformance').issues));
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), box = name => bounds(geometry.subtree(geometry.byName.get(name)).flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)));
  near([...box('instance:FAN_BODY').min, ...box('instance:FAN_BODY').max], [140, 0, 170, 150, 12, 190], 1e-4);
  near([box('FAN_BODY/hub').min[1], box('FAN_BODY/hub').max[0] - box('FAN_BODY/hub').min[0]], [9, 5], 1e-4);
  // The photo on its top, as on any relief: the hub's top and the frame's top beside it.
  assert.ok(geometry.triangles(geometry.byName.get('FAN_BODY/hub')).some(t => t.material.name === 'part-top-photo'));
  // A body twice the outline's width reaches outside the prism: conformance fails on its envelope.
  const {report: wide} = await rebuilt('sculpted-wide', sculpted('2'));
  assert.ok(checkOf(wide, 'conformance').issues.some(i => /fan-body: envelope: the model spans x/.test(i)), JSON.stringify(checkOf(wide, 'conformance').issues));
});

await test('A relief: an outline traced on the registered photo, a height and fins as stacked slabs, placed by its outline with the photo on top', async () => {
  const {job, report: r} = await rebuilt('relief-board', async job => {
    await addJobConnector(job, {standard: {...structuredClone(JOB_CONNECTOR.standard), id: 'board-heatsink', title: 'SYNTHETIC finned heatsink', kind: 'relief', dimensions: undefined}, core: '// SYNTHETIC relief\n'});
    await writeJobModel(job, 'vrm-heatsink', {component: {implements: 'board-heatsink@1', title: 'SYNTHETIC VRM heatsink', relief: {
      outline: {view: 'front', px: [[140, 170], [150, 170], [150, 190], [140, 190]].map(px)},
      height: {valueMm: 12, unknown: 'SYNTHETIC: no source gives the height'},
      fins: {pitchMm: 3, thicknessMm: 1}
    }}});
    await editJson(path.join(job, LAYOUT.part), part => {
      part.instances = part.instances.filter(i => i.id !== 'LED1');
      part.instances.push({id: 'HS1', component: 'vrm-heatsink', evidence: {identity: {sources: ['front'], locator: 'SYNTHETIC front photo, the heatsink'}}});
    });
  });
  assert.deepEqual([row(r, 'HS1').position, row(r, 'HS1').shape, row(r, 'HS1').housing], ['measured', 'estimated', 'relief']);
  assert.ok(r.unknowns.includes('HS1 look height: SYNTHETIC: no source gives the height'), r.unknowns.join('; '));
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb))), box = name => bounds(geometry.subtree(geometry.byName.get(name)).flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)));
  near([...box('instance:HS1').min, ...box('instance:HS1').max], [140, 0, 170, 150, 12, 190], 1e-4);
  // Four 1 mm fins every 3 mm down from the top, over a core shrunk by the 2 mm gap on each side.
  const fins = [0, 1, 2, 3].map(k => box('HS1/relief-fin' + k));
  near(fins.map(f => f.min[1]), [11, 8, 5, 2], 1e-4);
  assert.equal(geometry.byName.has('HS1/relief-fin4'), false);
  near([box('HS1/relief-core').min[0], box('HS1/relief-core').max[0]], [142, 148], 1e-4);
  // The top photo on the top fin only: the lower fins are under it.
  const photoOn = name => geometry.triangles(geometry.byName.get(name)).some(t => t.material.name === 'part-top-photo');
  assert.deepEqual(['HS1/relief-fin0', 'HS1/relief-fin1', 'HS1/relief-core'].map(photoOn), [true, false, true]);
  // A relief is placed by its outline: at is refused.
  const placedAt = await copyJob(job, 'relief-at');
  await editInstance('HS1', i => {
    i.at = {mm: [100, 100], source: 'manual', locator: 'SYNTHETIC manual p.2'};
  })(placedAt);
  await call(roots, 'part_build', {job: placedAt});
  assert.match(row(await report(placedAt), 'HS1').notBuilt, /a relief is placed by its outline; leave at and rotationDeg out/);
  // An overhang is a top plate over other parts (an I/O cover over the rear ports): it may reach past the board
  // outline and over other parts' footprints, while the relief's own outline may not.
  const reliefWith = (outline, overhang) => async job => {
    await writeJobModel(job, 'vrm-heatsink', {component: {implements: 'board-heatsink@1', title: 'SYNTHETIC VRM heatsink', relief: {
      outline: {view: 'front', px: outline.map(px)},
      height: {valueMm: 12, unknown: 'SYNTHETIC: no source gives the height'},
      ...(overhang ? {overhang: {outline: {view: 'front', px: overhang.map(px)}, thickness: {valueMm: 2, unknown: 'SYNTHETIC: no source gives the plate'}}} : {})
    }}});
    await call(roots, 'part_build', {job});
  };
  const overhung = await copyJob(job, 'relief-overhang');
  await reliefWith([[30, 95], [40, 95], [40, 105], [30, 105]], [[-3, 95], [68, 95], [68, 105], [-3, 105]])(overhung);
  assert.equal(checkOf(await report(overhung), 'outline').status, 'pass');
  const offEdge = await copyJob(job, 'relief-off-edge');
  await reliefWith([[-3, 170], [10, 170], [10, 190], [-3, 190]])(offEdge);
  assert.deepEqual(checkOf(await report(offEdge), 'outline').issues, ['HS1 reaches outside the board outline 243.84 x 304.8 mm']);
  // A part's envelope (body.envelopeMm, a graphics card's cooler longer than its PCB): a relief is tested against it
  // instead of the board outline, every part must lie inside it, and asset.json gives its sizes.
  const enveloped = async (slug, min, max) => {
    const copy = await copyJob(offEdge, slug);
    await editJson(path.join(copy, LAYOUT.part), part => {
      part.body.envelopeMm = {min, max, scope: 'clearance', sources: ['manual'], locator: 'SYNTHETIC manual p.1, maximum allowed space'};
    });
    await call(roots, 'part_build', {job: copy});
    return copy;
  };
  const wide = await enveloped('relief-envelope', [-5, -2, -5], [250, 20, 310]);
  assert.equal(checkOf(await report(wide), 'outline').status, 'pass');
  const asset = await readJson(path.join(wide, LAYOUT.asset));
  assert.deepEqual(asset.dimensions.envelopeX, {value: 255, unit: 'mm', status: 'nominal', sourceIds: ['manual']});
  const tight = await enveloped('relief-envelope-tight', [0, -2, 0], [243.84, 10, 304.8]);
  assert.deepEqual(checkOf(await report(tight), 'outline').issues, ['HS1 reaches outside body.envelopeMm by more than 1.5 mm: 3 mm past its -x side, 2 mm past its +y side']);
});

await test('A board outline may be a polygon within its width and depth: the body is drawn to it and every footprint must lie inside it', async () => {
  // A notch cut in from the rear edge across TPM1's left end (x 113.65 to 126.35, z 147.46 to 152.54).
  const notch = [[0, 0], [243.84, 0], [243.84, 304.8], [0, 304.8], [0, 160], [125, 160], [125, 140], [0, 140]];
  const {job, report: r} = await rebuilt('notched-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.outlineMm.points = notch;
  }));
  assert.deepEqual(checkOf(r, 'outline').issues, ['TPM1 reaches outside the board outline (body.outlineMm.points)']);
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb)));
  const corner = geometry.vertices(geometry.byName.get('body')).some(([x, y, z]) => Math.abs(x * 1000 - 125) < 1e-3 && Math.abs(z * 1000 - 160) < 1e-3);
  assert.ok(corner, 'the board body has the notch corner at (125, 160)');
  const part = syntheticPart();
  part.body.outlineMm.points = [[0, 0], [250, 0], [250, 304.8]];
  assert.ok(validatePart(part, {kind: 'motherboard', sources: [{id: 'manual'}, {id: 'front'}, {id: 'rear'}], components: new Map()}).includes('body.outlineMm.points needs at least three [x, z] points within its width and depth'));
});

// A SYNTHETIC card edge: two pads on the board's top face, its frame's mid-height on the board's mid-plane.
const CARD_EDGE = {
  standard: {
    id: 'card-edge', version: '1', title: 'SYNTHETIC card edge (test fixture, not real hardware)', family: 'synthetic-card-edge', matingRole: 'card_edge', gender: 'edge_pad', pinoutRequired: false, keying: null,
    sources: ['lib:synthetic-drawing'], insertionAxis: [0, 0, 1], toleranceMm: 0.05,
    dimensions: {length: {valueMm: 20, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 3, length'}, depth: {valueMm: 8, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 3, depth'}, thickness: {valueMm: 1.6, toleranceMm: 0.1, source: 'lib:synthetic-drawing', locator: 'SYNTHETIC sheet 3, thickness'}}
  },
  core: `// SYNTHETIC test connector: an invented card edge, not a real connector, centred on the frame origin at mid-height.
export const contacts = ({length, thickness}) => ({positions: [{position: 1, mm: [-length / 2 / 2, thickness / 2, 0]}, {position: 2, mm: [length / 2 / 2, thickness / 2, 0]}], populated: 2, rows: 1, cols: 2, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: length / 2}, pin1Mm: [-length / 2 / 2, thickness / 2, 0]});
export const envelope = ({length, depth, thickness}) => ({min: [-length / 2, -thickness / 2, -depth / 2], max: [length / 2, thickness / 2, depth / 2]});
export const matingFace = ({length, depth, thickness}) => ({min: [-length / 2, -thickness / 2, depth / 2], max: [length / 2, thickness / 2, depth / 2]});
`
};

await test('A card edge is the board\'s own edge: its frame\'s mid-height sits on the board\'s mid-plane, not on its top face', async () => {
  const {job, report: r} = await rebuilt('card-edge-board', async job => {
    await writeConnector(path.join(job, jobConnectorDir('card-edge', '1')), structuredClone(CARD_EDGE));
    await writeJobModel(job, 'card-edge', {component: {implements: 'card-edge@1', title: 'SYNTHETIC card edge'}});
    await editJson(path.join(job, LAYOUT.part), part => {
      part.instances.push({id: 'EDGE1', component: 'card-edge', at: {mm: [200, 290], source: 'manual', locator: 'SYNTHETIC manual p.2, EDGE1 position'}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'SYNTHETIC manual p.3, EDGE1'}}});
    });
  });
  const node = readGeometry(await readFile(path.join(job, LAYOUT.glb))).byName.get('instance:EDGE1');
  near([node.world[13] * 1000], [-0.8], 1e-4);
  assert.deepEqual(['mating', 'outline', 'contacts'].map(id => checkOf(r, id).status), ['pass', 'pass', 'pass']);
});

await test('a missing connector drawing leaves its dimensions unknown in a usable asset contract', async () => {
  const {job} = await rebuilt('missing-dimension-drawing', async job => {
    const connector = structuredClone(CARD_SLOT);
    connector.standard.sources = ['lib:missing-drawing'];
    for (const dimension of Object.values(connector.standard.dimensions)) dimension.source = 'lib:missing-drawing';
    await writeConnector(path.join(job, jobConnectorDir('card-slot', '1')), connector);
    await writeJobModel(job, 'card-slot', {component: {implements: 'card-slot@1', title: 'SYNTHETIC test slot'}});
    await editJson(path.join(job, LAYOUT.part), part => {
      part.instances.push({id: 'MISSING_DRAWING_SLOT', component: 'card-slot', at: {mm: [160, 130], source: 'manual', locator: 'Synthetic slot position'}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'Synthetic slot identity'}}});
    });
  });
  const asset = await readJson(path.join(job, LAYOUT.asset));
  const dimensions = asset.interfaces.find(iface => iface.id === 'MISSING_DRAWING_SLOT').geometry.criticalDimensions;
  assert.ok(dimensions.length > 0);
  assert.ok(dimensions.every(d => d.status === 'unknown' && d.value === null && d.sourceIds.length === 0));
  assert.deepEqual(validateAsset(asset).errors, []);
});

await test('asset.json gives a board size no source gives as unknown, so the contract validates and mating_assess can run', async () => {
  const asset = await readJson(path.join(base, LAYOUT.asset));
  assert.deepEqual(asset.dimensions.thickness, {value: null, unit: 'mm', status: 'unknown', sourceIds: []});
  assert.deepEqual(validateAsset(asset).errors, []);
});

await test('A default housing builds a pin at each contacts() position, tagged with its position, so a connector without buildCore() passes the contacts check', async () => {
  const world2 = await createLibrary({...STANDARDS, 'card-slot@1': CARD_SLOT});
  const job = await createJob(world2, 'default-pins-board');
  await register(world2.roots, job);
  await writeJobModel(job, 'card-slot', {component: {implements: 'card-slot@1', title: 'SYNTHETIC card slot', colors: {housing: {hex: '#202024', sourceId: 'front', locator: 'SYNTHETIC front photo, slot housing'}}}});
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.push({id: 'SLOT1', component: 'card-slot', at: {mm: [200, 100], source: 'manual', locator: 'SYNTHETIC manual p.2, SLOT1'}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'SYNTHETIC manual p.3, SLOT1'}}});
  });
  const built = await call(world2.roots, 'part_build', {job});
  assert.deepEqual([built.checks.contacts, built.checks.conformance], ['pass', 'pass']);
  const geometry = readGeometry(await readFile(path.join(job, LAYOUT.glb)));
  const pins = geometry.subtree(geometry.byName.get('instance:SLOT1')).filter(n => n.extras?.featureType === 'contact').map(n => n.extras.contactPosition);
  assert.deepEqual(pins.sort(), [1, 2]);
});

await test('A job model may override a housing size with a sourced value: the shape is estimated and the report lists it; one that moves a contact is refused', async () => {
  const sized = job => editJson(path.join(job, componentFile('pin-header-2x5', 'component')), c => {
    c.dimensions = {housingHeight: {valueMm: 3.2, sourceId: 'front', locator: 'SYNTHETIC front photo, JHDR1 read off the crop'}};
  });
  const {build, report: r} = await rebuilt('sized-board', sized);
  assert.deepEqual([build.checks.conformance, row(r, 'JHDR1').shape], ['pass', 'estimated']);
  assert.match(row(r, 'JHDR1').note, /job dimensions housingHeight 3\.2 mm \(library 2\.5 mm\)/);
  assert.deepEqual(r.overrides, [{component: 'pin-header-2x5', connector: 'pin-header@1', dimension: 'housingHeight', valueMm: 3.2, libraryMm: 2.5, sourceId: 'front', locator: 'SYNTHETIC front photo, JHDR1 read off the crop'}]);
  const {build: moved, report: m} = await rebuilt('pitch-board', job => editJson(path.join(job, componentFile('pin-header-2x5', 'component')), c => {
    c.dimensions = {pitch: {valueMm: 2, sourceId: 'front', locator: 'SYNTHETIC front photo, JHDR1 pitch'}};
  }));
  assert.match(moved.failing.join('\n'), /pin-header-2x5: dimensions pitch would move the contacts; only housing and envelope sizes may be overridden, so the library values are used/);
  assert.deepEqual([row(m, 'JHDR1').shape, m.overrides], ['drawn', undefined]);
});

// TPM1 on a job copy of gap-header@1 whose core.mjs is changed by edit, with the component changed by component.
const gapVariant = (slug, edit, component = () => {}) => rebuilt(slug, async job => {
  const {standard, core} = STANDARDS['gap-header@1'];
  await writeConnector(path.join(job, jobConnectorDir('gap-variant', '1')), {standard: {...standard, id: 'gap-variant'}, core: edit(core)});
  await editJson(path.join(job, componentFile('gap-header', 'component')), c => {
    c.implements = 'gap-variant@1';
    component(c);
  });
});

await test('A housing size that leaves the contacts in place to the micrometre is accepted: float noise never refuses an override', async () => {
  // The pitch takes 1e-7 of the housing height's change, as a connector centred on its drawn bounds picks up float
  // noise from a size that does not move its contacts.
  const noisy = core => core.replace('grid(dims, ROWS', 'grid({...dims, pitch: dims.pitch + (dims.housingHeight - 2.5) * 1e-7}, ROWS');
  const {report: r} = await gapVariant('noise-board', noisy, c => {
    c.dimensions = {housingHeight: {valueMm: 3.2, sourceId: 'front', locator: 'SYNTHETIC front photo, TPM1 read off the crop'}};
  });
  assert.deepEqual([checkOf(r, 'conformance').status, r.overrides?.map(o => o.dimension)], ['pass', ['housingHeight']], checkOf(r, 'conformance').issues?.join('\n'));
});

await test('An instance placed by its box on a top photo sits at the box centre, and the outline check compares its built footprint with the box, each edge within 1.5 mm', async () => {
  // JHDR1's housing is 12.7 x 5.08 mm about PLACED.JHDR1.at; longer is how much longer the box is at +x.
  const [x, z] = PLACED.JHDR1.at, [hx, hz] = PLACED.JHDR1.half;
  const boxed = longer => editInstance('JHDR1', i => {
    i.at = {view: 'front', box: [px([x - hx, z - hz]), px([x + hx + longer, z + hz])]};
  });
  // A box 1 mm long: the part sits 0.5 mm along +x, and each edge is within 0.5 mm of the box.
  const {job, report: f} = await rebuilt('box-board', boxed(1));
  const node = readGeometry(await readFile(path.join(job, LAYOUT.glb))).byName.get('instance:JHDR1');
  near([node.world[12], node.world[14]].map(v => v * 1000), [x + 0.5, z], 1e-3);
  assert.deepEqual([row(f, 'JHDR1').position, checkOf(f, 'outline').status], ['measured', 'pass']);
  // A box 5 mm long: both x edges fall 2.5 mm short of it.
  const {report: s} = await rebuilt('short-box-board', boxed(5));
  assert.deepEqual(checkOf(s, 'outline').issues, ['JHDR1: the built footprint (12.7 x 5.08 mm) misses its box on front (17.7 x 5.08 mm) by more than 1.5 mm: its -x edge is 2.5 mm short of the box, its +x edge 2.5 mm short; correct the part\'s size (component.json dimensions) or the box']);
  // A box is read on a top photo only: a rear photo shows the part's face, not its footprint.
  const {report: rear} = await rebuilt('rear-box-board', editInstance('REAR1', i => {
    i.at = {view: 'rear_io', box: [rearPx([20, 5]), rearPx([30, 10])]};
  }));
  assert.match(row(rear, 'REAR1').notBuilt, /at box is read on a top photo; rear is a rear photo, so give at px/);
});

await test('A connector whose pin 1 is an empty site marks that cell for the contact sheet\'s green ring', async () => {
  const {report: r} = await gapVariant('pin1-gap-board', core => core.replace('grid(dims, ROWS, COLS, ROWS * COLS)', 'grid(dims, ROWS, COLS, 1)'));
  const {missingMm, pin1Mm} = row(r, 'TPM1').marks;
  assert.deepEqual([pin1Mm, missingMm], [[-5.08, 3, -1.27], [[-5.08, 3, -1.27]]]);
  // With a land at pin 1 the contact itself is ringed, so no pin1Mm is marked.
  assert.equal(row(await report(base), 'TPM1').marks.pin1Mm, undefined);
});

await test('The manual cross-check fails a pin count that is not the connector\'s and a pin 1 on the wrong side; a field left out checks nothing', async () => {
  const {build: count, report: r} = await rebuilt('count-board', editInstance('JHDR1', i => {
    i.manual.pins = 8;
  }));
  assert.deepEqual([count.passed, count.checks.manual], [false, 'fail']);
  assert.deepEqual(checkOf(r, 'manual').issues, ['JHDR1: the manual gives 8 pins (SYNTHETIC manual p.3, JHDR1 pinout, the PIN 1 label), but pin-header@1 has 10 contacts; the connector is the wrong type or size']);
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
  assert.match(checkOf(t, 'manual').issues[0], /^JHDR1: the manual puts pin 1 on the -x side \(SYNTHETIC manual p\.3, JHDR1 pinout, the PIN 1 label\), but the built pin 1 lies 5\.08 mm along x from the housing centre; turn it by 180° or 90°/);
  // A pin1Side whose locator names no visual cue is not compared: it may only echo the rotation the author chose.
  const {build: echo, report: e} = await rebuilt('echo-board', editInstance('JHDR1', i => {
    i.rotationDeg = 180;
    i.manual.locator = 'SYNTHETIC manual p.3, turned as the photo shows';
  }));
  assert.equal(echo.checks.manual, 'not_assessable');
  assert.deepEqual(checkOf(e, 'manual').reasons, ['JHDR1: pin1Side is not compared: its locator names no visual cue it was read from (a wall, key, missing pin, silkscreen triangle or pin label)']);
  // A PIN 1 printed in capitals, as the manual prints it, is a pin label; "pin 1 at the left" in prose is not.
  assert.deepEqual([PIN1_CUE.test('p. 2-19 figure: PIN 1 (+3 Volts) at the bottom'), PIN1_CUE.test('pin 1 at the left'), PIN1_CUE.test('the ramp wall')], [true, false, true]);
  // A pin1Side across FAN1's single row is not compared: it only says where the row sits in the housing (0.64 mm off
  // the centre along z), which a tall post's parallax on a photo flips, so either side would pass or fail on a
  // misreading. The reason quotes the connector's orientation text, the cue to read instead.
  for (const pin1Side of ['+z', '-z']) {
    const {build: side, report: s} = await rebuilt('pin1-z-board' + pin1Side[0], editInstance('FAN1', i => {
      i.manual.pin1Side = pin1Side;
    }));
    assert.equal(side.checks.manual, 'not_assessable');
    assert.deepEqual(checkOf(s, 'manual').reasons, ['FAN1: pin1Side ' + pin1Side + ' is not compared: every contact lies on one line across z, so the side only says where the row sits in its housing (0.64 mm off the centre), which a tall post\'s parallax on a photo flips; give the end of the row pin 1 is at (fan-4pin@1: SYNTHETIC: the ramp wall runs along the +z side, behind pins 1 to 4; pin 1 is the -x end)']);
  }
  // Across JHDR1's two rows the side names pin 1's row, and is compared.
  const {build: rowSide} = await rebuilt('pin1-row-board', editInstance('JHDR1', i => {
    i.manual.pin1Side = '+z';
  }));
  assert.match(rowSide.failing.join('\n'), /manual: JHDR1: the manual puts pin 1 on the \+z side .* but the built pin 1 lies -1\.27 mm along z/);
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
  assert.deepEqual(checkOf(r, 'outline').issues, ['JHDR1 and TPM1 overlap by 5.08 mm; move one, give ports stacked in one housing the same stack, or declare overlaps if one sits over the other (an M.2 under its heatsink)']);
  const {build: declared} = await rebuilt('declared-board', editInstance('TPM1', i => {
    i.at.px = px([PLACED.JHDR1.at[0] + 4, PLACED.JHDR1.at[1]]);
    i.overlaps = ['JHDR1'];
  }));
  assert.equal(declared.checks.outline, 'pass');
  // Three parts on one spot: every overlap is listed in one build, in report.json and in part_build's result; a
  // shared stack id lets ports stacked in one housing overlap without pairwise lists.
  const onJhdr = i => {
    i.at = {view: 'front', px: px([PLACED.JHDR1.at[0] + 4, PLACED.JHDR1.at[1]])};
  };
  const {build: three, report: t} = await rebuilt('three-overlap-board', job => editJson(path.join(job, LAYOUT.part), part => {
    for (const id of ['TPM1', 'SOC1']) onJhdr(part.instances.find(i => i.id === id));
  }));
  assert.deepEqual(checkOf(t, 'outline').issues.map(i => i.split(' overlap')[0]), ['JHDR1 and TPM1', 'JHDR1 and SOC1', 'TPM1 and SOC1']);
  assert.equal(three.failing.filter(f => f.startsWith('outline: ')).length, 3);
  const {build: stacked} = await rebuilt('stacked-board', job => editJson(path.join(job, LAYOUT.part), part => {
    for (const id of ['JHDR1', 'TPM1', 'SOC1']) {
      const i = part.instances.find(n => n.id === id);
      if (id !== 'JHDR1') onJhdr(i);
      i.stack = 'SYNTHETIC-stack-1';
    }
  }));
  assert.equal(stacked.checks.outline, 'pass');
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

await test('The rear shield cites job or library sources, as other evidence does; an unknown job source is refused', () => {
  const part = syntheticPart(), shieldIssues = sources => {
    part.body.rearShield = {faceXMm: -4, thicknessMm: 0.5, outlineMm: [[0, 0], [100, 0], [100, -40], [0, -40]], apertures: [], method: 'SYNTHETIC: the ATX I/O aperture', sources};
    return validatePart(part, {kind: 'motherboard', sources: [{id: 'manual'}], components: new Map()}).filter(i => i.includes('rearShield'));
  };
  assert.deepEqual(shieldIssues([ATX_SOURCE]), []);
  assert.deepEqual(shieldIssues(['manual']), []);
  assert.deepEqual(shieldIssues(['nowhere']), ['body.rearShield cites unknown source nowhere']);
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

await test('The form-factor rule fails a pad off its hole and a board over its size, takes a smaller board with the holes on it, and a Mini-ITX board with its own holes', async () => {
  const {build: off} = await rebuilt('off-hole', editInstance('MH_C', i => {
    i.at.mm = [HOLES.C[0] + 1, HOLES.C[1]];
  }));
  assert.match(off.failing.join('\n'), /kind-rules: kind rule form-factor: MH_C is 1\.0000 mm from ATX hole C \(tolerance 0\.01 mm\)/);
  const {build: big} = await rebuilt('big-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.outlineMm.width = 250;
  }));
  assert.match(big.failing.join('\n'), /kind rule form-factor: ATX board width \(x\) is 250\.0000 mm, more than the 243\.84 mm the form factor allows/);
  // A 9 in deep ATX board: smaller than the maximum, its K, L and M locations off the board and skipped.
  const {build: narrow, job: narrowJob} = await rebuilt('narrow-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.body.outlineMm.width = 228.6;
  }));
  assert.equal(narrow.checks['kind-rules'], 'pass');
  assert.deepEqual(registrationPoints(await readJson(path.join(narrowJob, LAYOUT.part)))[0].points.map(p => p.name), ['hole A', 'hole C', 'hole F', 'hole G', 'hole H', 'hole J']);
  // A Mini-ITX board, 170 mm square, with pads on its own holes C and J from the Mini-ITX addendum.
  const MINI = 'lib:mini-itx-addendum-2-0', mini = holeCentres({formFactor: FORM_FACTORS['Mini-ITX'], widthMm: 170, depthMm: 170});
  const {build: itx, report: m} = await rebuilt('mini-itx-board', job => editJson(path.join(job, LAYOUT.part), part => {
    Object.assign(part.identity, {formFactor: 'Mini-ITX'});
    Object.assign(part.body.outlineMm, {width: 170, depth: 170});
    part.instances.find(i => i.id === 'MH_A').at = {mm: mini.C, source: MINI, locator: 'Mini-ITX hole C'};
    part.instances.find(i => i.id === 'MH_C').at = {mm: mini.J, source: MINI, locator: 'Mini-ITX hole J'};
  }));
  assert.deepEqual([itx.checks['kind-rules'], row(m, 'MH_A').position, row(m, 'MH_C').position], ['pass', 'drawn', 'drawn']);
  assert.deepEqual(Object.keys(mini), ['C', 'F', 'H', 'J']);
  // The ATX specification does not place a Mini-ITX board's holes: a position citing it is estimated, and a pad
  // citing the addendum off its holes fails.
  const {build: wrongSet, report: w} = await rebuilt('mini-itx-atx-hole', job => editJson(path.join(job, LAYOUT.part), part => {
    Object.assign(part.identity, {formFactor: 'Mini-ITX'});
    Object.assign(part.body.outlineMm, {width: 170, depth: 170});
    part.instances.find(i => i.id === 'MH_C').at = {mm: [mini.J[0] + 1, mini.J[1]], source: MINI, locator: 'Mini-ITX hole J'};
  }));
  assert.equal(row(w, 'MH_A').position, 'estimated');
  assert.match(wrongSet.failing.join('\n'), /kind rule form-factor: MH_C is 1\.0000 mm from Mini-ITX hole J/);
});

await test('An unknown form factor has no hole rule: positions citing the ATX holes are estimated, never a failure', async () => {
  const {build, report: r} = await rebuilt('unknown-form-board', job => editJson(path.join(job, LAYOUT.part), part => {
    part.identity.formFactor = 'unknown';
  }));
  assert.equal(build.checks['kind-rules'], 'pass');
  assert.deepEqual([row(r, 'MH_A').position, row(r, 'MH_A').note], ['estimated', 'lib:atx-specification-2-2 places this position only on a part its kind rule covers, so it is estimated']);
  assert.deepEqual(registrationPoints({identity: {formFactor: 'other'}, body: {outlineMm: {width: 200, depth: 200}}}), []);
});

await test('Expansion slots of one family sit on the 20.32 mm slot pitch; a slot off it is a known issue, never a block', async () => {
  const world2 = await createLibrary({...STANDARDS, 'card-slot@1': CARD_SLOT});
  const job = await createJob(world2, 'slot-board');
  await register(world2.roots, job);
  await writeJobModel(job, 'card-slot', {component: {implements: 'card-slot@1', title: 'SYNTHETIC card slot', colors: {housing: {hex: '#202024', sourceId: 'front', locator: 'SYNTHETIC front photo, slot housing'}}}});
  const slot = (id, z) => ({id, component: 'card-slot', at: {mm: [200, z], source: 'manual', locator: 'SYNTHETIC manual p.2, ' + id}, rotationDeg: 0, evidence: {identity: {sources: ['manual'], locator: 'SYNTHETIC manual p.3, ' + id}}});
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.push(slot('SLOT1', 100), slot('SLOT2', 100 + 2 * 20.32), slot('SLOT3', 100 + 3 * 20.32));
  });
  assert.equal((await call(world2.roots, 'part_build', {job})).checks['kind-rules'], 'pass');
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.find(i => i.id === 'SLOT3').at.mm[1] += 3;
  });
  const off = await call(world2.roots, 'part_build', {job});
  assert.match(off.failing.join('\n'), /kind rule slot-pitch: SLOT2 and SLOT3 \(synthetic-pcie-slot\) are 23\.32 mm apart across the slots, 3\.00 mm off 1 x the 20\.32 mm slot pitch/);
  assert.equal(off.built, 10);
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
  assert.deepEqual((await report(job)).knownIssues, [{check: 'manual', issue: 'JHDR1: the manual gives 8 pins (SYNTHETIC manual p.3, JHDR1 pinout, the PIN 1 label), but pin-header@1 has 10 contacts; the connector is the wrong type or size'}]);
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

// Tier rule and measured-check tests. Every contract, grid and finding here is synthetic.
import assert from 'node:assert/strict';
import {TIERS, RELEASE_FLOOR, REQUIRED_CHECKS, LAYOUT_DRAWING_UNKNOWN, NOT_ASSESSABLE_CAPS, OUTLINE_ONLY_UNKNOWN, OUTLINE_ONLY_UPGRADE, instanceTier, interfaceTier, partTiers, requiredTiersIssues, effectiveRequiredTiers} from './tiers.mjs';
import {gridIndex, contactSegments, contactCell, contactTotal, measureContactGrid} from './measured-checks.mjs';
import {fromTRS, quatFromAxisAngle, transformPoint} from './transform.mjs';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {stampOf, stampIssues, independenceIssues, jobStamps, reconstructionIssues, DIMENSION_SOURCE_TIERS, dimensionSourceIssue, lowestTier} from './policies.mjs';
import {LAYOUT, registrationFile} from './paths.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const field = value => ({value, status: 'verified', sourceIds: ['synthetic-manual']});
const contract = (overrides = {}) => ({
  identityStatus: 'verified',
  contacts: {gender: field('male_pin'), positions: field(4), populated: field(4), layout: {rows: 1, columns: 4, status: 'verified', sourceIds: ['synthetic-manual']}, pin1: {status: 'verified', sourceIds: ['synthetic-manual']}, pinout: {status: 'verified', sourceIds: ['synthetic-manual']}},
  polarization: {code: 'synthetic-ramp', status: 'verified', sourceIds: ['synthetic-manual']},
  frame: {status: 'nominal', sourceIds: ['lib:synthetic-header-drawing']},
  ...overrides
});
const allChecks = (...groups) => new Set(groups.flatMap(g => REQUIRED_CHECKS[g]));
const header = (overrides = {}) => ({matingRole: 'board_header', pinoutRequired: true, shapeTier: 'T2', placementTier: 'T2', contract: contract(), passed: allChecks('T0', 'T1', 'T2'), findings: [], ...overrides});

await test('Instance tier is the lower of shape and placement tiers', async () => {
  assert.deepEqual(TIERS, ['T0', 'T1', 'T2', 'T3']);
  assert.deepEqual(RELEASE_FLOOR, {appearance: 'T0', interfaces: 'T1'});
  assert.equal(instanceTier('T2', 'T0'), 'T0');
  assert.equal(instanceTier('T3', 'T2'), 'T2');
  assert.equal(instanceTier('T2', undefined), null);
});

await test('A header with every T0-T2 check and T2 evidence reaches T2, and T3 needs exact-part checks', async () => {
  const t2 = interfaceTier(header());
  assert.equal(t2.tier, 'T2');
  assert.deepEqual(t2.missing.T3, ['instance tier T2 is below T3', 'exact.dimensions not passed', 'exact.envelope not passed', 'exact.keepOut not passed']);
  assert.equal(interfaceTier(header({shapeTier: 'T3', placementTier: 'T3', passed: allChecks('T0', 'T1', 'T2', 'T3')})).tier, 'T3');
});

await test('Each missing check lowers the tier to the last complete one', async () => {
  const noKeying = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'review.keying'))});
  assert.equal(interfaceTier(noKeying).tier, 'T0');
  assert.deepEqual(interfaceTier(noKeying).missing.T1, ['review.keying not passed']);
  const noOrientation = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'review.orientation'))});
  assert.equal(interfaceTier(noOrientation).tier, null);
  const noRebuild = header({passed: new Set([...allChecks('T0', 'T1', 'T2')].filter(c => c !== 'measured.rebuild'))});
  assert.equal(interfaceTier(noRebuild).tier, 'T1');
});

await test('pinout must be verified for T1 only when the component declares pinoutRequired', async () => {
  const unwired = contract();
  unwired.contacts.pinout = {status: 'unknown', sourceIds: []};
  assert.equal(interfaceTier(header({contract: unwired})).tier, 'T0');
  assert.ok(interfaceTier(header({contract: unwired})).missing.T1.includes('contract.pinout not verified with sources'));
  assert.equal(interfaceTier(header({contract: unwired, pinoutRequired: false})).tier, 'T2');
  const unsourced = contract();
  unsourced.contacts.gender = {value: 'male_pin', status: 'verified', sourceIds: []};
  assert.equal(interfaceTier(header({contract: unsourced})).tier, 'T0');
});

await test('A contactless mount reaches T1 on identity and position, and T2 without contact checks', async () => {
  const mount = {matingRole: 'mount', pinoutRequired: false, shapeTier: 'T2', placementTier: 'T2', contract: {identityStatus: 'verified', frame: {status: 'nominal'}}, findings: []};
  assert.equal(interfaceTier({...mount, passed: allChecks('T0', 'T2mount')}).tier, 'T2');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0')}).tier, 'T1');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0'), contract: {identityStatus: 'estimated', frame: {status: 'nominal'}}}).tier, 'T0');
  assert.equal(interfaceTier({...mount, passed: allChecks('T0'), contract: {identityStatus: 'verified', frame: {status: 'unknown'}}}).tier, 'T0');
});

await test('T2 needs a nominal or verified frame and T2 placement evidence', async () => {
  assert.equal(interfaceTier(header({contract: contract({frame: {status: 'estimated', sourceIds: []}})})).tier, 'T1');
  assert.equal(interfaceTier(header({contract: contract({frame: {status: 'verified', sourceIds: ['s']}})})).tier, 'T2');
  const photoPlaced = interfaceTier(header({placementTier: 'T0'}));
  assert.equal(photoPlaced.tier, 'T1');
  assert.match(photoPlaced.missing.T2[0], /instance tier T0 is below T2/);
});

await test('Open findings cap their interface below the feature tier', async () => {
  assert.equal(interfaceTier(header({findings: [{id: 'f-type', feature: 'type'}]})).tier, null);
  assert.equal(interfaceTier(header({findings: [{id: 'f-pins', feature: 'pinCount'}]})).tier, 'T0');
  const dims = interfaceTier(header({findings: [{id: 'f-dims', feature: 'dimensions'}, {id: 'f-clear', feature: 'clearance'}]}));
  assert.equal(dims.tier, 'T1');
  assert.deepEqual(dims.cappedBy, ['f-dims']);
  assert.equal(interfaceTier(header({findings: [{id: 'f-unknown', feature: 'not-a-feature'}]})).tier, null);
});

await test('Part tiers report the release floor as a gap to requiredTiers, not a gate: only a modelled interface with no tier holds release', async () => {
  const ok = partTiers({appearancePassed: true, interfaces: {J1: 'T2', MH1: 'T1'}, requiredTiers: {appearance: 'T0', interfaces: 'T2'}});
  assert.deepEqual(ok.tiers, {appearance: 'T0', interfaces: {J1: 'T2', MH1: 'T1'}});
  assert.deepEqual(ok.untiered, []);
  assert.deepEqual(ok.tierGap, {interfaces: {MH1: {required: 'T2', achieved: 'T1'}}});
  // B: an interface at T0, below the T1 floor, is reported in tierGap and does not hold release.
  const low = partTiers({appearancePassed: true, interfaces: {J1: 'T0'}, requiredTiers: effectiveRequiredTiers()});
  assert.deepEqual([low.untiered, low.tierGap], [[], {interfaces: {J1: {required: 'T1', achieved: 'T0'}}}]);
  // An interface or appearance with no tier still holds it: its T0 work is pending or a T0 check failed.
  const none = partTiers({appearancePassed: false, interfaces: {J1: null}, requiredTiers: effectiveRequiredTiers()});
  assert.deepEqual(none.untiered, ['appearance has no tier', 'J1 has no tier']);
  assert.deepEqual(none.tierGap, {appearance: {required: 'T0', achieved: null}, interfaces: {J1: {required: 'T1', achieved: null}}});
  // A: an unplaced instance, hidden in every photo and not modelled, has no tier and does not hold release.
  const hidden = partTiers({appearancePassed: true, interfaces: {J1: 'T1', M2_1: null}, requiredTiers: effectiveRequiredTiers(), unplaced: new Set(['M2_1'])});
  assert.deepEqual([hidden.untiered, hidden.tierGap], [[], {interfaces: {M2_1: {required: 'T1', achieved: null}}}]);
});

await test('An outline-only interface reaches T1 on identity, its sourced contact count and a measured position and housing, never T2, and never stays below T1 for its unknown contacts', async () => {
  // Its contacts are unknown: no contact review, no contact layout and no pin 1 to verify.
  const outline = contract({contacts: {gender: field('male_pin'), positions: field(24), populated: field(24), layout: {status: 'unknown', sourceIds: []}, pin1: {status: 'unknown', sourceIds: []}, pinout: {status: 'unknown', sourceIds: []}}, frame: {status: 'estimated', sourceIds: []}});
  const input = header({outlineOnly: true, contract: outline, shapeTier: 'T0', placementTier: 'T0', passed: allChecks('T0')});
  const capped = interfaceTier(input);
  assert.deepEqual([capped.tier, capped.missing.T1], ['T1', []]);
  assert.ok(capped.missing.T2.includes('contacts not assessable: ' + OUTLINE_ONLY_UNKNOWN), capped.missing.T2.join('; '));
  assert.deepEqual(interfaceTier({...input, notAssessable: [{check: 'contacts', reason: OUTLINE_ONLY_UNKNOWN, upgrade: OUTLINE_ONLY_UPGRADE}]}).missing.T2.filter(m => /not assessable/.test(m)), ['contacts not assessable: ' + OUTLINE_ONLY_UNKNOWN]);
  // Even with every T2 check and T2 evidence, an outline-only interface stays at T1.
  assert.equal(interfaceTier({...input, shapeTier: 'T2', placementTier: 'T2', passed: allChecks('T0', 'T1', 'T2'), contract: {...outline, frame: {status: 'nominal', sourceIds: ['s']}}}).tier, 'T1');
  // The measured position and housing are T0's checks; the count must be sourced and the position known.
  assert.equal(interfaceTier({...input, passed: new Set([...allChecks('T0')].filter(c => c !== 'socket.housingProfile'))}).tier, null);
  const unsourced = structuredClone(outline);
  unsourced.contacts.positions = {value: 24, status: 'estimated', sourceIds: []};
  assert.deepEqual(interfaceTier({...input, contract: unsourced}).missing.T1, ['contract.positions not verified with sources: the outline-only standard\'s contact count']);
  assert.deepEqual(interfaceTier({...input, contract: {...outline, frame: {status: 'unknown'}}}).missing.T1, ['position unknown']);
});

await test('A check that is not assessable caps its interface and never blocks: a position from a lower-grade source or an unchecked registration, and landmarks no photo shows, cap at T0; an unknown dimension at T1', async () => {
  // A position placed from the layout drawing, because every photo hides the part: T0, with the reason.
  const drawn = interfaceTier(header({notAssessable: [{check: 'position', reason: LAYOUT_DRAWING_UNKNOWN}], placementTier: 'T0'}));
  assert.deepEqual([drawn.tier, drawn.missing.T0, drawn.missing.T1], ['T0', [], ['position not assessable: ' + LAYOUT_DRAWING_UNKNOWN]]);
  // Landmarks every photo hides: T0 does not ask for the landmark gate, and the interface caps at T0.
  const keyed = interfaceTier(header({landmarks: true, notAssessable: [{check: 'landmarks', reason: 'J1 landmark key is hidden on top: SYNTHETIC cable'}]}));
  assert.deepEqual([keyed.tier, keyed.missing.T0, keyed.missing.T1], ['T0', [], ['landmarks not assessable: J1 landmark key is hidden on top: SYNTHETIC cable']]);
  // While the landmarks are pending, not yet observed, T0 still needs them.
  assert.equal(interfaceTier(header({landmarks: true})).tier, null);
  // An unknown dimension caps at T1, as a dimensions finding does.
  const dimension = interfaceTier(header({notAssessable: [{check: 'dimension', reason: 'look height is unknown: SYNTHETIC'}]}));
  assert.deepEqual([dimension.tier, dimension.missing.T2.at(-1)], ['T1', 'dimension not assessable: look height is unknown: SYNTHETIC']);
  assert.deepEqual(NOT_ASSESSABLE_CAPS, {position: 'T1', landmarks: 'T1', dimension: 'T2', contacts: 'T2'});
  // A check that ran and failed still lowers the tier: a failed placement counts as T0 placement evidence, and a
  // landmark miss leaves measured.landmarks unpassed, so T0 is not reached.
  assert.equal(interfaceTier(header({landmarks: true, passed: allChecks('T0', 'T1', 'T2')})).tier, null);
});

await test('requiredTiers accepts only appearance and interfaces at or above the floor', async () => {
  assert.deepEqual(requiredTiersIssues(undefined), []);
  assert.deepEqual(requiredTiersIssues({appearance: 'T0', interfaces: 'T3'}), []);
  assert.deepEqual(requiredTiersIssues({interfaces: 'T0'}), ['requiredTiers.interfaces must be a tier from T1 to T3']);
  assert.deepEqual(requiredTiersIssues({J1: 'T2'}), ['requiredTiers.J1 is not supported; use appearance and interfaces']);
  assert.deepEqual(requiredTiersIssues('T2'), ['requiredTiers must be an object {appearance, interfaces}']);
  assert.deepEqual(effectiveRequiredTiers({interfaces: 'T2'}), {appearance: 'T0', interfaces: 'T2'});
});

// A SYNTHETIC 2x5 column-major grid on an invented 2.54 mm pitch.
const grid = {
  positions: Array.from({length: 10}, (_, i) => ({position: i + 1})), populated: 10, rows: 2, cols: 5, missing: [],
  numbering: 'column_major', pitchMm: {row: 2.54, col: 2.54}, pin1Mm: [0, 3, 0], outlineMm: {min: [-1.27, 0, -1.27], max: [11.43, 6, 3.81]}
};
const centresOf = expected => expected.positions.map(p => ({position: p.position, center: contactCell(expected, p.position)}));

await test('Grid numbering maps positions to rows and columns', async () => {
  assert.deepEqual(gridIndex(grid, 2), {row: 1, col: 0});
  assert.deepEqual(gridIndex(grid, 3), {row: 0, col: 1});
  assert.deepEqual(gridIndex({...grid, numbering: 'row_major'}, 7), {row: 1, col: 1});
  assert.deepEqual(gridIndex({...grid, numbering: 'zigzag'}, 7), {row: 1, col: 3});
  assert.deepEqual(contactCell(grid, 4), [2.54, 3, 2.54]);
  assert.throws(() => gridIndex({...grid, numbering: 'spiral'}, 1), /Unknown numbering/);
});

await test('A correct contact grid passes and reports the measured pitch', async () => {
  const result = measureContactGrid({centres: centresOf(grid), expected: grid, toleranceMm: 0.01});
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.count, 10);
  assert.ok(Math.abs(result.pitchMm.row - 2.54) < 1e-9 && Math.abs(result.pitchMm.col - 2.54) < 1e-9);
});

await test('Moved, swapped, duplicate, missing and extra contacts all fail', async () => {
  const check = centres => measureContactGrid({centres, expected: grid, toleranceMm: 0.01});
  const moved = centresOf(grid);
  moved[4].center = [moved[4].center[0] + 0.05, moved[4].center[1], moved[4].center[2]];
  assert.match(check(moved).issues.join('; '), /Contact 5 is 0\.0500 mm from its grid cell/);
  const swapped = centresOf(grid);
  [swapped[0].position, swapped[1].position] = [2, 1];
  assert.match(check(swapped).issues.join('; '), /Pin 1 is not at its expected location/);
  const duplicate = centresOf(grid);
  duplicate[1].position = 1;
  assert.match(check(duplicate).issues.join('; '), /Duplicate contact position 1/);
  assert.match(check(centresOf(grid).slice(1)).issues.join('; '), /Measured 9 contacts, expected 10.*No contact for populated position 1/);
  const stacked = centresOf(grid);
  stacked.push({position: 11, center: stacked[0].center});
  assert.match(check(stacked).issues.join('; '), /Contact position 11 is not a populated position/);
  const scaled = centresOf(grid).map(c => ({...c, center: c.center.map(v => v * 1.01)}));
  assert.match(check(scaled).issues.join('; '), /Measured col pitch 2\.5654 mm, expected 2\.54 mm/);
});

await test('Contacts measured in another frame pass only with the right frame transform', async () => {
  const toFrame = fromTRS([100, 1.6, 50], quatFromAxisAngle([0, 1, 0], 90));
  const centres = centresOf(grid).map(c => ({...c, center: transformPoint(toFrame, c.center)}));
  assert.equal(measureContactGrid({centres, expected: grid, toleranceMm: 0.01, expectedToFrame: toFrame}).status, 'pass');
  assert.equal(measureContactGrid({centres, expected: grid, toleranceMm: 0.01}).status, 'fail');
});

// A SYNTHETIC two-sided edge slot with a key gap: four segments numbered 1..14 on an invented 1 mm pitch.
const slot = {
  missing: [], outlineMm: {min: [-1, 0, -2], max: [8.5, 4, 2]},
  segments: [
    {firstPosition: 1, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 4, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 8, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: 11, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]}
  ]
};
slot.positions = Array.from({length: 14}, (_, i) => ({position: i + 1}));
slot.populated = 14;
const slotCentres = () => slot.positions.map(p => ({position: p.position, center: contactCell(slot, p.position)}));

await test('Segmented layouts number positions continuously, each segment on its own steps', async () => {
  assert.equal(contactTotal(slot), 14);
  assert.deepEqual(contactCell(slot, 3), [2, 2, -1]);
  assert.deepEqual(contactCell(slot, 4), [4.5, 2, -1]);
  assert.deepEqual(contactCell(slot, 11), [4.5, 2, 1]);
  assert.equal(contactCell(slot, 15), null);
  // The single-grid form is one segment: columns along +X, rows along +Z.
  assert.deepEqual(contactSegments(grid), [{firstPosition: 1, rows: 2, cols: 5, numbering: 'column_major', pin1Mm: [0, 3, 0], colStepMm: [2.54, 0, 0], rowStepMm: [0, 0, 2.54]}]);
  assert.deepEqual(contactSegments({rows: 0, cols: 0, numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null}), []);
  // A half-pitch stagger onto a second side is a row step with two non-zero axes.
  const staggered = {segments: [{firstPosition: 1, rows: 2, cols: 3, numbering: 'column_major', pin1Mm: [0, 0, 0], colStepMm: [1, 0, 0], rowStepMm: [0.5, -0.8, 0]}]};
  assert.equal(contactTotal(staggered), 6);
  assert.deepEqual(contactCell(staggered, 2), [0.5, -0.8, 0]);
  assert.deepEqual(contactCell(staggered, 3), [1, 0, 0]);
});

await test('A segmented layout is measured per segment, and a wrong segment pitch names its segment', async () => {
  const check = centres => measureContactGrid({centres, expected: slot, toleranceMm: 0.01});
  const result = check(slotCentres());
  assert.equal(result.status, 'pass', result.issues.join('; '));
  assert.equal(result.segments.length, 4);
  assert.ok(Math.abs(result.segments[1].pitchMm.col - 1) < 1e-9);
  assert.equal(result.segments[0].pitchMm.row, null);
  // Stretch segment 2 (positions 4-7) by 2% along X from its first contact.
  const stretched = slotCentres().map(c => (c.position >= 4 && c.position <= 7 ? {...c, center: [4.5 + (c.center[0] - 4.5) * 1.02, c.center[1], c.center[2]]} : c));
  assert.match(check(stretched).issues.join('; '), /Segment 2 measured col pitch 1\.0200 mm, expected 1 mm/);
  // A contact placed as if the key gap were not there.
  const closed = slotCentres().map(c => (c.position === 4 ? {...c, center: [3, 2, -1]} : c));
  assert.match(check(closed).issues.join('; '), /Contact 4 is 1\.5000 mm from its grid cell/);
});

await test('Stamps record a role, and an observer who shares an id or a session with an author is refused, and the reverse', async () => {
  const author = stampOf({agent: 'synthetic-author', session: 'synthetic-session-a'}, 'author');
  assert.deepEqual(author, {type: 'agent', id: 'synthetic-author', session: 'synthetic-session-a', role: 'author'});
  assert.deepEqual(stampIssues(author, 'author'), []);
  assert.deepEqual(stampIssues({...author, session: ' '}, 'observer'), ['stamp session must be a nonempty string', 'stamp role must be observer']);
  // A SYNTHETIC job: one registration by the author, one observation by a separate observer.
  const root = await mkdtemp(path.join(tmpdir(), 'pc-policy-test-'));
  await mkdir(path.join(root, LAYOUT.registrations), {recursive: true});
  await writeFile(path.join(root, registrationFile('front-top')), JSON.stringify({id: 'front-top', author}));
  const observer = stampOf({agent: 'synthetic-observer', session: 'synthetic-session-b'}, 'observer');
  await writeFile(path.join(root, LAYOUT.observations), JSON.stringify({observations: [{id: 'observation-1', observer}]}));
  const stamps = await jobStamps(root);
  assert.deepEqual(stamps.map(s => [s.role, s.id, s.file]), [['author', 'synthetic-author', 'evidence/registrations/front-top.json'], ['observer', 'synthetic-observer', 'evidence/observations.json']]);
  assert.deepEqual(independenceIssues(observer, stamps), []);
  // Bypass attempts: the author observing, and an author reusing the observer's session.
  assert.deepEqual(independenceIssues({...author, role: 'observer'}, stamps), ['The observer shares id synthetic-author with the author stamp in evidence/registrations/front-top.json; an observer must be a separate agent with its own session']);
  assert.deepEqual(independenceIssues(stampOf({agent: 'synthetic-other', session: 'synthetic-session-b'}, 'author'), stamps), ['The author shares session synthetic-session-b with the observer stamp in evidence/observations.json; an author must be a separate agent with its own session']);
  const empty = path.join(root, 'empty-job');
  await mkdir(empty);
  assert.deepEqual(await jobStamps(empty), []);
  await writeFile(path.join(root, LAYOUT.observations), '{not json');
  await assert.rejects(jobStamps(root), /observations\.json is not valid JSON/);
  await rm(root, {recursive: true, force: true});
});

await test('A reconstruction source is refused as evidence, dimension sources give tiers, and the lowest tier wins', async () => {
  const receipts = [{id: 'front', kind: 'manufacturer_photo'}, {id: 'old-model', kind: 'reconstruction'}];
  assert.deepEqual(reconstructionIssues(['front', 'old-model'], receipts, 'TPM position'), ['TPM position cites old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension']);
  assert.deepEqual(reconstructionIssues(['front'], receipts, 'TPM position'), []);
  assert.deepEqual(reconstructionIssues(undefined, receipts, 'TPM position'), []);
  assert.deepEqual(DIMENSION_SOURCE_TIERS, {manufacturer_drawing: 'T2', manufacturer_cad: 'T2', standard: 'T2', physical_measurement: 'T1'});
  assert.equal(dimensionSourceIssue('manufacturer_drawing', 'lib:drawing', 'dimension pitch'), null);
  assert.equal(dimensionSourceIssue('reconstruction', 'lib:old-model', 'dimension pitch'), 'dimension pitch cites lib:old-model, a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension');
  assert.equal(dimensionSourceIssue('manufacturer_photo', 'front', 'look rampDepth'), 'look rampDepth cites front, a manufacturer_photo, which gives no dimension tier; cite a manufacturer_drawing, manufacturer_cad, standard, physical_measurement or a photo_measure record');
  assert.equal(lowestTier(['T2', 'T1', 'T3']), 'T1');
  assert.equal(lowestTier([]), null);
});

await test('A component with landmarks reaches T0 only when the landmark gate passes too (spec §6.4)', async () => {
  assert.deepEqual(REQUIRED_CHECKS.T0landmarks, ['measured.landmarks']);
  const keyed = interfaceTier(header({landmarks: true}));
  assert.equal(keyed.tier, null);
  assert.deepEqual(keyed.missing.T0, ['measured.landmarks not passed']);
  assert.equal(interfaceTier(header({landmarks: true, passed: allChecks('T0', 'T0landmarks', 'T1', 'T2')})).tier, 'T2');
  // A component without landmarks is judged as before.
  assert.equal(interfaceTier(header()).tier, 'T2');
});

console.log(passed + ' tier and measured-check tests passed; all fixtures are synthetic.');

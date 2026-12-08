// Synthetic library fixtures for tests. Every dimension here is invented for software tests and labelled
// SYNTHETIC; none describes real hardware, and none of it is written into the repository's library/.
import {mkdtemp, mkdir, writeFile, symlink, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {repoRoot} from './roots.mjs';
import {openStore} from './store.mjs';
import {hash, json} from './job-files.mjs';
import {JUDGMENTS, componentDigest, renderGolden, releaseComponent} from './library.mjs';

export const SYNTHETIC_SOURCE = {id: 'synthetic-header-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC header drawing (test fixture, not real hardware)', locator: 'Synthetic sheet 1', license: 'redistributable'};
const lib = 'lib:' + SYNTHETIC_SOURCE.id;

const header = `import {box, material, mesh, group} from '../../../kernel/geometry.mjs';
// SYNTHETIC test component: invented 2.54 mm grid, not a real connector.
const PITCH = 2.54;
const pinMaterial = material('synthetic-pin', [0.85, 0.65, 0.2], 1, 0.35);
const housingMaterial = material('synthetic-housing', [0.05, 0.05, 0.06], 0, 0.8);
`;

export const FIXTURE_COMPONENTS = {
  'pin-header@1.0.0': {
    component: {
      id: 'pin-header', version: '1.0.0', status: 'candidate', family: 'synthetic-pin-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true,
      params: {rows: {enum: [1, 2]}, cols: {type: 'integer', min: 1, max: 20}},
      golden: {params: [{rows: 1, cols: 4}, {rows: 2, cols: 5}]},
      keying: null,
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected({rows, cols}) {
  const positions = [];
  for (let p = 1; p <= rows * cols; p++) positions.push({position: p, mm: [Math.floor((p - 1) / rows) * PITCH, 3, ((p - 1) % rows) * PITCH]});
  return {positions, populated: rows * cols, rows, cols, missing: [], numbering: 'column_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-PITCH / 2, 0, -PITCH / 2], max: [(cols - 0.5) * PITCH, 6, (rows - 0.5) * PITCH]}};
}

export function build(params) {
  const e = expected(params);
  const housing = mesh('housing', box([params.cols * PITCH, 2.5, params.rows * PITCH], [((params.cols - 1) * PITCH) / 2, 1.25, ((params.rows - 1) * PITCH) / 2]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('pin-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  },
  'fan-header@1.0.0': {
    component: {
      id: 'fan-header', version: '1.0.0', status: 'candidate', family: 'synthetic-fan-4pin', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true,
      contacts: {pinout: [{pos: 1, function: 'ground', direction: 'reference'}, {pos: 2, function: 'fan_power', direction: 'output'}, {pos: 3, function: 'tach', direction: 'input'}, {pos: 4, function: 'pwm', direction: 'output'}]},
      keying: 'synthetic-ramp',
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [{part: 'SYNTHETIC-4PIN', source: lib}], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected() {
  const positions = [1, 2, 3, 4].map(p => ({position: p, mm: [(p - 1) * PITCH, 3, 0]}));
  return {positions, populated: 4, rows: 1, cols: 4, missing: [], numbering: 'row_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-1.27, 0, -1.27], max: [8.89, 6, 2.27]}};
}

export function build() {
  const e = expected();
  const housing = mesh('housing', box([10.16, 2.5, 2.54], [3.81, 1.25, 0]), housingMaterial);
  const ramp = mesh('polarizing-ramp', box([10.16, 4, 1], [3.81, 2, 1.77]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('fan-header', [housing, ramp, ...pins]), contacts: [1, 2, 3, 4], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  },
  'mount-hole@1.0.0': {
    component: {
      id: 'mount-hole', version: '1.0.0', status: 'candidate', family: 'synthetic-mount-hole', matingRole: 'mount', gender: 'unknown', pinoutRequired: false,
      keying: null,
      dimensions: {padDiameter: {value: 6, toleranceMm: 0.05, tier: 'T2', source: lib}},
      frame: {origin: 'pad centre', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: `import {cylinder, material, mesh, group} from '../../../kernel/geometry.mjs';
// SYNTHETIC test component: an invented plated pad, not a real mounting hole.
const padMaterial = material('synthetic-pad', [0.8, 0.8, 0.75], 1, 0.4);

export function expected() {
  return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-3, 0, -3], max: [3, 0.1, 3]}};
}

export function build() {
  const pad = mesh('pad', cylinder({radius: 3, height: 0.1, segments: 24, center: [0, 0.05, 0]}), padMaterial);
  return {object3d: group('mount-hole', [pad]), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};

export async function writeComponent(libraryRoot, ref, {component, mating}) {
  const [id, version] = ref.split('@');
  const dir = path.join(libraryRoot, 'components', id, version);
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, 'component.json'), JSON.stringify(component, null, 2) + '\n');
  await writeFile(path.join(dir, 'mating.mjs'), mating);
  return dir;
}

// A temporary library, store and jobs root holding the synthetic candidate components.
// The kernel is a symlink to the repository kernel, so component imports resolve to the same three.js module.
export async function createLibrary() {
  const root = await mkdtemp(path.join(tmpdir(), 'pc-library-test-'));
  const libraryRoot = path.join(root, 'library'), storeRoot = path.join(root, 'store'), jobsRoot = path.join(root, 'jobs');
  await mkdir(path.join(libraryRoot, 'sources'), {recursive: true});
  await mkdir(jobsRoot, {recursive: true});
  await symlink(path.join(repoRoot, 'library', 'kernel'), path.join(libraryRoot, 'kernel'), 'dir');
  const sha256 = await openStore(storeRoot).put(Buffer.from('SYNTHETIC header drawing for software tests; not real hardware'));
  await writeFile(path.join(libraryRoot, 'sources', 'index.json'), JSON.stringify({sources: [{...SYNTHETIC_SOURCE, sha256}]}, null, 2) + '\n');
  for (const [ref, definition] of Object.entries(FIXTURE_COMPONENTS)) await writeComponent(libraryRoot, ref, structuredClone(definition));
  return {root, libraryRoot, storeRoot, jobsRoot};
}

export const AGENT_REVIEWER = {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-1'};
export const HUMAN_REVIEWER = {type: 'human', id: 'synthetic-user', session: 'synthetic-spot-check-1'};

// Write review.json with one stamped verdict per judgment, citing every golden render of the current content.
// overrides: {judgmentName: verdict | verdict[]} replaces the default passing verdict.
export async function approveComponent(libraryRoot, ref, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const [id, version] = ref.split('@');
  const dir = path.join(libraryRoot, 'components', id, version);
  const component = await json(path.join(dir, 'component.json'));
  const renders = await json(path.join(dir, 'golden', 'renders.json'));
  const mount = component.matingRole === 'mount';
  const notApplicable = mount ? ['cavity', 'retention', 'contactShape', 'contactLayout', 'polarization'] : ['cavity', 'retention'];
  const judgments = {};
  for (const name of JUDGMENTS) {
    judgments[name] = overrides[name] ?? {
      status: notApplicable.includes(name) ? 'not_applicable' : 'pass',
      reason: 'SYNTHETIC test verdict for ' + name,
      reviewer,
      renderFiles: renders.renders.map(r => r.file)
    };
  }
  const review = {componentSha256: componentDigest(component), matingSha256: hash(await readFile(path.join(dir, 'mating.mjs'))), judgments};
  await writeFile(path.join(dir, 'review.json'), JSON.stringify(review, null, 2) + '\n');
  return review;
}

// Render, approve (agent verdicts) and release synthetic components; throws when a release is refused.
export async function releaseFixtures({libraryRoot, storeRoot}, refs = Object.keys(FIXTURE_COMPONENTS)) {
  for (const ref of refs) {
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    const result = await releaseComponent({libraryRoot, storeRoot}, ref);
    if (!result.released) throw Error(ref + ' was not released: ' + result.issues.join('; '));
  }
}

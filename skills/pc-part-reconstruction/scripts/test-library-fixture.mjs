// Synthetic library fixtures for tests. Every dimension here is invented for software tests and labelled
// SYNTHETIC; none describes real hardware, and none of it is written into the repository's library/.
import {mkdtemp, mkdir, writeFile, readFile} from 'node:fs/promises';
import {rmSync} from 'node:fs';
import path from 'node:path';
import {resolveRoots, testRootsDir} from './roots.mjs';
import {hash, json} from './job-files.mjs';
import {JUDGMENTS, componentDigest, renderGolden, releaseComponent, loadComponent, librarySources, componentSources} from './library.mjs';
import {runWorkflow} from './workflow.mjs';
import {partRender} from './build-job.mjs';
import {executeTool} from './agent-tools.mjs';
import {syntheticPng, drawnPng} from './test-fidelity-fixture.mjs';
import {projectPoint} from '../generators/shared/appearance.mjs';
import {LAYOUT, jobPaths, libraryPaths, resourceFile, workFile} from './paths.mjs';

export const SYNTHETIC_SOURCE = {id: 'synthetic-header-drawing', kind: 'manufacturer_drawing', title: 'SYNTHETIC header drawing (test fixture, not real hardware)', locator: 'Synthetic sheet 1', license: 'redistributable', file: 'synthetic-header-drawing.txt'};
const lib = 'lib:' + SYNTHETIC_SOURCE.id;

// Write SYNTHETIC library source bytes beside the index, at library/sources/<id><extension> (paths.mjs), and return
// the index fields they give: {file, sha256, bytes}. The index itself is left to the caller.
export async function writeLibrarySourceBytes(libraryRoot, id, bytes, extension = '.txt') {
  const library = libraryPaths(libraryRoot), file = id + extension;
  await mkdir(library.sources, {recursive: true});
  await writeFile(library.sourceFile(file), bytes);
  return {file, sha256: hash(bytes), bytes: bytes.length};
}

const header = `import {box, material, mesh, group} from '#kernel/1/geometry.mjs';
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
    mating: `import {cylinder, material, mesh, group} from '#kernel/1/geometry.mjs';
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

// SYNTHETIC layouts beyond one grid. edge-slot is a two-sided edge-card slot with a key gap: four segments,
// positions 1-7 on the -Z side and 8-14 on the +Z side, numbered continuously. Its 'unknown' population leaves
// the contacts unmodelled. bare-socket is a receptacle whose contacts are not modelled at all.
const slotPrefix = `import {box, material, mesh, group} from '#kernel/1/geometry.mjs';
// SYNTHETIC test component: an invented 1 mm edge-card slot, not a real connector.
const contactMaterial = material('synthetic-contact', [0.85, 0.65, 0.2], 1, 0.35);
const housingMaterial = material('synthetic-housing', [0.05, 0.05, 0.06], 0, 0.8);
const OUTLINE = {min: [-1, 0, -2], max: [8.5, 4, 2]};
const housing = () => mesh('housing', box([9.5, 1, 4], [3.75, 0.5, 0]), housingMaterial);
const FRAME = {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]};
`;

export const SEGMENTED_COMPONENTS = {
  'edge-slot@1.0.0': {
    component: {
      id: 'edge-slot', version: '1.0.0', status: 'candidate', family: 'synthetic-edge-slot', matingRole: 'edge_card_receptacle', gender: 'spring_contact', pinoutRequired: false,
      params: {population: {enum: ['full', 'unknown']}},
      keying: null,
      frame: {origin: 'slot centre line at the first contact', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T1'
    },
    mating: slotPrefix + `
const SEGMENTS = [
  {firstPosition: 1, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 4, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, -1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 8, rows: 1, cols: 3, numbering: 'row_major', pin1Mm: [0, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]},
  {firstPosition: 11, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: [4.5, 2, 1], colStepMm: [1, 0, 0], rowStepMm: [0, 0, 0]}
];

export function expected({population}) {
  if (population === 'unknown') {
    return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, keying: 'synthetic-key-gap', outlineMm: OUTLINE};
  }
  const positions = [];
  for (const s of SEGMENTS) for (let c = 0; c < s.cols; c++) positions.push({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c, s.pin1Mm[1], s.pin1Mm[2]]});
  return {positions, populated: positions.length, missing: [], segments: SEGMENTS, keying: 'synthetic-key-gap', outlineMm: OUTLINE};
}

export function build(params) {
  const e = expected(params);
  const contacts = e.positions.map(p => mesh('contact' + p.position, box([0.4, 2, 0.3], p.mm), contactMaterial, {featureType: 'contact', contactPosition: p.position}));
  const walls = [-1, 1].map(side => mesh('wall' + side, box([9.5, 3, 1], [3.75, 2.5, side * 1.5]), housingMaterial));
  return {object3d: group('edge-slot', [housing(), ...walls, ...contacts]), contacts: e.positions.map(p => p.position), frame: FRAME, keepOut: []};
}
`
  },
  'bare-socket@1.0.0': {
    component: {
      id: 'bare-socket', version: '1.0.0', status: 'candidate', family: 'synthetic-bare-socket', matingRole: 'receptacle', gender: 'unknown', pinoutRequired: false,
      contacts: {modeled: false},
      keying: null,
      frame: {origin: 'socket centre', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T1'
    },
    mating: slotPrefix + `
export function expected() {
  return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: {min: [-1, 0, -2], max: [8.5, 1, 2]}};
}

export function build() {
  return {object3d: group('bare-socket', [housing()]), contacts: [], frame: FRAME, keepOut: []};
}
`
  }
};

// A SYNTHETIC header with a landmark: the 2 x 5 grid of pin-header@1.0.0 with position 10 left out, so library.mjs
// derives the landmark missing_contact:10 at that cell.
export const LANDMARK_COMPONENTS = {
  'gap-header@1.0.0': {
    component: {
      id: 'gap-header', version: '1.0.0', status: 'candidate', family: 'synthetic-gap-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false,
      keying: null,
      dimensions: {pitch: {value: 2.54, toleranceMm: 0.01, tier: 'T2', source: lib}},
      frame: {origin: 'pin 1 base', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: header + `
export function expected() {
  const positions = [];
  for (let p = 1; p <= 9; p++) positions.push({position: p, mm: [Math.floor((p - 1) / 2) * PITCH, 3, ((p - 1) % 2) * PITCH]});
  return {positions, populated: 9, rows: 2, cols: 5, missing: [10], numbering: 'column_major', pitchMm: {row: PITCH, col: PITCH}, pin1Mm: [0, 3, 0],
    outlineMm: {min: [-PITCH / 2, 0, -PITCH / 2], max: [4.5 * PITCH, 6, 1.5 * PITCH]}};
}

export function build() {
  const e = expected();
  const housing = mesh('housing', box([5 * PITCH, 2.5, 2 * PITCH], [2 * PITCH, 1.25, PITCH / 2]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([0.64, 6, 0.64], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('gap-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};

// A SYNTHETIC header under the evidence rules (spec §7): version 2.0.0, every length in the dimension table with its
// raw reading and source, mating.mjs reading them from dims and writing only the literals 0, 1, 2 and 0.5, and the
// frame origin at the housing centre on the board top.
export const EVIDENCE_COMPONENTS = {
  'ruled-header@2.0.0': {
    component: {
      id: 'ruled-header', version: '2.0.0', status: 'candidate', family: 'synthetic-ruled-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false,
      params: {cols: {type: 'integer', min: 1, max: 8}},
      golden: {params: [{cols: 4}]},
      keying: null,
      dimensions: {
        pitch: {valueMm: 2.54, raw: {value: 0.1, unit: 'in', locator: 'SYNTHETIC sheet 1, pitch'}, sourceId: lib},
        pinLength: {valueMm: 6.096, raw: {value: 0.24, unit: 'in', locator: 'SYNTHETIC sheet 1, pin length'}, sourceId: lib},
        pinWidth: {valueMm: 0.635, raw: {value: 0.025, unit: 'in', locator: 'SYNTHETIC sheet 1, pin width'}, sourceId: lib},
        housingHeight: {valueMm: 2.5, raw: {value: 2.5, unit: 'mm', locator: 'SYNTHETIC sheet 1, housing height'}, sourceId: lib}
      },
      variantObserved: {sourceId: lib, locator: 'SYNTHETIC sheet 1, view A', description: 'SYNTHETIC straight single-row header'},
      frame: {origin: 'housing centre on the board top', insertionAxis: [0, 1, 0]},
      supplierParts: [], mates: [], shapeTier: 'T2'
    },
    mating: `import {box, mesh, group} from '#kernel/1/geometry.mjs';
import {hexMaterial} from '#kernel/1/profile.mjs';
// SYNTHETIC test component: every length comes from dims, the component.json dimension table.
const pinMaterial = hexMaterial('synthetic-pin', '#d9a633', 1, 0.5);
const housingMaterial = hexMaterial('synthetic-housing', '#111214');

export function expected({cols}, dims) {
  const {pitch, pinLength} = dims;
  const first = -(cols - 1) * pitch / 2;
  const positions = [];
  for (let p = 1; p <= cols; p++) positions.push({position: p, mm: [first + (p - 1) * pitch, pinLength / 2, 0]});
  return {positions, populated: cols, rows: 1, cols, missing: [], numbering: 'column_major', pitchMm: {row: pitch, col: pitch}, pin1Mm: [first, pinLength / 2, 0],
    outlineMm: {min: [first - pitch / 2, 0, -pitch / 2], max: [first + (cols - 0.5) * pitch, pinLength, pitch / 2]}};
}

export function build(params, dims) {
  const e = expected(params, dims), {pitch, pinLength, pinWidth, housingHeight} = dims;
  const centre = (e.outlineMm.min[0] + e.outlineMm.max[0]) / 2;
  const housing = mesh('housing', box([params.cols * pitch, housingHeight, pitch], [centre, housingHeight / 2, 0]), housingMaterial);
  const pins = e.positions.map(p => mesh('pin' + p.position, box([pinWidth, pinLength, pinWidth], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position}));
  return {object3d: group('ruled-header', [housing, ...pins]), contacts: e.positions.map(p => p.position), frame: {positionMm: [0, 0, 0], quaternion: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}, keepOut: []};
}
`
  }
};

export async function writeComponent(libraryRoot, ref, definition) {
  const [id, version] = ref.split('@');
  return writeComponentDir(libraryPaths(libraryRoot).componentDir(id, version), definition);
}

// A job-local component, in the job's own components folder (paths.mjs).
export async function writeJobComponent(job, ref, definition) {
  const [id, version] = ref.split('@');
  return writeComponentDir(jobPaths(job).componentDir(id, version), definition);
}

async function writeComponentDir(dir, {component, mating}) {
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, 'component.json'), JSON.stringify(component, null, 2) + '\n');
  await writeFile(path.join(dir, 'mating.mjs'), mating);
  return dir;
}

// A temporary root for component or generator code, created in the repository's git-ignored tmp/ folder and removed
// when the process exits. Node resolves '#kernel/...' through the nearest package.json and 'three' through the
// node_modules/ folders above the importing file, so code outside the repository could resolve neither; inside tmp/
// both resolve to the repository's kernel and its one three.js instance. Plain data stays in the system temp folder.
const createdRoots = new Set();
export async function tempRoot(prefix) {
  await mkdir(testRootsDir, {recursive: true});
  const root = await mkdtemp(path.join(testRootsDir, prefix));
  if (!createdRoots.size) process.once('exit', () => { for (const dir of createdRoots) rmSync(dir, {recursive: true, force: true}); });
  createdRoots.add(root);
  return root;
}

// A temporary library and jobs root holding the synthetic candidate components and the synthetic library source.
// It is a tempRoot, so the components' '#kernel/1/...' imports resolve to the repository kernel and its three.js.
export async function createLibrary() {
  const root = await tempRoot('pc-library-test-');
  const libraryRoot = path.join(root, 'library'), jobsRoot = path.join(root, 'jobs'), library = libraryPaths(libraryRoot);
  await mkdir(library.sources, {recursive: true});
  await mkdir(jobsRoot, {recursive: true});
  const {sha256} = await writeLibrarySourceBytes(libraryRoot, SYNTHETIC_SOURCE.id, Buffer.from('SYNTHETIC header drawing for software tests; not real hardware'));
  await writeFile(library.sourceIndex, JSON.stringify({sources: [{...SYNTHETIC_SOURCE, sha256}]}, null, 2) + '\n');
  for (const [ref, definition] of Object.entries(FIXTURE_COMPONENTS)) await writeComponent(libraryRoot, ref, structuredClone(definition));
  return {root, libraryRoot, jobsRoot};
}

export const AGENT_REVIEWER = {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-1'};
export const HUMAN_REVIEWER = {type: 'human', id: 'synthetic-user', session: 'synthetic-spot-check-1'};

// Write review.json with one stamped verdict per judgment, citing every golden render of the current content.
// overrides: {judgmentName: verdict | verdict[]} replaces the default passing verdict.
export async function approveComponent(libraryRoot, ref, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const [id, version] = ref.split('@');
  const dir = libraryPaths(libraryRoot).componentDir(id, version);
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
export async function releaseFixtures({libraryRoot}, refs = Object.keys(FIXTURE_COMPONENTS)) {
  for (const ref of refs) {
    await renderGolden({libraryRoot}, ref);
    await approveComponent(libraryRoot, ref);
    const result = await releaseComponent({libraryRoot}, ref);
    if (!result.released) throw Error(ref + ' was not released: ' + result.issues.join('; '));
  }
}

// SYNTHETIC job source receipts, in the shape part_build passes to generators, each naming resources/<id>.<ext>. The
// hashes are placeholders; end-to-end tests attach real files instead.
export const SYNTHETIC_RECEIPTS = [
  {id: 'manual', kind: 'manufacturer_manual', file: resourceFile('manual', '.pdf'), locator: 'SYNTHETIC manual p.1', url: null, view: null, sha256: '1'.repeat(64)},
  {id: 'front', kind: 'manufacturer_photo', file: resourceFile('front', '.png'), locator: 'SYNTHETIC front photo', url: null, view: 'front', sha256: '2'.repeat(64)},
  {id: 'rear', kind: 'manufacturer_photo', file: resourceFile('rear', '.png'), locator: 'SYNTHETIC rear I/O photo', url: null, view: 'rear_io', sha256: '3'.repeat(64)},
  {id: 'side', kind: 'manufacturer_photo', file: resourceFile('side', '.png'), locator: 'SYNTHETIC side photo', url: null, view: 'side', sha256: '4'.repeat(64)}
];

// A SYNTHETIC motherboard: a parametric 2x5 header, a fixed 4-pin header placed from a photo (T0 position),
// and two contactless mounts, one on the bottom side. Every number is invented for software tests.
export function syntheticPart() {
  const evidence = positionTier => ({
    position: {tier: positionTier, sources: [positionTier === 'T0' ? 'front' : 'manual'], locator: positionTier === 'T0' ? 'SYNTHETIC front photo' : 'SYNTHETIC board drawing p.2'},
    identity: {tier: 'T1', sources: ['manual'], locator: 'SYNTHETIC connector table p.3'}
  });
  return {
    schemaVersion: '1.0',
    identity: {kind: 'motherboard', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC test board', revision: null, formFactor: null},
    extends: null,
    body: {outlineMm: {width: 120, depth: 100, tier: 'T1', sources: ['manual']}, thicknessMm: {value: 1.6, tier: 'T0', sources: ['side']}},
    inventory: {complete: true, sources: ['manual']},
    instances: [
      {
        id: 'JHDR1', component: 'pin-header@1.0.0', params: {rows: 2, cols: 5},
        placement: {positionMm: [20, 0, 15], rotationDeg: 90, side: 'top'}, evidence: evidence('T2'),
        pinout: Array.from({length: 10}, (_, i) => ({pos: i + 1, function: i % 2 ? 'synthetic_signal_' + (i + 1) : 'ground', direction: i % 2 ? 'bidirectional' : 'reference'}))
      },
      {id: 'FAN1', component: 'fan-header@1.0.0', params: {}, placement: {positionMm: [60, 0, 20], rotationDeg: 0, side: 'top'}, evidence: evidence('T0')},
      {id: 'MH1', component: 'mount-hole@1.0.0', params: {}, placement: {positionMm: [5, 0, 5], rotationDeg: 0, side: 'top'}, evidence: evidence('T2')},
      {id: 'MH2', component: 'mount-hole@1.0.0', params: {}, placement: {positionMm: [115, -1.6, 95], rotationDeg: 0, side: 'bottom'}, evidence: evidence('T2')}
    ],
    facts: []
  };
}

// A SYNTHETIC top view: the 120 x 100 mm synthetic board registered onto the 32 x 32 px synthetic front photo.
export const syntheticAppearance = () => ({
  views: [{
    id: 'top-photo', source: 'front', target: 'top', method: 'SYNTHETIC: board corners picked in the synthetic front photo',
    registration: {imagePx: [[2, 4], [30, 4], [30, 28], [2, 28]], boardMm: [[0, 0], [120, 0], [120, 100], [0, 100]]}
  }]
});

// The image input part_build passes to a generator for that view: the bytes createBuildJob writes for 'front'.
export const syntheticImages = (id = 'front') => new Map([[id, {bytes: syntheticPng(32, 32, id), mimeType: 'image/png', width: 32, height: 32}]]);

// Load fixture components the way part_build resolves them, for generator unit tests.
export async function fixtureComponents({libraryRoot}, refs = Object.keys(FIXTURE_COMPONENTS)) {
  const components = new Map();
  for (const ref of refs) {
    const [id, version] = ref.split('@');
    const loaded = await loadComponent(libraryPaths(libraryRoot).componentDir(id, version));
    const {entries} = await librarySources({libraryRoot}, [...componentSources(loaded.component)]);
    components.set(ref, {...loaded, ref, releaseSha256: null, sources: [...entries].map(([sourceId, entry]) => ({...entry, id: sourceId}))});
  }
  return components;
}

// Bytes for each SYNTHETIC receipt: a text stand-in for the manual and labelled synthetic PNGs for the photos.
const receiptBytes = receipt => (receipt.kind === 'manufacturer_photo' ? syntheticPng(32, 32, receipt.id) : Buffer.from('SYNTHETIC ' + receipt.id + ' for software tests; not real hardware'));

// Stage each SYNTHETIC receipt's bytes in work/, where an agent may write, and attach it: source_attach copies it
// into resources/<id>.<ext>, the receipt's file, which only the source tools write.
async function attachSyntheticReceipts(job, attach) {
  for (const receipt of SYNTHETIC_RECEIPTS) {
    const staged = workFile('staged-' + path.posix.basename(receipt.file));
    await mkdir(path.dirname(jobPaths(job).file(staged)), {recursive: true});
    await writeFile(jobPaths(job).file(staged), receiptBytes(receipt));
    await attach({id: receipt.id, kind: receipt.kind, file: staged, locator: receipt.locator, ...(receipt.view ? {view: receipt.view} : {})});
  }
}

// A SYNTHETIC tiered build job under jobsRoot/motherboard/: initialised with the motherboard generator, its
// receipts attached through the workflow, and part.json written. Nothing is built yet.
export async function createBuildJob(roots, {part = syntheticPart(), measure = true} = {}) {
  const {jobsRoot} = roots;
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-board-'));
  await runWorkflow('init', job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', target: 'tiered', generator: 'motherboard'}, resolveRoots(roots));
  const paths = jobPaths(job);
  await attachSyntheticReceipts(job, input => runWorkflow('attach-source', job, input));
  await mkdir(paths.spec, {recursive: true});
  await writeFile(paths.part, JSON.stringify(part, null, 2) + '\n');
  if (measure) await measureFixturePlacements(job, {roots});
  return job;
}

// A SYNTHETIC top photo of the syntheticPart() board at 0.5 mm per px: the 120 x 100 mm board from (10, 10) to
// (250, 210) px, board x to the right and z down, with the housings and holes drawn where syntheticPart() places them.
// Each box is [x0, y0, x1, y1] in px, x1 and y1 exclusive.
export const SYNTHETIC_TOP = {
  width: 260, height: 220,
  boxes: {board: [10, 10, 250, 210], JHDR1: [45, 27, 55, 53], FAN1: [120, 44, 140, 56], MH1: [17, 17, 23, 23], MH2: [237, 197, 243, 203]},
  colors: {board: [40, 90, 60], JHDR1: [30, 30, 34], FAN1: [235, 235, 225], MH1: [200, 200, 190], MH2: [200, 200, 190]}
};
export const syntheticTopPhoto = () => drawnPng(SYNTHETIC_TOP.width, SYNTHETIC_TOP.height, Object.entries(SYNTHETIC_TOP.boxes).map(([name, box]) => ({box, color: SYNTHETIC_TOP.colors[name]})));
export const FIXTURE_OBSERVER = {observer: 'synthetic-observer', session: 'synthetic-observe-1'};
export const FIXTURE_AUTHOR = {author: 'synthetic-author', session: 'synthetic-author-1'};

// A SYNTHETIC photo_measure record with the fields photoMeasure in placements.mjs writes: a distance of distanceMm
// ± uncertaintyMm between two invented points on an invented registration.
export function syntheticMeasurementRecord(name, distanceMm, uncertaintyMm = 0.05) {
  return {
    name, registrationId: 'top-board', registrationSha256: '0'.repeat(64), sourceId: 'top', sourceSha256: '1'.repeat(64), target: 'top',
    aPx: [10, 10], bPx: [10 + distanceMm * 2, 10], aMm: [0, 0], bMm: [distanceMm, 0], distanceMm, uncertaintyMm, mmPerPx: 0.5,
    note: 'SYNTHETIC ' + name + ' for software tests; not real hardware', method: 'SYNTHETIC two ends marked on top',
    author: {type: 'agent', id: 'synthetic-author', session: 'synthetic-author-1', role: 'author'}
  };
}

// Register the SYNTHETIC top photo of a build job through the tools, the way the workflow does: attach it as the
// receipt 'top', crop it, mark the two mounting holes as the observer, then register the four board corners as the
// author, with the holes as check points. Both cite the synthetic board drawing, the receipt 'manual'.
export async function registerFixturePhoto(job, {roots, id = 'top-board'} = {}) {
  const call = (tool, args) => executeTool(tool, {job, ...args}, {roots});
  await mkdir(jobPaths(job).work, {recursive: true});
  await writeFile(jobPaths(job).workFile('synthetic-top.png'), syntheticTopPhoto());
  await call('source_attach', {id: 'top', kind: 'manufacturer_photo', file: workFile('synthetic-top.png'), locator: 'SYNTHETIC top photo, 0.5 mm per px', view: 'front'});
  const crop = await call('photo_crop', {sourceId: 'top', boxPx: [0, 0, SYNTHETIC_TOP.width, SYNTHETIC_TOP.height]});
  for (const imagePx of [[20, 20], [240, 200]]) await call('photo_observe', {sourceId: 'top', subject: 'mounting-hole', imagePx, crop: crop.file, ...FIXTURE_OBSERVER});
  const drawing = (name, boardMm, what) => ({name, boardMm, sourceId: 'manual', locator: 'SYNTHETIC board drawing p.2: ' + what});
  const corner = (name, boardMm, imagePx) => ({...drawing(name, boardMm, 'board outline'), imagePx});
  return call('photo_register', {
    id, sourceId: 'top', target: 'top', ...FIXTURE_AUTHOR,
    points: [corner('A', [0, 0], [10, 10]), corner('B', [120, 0], [250, 10]), corner('C', [120, 100], [250, 210]), corner('D', [0, 100], [10, 210])],
    checkPoints: [drawing('MH1', [5, 5], 'mounting holes'), drawing('MH2', [115, 95], 'mounting holes')]
  });
}

// Measure every part.json position on the SYNTHETIC top photo through the tools, as the author: register the photo,
// then one placement_measure for each instance, which then cites its measurement at T0 (D9). An instance drawn in the
// photo is measured on its housing; any other is marked as a 4 x 4 mm square centred on its position, which has no
// long axis, so its rotation is not checked. An instance whose position cites a standard is left to its kind rule.
// Returns {registration, placements: {interfaceId: measurement}}.
export async function measureFixturePlacements(job, {roots} = {}) {
  const registration = await registerFixturePhoto(job, {roots});
  const state = JSON.parse(await readFile(jobPaths(job).workflow, 'utf8'));
  const standards = new Set((state.sources ?? []).filter(s => s.kind === 'standard').map(s => s.id));
  const file = jobPaths(job).part, part = JSON.parse(await readFile(file, 'utf8')), placements = {};
  const toPx = ([x, z]) => projectPoint(registration.homography, [x, z]);
  for (const instance of part.instances) {
    if ((instance.evidence?.position?.sources ?? []).some(id => standards.has(id))) continue;
    const [x, , z] = instance.placement.positionMm;
    const drawn = instance.id !== 'board' && SYNTHETIC_TOP.boxes[instance.id];
    const cornersPx = drawn
      ? [[drawn[0], drawn[1]], [drawn[2], drawn[1]], [drawn[2], drawn[3]], [drawn[0], drawn[3]]]
      : [[x - 2, z - 2], [x + 2, z - 2], [x + 2, z + 2], [x - 2, z + 2]].map(toPx);
    const measured = await executeTool('placement_measure', {job, interfaceId: instance.id, registrationId: registration.id, cornersPx, ...FIXTURE_AUTHOR}, {roots});
    placements[instance.id] = measured;
    instance.evidence.position = {tier: 'T0', sources: ['top'], locator: 'SYNTHETIC top photo, placement_measure ' + measured.id, measurementId: measured.id};
  }
  await writeFile(file, JSON.stringify(part, null, 2) + '\n');
  return {registration, placements};
}

// Replace the JSON chunk of a GLB and keep its BIN chunk, for tamper tests.
export function rewriteGlb(bytes, edit) {
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  edit(gltf);
  let text = Buffer.from(JSON.stringify(gltf));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const rest = bytes.subarray(20 + jsonLength);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + text.length + rest.length, 8);
  header.writeUInt32LE(text.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([header, text, rest]);
}

// Review a built SYNTHETIC tiered job the way an agent would: part_render close-ups, a source-backed fact,
// a MOCK validator report, synthetic whole-part comparisons, and stamped type/position/orientation verdicts.
// overrides: {'<interfaceId>/<feature>': Verdict | Verdict[]} replaces single verdicts.
export async function reviewTieredJob(job, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const paths = jobPaths(job);
  const read = async file => JSON.parse(await readFile(file, 'utf8'));
  const sha = async file => hash(await readFile(file));
  const asset = await read(paths.asset);
  const modelSha256 = await sha(paths.glb);
  await mkdir(paths.spec, {recursive: true});
  await mkdir(paths.evidence, {recursive: true});
  await mkdir(paths.work, {recursive: true});
  await writeFile(paths.knowledge, JSON.stringify({assetId: asset.assetId, facts: [{id: 'jhdr1-pins', subject: 'JHDR1', predicate: 'pin_count', value: 10, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']}]}, null, 2) + '\n');
  await writeFile(paths.format, JSON.stringify({tool: 'Khronos glTF Validator', errors: 0, warnings: 0, modelSha256, note: 'MOCK SYNTHETIC TEST'}, null, 2) + '\n');
  const {captures} = await partRender(job);
  const renderSha256 = Object.fromEntries(captures.map(c => [c.renderFile, c.renderSha256]));
  const verdict = what => ({status: 'pass', reason: 'SYNTHETIC ' + what + ' matches the cited photo', reviewer});
  const sockets = asset.interfaces.map(i => ({
    interfaceId: i.id,
    features: Object.fromEntries(['type', 'position', 'orientation'].map(f => [f, overrides[i.id + '/' + f] ?? verdict(i.id + ' ' + f)])),
    renderFiles: captures.filter(c => c.interfaceId === i.id).map(c => c.renderFile),
    referenceSourceIds: ['front']
  }));
  const comparisons = [];
  for (const view of ['front', 'side', 'rear_io']) for (const mode of ['beauty', 'geometry_only']) {
    const renderFile = workFile('appearance-' + view + '-' + mode + '.png'), bytes = syntheticPng(512, 512, view + ' ' + mode);
    await writeFile(paths.file(renderFile), bytes);
    comparisons.push({view, mode, framing: 'whole_part', renderFile, renderSha256: hash(bytes), referenceSourceId: 'front', camera: {position: [60, 200, 50], target: [60, 0, 50], projection: 'perspective', fov: 40}, renderer: {viewport: [512, 512], colorSpace: 'srgb', toneMapping: 'none', exposure: 1, lighting: 'synthetic-test'}});
  }
  // Stamped like part_review's appearance verdicts and details: the tiered appearance gate checks the stamps.
  const features = Object.fromEntries(['silhouette', 'componentPlacement', 'surfaceDetail', 'materials', 'referenceLikeness'].map(f => [f, {status: 'pass', reason: 'SYNTHETIC fixture assertion', reviewer}]));
  const details = ['markings', 'surfacePattern', 'smallComponents', 'materialFinish'].map(kind => ({kind, referenceSourceId: 'front', nodeName: 'body', reason: 'SYNTHETIC ' + kind + ' detail matches the cited photo', reviewer}));
  const appearance = {modelSha256, features, comparisons, details};
  const review = {modelSha256, assetSha256: await sha(paths.asset), inventorySha256: await sha(paths.inventory), knowledgeSha256: await sha(paths.knowledge), renderSha256, sockets, appearance};
  await writeFile(paths.review, JSON.stringify(review, null, 2) + '\n');
  return review;
}

// The whole SYNTHETIC library loop through agent tools, the way an agent runs it. Every fixture component is
// rendered, reviewed with agent verdicts and released. Then a tiered job at `job` is initialised, its receipts
// are attached, part.json is written, and the job is built, reviewed, verified and released.
// steps records part_next after each job step. The demo job and the end-to-end test both use this.
export async function runSyntheticLoop(roots, job) {
  const call = (name, input) => executeTool(name, input, {roots});
  const steps = [];
  const next = async step => {
    const result = await call('part_next', {job});
    steps.push({step, status: result.status, next: result.next});
  };
  const components = [];
  for (const ref of Object.keys(FIXTURE_COMPONENTS)) {
    const rendered = await call('component_render', {component: ref});
    await approveComponent(roots.libraryRoot, ref);
    components.push({ref, renders: rendered.renders.length, release: await call('component_release', {component: ref})});
  }
  await call('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', target: 'tiered', generator: 'motherboard'});
  const paths = jobPaths(job);
  await attachSyntheticReceipts(job, input => call('source_attach', {job, ...input}));
  await next('attached');
  await mkdir(paths.spec, {recursive: true});
  await writeFile(paths.part, JSON.stringify(syntheticPart(), null, 2) + '\n');
  await measureFixturePlacements(job, {roots});
  await next(LAYOUT.part);
  const build = await call('part_build', {job, reason: 'SYNTHETIC first build'});
  await next('built');
  await reviewTieredJob(job);
  await next('reviewed');
  const verify = await call('part_verify', {job});
  const release = await call('part_release', {job});
  return {components, build, verify, release, steps};
}

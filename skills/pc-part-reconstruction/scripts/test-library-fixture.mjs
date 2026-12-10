// Synthetic library standards and job models for tests. Every dimension here is invented for software tests and
// labelled SYNTHETIC; none describes real hardware, and none of it is written into the repository's library/.
import {mkdtemp, mkdir, writeFile, readFile, access, cp} from 'node:fs/promises';
import {rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {repoRoot, resolveRoots} from './roots.mjs';
import {hash} from './job-files.mjs';
import {loadStandard, recordStandardVerdict, releaseStandard, renderStandard, standardJudgments, standardKeyed} from './standards.mjs';
import {conformance, resolveModel} from './job-models.mjs';
import {applicableItems, loadRubric} from './rubric.mjs';
import {initJob} from './workflow.mjs';
import {attachJobSource} from './sources.mjs';
import {partRender} from './build-job.mjs';
import {executeTool} from './agent-tools.mjs';
import {syntheticPng, drawnPng} from './test-fidelity-fixture.mjs';
import {projectPoint} from '../generators/shared/appearance.mjs';
import {LAYOUT, STANDARD_LAYOUT, jobPaths, libraryPaths, resourceFile, workFile} from './paths.mjs';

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

// The agent that writes the synthetic standards, and the separate agents that review them and the jobs.
export const STANDARD_AUTHOR = {id: 'synthetic-standard-author', session: 'synthetic-standard-1'};
export const AGENT_REVIEWER = {type: 'agent', id: 'synthetic-reviewer', session: 'synthetic-session-1'};
export const HUMAN_REVIEWER = {type: 'human', id: 'synthetic-user', session: 'synthetic-spot-check-1'};

const dim = (valueMm, what, toleranceMm = 0.01, tier = 'T2') => ({valueMm, toleranceMm, source: lib, locator: 'SYNTHETIC sheet 1, ' + what, tier});
const standardJson = (id, fields) => ({id, version: '1', title: 'SYNTHETIC ' + id + ' (test fixture, not real hardware)', author: STANDARD_AUTHOR, sources: [lib], insertionAxis: [0, 1, 0], toleranceMm: 0.05, ...fields});
const note = what => '# SYNTHETIC ' + what + '\n\nA test fixture, not real hardware. Every number comes from the synthetic drawing lib:' + SYNTHETIC_SOURCE.id + '. A job model draws its own housing around the contacts.\n';

// A pin grid centred on the frame origin: columns along +x, rows along +z, numbered column by column, the contacts
// half a pin length above the board. gap: a position left out.
const GRID_CORE = `import {box, material, mesh, group} from '#shapes/geometry.mjs';
// SYNTHETIC test standard: an invented pin grid, not a real connector, centred on the frame origin.
const pinMaterial = material('synthetic-contact', [1, 0.5, 0], 1, 0.5);
const first = (count, pitch) => -(count - 1) * pitch / 2;

function grid({pitch, pinLength}, rows, cols, gap) {
  const pin1Mm = [first(cols, pitch), pinLength / 2, first(rows, pitch)];
  const positions = [];
  for (let p = 1; p <= rows * cols; p++) if (p !== gap) positions.push({position: p, mm: [pin1Mm[0] + Math.floor((p - 1) / rows) * pitch, pin1Mm[1], pin1Mm[2] + ((p - 1) % rows) * pitch]});
  return {positions, populated: positions.length, rows, cols, missing: gap ? [gap] : [], numbering: 'column_major', pitchMm: {row: pitch, col: pitch}, pin1Mm};
}

function pins(dims, layout) {
  const {pinLength, pinWidth} = dims;
  return group('contacts', layout.positions.map(p => mesh('pin' + p.position, box([pinWidth, pinLength, pinWidth], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position})));
}
`;

export const FIXTURE_STANDARDS = {
  'pin-header@1': {
    standard: standardJson('pin-header', {
      family: 'synthetic-pin-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true, keying: null,
      dimensions: {pitch: dim(2.54, 'pitch'), pinLength: dim(6, 'pin length', 0.1), pinWidth: dim(0.64, 'pin width'), housingHeight: dim(2.5, 'housing height', 0.1)},
      params: {rows: {enum: [1, 2]}, cols: {type: 'integer', min: 1, max: 20}},
      combos: [{rows: 1, cols: 4}, {rows: 2, cols: 5}]
    }),
    core: GRID_CORE + `
export const contacts = (dims, {rows, cols}) => grid(dims, rows, cols, 0);
export const envelope = ({pitch, pinLength}, {rows, cols}) => ({min: [-cols * pitch / 2, 0, -rows * pitch / 2], max: [cols * pitch / 2, pinLength, rows * pitch / 2]});
export const matingFace = ({pitch, housingHeight}, {rows, cols}) => ({min: [-cols * pitch / 2, housingHeight, -rows * pitch / 2], max: [cols * pitch / 2, housingHeight, rows * pitch / 2]});
export const buildCore = (dims, params) => pins(dims, contacts(dims, params));
`,
    note: note('pin header')
  },
  'fan-4pin@1': {
    standard: standardJson('fan-4pin', {
      family: 'synthetic-fan-4pin', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true, keying: 'synthetic-ramp',
      pinout: [{pos: 1, function: 'ground', direction: 'reference'}, {pos: 2, function: 'fan_power', direction: 'output'}, {pos: 3, function: 'tach', direction: 'input'}, {pos: 4, function: 'pwm', direction: 'output'}],
      dimensions: {pitch: dim(2.54, 'pitch'), pinLength: dim(6, 'pin length', 0.1), pinWidth: dim(0.64, 'pin width'), housingHeight: dim(2.5, 'housing height', 0.1), housingDepth: dim(3.81, 'housing depth with the ramp', 0.1), rampDepth: dim(1.27, 'ramp depth', 0.1)}
    }),
    // One row of four contacts; the ramp takes the +z side of the housing, so the contacts sit rampDepth / 2 towards -z.
    core: GRID_CORE + `
export function contacts(dims) {
  const layout = grid(dims, 1, 2 * 2, 0), shift = dims.rampDepth / 2;
  return {...layout, pin1Mm: [layout.pin1Mm[0], layout.pin1Mm[1], -shift], positions: layout.positions.map(p => ({position: p.position, mm: [p.mm[0], p.mm[1], -shift]}))};
}
export const envelope = ({pitch, pinLength, housingDepth}) => ({min: [-2 * pitch, 0, -housingDepth / 2], max: [2 * pitch, pinLength, housingDepth / 2]});
export const matingFace = ({pitch, housingHeight, housingDepth, rampDepth}) => ({min: [-2 * pitch, housingHeight, -housingDepth / 2], max: [2 * pitch, housingHeight, housingDepth / 2 - rampDepth]});
export const buildCore = dims => pins(dims, contacts(dims));
`,
    note: note('4-pin fan header')
  },
  'mount-pad@1': {
    standard: standardJson('mount-pad', {
      family: 'synthetic-mount-pad', matingRole: 'mount', gender: 'unknown', pinoutRequired: false, keying: null,
      dimensions: {padDiameter: dim(6, 'pad diameter', 0.05), padThickness: dim(0.1, 'pad thickness', 0.02)}
    }),
    core: `// SYNTHETIC test standard: an invented plated pad, not a real mounting hole, centred on the frame origin.
export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({padDiameter, padThickness}) => ({min: [-padDiameter / 2, 0, -padDiameter / 2], max: [padDiameter / 2, padThickness, padDiameter / 2]});
export const matingFace = ({padDiameter, padThickness}) => ({min: [-padDiameter / 2, padThickness, -padDiameter / 2], max: [padDiameter / 2, padThickness, padDiameter / 2]});
`,
    note: note('mounting pad')
  }
};

// A SYNTHETIC keyed header: the 2 x 5 grid of pin-header@1 with position 10 left out, so standards.mjs derives the
// landmark missing_contact:10 at that cell, and a key rib on the housing top over pin 1, the landmark key.
export const LANDMARK_STANDARDS = {
  'gap-header@1': {
    standard: standardJson('gap-header', {
      family: 'synthetic-gap-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false, keying: null,
      dimensions: {pitch: dim(2.54, 'pitch'), pinLength: dim(6, 'pin length', 0.1), pinWidth: dim(0.64, 'pin width'), housingHeight: dim(2.5, 'housing height', 0.1), keyHeight: dim(0.5, 'key rib height', 0.05)}
    }),
    core: GRID_CORE + `
const ROWS = 2, COLS = 2 * 2 + 1;
export const contacts = dims => grid(dims, ROWS, COLS, ROWS * COLS);
export const envelope = ({pitch, pinLength}) => ({min: [-COLS * pitch / 2, 0, -pitch], max: [COLS * pitch / 2, pinLength, pitch]});
export const matingFace = ({pitch, housingHeight}) => ({min: [-COLS * pitch / 2, housingHeight, -pitch], max: [COLS * pitch / 2, housingHeight, pitch]});
export const landmarks = ({pitch, housingHeight, keyHeight}) => [{id: 'key', kind: 'key', localMm: [first(COLS, pitch), housingHeight + keyHeight / 2, -pitch / 2], view: 'top'}];
export const buildCore = dims => pins(dims, contacts(dims));
`,
    note: note('keyed 2 x 5 header with a missing contact')
  }
};

// A SYNTHETIC two-sided edge-card slot with a key gap: four segments, positions 1-3 and 4-7 on the -z side and 8-10
// and 11-14 on the +z side, numbered continuously, keyGap between the two groups.
export const SEGMENTED_STANDARDS = {
  'edge-slot@1': {
    standard: standardJson('edge-slot', {
      family: 'synthetic-edge-slot', matingRole: 'edge_card_receptacle', gender: 'spring_contact', pinoutRequired: false, keying: 'synthetic-key-gap',
      dimensions: {pitch: dim(1, 'contact pitch'), keyGap: dim(1.5, 'key gap'), contactHeight: dim(2, 'contact height', 0.05), sideOffset: dim(1, 'contact row offset', 0.05), slotHeight: dim(4, 'slot height', 0.1), slotWidth: dim(4, 'slot width', 0.1), contactWidth: dim(0.4, 'contact width', 0.05)},
      params: {left: {enum: [2 + 1]}, right: {enum: [2 * 2]}}
    }),
    core: `import {box, material, mesh, group} from '#shapes/geometry.mjs';
// SYNTHETIC test standard: an invented 1 mm edge-card slot, not a real connector, centred on the frame origin.
const contactMaterial = material('synthetic-contact', [1, 0.5, 0], 1, 0.5);
const span = ({pitch, keyGap}, {left, right}) => (left + right - 1) * pitch + keyGap;

export function contacts(dims, params) {
  const {pitch, keyGap, contactHeight, sideOffset} = dims, {left, right} = params, x0 = -span(dims, params) / 2;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, contactHeight, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, left, x0, -sideOffset), segment(1 + left, right, x0 + left * pitch + keyGap, -sideOffset), segment(1 + left + right, left, x0, sideOffset), segment(1 + 2 * left + right, right, x0 + left * pitch + keyGap, sideOffset)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, s.pin1Mm[1], s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}
export function envelope(dims, params) {
  const half = span(dims, params) / 2 + dims.pitch;
  return {min: [-half, 0, -dims.slotWidth / 2], max: [half, dims.slotHeight, dims.slotWidth / 2]};
}
export function matingFace(dims, params) {
  const shell = envelope(dims, params);
  return {min: [shell.min[0], dims.slotHeight, shell.min[2]], max: [shell.max[0], dims.slotHeight, shell.max[2]]};
}
export function buildCore(dims, params) {
  const {contactHeight, contactWidth} = dims;
  return group('contacts', contacts(dims, params).positions.map(p => mesh('contact' + p.position, box([contactWidth, contactHeight, contactWidth], p.mm), contactMaterial, {featureType: 'contact', contactPosition: p.position})));
}
`,
    note: note('edge-card slot')
  }
};

// SYNTHETIC outline-only standards: invented parts with no public drawing. Each gives a contact count the synthetic
// source states and records the search for a drawing that failed; neither models a contact. outline-socket@1 gives
// nothing else, so its job model's housing is all photo_measure; outline-keyed@1 gives a notch, its pin-1 marker, an
// envelope and a mating face from the synthetic source.
export const DRAWING_SEARCH = [
  {maker: 'SYNTHETIC maker', partNumber: 'SYN-24', url: 'https://example.invalid/syn-24-drawing.pdf', failed: 'SYNTHETIC: the page lists the part with no drawing'},
  {maker: 'SYNTHETIC maker', partNumber: null, query: 'SYNTHETIC 24 contact socket drawing', failed: 'SYNTHETIC: no result gives a dimensioned drawing'}
];
const outlineOnly = count => ({contactCount: count, source: lib, locator: 'SYNTHETIC sheet 1, "' + count + ' contacts"', drawingSearch: DRAWING_SEARCH});
export const OUTLINE_STANDARDS = {
  'outline-socket@1': {
    standard: standardJson('outline-socket', {family: 'synthetic-outline-socket', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false, keying: null, outlineOnly: outlineOnly(24)}),
    core: '// SYNTHETIC outline-only test standard: an invented socket with no public drawing, so it models no contacts\n// and gives no envelope or mating face; the job model draws the housing from photo_measure records.\n',
    note: note('outline-only socket')
  },
  'outline-keyed@1': {
    standard: standardJson('outline-keyed', {
      family: 'synthetic-outline-keyed', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false, keying: null, outlineOnly: outlineOnly(8),
      dimensions: {bodyWidth: dim(10, 'body width', 0.1), bodyDepth: dim(6, 'body depth', 0.1), bodyHeight: dim(3, 'body height', 0.1), notchSize: dim(1, 'pin-1 notch size', 0.1)}
    }),
    core: `// SYNTHETIC outline-only test standard: an invented part with a pin-1 notch and no contacts modelled.
export const envelope = ({bodyWidth, bodyDepth, bodyHeight}) => ({min: [-bodyWidth / 2, 0, -bodyDepth / 2], max: [bodyWidth / 2, bodyHeight, bodyDepth / 2]});
export const matingFace = ({bodyWidth, bodyDepth, bodyHeight}) => ({min: [-bodyWidth / 2, bodyHeight, -bodyDepth / 2], max: [bodyWidth / 2, bodyHeight, bodyDepth / 2]});
export const landmarks = ({bodyWidth, bodyDepth, bodyHeight, notchSize}) => [{id: 'notch', kind: 'notch', localMm: [notchSize - bodyWidth / 2, bodyHeight - notchSize / 2, notchSize - bodyDepth / 2], view: 'top'}];
`,
    note: note('outline-only part with a pin-1 notch')
  }
};

// The job model of outline-socket@1: a block housing whose every size is a photo_measure record of the board.
export const OUTLINE_MODELS = {
  'outline-socket': {
    component: {
      implements: 'outline-socket@1', title: 'SYNTHETIC outline-only socket of the test board',
      look: {width: {valueMm: 8, measurement: 'soc1-width'}, depth: {valueMm: 5, measurement: 'soc1-depth'}, height: {valueMm: 2.5, measurement: 'soc1-height'}},
      colors: {housing: {hex: '#2a2a30', sourceId: 'front', locator: 'SYNTHETIC front photo, SOC1 housing'}}, housingProfile: {features: [{name: 'housing block', seenIn: ['front'], modelledAs: 'housing'}]}
    },
    model: `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model: the measured housing block of an outline-only socket, centred on the frame origin.
export function build({look, colors}) {
  const {width, depth, height} = look;
  return group('outline-socket', [mesh('housing', box([width, height, depth], [0, height / 2, 0]), hexMaterial('outline-socket-housing', colors.housing))]);
}
`
  }
};
// The board points photo_measure measures the outline socket's housing between, on the SYNTHETIC top photo at 0.5 mm
// per px (registerFixturePhoto): 16, 10 and 5 px, so 8, 5 and 2.5 mm.
export const OUTLINE_MEASUREMENTS = {'soc1-width': [[170, 120], [186, 120]], 'soc1-depth': [[170, 120], [170, 130]], 'soc1-height': [[170, 120], [175, 120]]};

// Write one standard version, unreleased, into library/standards/<id>/<version>/.
export async function writeStandard(libraryRoot, ref, {standard, core, note: text}) {
  const [id, version] = ref.split('@');
  const dir = libraryPaths(libraryRoot).standardDir(id, version);
  await mkdir(dir, {recursive: true});
  await writeFile(path.join(dir, STANDARD_LAYOUT.standard), JSON.stringify(standard, null, 2) + '\n');
  await writeFile(path.join(dir, STANDARD_LAYOUT.core), core);
  if (text !== undefined) await writeFile(path.join(dir, STANDARD_LAYOUT.note), text);
  return dir;
}

// The answers to every rubric item a verdict on target and feature must give.
// sources: the IDs of the sources the part's dimensions cite at T2 or better, each answered yes for a cited item.
// A yes/no item is answered yes. outlineOnly: the judged standard is outline-only.
export async function rubricAnswers(target, feature, keyed, sources = [], outlineOnly = false) {
  const answer = item => (item.appliesWhen === 'cited' ? Object.fromEntries(sources.map(id => [id, 'yes, SYNTHETIC ' + id + ' is what its kind says'])) : item.answer === 'yes_no' ? 'yes, SYNTHETIC answer to ' + item.id : 'SYNTHETIC answer to ' + item.id);
  return Object.fromEntries(applicableItems(await loadRubric(), {target, feature, keyed, sources, outlineOnly}).map(item => [item.id, answer(item)]));
}

// Record a verdict for every judgment of an unreleased standard, as a separate reviewer: a dimension is read from its
// source, the contact layout and polarization are judged on the current renders. A mount's contact layout, and the
// polarization of a mount or an unkeyed standard, are not applicable. record: standard_review, as a function or a tool.
export async function reviewStandard(libraryRoot, ref, {reviewer = AGENT_REVIEWER, overrides = {}, record = input => recordStandardVerdict({libraryRoot}, input)} = {}) {
  const [id, version] = ref.split('@');
  const loaded = await loadStandard(libraryPaths(libraryRoot).standardDir(id, version));
  const keyed = standardKeyed(loaded), mount = loaded.standard.matingRole === 'mount';
  const verdicts = [];
  for (const judgment of standardJudgments(loaded.standard)) {
    const feature = judgment.startsWith('dimension:') ? 'dimension' : judgment;
    const notApplicable = (judgment === 'contactLayout' && mount) || (judgment === 'polarization' && (mount || !keyed));
    verdicts.push(await record({
      standard: ref, judgment, status: notApplicable ? 'not_applicable' : 'pass', reason: 'SYNTHETIC test verdict for ' + judgment,
      reviewer: reviewer.id, session: reviewer.session, rubric: await rubricAnswers('standard', feature, keyed, [], loaded.standard.outlineOnly !== undefined), ...overrides[judgment]
    }));
  }
  return verdicts;
}

// Render, review (a separate agent's verdicts) and release synthetic standards; throws when a release is refused.
export async function releaseStandards({libraryRoot}, refs = Object.keys(FIXTURE_STANDARDS)) {
  const releases = {};
  for (const ref of refs) {
    await renderStandard({libraryRoot}, ref);
    await reviewStandard(libraryRoot, ref);
    const result = await releaseStandard({libraryRoot}, ref);
    if (!result.released) throw Error(ref + ' was not released: ' + result.issues.join('; '));
    releases[ref] = result.release;
  }
  return releases;
}

// SYNTHETIC job models: the board's own housing for each part, each implementing a standard. A model draws its
// housing as mating-face, the block whose top is the mating face, and takes the contacts from the standard's core.
const MODEL_HEAD = `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model: a block housing whose top is the mating face, with the standard's contacts.
const block = (face, colour, name) => mesh(name, box([face.max[0] - face.min[0], face.max[1], face.max[2] - face.min[2]], [(face.min[0] + face.max[0]) / 2, face.max[1] / 2, (face.min[2] + face.max[2]) / 2]), colour);
`;
const seen = (name, modelledAs, seenIn = ['front']) => ({name, seenIn, modelledAs});
const colour = (hex, what) => ({hex, sourceId: 'front', locator: 'SYNTHETIC front photo, ' + what});

export const FIXTURE_MODELS = {
  'pin-header-2x5': {
    component: {implements: 'pin-header@1', title: 'SYNTHETIC 2 x 5 header of the test board', params: {rows: 2, cols: 5}, colors: {housing: colour('#1a1a1e', 'JHDR1 housing')}, housingProfile: {features: [seen('housing block', 'mating-face')]}},
    model: MODEL_HEAD + `
export function build({params, dims, core, colors}) {
  return group('pin-header', [block(core.matingFace(dims, params), hexMaterial('pin-header-housing', colors.housing), 'mating-face'), core.buildCore(dims, params)]);
}
`
  },
  'fan-4pin': {
    component: {implements: 'fan-4pin@1', title: 'SYNTHETIC fan header of the test board', colors: {housing: colour('#ebebe1', 'FAN1 housing')}, housingProfile: {features: [seen('housing block', 'mating-face'), seen('polarizing ramp', 'polarizing-ramp')]}},
    model: MODEL_HEAD + `
export function build({params, dims, core, colors}) {
  const face = core.matingFace(dims, params), shell = core.envelope(dims, params), housing = hexMaterial('fan-housing', colors.housing);
  const ramp = block({min: [face.min[0], 0, face.max[2]], max: [face.max[0], face.max[1], shell.max[2]]}, housing, 'polarizing-ramp');
  return group('fan-header', [block(face, housing, 'mating-face'), ramp, core.buildCore(dims, params)]);
}
`
  },
  'mount-pad': {
    component: {implements: 'mount-pad@1', title: 'SYNTHETIC mounting pad of the test board', colors: {pad: colour('#c8c8be', 'MH1 pad')}, housingProfile: {features: [seen('plated pad', 'mating-face')]}},
    model: `import {cylinder, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model: a plated pad whose top is the mating face.
export function build({dims, colors}) {
  const {padDiameter, padThickness} = dims;
  return group('mount-pad', [mesh('mating-face', cylinder({radius: padDiameter / 2, height: padThickness, center: [0, padThickness / 2, 0]}), hexMaterial('pad', colors.pad))]);
}
`
  }
};

// The keyed header's model: a block housing, the key rib on top over pin 1, and the contacts.
export const LANDMARK_MODELS = {
  'gap-header': {
    component: {implements: 'gap-header@1', title: 'SYNTHETIC keyed header of the test board', colors: {housing: colour('#1e1e22', 'TPM housing')}, housingProfile: {features: [seen('housing block', 'mating-face'), seen('key rib', 'key')]}},
    model: MODEL_HEAD + `
export function build({params, dims, core, colors}) {
  const face = core.matingFace(dims, params), housing = hexMaterial('gap-header-housing', colors.housing);
  const [key] = core.landmarks(dims, params), {pitch, keyHeight, housingHeight} = dims;
  const rib = mesh('key', box([pitch / 2, keyHeight, pitch / 2], key.localMm), housing);
  return group('gap-header', [block(face, housing, 'mating-face'), rib, core.buildCore(dims, params)]);
}
`
  }
};

export const SEGMENTED_MODELS = {
  'edge-slot': {
    component: {implements: 'edge-slot@1', title: 'SYNTHETIC edge-card slot of the test board', params: {left: 3, right: 4}, colors: {housing: colour('#202024', 'slot housing')}, housingProfile: {features: [seen('slot walls', 'mating-face')]}},
    model: `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model: two walls whose tops are the mating face, either side of the slot.
export function build({params, dims, core, colors}) {
  const face = core.matingFace(dims, params), housing = hexMaterial('slot-housing', colors.housing), {sideOffset, slotHeight, slotWidth} = dims;
  const wall = side => mesh('wall-' + (side > 0 ? 'right' : 'left'), box([face.max[0] - face.min[0], slotHeight, slotWidth / 2 - sideOffset], [0, slotHeight / 2, side * (sideOffset + slotWidth / 2) / 2]), housing);
  return group('edge-slot', [group('mating-face', [wall(-1), wall(1)]), core.buildCore(dims, params)]);
}
`
  }
};

// Write one job model into the job's spec/components/<name>/ (paths.mjs).
export async function writeJobModel(job, name, {component, model}) {
  const paths = jobPaths(job);
  await mkdir(paths.componentDir(name), {recursive: true});
  await writeFile(paths.componentFile(name, 'component'), JSON.stringify(component, null, 2) + '\n');
  await writeFile(paths.componentFile(name, 'model'), model);
  return paths.componentDir(name);
}

export async function writeJobModels(job, models = FIXTURE_MODELS) {
  for (const [name, definition] of Object.entries(models)) await writeJobModel(job, name, structuredClone(definition));
}

// A temporary root for standard, model or generator code, in the OS temp folder, removed when the process exits.
// Nothing is written into the repository: the resolve hook (resolve-hooks.mjs), which the code loaders register,
// resolves the code's '#shapes/...' and 'three' imports to the repository's shapes/ and its one three.js instance.
const createdRoots = new Set();
export async function tempRoot(prefix) {
  const root = await mkdtemp(path.join(tmpdir(), prefix));
  if (!createdRoots.size) process.once('exit', () => { for (const dir of createdRoots) rmSync(dir, {recursive: true, force: true}); });
  createdRoots.add(root);
  return root;
}

// The scratch folders that no test or tool may create under the repository root. Returns those that exist.
export const SCRATCH_DIRS = ['tmp', 'demo'];
export async function scratchDirsInRepository() {
  const found = [];
  for (const name of SCRATCH_DIRS) if (await access(path.join(repoRoot, name)).then(() => true, () => false)) found.push(name + '/');
  return found;
}

// A temporary library and jobs root holding the synthetic standards, unreleased, and the synthetic library source.
// It is a tempRoot in the OS temp folder; the resolve hook resolves the standards' and job models' '#shapes/...'
// imports to the repository's shapes/.
export async function createLibrary({standards = {...FIXTURE_STANDARDS, ...LANDMARK_STANDARDS, ...SEGMENTED_STANDARDS}} = {}) {
  const root = await tempRoot('pc-library-test-');
  const libraryRoot = path.join(root, 'library'), jobsRoot = path.join(root, 'jobs'), library = libraryPaths(libraryRoot);
  await mkdir(library.sources, {recursive: true});
  await mkdir(jobsRoot, {recursive: true});
  const {sha256} = await writeLibrarySourceBytes(libraryRoot, SYNTHETIC_SOURCE.id, Buffer.from('SYNTHETIC header drawing for software tests; not real hardware'));
  await writeFile(library.sourceIndex, JSON.stringify({sources: [{...SYNTHETIC_SOURCE, sha256}]}, null, 2) + '\n');
  for (const [ref, definition] of Object.entries(standards)) await writeStandard(libraryRoot, ref, structuredClone(definition));
  return {root, libraryRoot, jobsRoot};
}

// SYNTHETIC job source receipts, in the shape part_build passes to generators, each naming resources/<id>.<ext>. The
// hashes are placeholders; end-to-end tests attach real files instead.
export const SYNTHETIC_RECEIPTS = [
  {id: 'manual', kind: 'manufacturer_manual', file: resourceFile('manual', '.pdf'), locator: 'SYNTHETIC manual p.1', url: null, view: null, sha256: '1'.repeat(64)},
  {id: 'front', kind: 'manufacturer_photo', file: resourceFile('front', '.png'), locator: 'SYNTHETIC front photo', url: null, view: 'front', sha256: '2'.repeat(64)},
  {id: 'rear', kind: 'manufacturer_photo', file: resourceFile('rear', '.png'), locator: 'SYNTHETIC rear I/O photo', url: null, view: 'rear_io', sha256: '3'.repeat(64)},
  {id: 'side', kind: 'manufacturer_photo', file: resourceFile('side', '.png'), locator: 'SYNTHETIC side photo', url: null, view: 'side', sha256: '4'.repeat(64)}
];

// A SYNTHETIC motherboard: a 2 x 5 header, a 4-pin fan header placed from a photo (T0 position) and two contactless
// mounts, one on the bottom side, each pinning a job model. Every number is invented for software tests.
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
        id: 'JHDR1', component: 'pin-header-2x5',
        placement: {positionMm: [20, 0, 15], rotationDeg: 90, side: 'top'}, evidence: evidence('T2'),
        pinout: Array.from({length: 10}, (_, i) => ({pos: i + 1, function: i % 2 ? 'synthetic_signal_' + (i + 1) : 'ground', direction: i % 2 ? 'bidirectional' : 'reference'}))
      },
      {id: 'FAN1', component: 'fan-4pin', placement: {positionMm: [60, 0, 20], rotationDeg: 0, side: 'top'}, evidence: evidence('T0')},
      {id: 'MH1', component: 'mount-pad', placement: {positionMm: [5, 0, 5], rotationDeg: 0, side: 'top'}, evidence: evidence('T2')},
      {id: 'MH2', component: 'mount-pad', placement: {positionMm: [115, -1.6, 95], rotationDeg: 0, side: 'bottom'}, evidence: evidence('T2')}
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

// Job models resolved the way part_build resolves them, for generator unit tests: written into a temporary job
// under jobsRoot whose receipts are SYNTHETIC_RECEIPTS, each with its conformance issues. The standards they implement
// may be unreleased; release them first with releaseStandards for a model whose standard must be usable.
export async function fixtureComponents({libraryRoot, jobsRoot}, models = FIXTURE_MODELS) {
  await mkdir(jobsRoot, {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'models-'));
  await writeJobModels(job, models);
  const state = {sources: SYNTHETIC_RECEIPTS};
  const components = new Map();
  for (const name of Object.keys(models)) {
    const resolved = await resolveModel(job, name, {libraryRoot}, state);
    resolved.conformance = await conformance(resolved);
    components.set(name, resolved);
  }
  return components;
}

// Bytes for each SYNTHETIC receipt: a text stand-in for the manual and labelled synthetic PNGs for the photos.
const receiptBytes = receipt => (receipt.kind === 'manufacturer_photo' ? syntheticPng(32, 32, receipt.id) : Buffer.from('SYNTHETIC ' + receipt.id + ' for software tests; not real hardware'));

// Stage each SYNTHETIC receipt's bytes in work/, where an agent may write, and attach it: source_attach copies it
// into resources/<id>.<ext>, the receipt's file, which only the source tools write. license: each receipt's, when given.
async function attachSyntheticReceipts(job, attach, license) {
  for (const receipt of SYNTHETIC_RECEIPTS) {
    const staged = workFile('staged-' + path.posix.basename(receipt.file));
    await mkdir(path.dirname(jobPaths(job).file(staged)), {recursive: true});
    await writeFile(jobPaths(job).file(staged), receiptBytes(receipt));
    await attach({id: receipt.id, kind: receipt.kind, file: staged, locator: receipt.locator, ...(receipt.view ? {view: receipt.view} : {}), ...(license ? {license} : {})});
  }
}

// A SYNTHETIC tiered build job under jobsRoot/motherboard/: initialised with the motherboard generator, its
// receipts attached as part_init and source_attach do, its job models and part.json written. Nothing is built yet.
// license: the license every receipt is attached with; none, restricted, by default.
export async function createBuildJob(roots, {part = syntheticPart(), models = FIXTURE_MODELS, measure = true, license} = {}) {
  const {jobsRoot} = roots;
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const job = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-board-'));
  await initJob(job, {kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard'}, resolveRoots(roots));
  const paths = jobPaths(job);
  await attachSyntheticReceipts(job, input => attachJobSource(job, input), license);
  await mkdir(paths.spec, {recursive: true});
  await writeJobModels(job, models);
  await writeFile(paths.part, JSON.stringify(part, null, 2) + '\n');
  if (measure) await measureFixturePlacements(job, {roots, license});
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
// license: the photo receipt's, when given.
export async function registerFixturePhoto(job, {roots, id = 'top-board', license} = {}) {
  const call = (tool, args) => executeTool(tool, {job, ...args}, {roots});
  await mkdir(jobPaths(job).work, {recursive: true});
  await writeFile(jobPaths(job).workFile('synthetic-top.png'), syntheticTopPhoto());
  await call('source_attach', {id: 'top', kind: 'manufacturer_photo', file: workFile('synthetic-top.png'), locator: 'SYNTHETIC top photo, 0.5 mm per px', view: 'front', ...(license ? {license} : {})});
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
export async function measureFixturePlacements(job, {roots, license} = {}) {
  const registration = await registerFixturePhoto(job, {roots, license});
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
// synthetic whole-part comparisons, stamped type/position/orientation verdicts and a stamped
// housing verdict for every job model, listing the features its component.json declares.
// overrides: {'<interfaceId>/<feature>' or '<model name>/housing': Verdict | Verdict[]} replaces single verdicts.
export async function reviewTieredJob(job, {reviewer = AGENT_REVIEWER, overrides = {}} = {}) {
  const paths = jobPaths(job);
  const read = async file => JSON.parse(await readFile(file, 'utf8'));
  const sha = async file => hash(await readFile(file));
  const asset = await read(paths.asset), manifest = await read(paths.manifest);
  const modelSha256 = await sha(paths.glb);
  await mkdir(paths.spec, {recursive: true});
  await mkdir(paths.evidence, {recursive: true});
  await mkdir(paths.work, {recursive: true});
  await writeFile(paths.knowledge, JSON.stringify({assetId: asset.assetId, facts: [{id: 'jhdr1-pins', subject: 'JHDR1', predicate: 'pin_count', value: 10, status: 'verified', sourceIds: ['manual'], conditions: ['SYNTHETIC test only']}]}, null, 2) + '\n');
  const {captures} = await partRender(job);
  const renderSha256 = Object.fromEntries(captures.map(c => [c.renderFile, c.renderSha256]));
  const verdict = what => ({status: 'pass', reason: 'SYNTHETIC ' + what + ' matches the cited photo', reviewer});
  const sockets = asset.interfaces.map(i => ({
    interfaceId: i.id,
    features: Object.fromEntries(['type', 'position', 'orientation'].map(f => [f, overrides[i.id + '/' + f] ?? verdict(i.id + ' ' + f)])),
    renderFiles: captures.filter(c => c.interfaceId === i.id).map(c => c.renderFile),
    referenceSourceIds: ['front']
  }));
  const models = [];
  for (const entry of manifest.components) {
    const component = await read(paths.componentFile(entry.name, 'component'));
    const features = (component.housingProfile?.features ?? []).map(({name, seenIn, modelledAs}) => ({name, seenIn, modelledAs}));
    models.push({
      component: entry.name, componentSha256: entry.componentSha256, modelSha256: entry.modelSha256,
      features: {housing: overrides[entry.name + '/housing'] ?? {...verdict(entry.name + ' housing'), features}},
      renderFiles: captures.filter(c => asset.interfaces.some(i => i.id === c.interfaceId && i.component === entry.name)).map(c => c.renderFile),
      referenceSourceIds: ['front']
    });
  }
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
  const review = {modelSha256, assetSha256: await sha(paths.asset), inventorySha256: await sha(paths.inventory), knowledgeSha256: await sha(paths.knowledge), renderSha256, sockets, models, appearance};
  await writeFile(paths.review, JSON.stringify(review, null, 2) + '\n');
  return review;
}

// A built and reviewed SYNTHETIC tiered job under jobsRoot/motherboard/ that passes every gate, once the fixture
// standards are released in roots: createBuildJob, part_build stamped by the fixture author, and reviewTieredJob.
// A suite makes it once and gives each test its own copy with copyJob.
export async function reviewedBuildJob(roots, options = {}) {
  const job = await createBuildJob(roots, options);
  const built = await executeTool('part_build', {job, reason: 'SYNTHETIC first build', ...FIXTURE_AUTHOR}, {roots});
  if (built.standardIssues.length || built.conformanceIssues.length) throw Error('The fixture job does not build cleanly: ' + built.next);
  await reviewTieredJob(job, options);
  return job;
}

// A copy of a job directory under jobsRoot/motherboard/, for one test to change. Every job path is relative, so the
// copy audits and releases as the original does.
export async function copyJob({jobsRoot}, job) {
  await mkdir(path.join(jobsRoot, 'motherboard'), {recursive: true});
  const copy = await mkdtemp(path.join(jobsRoot, 'motherboard', 'synthetic-copy-'));
  await cp(job, copy, {recursive: true});
  return copy;
}

// The whole SYNTHETIC library loop through agent tools, the way an agent runs it. Every fixture standard is
// rendered, reviewed by a separate agent and released. Then a tiered job at `job` is initialised, its receipts are
// attached, its job models and part.json are written, and the job is built, reviewed and released.
// steps records part_next after each job step. check-build's end-to-end test uses this.
export async function runSyntheticLoop(roots, job) {
  const call = (name, input) => executeTool(name, input, {roots});
  const steps = [];
  const next = async step => {
    const result = await call('part_next', {job});
    steps.push({step, status: result.status, next: result.next});
  };
  const standards = [];
  for (const ref of Object.keys(FIXTURE_STANDARDS)) {
    const rendered = await call('standard_render', {standard: ref});
    await reviewStandard(roots.libraryRoot, ref, {record: input => call('standard_review', input)});
    standards.push({ref, renders: rendered.renders.length, release: await call('standard_release', {standard: ref})});
  }
  await call('part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard'});
  const paths = jobPaths(job);
  await attachSyntheticReceipts(job, input => call('source_attach', {job, ...input}));
  await next('attached');
  await mkdir(paths.spec, {recursive: true});
  await writeJobModels(job);
  await writeFile(paths.part, JSON.stringify(syntheticPart(), null, 2) + '\n');
  await measureFixturePlacements(job, {roots});
  await next(LAYOUT.part);
  const build = await call('part_build', {job, reason: 'SYNTHETIC first build', ...FIXTURE_AUTHOR});
  await next('built');
  await reviewTieredJob(job);
  await next('reviewed');
  const release = await call('part_release', {job});
  return {standards, build, release, steps};
}

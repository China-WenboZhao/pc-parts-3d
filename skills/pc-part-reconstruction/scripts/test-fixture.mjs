// SYNTHETIC library connectors, job models and a synthetic ATX board for the tests. Every number is invented for
// software tests; none describes real hardware. Everything goes into temporary roots in the OS temp folder, removed
// when the process exits; nothing is written into the repository.
import {mkdtemp, mkdir, writeFile, readFile, cp} from 'node:fs/promises';
import {rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {executeTool} from './agent-tools.mjs';
import {encodePng} from './render.mjs';
import {LAYOUT, componentFile, jobConnectorDir} from './paths.mjs';
import {holeCentres} from '../generators/motherboard/kind-rules.mjs';

// ---- Temporary roots ----

const created = new Set();
process.on('exit', () => {
  for (const dir of created) rmSync(dir, {recursive: true, force: true});
});
export async function tempRoot(prefix = 'pc-part-test-') {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  created.add(dir);
  return dir;
}
export const saveJson = async (file, value) => {
  await mkdir(path.dirname(file), {recursive: true});
  await writeFile(file, JSON.stringify(value, null, 2) + '\n');
};
export const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
export async function editJson(file, change) {
  const value = await readJson(file);
  await saveJson(file, change(value) ?? value);
}

// A SYNTHETIC RGB image: a background colour, then each rectangle [x0, y0, x1, y1] (x1, y1 exclusive) in order.
export function drawnPng(width, height, rects = [], background = [235, 235, 230]) {
  const rgb = Buffer.alloc(width * height * 3);
  for (let p = 0; p < width * height; p++) rgb.set(background, p * 3);
  for (const {box: [x0, y0, x1, y1], color} of rects) for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) rgb.set(color, (y * width + x) * 3);
  return encodePng(width, height, rgb);
}

// ---- The synthetic connectors ----

export const DRAWING = 'lib:synthetic-drawing', ATX_SOURCE = 'lib:atx-specification-2-2';
const dim = (valueMm, what, toleranceMm = 0.01, source = DRAWING) => ({valueMm, toleranceMm, source, locator: 'SYNTHETIC sheet 1, ' + what});
const standardJson = (id, fields) => ({id, version: '1', title: 'SYNTHETIC ' + id + ' (test fixture, not real hardware)', sources: [DRAWING], insertionAxis: [0, 1, 0], toleranceMm: 0.05, ...fields});

// A pin grid centred on the frame origin: columns along +x, rows along +z, numbered column by column, the contacts
// half a pin length above the board. gap: a position left out.
const GRID_CORE = `import {box, role, mesh, group} from '#shapes/geometry.mjs';
// SYNTHETIC test connector: an invented pin grid, not a real connector, centred on the frame origin.
const pinMaterial = role('contact');
const first = (count, pitch) => -(count - 1) * pitch / 2;
function grid({pitch, pinLength}, rows, cols, gap) {
  const pin1Mm = [first(cols, pitch), pinLength / 2, first(rows, pitch)];
  const positions = [];
  for (let p = 1; p <= rows * cols; p++) if (p !== gap) positions.push({position: p, mm: [pin1Mm[0] + Math.floor((p - 1) / rows) * pitch, pin1Mm[1], pin1Mm[2] + ((p - 1) % rows) * pitch]});
  return {positions, populated: positions.length, rows, cols, missing: gap ? [gap] : [], numbering: 'column_major', pitchMm: {row: pitch, col: pitch}, pin1Mm};
}
function pins({pinLength, pinWidth}, layout) {
  return group('contacts', layout.positions.map(p => mesh('pin' + p.position, box([pinWidth, pinLength, pinWidth], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position})));
}
`;

export const STANDARDS = {
  // With housing(): the maker drawing's housing, which part_build draws when the job model has no model.mjs.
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
export const housing = ({pitch, housingHeight}, {rows, cols}) => mesh('mating-face', box([cols * pitch, housingHeight, rows * pitch], [0, housingHeight / 2, 0]), role('housing'));
`
  },
  // Keyed by a ramp; its job model has a model.mjs.
  'fan-4pin@1': {
    standard: standardJson('fan-4pin', {
      family: 'synthetic-fan-4pin', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: true, keying: 'synthetic-ramp',
      orientation: {text: 'SYNTHETIC: the ramp wall runs along the +z side, behind pins 1 to 4; pin 1 is the -x end', keySide: '+z'},
      pinout: [{pos: 1, function: 'ground', direction: 'reference'}, {pos: 2, function: 'fan_power', direction: 'output'}, {pos: 3, function: 'tach', direction: 'input'}, {pos: 4, function: 'pwm', direction: 'output'}],
      dimensions: {pitch: dim(2.54, 'pitch'), pinLength: dim(6, 'pin length', 0.1), pinWidth: dim(0.64, 'pin width'), housingHeight: dim(2.5, 'housing height', 0.1), housingDepth: dim(3.81, 'housing depth with the ramp', 0.1), rampDepth: dim(1.27, 'ramp depth', 0.1)}
    }),
    core: GRID_CORE + `
export function contacts(dims) {
  const layout = grid(dims, 1, 2 * 2, 0), shift = dims.rampDepth / 2;
  return {...layout, pin1Mm: [layout.pin1Mm[0], layout.pin1Mm[1], -shift], positions: layout.positions.map(p => ({position: p.position, mm: [p.mm[0], p.mm[1], -shift]}))};
}
export const envelope = ({pitch, pinLength, housingDepth}) => ({min: [-2 * pitch, 0, -housingDepth / 2], max: [2 * pitch, pinLength, housingDepth / 2]});
export const matingFace = ({pitch, housingHeight, housingDepth, rampDepth}) => ({min: [-2 * pitch, housingHeight, -housingDepth / 2], max: [2 * pitch, housingHeight, housingDepth / 2 - rampDepth]});
export const buildCore = dims => pins(dims, contacts(dims));
`
  },
  // Contactless, drawn by default as its envelope block.
  'mount-pad@1': {
    standard: standardJson('mount-pad', {
      family: 'synthetic-mount-pad', matingRole: 'mount', gender: 'unknown', pinoutRequired: false, keying: null,
      dimensions: {padDiameter: dim(6, 'pad diameter', 0.05), padThickness: dim(0.1, 'pad thickness', 0.02)}
    }),
    core: `// SYNTHETIC test connector: an invented plated pad, not a real mounting hole, centred on the frame origin.
export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({padDiameter, padThickness}) => ({min: [-padDiameter / 2, 0, -padDiameter / 2], max: [padDiameter / 2, padThickness, padDiameter / 2]});
export const matingFace = ({padDiameter, padThickness}) => ({min: [-padDiameter / 2, padThickness, -padDiameter / 2], max: [padDiameter / 2, padThickness, padDiameter / 2]});
`
  },
  // A 2 x 5 grid with position 10 left out.
  'gap-header@1': {
    standard: standardJson('gap-header', {
      family: 'synthetic-gap-header', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false, keying: null,
      dimensions: {pitch: dim(2.54, 'pitch'), pinLength: dim(6, 'pin length', 0.1), pinWidth: dim(0.64, 'pin width'), housingHeight: dim(2.5, 'housing height', 0.1)}
    }),
    core: GRID_CORE + `
const ROWS = 2, COLS = 2 * 2 + 1;
export const contacts = dims => grid(dims, ROWS, COLS, ROWS * COLS);
export const envelope = ({pitch, pinLength}) => ({min: [-COLS * pitch / 2, 0, -pitch], max: [COLS * pitch / 2, pinLength, pitch]});
export const matingFace = ({pitch, housingHeight}) => ({min: [-COLS * pitch / 2, housingHeight, -pitch], max: [COLS * pitch / 2, housingHeight, pitch]});
export const buildCore = dims => pins(dims, contacts(dims));
`
  },
  // Outline-only: a sourced contact count and the failed drawing search; no envelope, so the job's look sizes it.
  'outline-socket@1': {
    standard: standardJson('outline-socket', {
      family: 'synthetic-outline-socket', matingRole: 'board_header', gender: 'male_pin', pinoutRequired: false, keying: null,
      outlineOnly: {contactCount: 24, source: DRAWING, locator: 'SYNTHETIC sheet 1, "24 contacts"', drawingSearch: [{maker: 'SYNTHETIC maker', partNumber: 'SYN-24', url: 'https://example.invalid/syn-24.pdf', failed: 'SYNTHETIC: the page has no drawing'}]}
    }),
    core: '// SYNTHETIC outline-only test connector: no public drawing, so no contacts, envelope or mating face.\n'
  },
  // A rear I/O receptacle inserted along +z: four contacts in a row, the origin at mid-height.
  'side-port@1': {
    standard: standardJson('side-port', {
      family: 'synthetic-side-port', matingRole: 'receptacle', gender: 'spring_contact', pinoutRequired: false, keying: null, insertionAxis: [0, 0, 1],
      dimensions: {pitch: dim(2, 'pitch'), width: dim(12, 'width', 0.1), height: dim(6, 'height', 0.1), depth: dim(10, 'depth', 0.1), pinLength: dim(4, 'contact length', 0.1), pinWidth: dim(0.5, 'contact width')}
    }),
    core: `import {box, role, mesh, group} from '#shapes/geometry.mjs';
// SYNTHETIC test connector: an invented rear port, not a real connector; the frame origin at the body centre.
const pinMaterial = role('contact');
const COLS = 2 * 2;
export function contacts({pitch, depth, pinLength}) {
  const pin1Mm = [-(COLS - 1) * pitch / 2, 0, depth / 2 - pinLength / 2];
  const positions = Array.from({length: COLS}, (_, k) => ({position: k + 1, mm: [pin1Mm[0] + k * pitch, 0, pin1Mm[2]]}));
  return {positions, populated: COLS, rows: 1, cols: COLS, missing: [], numbering: 'row_major', pitchMm: {row: pitch, col: pitch}, pin1Mm};
}
export const envelope = ({width, height, depth}) => ({min: [-width / 2, -height / 2, -depth / 2], max: [width / 2, height / 2, depth / 2]});
export const matingFace = ({width, height, depth}) => ({min: [-width / 2, -height / 2, depth / 2], max: [width / 2, height / 2, depth / 2]});
export const buildCore = dims => group('contacts', contacts(dims).positions.map(p => mesh('pin' + p.position, box([dims.pinWidth, dims.pinWidth, dims.pinLength], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position})));
`
  }
};

// A connector's two files, in the library (library/standards/<id>/<version>/) or a job (spec/connectors/...).
export async function writeConnector(dir, {standard, core}) {
  await saveJson(path.join(dir, 'standard.json'), standard);
  await writeFile(path.join(dir, 'core.mjs'), core);
  return dir;
}
export const writeStandard = (libraryRoot, ref, definition) => writeConnector(path.join(libraryRoot, 'standards', ...ref.split('@')), definition);

// A temporary root with library/ (the synthetic drawing and ATX source, imported by source_add, and the connectors)
// and jobs/. roots is what executeTool's context takes; the generators and shapes/ are the repository's.
export async function createLibrary(standards = STANDARDS) {
  const root = await tempRoot(), libraryRoot = path.join(root, 'library'), jobsRoot = path.join(root, 'jobs'), roots = {libraryRoot, jobsRoot};
  await mkdir(jobsRoot, {recursive: true});
  for (const [id, kind, text] of [['synthetic-drawing', 'manufacturer_drawing', 'SYNTHETIC drawing sheet 1'], ['atx-specification-2-2', 'standard', 'SYNTHETIC stand-in for the ATX specification'], ['mini-itx-addendum-2-0', 'standard', 'SYNTHETIC stand-in for the Mini-ITX addendum']]) {
    const file = path.join(root, id + '.txt');
    await writeFile(file, text + ', for software tests; not real hardware\n');
    await executeTool('source_add', {library: true, id, file, kind, license: 'redistributable', title: 'SYNTHETIC ' + id, locator: 'SYNTHETIC sheet 1'}, {roots});
  }
  for (const [ref, definition] of Object.entries(standards)) await writeStandard(libraryRoot, ref, structuredClone(definition));
  return {root, libraryRoot, jobsRoot, roots};
}

// ---- The synthetic job ----

export const AUTHOR = 'synthetic-author', REVIEWER = 'synthetic-reviewer';
// The synthetic top photo: board (x, z) mm at [20 + 2x, 20 + 2z] px, 0.5 mm per px. The rear photo: rear-plane
// (z, -y) mm at [20 + 2z, 60 + 2(-y)] px.
export const BOARD = {width: 243.84, depth: 304.8};
export const px = ([x, z]) => [20 + 2 * x, 20 + 2 * z];
export const rearPx = ([z, ny]) => [20 + 2 * z, 60 + 2 * ny];
export const PHOTO = {width: 528, height: 650}, REAR_PHOTO = {width: 528, height: 100};
export const HOLES = holeCentres();
// Where the author places each instance on a photo, and its housing half-sizes along x and z, for the photo.
export const PLACED = {JHDR1: {at: [60, 100], half: [6.35, 2.54]}, TPM1: {at: [120, 150], half: [6.35, 2.54]}, SOC1: {at: [180, 60], half: [10, 7.5]}};
export const REAR1 = {at: [50, -3], half: [6, 3]};

const colour = (hex, what, sourceId = 'front') => ({hex, sourceId, locator: 'SYNTHETIC ' + sourceId + ' photo, ' + what});
const MODEL_HEAD = `import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
// SYNTHETIC job model: a block housing whose top is the mating face, with the connector's contacts.
const block = (face, colour, name) => mesh(name, box([face.max[0] - face.min[0], face.max[1], face.max[2] - face.min[2]], [(face.min[0] + face.max[0]) / 2, face.max[1] / 2, (face.min[2] + face.max[2]) / 2]), colour);
`;
export const MODELS = {
  'pin-header-2x5': {component: {implements: 'pin-header@1', title: 'SYNTHETIC 2 x 5 header', params: {rows: 2, cols: 5}, colors: {housing: colour('#1a1a1e', 'JHDR1 housing')}}},
  'fan-4pin': {
    component: {implements: 'fan-4pin@1', title: 'SYNTHETIC fan header', colors: {housing: colour('#ebebe1', 'FAN1 housing')}},
    model: MODEL_HEAD + `
export function build({params, dims, core, colors}) {
  const face = core.matingFace(dims, params), shell = core.envelope(dims, params), housing = hexMaterial('fan-housing', colors.housing);
  const ramp = block({min: [face.min[0], 0, face.max[2]], max: [face.max[0], face.max[1], shell.max[2]]}, housing, 'polarizing-ramp');
  return group('fan-header', [block(face, housing, 'mating-face'), ramp, core.buildCore(dims, params)]);
}
`
  },
  'mount-pad': {component: {implements: 'mount-pad@1', title: 'SYNTHETIC mounting pad', colors: {pad: colour('#c8c8be', 'MH pad')}}},
  'gap-header': {component: {implements: 'gap-header@1', title: 'SYNTHETIC header with a gap', colors: {housing: colour('#1e1e22', 'TPM1 housing')}}},
  'outline-socket': {
    component: {
      implements: 'outline-socket@1', title: 'SYNTHETIC outline-only socket', colors: {housing: colour('#303034', 'SOC1 housing')},
      look: {width: {valueMm: 20, sourceId: 'front', locator: 'SYNTHETIC front photo, SOC1 read off the crop'}, depth: {valueMm: 15, sourceId: 'manual', locator: 'SYNTHETIC manual p.4, SOC1 depth'}, height: {valueMm: 5, unknown: 'no source gives the height'}}
    }
  },
  'side-port': {component: {implements: 'side-port@1', title: 'SYNTHETIC rear port', colors: {housing: colour('#b4b4b9', 'REAR1 shell', 'rear')}}}
};

export async function writeJobModel(job, name, {component, model}) {
  await saveJson(path.join(job, componentFile(name, 'component')), component);
  if (model) await writeFile(path.join(job, componentFile(name, 'model')), model);
}

const identity = what => ({identity: {sources: ['manual'], locator: 'SYNTHETIC manual p.3, ' + what}});
const manual = (fields, what) => ({...fields, locator: 'SYNTHETIC manual p.3, ' + what});
// The synthetic ATX board: two pads on ATX holes A and C (placed by the kind rule), a fan header placed from the
// manual, three instances placed on the top photo and a rear port on the rear photo, and one hidden socket no source
// places. The manual gives pin counts and pin-1 sides for three of them.
export function syntheticPart() {
  return {
    schemaVersion: '1.0',
    identity: {kind: 'motherboard', manufacturer: 'SYNTHETIC', model: 'SYNTHETIC test board', revision: null, formFactor: 'ATX'},
    extends: null,
    body: {outlineMm: {width: BOARD.width, depth: BOARD.depth, sources: ['manual'], locator: 'SYNTHETIC manual p.2, board outline'}},
    inventory: {complete: true, sources: ['manual']},
    instances: [
      {id: 'MH_A', component: 'mount-pad', at: {mm: HOLES.A, source: ATX_SOURCE, locator: 'ATX hole A'}, rotationDeg: 0, evidence: identity('MH_A')},
      {id: 'MH_C', component: 'mount-pad', at: {mm: HOLES.C, source: ATX_SOURCE, locator: 'ATX hole C'}, rotationDeg: 0, evidence: identity('MH_C')},
      {id: 'FAN1', component: 'fan-4pin', at: {mm: [100, 220], source: 'manual', locator: 'SYNTHETIC manual p.2, FAN1 position'}, rotationDeg: 0, manual: manual({pins: 4, pin1Side: '-x'}, 'FAN1 pinout, the ramp wall'), evidence: identity('FAN1')},
      {id: 'JHDR1', component: 'pin-header-2x5', at: {view: 'front', px: px(PLACED.JHDR1.at)}, rotationDeg: 0, manual: manual({pins: 10, pin1Side: '-x'}, 'JHDR1 pinout, the PIN 1 label'), evidence: identity('JHDR1')},
      {id: 'TPM1', component: 'gap-header', at: {view: 'front', px: px(PLACED.TPM1.at)}, rotationDeg: 0, evidence: identity('TPM1')},
      {id: 'SOC1', component: 'outline-socket', at: {view: 'front', px: px(PLACED.SOC1.at)}, rotationDeg: 0, manual: manual({pins: 24}, 'SOC1 contacts'), evidence: identity('SOC1')},
      {id: 'REAR1', component: 'side-port', at: {view: 'rear_io', px: rearPx(REAR1.at)}, rotationDeg: 270, evidence: identity('REAR1')}
    ],
    unplaced: [{id: 'M2_1', component: 'm2-socket', hidden: 'under the SYNTHETIC heatsink in every photo', evidence: identity('M2_1')}],
    appearance: {views: [{id: 'top-photo', source: 'front', target: 'top', method: 'the photo_register registration of front'}]}
  };
}

// The synthetic photos: the top with the board, its pads and housings where part.json puts them, and the rear with
// the port.
const rect = (to, [x, z], [hx, hz], color) => ({box: [...to([x - hx, z - hz]), ...to([x + hx, z + hz])].map(Math.round), color});
export function frontPhoto() {
  return drawnPng(PHOTO.width, PHOTO.height, [
    rect(px, [BOARD.width / 2, BOARD.depth / 2], [BOARD.width / 2, BOARD.depth / 2], [20, 90, 50]),
    ...Object.values(HOLES).map(c => rect(px, c, [3, 3], [200, 200, 190])),
    ...Object.values(PLACED).map(p => rect(px, p.at, p.half, [30, 30, 34])),
    rect(px, [100, 220], [5.08, 1.9], [235, 235, 225])
  ]);
}
export const rearPhoto = () => drawnPng(REAR_PHOTO.width, REAR_PHOTO.height, [rect(rearPx, [BOARD.depth / 2, 0.8], [BOARD.depth / 2, 0.8], [20, 90, 50]), rect(rearPx, REAR1.at, REAR1.half, [180, 180, 185])]);

export const call = (roots, name, input) => executeTool(name, input, {roots});

// part_init, the manual and the two photos, part.json, knowledge.json and the job models: the job at phase spec,
// its photos not yet registered.
export async function createJob({roots, jobsRoot}, slug = 'synthetic-board') {
  const job = path.join(jobsRoot, 'motherboard', slug);
  await call(roots, 'part_init', {job, kind: 'motherboard', manufacturer: 'SYNTHETIC', name: 'SYNTHETIC test board', generator: 'motherboard', author: AUTHOR});
  const scratch = await tempRoot();
  await writeFile(path.join(scratch, 'manual.pdf'), 'SYNTHETIC manual for software tests; not real hardware\n');
  await writeFile(path.join(scratch, 'front.png'), frontPhoto());
  await writeFile(path.join(scratch, 'rear.png'), rearPhoto());
  await call(roots, 'source_add', {job, id: 'manual', file: path.join(scratch, 'manual.pdf'), kind: 'manufacturer_manual', license: 'redistributable', locator: 'SYNTHETIC manual'});
  await call(roots, 'source_add', {job, id: 'front', file: path.join(scratch, 'front.png'), kind: 'manufacturer_photo', license: 'redistributable', locator: 'SYNTHETIC gallery image 1', view: 'front'});
  await call(roots, 'source_add', {job, id: 'rear', file: path.join(scratch, 'rear.png'), kind: 'manufacturer_photo', license: 'redistributable', locator: 'SYNTHETIC gallery image 2', view: 'rear_io'});
  await saveJson(path.join(job, LAYOUT.part), syntheticPart());
  await saveJson(path.join(job, LAYOUT.knowledge), {facts: [{id: 'fan1-pwm', claim: 'FAN1 is a 4-pin PWM fan header', sources: ['manual'], locator: 'SYNTHETIC manual p.3'}]});
  for (const [name, definition] of Object.entries(MODELS)) await writeJobModel(job, name, definition);
  return job;
}

// Registration points whose board positions the manual gives: the four board corners and a fifth point off the
// diagonals, so leave-one-out checks the fit. The rear plane likewise.
const points = (list, to, what) => list.map((boardMm, i) => ({name: what + ' ' + (i + 1), imagePx: to(boardMm), boardMm, sourceId: 'manual', locator: 'SYNTHETIC manual p.2, ' + what + ' ' + (i + 1)}));
export const REGISTRATION_POINTS = points([[0, 0], [BOARD.width, 0], [BOARD.width, BOARD.depth], [0, BOARD.depth], [100, 40]], px, 'datum');
export const REAR_POINTS = points([[0, 0], [200, 0], [200, -20], [0, -20], [60, -15]], rearPx, 'rear datum');

// The author's registrations of both photos, checked by leave-one-out.
export async function register(roots, job) {
  return [
    await call(roots, 'photo_register', {job, sourceId: 'front', target: 'top', points: REGISTRATION_POINTS}),
    await call(roots, 'photo_register', {job, sourceId: 'rear', target: 'rear', points: REAR_POINTS})
  ];
}

// The synthetic job taken to a build: created, registered and built.
export async function builtJob(world, slug = 'synthetic-board') {
  const job = await createJob(world, slug);
  await register(world.roots, job);
  return {job, build: await call(world.roots, 'part_build', {job})};
}

// The reviewer's round: part_render, then part_review with the verdict and issues.
export async function review(roots, job, {verdict = 'ship', issues = [], by = REVIEWER} = {}) {
  await call(roots, 'part_render', {job});
  return call(roots, 'part_review', {job, by, verdict, issues, passes: await passes(job)});
}
// The reviewer's decision on each comparison sheet of the job's renders.
export const passes = async (job, decision = 'continue') => (await readJson(path.join(job, LAYOUT.renderIndex))).compare.map(c => ({sheet: c.file, decision, notes: 'SYNTHETIC: the ' + c.pass + ' matches the photo'}));

// A connector the library lacks, written in the job: an invented 1 x 2 LED pad pair citing the job's manual, its job
// model and an instance LED1 placed from the manual.
export const JOB_CONNECTOR = {
  standard: {
    id: 'debug-led', version: '1', title: 'SYNTHETIC debug LED (test fixture, not real hardware)', family: 'synthetic-led', matingRole: 'mount', gender: 'unknown', pinoutRequired: false, keying: null,
    sources: ['manual'], insertionAxis: [0, 1, 0], toleranceMm: 0.05,
    dimensions: {width: {valueMm: 3, toleranceMm: 0.1, source: 'manual', locator: 'SYNTHETIC manual p.5, LED width'}, height: {valueMm: 1, toleranceMm: 0.1, source: 'manual', locator: 'SYNTHETIC manual p.5, LED height'}}
  },
  core: `// SYNTHETIC job connector: an invented LED, not a real part, centred on the frame origin.
export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({width, height}) => ({min: [-width / 2, 0, -width / 2], max: [width / 2, height, width / 2]});
export const matingFace = ({width, height}) => ({min: [-width / 2, height, -width / 2], max: [width / 2, height, width / 2]});
`
};
export async function addJobConnector(job, definition = JOB_CONNECTOR) {
  await writeConnector(path.join(job, jobConnectorDir(definition.standard.id, definition.standard.version)), structuredClone(definition));
  await writeJobModel(job, 'debug-led', {component: {implements: definition.standard.id + '@' + definition.standard.version, title: 'SYNTHETIC debug LED', colors: {body: colour('#e0e0e0', 'LED1 body')}}});
  await editJson(path.join(job, LAYOUT.part), part => {
    part.instances.push({id: 'LED1', component: 'debug-led', at: {mm: [200, 250], source: 'manual', locator: 'SYNTHETIC manual p.2, LED1 position'}, rotationDeg: 0, evidence: identity('LED1')});
  });
}

// A copy of a job under another slug, for a test that changes it.
export async function copyJob(job, slug) {
  const copy = path.join(path.dirname(job), slug);
  await cp(job, copy, {recursive: true});
  return copy;
}

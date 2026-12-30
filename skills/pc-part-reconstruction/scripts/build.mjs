// part_build: resolve part.json's job models and the connectors they implement (the job's, then the library's), place
// each instance from its at and rotationDeg, run the job's generator, read model.glb back and run every check, and
// write output/report.json with each interface's position and shape label, each check as pass, fail or
// not_assessable, the unknowns and the known issues. Missing evidence lowers a label and is listed; a failing check
// is a known issue for the reviewer, never a block. No three.js at import: the generator, the connectors and the
// job models load it when part_build runs.
import {isPartPhoto, samePhotoIds} from '../generators/shared/source-kinds.mjs';
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, jsonDigest, readJsonOr, saveBytes, save, confined, imageInfo, words} from './files.mjs';
import {readJob, sourceBytes, librarySources, DRAWING_KINDS} from './sources.mjs';
import {readRegistrations, recreateCrops, invertHomography, decodePng, regionEvidence} from './photo.mjs';
import {resolveConnector, connectorInterface, conformanceIssues, codeIssues, forbiddenImports, validateParams, withDefaults, frameQuaternion, exportGlb, isOutlineOnly, isRelief, axisIndex, rayDistance} from './connectors.mjs';
import {readGeometry, contactCentres, bounds, measureContactGrid, compareFrames, placementMatrix, interfaceFrameMatrix, scaleMatrix, fromTRS, transformPoint, transformDirection, invertRigid, validateGlb, DEFAULT_TOLERANCE_MM} from './glb.mjs';
import {LAYOUT, BUILD_OUTPUTS, MODEL_LAYOUT, componentFile, exportsProductFacts} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {projectPoint, onPlane, SIDE_TARGETS, TARGETS} from '../generators/shared/appearance.mjs';
import {lowestLabel, LABELS} from '../generators/shared/contract.mjs';
import {citedSourceIds, LOOK_SHAPES} from '../generators/shared/part.mjs';
import {contactCell} from '../generators/shared/layout.mjs';
import {accessoryCatalog} from '../generators/shared/accessories.mjs';
import {physicalSize} from './physical-size.mjs';
import {pruneAccessoryFiles} from './accessory-files.mjs';

export const MODEL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/, HEX = /^#[0-9a-fA-F]{6}$/;
const MODEL_KEYS = ['implements', 'title', 'params', 'dimensions', 'look', 'finishes', 'colors', 'relief'];
// The board thickness part_build assumes when part.json gives none, labelled estimated: a common PCB thickness.
export const DEFAULT_THICKNESS_MM = 1.6;
// pin1Side names a side of the housing centre in the board plane, which is (x, z): +y is the board normal.
export const PIN1_SIDES = ['+x', '-x', '+z', '-z'];
// The visual cue a pin1Side is read from, which its locator must name: a wall, a key or latch, a missing pin, a
// silkscreen triangle or a pin label (the word, or a PIN 1 printed in capitals as the source prints it). Without one
// the pin1Side is not compared: it may echo the chosen rotation.
const CUE_WORDS = /\b(wall|key|keyed|keying|notch|latch|missing|empty|absent|removed|blank|gap|triangle|arrow|silkscreen\w*|label\w*|marked|marking)\b/i;
export const PIN1_CUE = {test: text => CUE_WORDS.test(text) || /\bPIN ?1\b/.test(text)};
// A pin1Side across a single row (every contact within PIN1_LINE_MM of one line along that axis) is not compared: it
// says only where the row sits in its housing, a sub-millimetre offset that a tall post's parallax on a photo flips,
// so a side read from it repeats the misreading. Across two rows, or along the row, it names pin 1's row or end.
// BOX_TOLERANCE_MM: how far a built footprint's edge may lie from the box read on the photo. It allows for the
// registration's own limit and a tall part's parallax: a 10 mm high top 150 mm off a 1 m camera's axis reads 1.5 mm out.
// A look part's grey when its box has no photo colour, as an unset role's.
const NEUTRAL_LOOK_HEX = '#808080';
const PIN1_MIN_MM = 0.01, PIN1_LINE_MM = 0.1, OVERLAP_TOLERANCE_MM = 0.05, OUTLINE_TOLERANCE_MM = 0.05, BOX_TOLERANCE_MM = 1.5;
const entries = value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : []);
const round = (v, places = 4) => Math.round(v * 10 ** places) / 10 ** places;
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const spatialKinds = new Set(['case', 'cooler', 'psu']);

// <generatorsRoot>/<id>/generate.mjs exports generator {id, version}, generate(input) and optionally kindRules,
// registrationPoints and facingIssue.
export async function loadGenerator(generatorsRoot, id) {
  registerResolveHooks();
  const module = await import(pathToFileURL(path.join(generatorsRoot, id, 'generate.mjs')).href).catch(e => Promise.reject(Error('Cannot load generator ' + id + ': ' + e.message)));
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// The params a model builds with for one instance: component.json's, then the instance's own, each declared by the
// connector, and the connector's default for each left out. {params} or {issue}.
export function effectiveParams(name, model, connector, instance) {
  const declared = connector.standard.params, own = model.params ?? {};
  const modelIssues = validateParams(declared, own);
  if (modelIssues.length) return {issue: componentFile(name, 'component') + ' params are invalid for ' + connector.ref + ': ' + modelIssues.join('; ')};
  if (instance?.params === undefined) return {params: withDefaults(declared, own)};
  const params = {...own, ...instance.params}, issues = validateParams(declared, params);
  return issues.length ? {issue: instance.id + ' params ' + JSON.stringify(instance.params) + ' are invalid for ' + connector.ref + ': ' + issues.join('; ')} : {params: withDefaults(declared, params)};
}

// ---- The job models ----

// Each look dimension's label: {valueMm, sourceId, locator} is drawn from a drawing, CAD, standard or manual, else
// estimated; {valueMm, unknown: "<why>"} is estimated and listed.
function lookEvidence(look, job) {
  const issues = [], labels = {}, unknowns = [];
  for (const [name, d] of entries(look)) {
    const where = 'look ' + name;
    labels[name] = 'estimated';
    if (!NAME.test(name) || !(d?.valueMm > 0)) issues.push(where + ' needs a camelCase name and valueMm > 0');
    else if (words(d.unknown)) unknowns.push(where + ': ' + d.unknown);
    else if (d.sourceId !== undefined && words(d.locator)) {
      const source = job.sources.find(s => s.id === d.sourceId);
      if (!source) issues.push(where + ' cites unknown source ' + d.sourceId);
      else if ([...DRAWING_KINDS, 'manufacturer_manual'].includes(source.kind) && !source.derivedFrom) labels[name] = 'drawn';
    } else issues.push(where + ' cites a sourceId and locator, or says why it is unknown');
  }
  return {issues, labels, unknowns};
}

// A job model's overrides of its connector's dimension table, {<dimension>: {valueMm, sourceId, locator}}: a housing
// or envelope size the job sourced or measured (a shroud length, a SATA width), where the library's differs from the
// board. The library stays unchanged; the shape is estimated and the report lists each override. An override that
// moves a contact is refused: only housing and envelope sizes may differ. {dims, overrides, issues}.
function dimensionOverrides(model, connector, params, job) {
  const issues = [], overrides = [], dims = {...connector.dims};
  for (const [name, d] of entries(model.dimensions)) {
    const where = 'dimensions ' + name;
    if (!(name in connector.dims)) issues.push(where + ' is not a dimension of ' + connector.ref);
    else if (!(d?.valueMm > 0) || !words(d?.locator) || !job.sources.some(s => s.id === d?.sourceId)) issues.push(where + ' needs valueMm > 0, the sourceId of a job source and a locator');
    else {
      dims[name] = d.valueMm;
      overrides.push({dimension: name, valueMm: d.valueMm, libraryMm: connector.dims[name], sourceId: d.sourceId, locator: d.locator});
    }
  }
  if (!overrides.length) return {dims: connector.dims, overrides, issues};
  // Compared to the micrometre: a connector centred on its drawn bounds picks up float noise from a size that leaves
  // its contacts in place, and that noise must not refuse the size.
  const contactsOf = values => JSON.stringify(connectorInterface({...connector, dims: values}, params).expected?.positions?.map(p => [p.position, p.mm.map(v => round(v, 3))]) ?? null);
  if (contactsOf(dims) !== contactsOf(connector.dims)) return {dims: connector.dims, overrides: [], issues: [...issues, 'dimensions ' + overrides.map(o => o.dimension).join(', ') + ' would move the contacts; only housing and envelope sizes may be overridden, so the library values are used']};
  return {dims: Object.freeze(dims), overrides, issues};
}

// finishes {<role>: {hex, finish, sourceId, locator}}: each surface role's colour, sampled from the board's photo,
// and finish preset (generators/shared/finishes.mjs). A metal finish alone can cite the manufacturer's material
// specification and take the metal's own colour. The earlier
// colors {<role>: {hex, sourceId, locator}} are read as finishes with the hex only.
function modelSchemaIssues(model, job, presets) {
  const issues = Object.keys(model).filter(key => !MODEL_KEYS.includes(key)).map(key => 'component.json key ' + key + ' is not one of ' + MODEL_KEYS.join(', '));
  const checkSource = (entry, what, allowDocument = false) => {
    const source = job.sources.find(s => s.id === entry?.sourceId);
    const documented = allowDocument && ['manufacturer_specification', 'manufacturer_spec', 'manufacturer_datasheet', 'manufacturer_product_page', 'manufacturer_manual', 'manufacturer_drawing', 'manufacturer_cad'].includes(source?.kind);
    if ((!isPartPhoto(source) && !documented) || !words(entry?.locator)) {
      issues.push(what + ' needs sourceId, ' + (allowDocument ? 'a product photo or manufacturer document identifying the metal' : 'the photo it was read from') + ', and a locator');
    }
  };
  for (const [name, c] of entries(model.colors)) {
    if (!NAME.test(name) || !HEX.test(c?.hex ?? '')) issues.push('colour ' + name + ' needs a camelCase name and hex #rrggbb');
    checkSource(c, 'colour ' + name);
  }
  for (const [name, f] of entries(model.finishes)) {
    const where = 'finish ' + name;
    if (!NAME.test(name)) issues.push(where + ' needs a camelCase surface role name');
    if (f?.hex !== undefined && !HEX.test(f.hex)) issues.push(where + ' hex must be #rrggbb');
    if (f?.finish !== undefined && !presets[f.finish]) issues.push(where + ' finish must be one of ' + Object.keys(presets).join(', '));
    if (f?.hex === undefined && !presets[f?.finish]?.f0) issues.push(where + ' needs a hex sampled from the photo (only a metal finish takes its own colour)');
    checkSource(f, where, f?.hex === undefined && Boolean(presets[f?.finish]?.f0));
  }
  return issues;
}

// A relief job model's shape: {outline: {view, px: [[x, y], ...]} on a registered photo or {mm: [[x, z], ...],
// source, locator}, base?, height (each {valueMm, sourceId, locator} or {valueMm, unknown}), fins? {pitchMm,
// thicknessMm}, overhang? {outline, thickness}}. The outline is turned into board mm, the part is centred on its
// bounding box and placed there: a relief needs no at. {shape (connector frame), placement, envelope, look} or throws.
function boardOutline(outline, {registrations, job}, where) {
  if (outline?.px !== undefined) {
    if (!words(outline.view) || !Array.isArray(outline.px) || outline.px.length < 3 || !outline.px.every(point2)) throw Error(where + ' {view, px: [[x, y], ...]} needs a registered photo and at least three points');
    const r = placingOn(outline.view, registrations, job, where), inverse = invertHomography(r.homography), label = r.basis === 'checked' ? 'measured' : 'estimated';
    return {mm: outline.px.map(p => projectPoint(inverse, p)), label, on: r.sourceId, evidence: {sources: [r.sourceId], locator: where + ' traced on ' + r.sourceId + ', ' + registrationText(r)}, ...(label === 'estimated' ? {why: where + ' traced on ' + r.sourceId + ', ' + registrationText(r)} : {})};
  }
  if (outline?.mm !== undefined) {
    if (!Array.isArray(outline.mm) || outline.mm.length < 3 || !outline.mm.every(point2) || !words(outline.source) || !words(outline.locator)) throw Error(where + ' {mm: [[x, z], ...], source, locator} needs at least three points and cites them');
    const cited = job.sources.find(s => s.id === outline.source), drawn = outline.source.startsWith('lib:') || (cited && positionKinds.includes(cited.kind) && !cited.derivedFrom);
    if (!cited && !outline.source.startsWith('lib:')) throw Error(where + ' cites unknown source ' + outline.source);
    return {mm: outline.mm, label: drawn ? 'drawn' : 'estimated', evidence: {sources: [outline.source], locator: outline.locator}, ...(drawn ? {} : {why: outline.source + ' is not a drawing, so the outline is estimated'})};
  }
  throw Error(where + ' must be {view, px} on a registered photo or {mm, source, locator}');
}
function reliefShape(relief, context) {
  const outline = boardOutline(relief?.outline, context, 'relief.outline'), overhang = relief?.overhang ? boardOutline(relief.overhang.outline, context, 'relief.overhang.outline') : null;
  // A base above the board (a cover on standoffs) cites its source; without one the part sits on the board.
  const look = lookEvidence({height: relief?.height, ...(relief?.base?.valueMm > 0 ? {base: relief.base} : {}), ...(overhang ? {overhangThickness: relief.overhang?.thickness} : {})}, context.job);
  const base = relief?.base?.valueMm ?? 0;
  if (!(Number.isFinite(base) && base >= 0)) look.issues.push('relief base needs valueMm of at least 0');
  const fins = relief?.fins;
  if (fins !== undefined && !(fins?.pitchMm > 0 && fins?.thicknessMm > 0 && fins.thicknessMm < fins.pitchMm)) look.issues.push('relief fins need pitchMm and thicknessMm, the thickness below the pitch');
  if (look.issues.length) throw Error('relief: ' + look.issues.join('; '));
  const points = [...outline.mm, ...(overhang?.mm ?? [])], xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  const centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2], local = list => list.map(([x, z]) => [x - centre[0], z - centre[1]]);
  const shape = {outlineMm: local(outline.mm), baseMm: base, heightMm: relief.height.valueMm, ...(fins ? {fins: {pitchMm: fins.pitchMm, thicknessMm: fins.thicknessMm}} : {}), ...(overhang ? {overhang: {outlineMm: local(overhang.mm), thicknessMm: relief.overhang.thickness.valueMm}} : {})};
  if (shape.overhang && !(shape.overhang.thicknessMm <= shape.heightMm)) throw Error('relief: the overhang is thicker than the part is high');
  return {shape, centreMm: centre, placement: outline, look};
}

// A job model's model.mjs build function, linted as every model.mjs is: imports only from shapes/, no clock, random or
// I/O, and no number that is not a dimension, a look value or 0, 1, 2 or 0.5. Lint findings go to modelIssues.
async function modelBuild(root, name, source, modelIssues) {
  const text = source.toString('utf8'), forbidden = forbiddenImports(text, MODEL_LAYOUT.model);
  if (forbidden.length) throw Error(name + ': ' + forbidden.join('; '));
  modelIssues.push(...codeIssues(text, {file: MODEL_LAYOUT.model, table: 'component.json look'}));
  registerResolveHooks();
  const module = await import(pathToFileURL(await confined(root, componentFile(name, 'model'))).href + '?sha256=' + hash(source));
  if (typeof module.build !== 'function') throw Error(componentFile(name, 'model') + ' must export build({params, dims, look, colors, core})');
  return module.build;
}

// One job model resolved for one variant, in the shape the generator and the checks read. housing: 'model'
// (model.mjs), 'standard' (the connector's housing()), 'block' (envelope or look block), 'relief' (a relief's traced
// outline extruded), 'sculpted' (a relief's model.mjs) or null when nothing gives its size. Throws when it cannot be
// resolved: an unknown model or connector, invalid params, a forbidden import.
export async function resolveModel(root, name, roots, job, instance, connectors, registrations = {}) {
  if (typeof name !== 'string' || !MODEL_NAME.test(name)) throw Error('component must name a job model under ' + LAYOUT.components + '/: ' + name);
  const model = await confined(root, componentFile(name, 'component')).then(json).catch(e => Promise.reject(Error('job model ' + name + ' needs ' + componentFile(name, 'component') + ' (' + (e.code ?? e.message) + ')')));
  if (!connectors.has(model.implements)) connectors.set(model.implements, await resolveConnector(roots, model.implements, root, job));
  const connector = connectors.get(model.implements), s = connector.standard;
  const {params, issue} = effectiveParams(name, model, connector, instance);
  if (issue) throw Error(issue);
  const sized = dimensionOverrides(model, connector, params, job);
  let iface = connectorInterface({...connector, dims: sized.dims}, params);
  if (iface.issues.length) throw Error(connector.ref + ' ' + JSON.stringify(params) + (sized.overrides.length ? ' with the job\'s dimensions' : '') + ' breaks its own interface: ' + iface.issues.join('; '));
  const look = lookEvidence(model.look, job), {FINISHES} = await import('../generators/shared/finishes.mjs');
  // The roles' finishes: the job's finishes over the earlier colors, read as the hex only.
  const finishes = Object.freeze({...Object.fromEntries(entries(model.colors).map(([k, c]) => [k, {hex: c?.hex}])), ...Object.fromEntries(entries(model.finishes).map(([k, f]) => [k, {hex: f?.hex, finish: f?.finish}]))});
  const colors = Object.freeze(Object.fromEntries(Object.entries(finishes).filter(([, f]) => f.hex).map(([k, f]) => [k, f.hex])));
  const source = await readFile(path.join(root, componentFile(name, 'model'))).catch(() => null);
  const input = Object.freeze({params: Object.freeze(structuredClone(params)), dims: sized.dims, core: connector.core, look: Object.freeze(Object.fromEntries(entries(model.look).map(([k, d]) => [k, d?.valueMm]))), finishes, colors});
  const modelIssues = [...modelSchemaIssues(model, job, FINISHES), ...look.issues, ...sized.issues];
  let build, housing, relief = null;
  if (isRelief(s)) {
    if (model.relief === undefined) throw Error(name + ' implements the relief ' + connector.ref + ': give component.json relief {outline, height, base?, fins?, overhang?}');
    relief = reliefShape(model.relief, {registrations, job});
    const {reliefObject, reliefEnvelope} = await import('../generators/shared/relief.mjs'), envelope = reliefEnvelope(relief.shape);
    iface = {issues: [], expected: {outlineOnly: true, contactCount: 0, positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: envelope}, matingFace: null, envelope, outlineOnly: true};
    look.unknowns.push(...relief.look.unknowns);
    // A sculpted relief: its model.mjs draws the body from the photos (fans, openings, frames), look only, inside the
    // prism of its traced outline from base to top, which conformance holds it to. It gets the shape as relief.
    if (source) {
      const sculpt = await modelBuild(root, name, source, modelIssues), sculptInput = Object.freeze({...input, relief: Object.freeze(structuredClone(relief.shape))});
      [build, housing] = [() => sculpt(sculptInput), 'sculpted'];
    } else [build, housing] = [() => reliefObject(relief.shape), 'relief'];
  } else if (model.relief !== undefined) throw Error(name + ': relief is only for a job model of a relief connector (standard.json kind relief)');
  else if (source) {
    const made = await modelBuild(root, name, source, modelIssues);
    [build, housing] = [() => made(input), 'model'];
  } else {
    const {defaultHousing} = await import('../generators/shared/default-housing.mjs');
    const made = () => defaultHousing({...input, iface, axis: s.insertionAxis, toleranceMm: connector.toleranceMm});
    [build, housing] = [() => made().object3d, made()?.kind ?? null];
  }
  const fromJob = connector.origin === 'job', interfaceLabel = fromJob || isOutlineOnly(s) ? 'estimated' : 'drawn';
  const labels = [isOutlineOnly(s) && housing !== 'model' ? 'estimated' : interfaceLabel, ...Object.values(look.labels), ...Object.values(relief?.look.labels ?? {}), ...(housing === 'block' || sized.overrides.length ? ['estimated'] : [])];
  const overridden = new Map(sized.overrides.map(o => [o.dimension, o]));
  const frame = {positionMm: [0, 0, 0], quaternion: frameQuaternion(s.insertionAxis)};
  const cited = s.sources ?? [], libraries = await librarySources(roots.libraryRoot, cited.filter(id => id.startsWith('lib:')));
  return {
    name, label: instance?.params === undefined ? name : variantKey(instance), model, params, iface, connector, housing, origin: connector.origin, finishes, relief,
    // A job connector's tops take the registered top photo by default; a library connector's keep their finishes.
    photoTop: fromJob,
    shapeLabel: housing === null ? 'unknown' : lowestLabel(labels), lookUnknowns: look.unknowns, overrides: sized.overrides,
    component: {
      family: s.family, matingRole: s.matingRole, gender: s.gender, pinoutRequired: s.pinoutRequired, contacts: s.pinout ? {pinout: s.pinout} : {}, keying: s.keying ?? null, implements: connector.ref, interfaceLabel,
      ...(isOutlineOnly(s) ? {outlineOnly: {contactCount: s.outlineOnly?.contactCount ?? 0, reason: relief ? 'a relief: a board-specific part with no contacts' : 'no drawing gives the contacts', upgrade: relief ? 'none: a relief stays a job connector' : 'a new connector version from a drawing'}} : {}),
      dimensions: Object.fromEntries(entries(s.dimensions).map(([k, d]) => [k, overridden.has(k) ? {value: overridden.get(k).valueMm, toleranceMm: d.toleranceMm, source: overridden.get(k).sourceId} : {value: d.valueMm, toleranceMm: d.toleranceMm, source: d.source}])),
      frame: {insertionAxis: s.insertionAxis}
    },
    mating: {
      build() {
        const object3d = build();
        if (!object3d?.isObject3D) throw Error(name + ' build() must return a three.js object');
        return {object3d, frame: structuredClone(frame)};
      },
      frame: () => structuredClone(frame),
      expected: () => structuredClone(iface.expected)
    },
    sources: [...libraries.entries.values()], jobSourceIds: [...new Set([...(fromJob ? cited.filter(id => !id.startsWith('lib:')) : []), ...sized.overrides.map(o => o.sourceId)])], sourceIssues: libraries.issues,
    componentSha256: jsonDigest(model), modelSha256: source ? hash(source) : null, connectorFiles: connector.files,
    modelIssues
  };
}

// The conformance of one resolved variant: its rules, then the model built twice, exported and read back, which
// must give the same bytes and conform to its connector. Also returns the model's own bounds (mm), for placement.
export async function conformance(resolved) {
  const issues = resolved.modelIssues.map(i => resolved.name + ': ' + i);
  let bytes;
  try {
    bytes = await exportGlb(resolved.mating.build().object3d);
    if (!(await exportGlb(resolved.mating.build().object3d)).equals(bytes)) issues.push(resolved.label + ': building twice gave different GLB bytes; build() is not pure');
  } catch (e) {
    return {issues: [...issues, resolved.label + ': build() failed: ' + e.message], box: null};
  }
  const geometry = readGeometry(bytes), {connector} = resolved;
  issues.push(...conformanceIssues({geometry, iface: resolved.iface, toleranceMm: connector.toleranceMm, axis: connector.standard.insertionAxis, block: resolved.housing !== 'model'}).map(i => resolved.label + ': ' + i));
  return {issues, box: bounds(geometry.nodes.flatMap(n => geometry.vertices(n)).map(v => v.map(x => x * 1000)))};
}

// ---- Placement ----

// The registration an at.view names: the registered source with that ID, or the one registered photo of that view.
function registrationFor(view, registrations, job) {
  if (registrations[view]) return registrations[view];
  const found = Object.values(registrations).filter(r => job.sources.find(s => s.id === r.sourceId)?.view === view);
  if (found.length > 1) throw Error('view ' + view + ' names ' + found.length + ' registered photos; give the source ID instead');
  if (!found.length) throw Error('view ' + view + ' is not a registered photo or layout drawing; photo_register it first');
  return found[0];
}

// The registration a position or outline is read through. A bottom or edge photo is compared, never placed from: it
// gives two of a part's coordinates and not how far it sits from the plane.
function placingOn(view, registrations, job, what) {
  const r = registrationFor(view, registrations, job);
  if (SIDE_TARGETS.includes(r.target)) throw Error(what + ' is read on ' + r.sourceId + ' (target ' + r.target + '), which is compared, never placed from: read it on a top or rear photo, or give it by mm');
  return r;
}

const positionKinds = [...DRAWING_KINDS, 'manufacturer_manual'];
// An instance's placement {positionMm, rotationDeg, side} from its at, with the position label and evidence. at is
// {view, px: [x, y]} on a registered photo or layout drawing, or {mm: [x, z], source, locator}. The height and, for
// rear I/O, the depth come from the model: it rests on the board, and a rear port sits flush with the rear shield's
// face (the rear edge, x = 0, without one). Throws what is wrong with at.
// How a registration is described: its basis and, when it was checked over the limit, its held-out residual.
export const registrationText = r => 'registered ' + r.basis.replace('_', ' ') + (r.check?.status === 'fail' ? ' (held-out residual ' + r.check.maxPx + ' px, limit ' + r.check.limitPx + ' px)' : '');

function placeInstance(instance, resolved, box, {registrations, job, ruleIds, otherRuleIds, body}) {
  const {at, side = 'top'} = instance, rotationDeg = resolved.relief ? 0 : instance.rotationDeg;
  if (at?.tip !== undefined && (!at.px || at.box || at.mm || placingOn(at.view, registrations, job, 'rear tip').target !== 'rear')) throw Error('at.tip needs a rear-photo at.px for the housing centre');
  // A relief sits where its outline was traced, unturned: its outline is already in the board frame.
  if (resolved.relief && (at !== undefined || ![undefined, 0].includes(instance.rotationDeg))) throw Error('a relief is placed by its outline; leave at and rotationDeg out');
  if (!Number.isFinite(rotationDeg) || !['top', 'bottom'].includes(side)) throw Error('needs rotationDeg, degrees about +y, and side top or bottom');
  if (at?.xyzMm !== undefined) {
    if (!Array.isArray(at.xyzMm) || at.xyzMm.length !== 3 || !at.xyzMm.every(Number.isFinite))
      throw Error('at.xyzMm needs a position [x,y,z] in millimetres');
    const source = job.sources.find(s => s.id === at.source);
    if (!source || !words(at.locator)) throw Error('A 3D position needs its source and locator');
    // A manual can illustrate a placement without dimensioning it. Only an explicitly
    // drawn position on a dimensional source earns the higher label.
    const drawn = at.method === 'dimensioned' && positionKinds.includes(source.kind);
    const q = at.quaternion;
    if (q !== undefined && (!Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite) ||
      Math.abs(Math.hypot(...q) - 1) > 1e-5 || rotationDeg !== 0 || side !== 'top'))
      throw Error('A placement quaternion is a unit [x,y,z,w], with rotationDeg 0 and side top');
    return {placement: {positionMm: at.xyzMm.map(v => round(v)), rotationDeg, side, ...(q && {quaternion: q})}, label: drawn ? 'drawn' : 'estimated',
      rear: false, evidence: {sources: [at.source], locator: at.locator}};
  }
  const axis = resolved.connector.standard.insertionAxis, envelope = resolved.iface.envelope ?? box;
  // A card edge is the board's own edge, its pads on both faces: its frame's mid-height (the origin) is the board's
  // mid-plane. Any other part rests on the board.
  const edge = resolved.connector.standard.matingRole === 'card_edge';
  const lift = edge ? -body.thicknessMm.value / 2 : axisIndex(axis) === 1 ? 0 : -envelope.min[1], y = side === 'bottom' ? -body.thicknessMm.value - lift : lift;
  const place = (x, yy, z) => ({positionMm: [x, yy, z].map(v => round(v)), rotationDeg, side});
  if (resolved.relief) {
    const {placement: p, centreMm: [x, z]} = resolved.relief;
    return {placement: place(x, y, z), label: p.label, rear: false, ...(p.on ? {on: p.on} : {}), evidence: p.evidence, ...(p.why ? {why: p.why} : {})};
  }
  // A box: two opposite corners of the part read on a top photo at board level. The part sits at the box's centre, and
  // the outline check compares its built footprint with the box (boxIssues).
  if (at?.box !== undefined) {
    if (!words(at.view) || !Array.isArray(at.box) || at.box.length !== 2 || !at.box.every(point2)) throw Error('at {view, box: [[x0, y0], [x1, y1]]} names a registered top photo and two opposite corners of the part on it');
    const r = placingOn(at.view, registrations, job, 'at box');
    if (r.target !== 'top') throw Error('at box is read on a top photo; ' + r.sourceId + ' is a ' + r.target + ' photo, so give at px');
    const [[x0, y0], [x1, y1]] = at.box, corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => projectPoint(invertHomography(r.homography), p));
    const boxMm = {min: [0, 1].map(k => Math.min(...corners.map(c => c[k]))), max: [0, 1].map(k => Math.max(...corners.map(c => c[k])))};
    const label = r.basis === 'checked' ? 'measured' : 'estimated';
    const evidence = {sources: [r.sourceId], locator: 'at box [' + at.box.map(p => '[' + p.join(', ') + ']').join(', ') + '] on ' + r.sourceId + ', ' + registrationText(r)};
    return {label, rear: false, on: r.sourceId, evidence, boxMm, ...(label === 'estimated' ? {why: 'placed on ' + r.sourceId + ', ' + registrationText(r)} : {}), placement: place((boxMm.min[0] + boxMm.max[0]) / 2, y, (boxMm.min[1] + boxMm.max[1]) / 2)};
  }
  if (at?.px !== undefined) {
    if (!words(at.view) || !point2(at.px)) throw Error('at {view, px: [x, y]} names a registered photo and a point on it');
    const r = placingOn(at.view, registrations, job, 'at px'), [u, v] = projectPoint(invertHomography(r.homography), at.px);
    const basis = r.basis, label = basis === 'checked' ? 'measured' : 'estimated';
    const evidence = {sources: [r.sourceId], locator: 'at px [' + at.px.join(', ') + '] on ' + r.sourceId + ', ' + registrationText(r)};
    const result = {label, rear: r.target === 'rear', on: r.sourceId, evidence, ...(label === 'estimated' ? {why: 'placed on ' + r.sourceId + ', ' + registrationText(r)} : {})};
    if (r.target === 'top') return {...result, placement: place(u, y, v)};
    // The rear plane is (z, -y). A second photograph can supply the outer tip X. Otherwise the tip sits flush.
    const turned = placementMatrix({positionMm: [0, 0, 0], rotationDeg, side});
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => transformPoint(turned, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]));
    let tipX = body.rearShield?.faceXMm ?? 0;
    if (at.tip !== undefined) {
      if (!words(at.tip?.view) || !point2(at.tip.px)) throw Error('at.tip needs a registered top photo and [x, y] pixel at the outermost port tip');
      const top = placingOn(at.tip.view, registrations, job, 'rear tip');
      if (top.target !== 'top' || !job.sources.find(s => s.id === top.sourceId)?.kind.endsWith('_photo')) throw Error('at.tip must use a registered top photo');
      [tipX] = projectPoint(invertHomography(top.homography), at.tip.px);
      evidence.sources.push(top.sourceId);
      evidence.locator += '; outer tip at [' + at.tip.px + '] on ' + top.sourceId + ', board x = ' + round(tipX) + ' mm, ' + registrationText(top);
      if (label !== 'measured' || top.basis !== 'checked') Object.assign(result, {label: 'estimated', why: evidence.locator});
    }
    return {...result, placement: place(tipX - Math.min(...corners.map(c => c[0])), -v, u)};
  }
  if (at?.mm !== undefined) {
    if (!point2(at.mm) || !words(at.source) || !words(at.locator)) throw Error('at {mm: [x, z], source, locator} cites where the position comes from');
    const cited = at.source.startsWith('lib:') ? null : job.sources.find(s => s.id === at.source);
    if (!at.source.startsWith('lib:') && !cited) throw Error('at cites unknown source ' + at.source);
    // A kind rule's standard places a position only on a part the rule covers (an ATX hole on an unknown form factor
    // is estimated, never a failure).
    if (otherRuleIds.has(at.source)) return {placement: place(at.mm[0], y, at.mm[1]), label: 'estimated', ruled: false, rear: false, evidence: {sources: [at.source], locator: at.locator}, why: at.source + ' places this position only on a part its kind rule covers, so it is estimated'};
    const ruled = ruleIds.has(at.source), drawn = ruled || at.source.startsWith('lib:') || (positionKinds.includes(cited.kind) && !cited.derivedFrom);
    return {placement: place(at.mm[0], y, at.mm[1]), label: drawn ? 'drawn' : 'estimated', ruled, rear: false, evidence: {sources: [at.source], locator: at.locator}, ...(drawn ? {} : {why: at.source + ' is not a drawing, so the position is estimated'})};
  }
  throw Error('at must be {view, px}, {view, box} or {mm, source, locator}');
}

// What a contact sheet draws over the photo besides the pin 1 contact, in the connector frame: the missing positions,
// pin 1's cell when it is one of them (a socket's corner site, with no land to ring), and the side of the envelope its
// key or wall is on (standard.json orientation.keySide). {} when there is none of these.
function overlayMarks(resolved) {
  const expected = resolved.iface.expected, envelope = resolved.iface.envelope, keySide = resolved.connector.standard.orientation?.keySide;
  const cellMm = p => contactCell(expected, p)?.map(v => round(v, 3)) ?? null;
  const missingMm = expected?.positions?.length ? (expected.missing ?? []).map(cellMm).filter(Boolean) : [];
  const pin1Mm = missingMm.length && expected.missing.includes(1) ? cellMm(1) : null;
  const keyed = PIN1_SIDES.includes(keySide) && envelope;
  if (!missingMm.length && !keyed) return {};
  return {marks: {...(missingMm.length ? {missingMm} : {}), ...(pin1Mm ? {pin1Mm} : {}), ...(keyed ? {keySide, envelopeMm: {min: envelope.min.map(v => round(v, 3)), max: envelope.max.map(v => round(v, 3))}} : {})}};
}

// ---- Checks on the built model ----

const check = (id, issues, notAssessable = []) => ({id, status: issues.length ? 'fail' : notAssessable.length ? 'not_assessable' : 'pass', ...(issues.length ? {issues} : {}), ...(notAssessable.length ? {reasons: notAssessable} : {})});

// Compare an independently transcribed source tally to interface and contact nodes in the exported GLB.
// A real but unplaced item stays in the inventory; its absence from the deliverable must remain visible.
function inventoryCheck(inventory, interfaces, geometry, unavailableSources, issues = []) {
  const reasons = [], counts = [];
  const nodes = geometry.nodes.filter(n => n.extras.featureType === 'interface');
  const connectorByComponent = new Map(interfaces.filter(i => i.connector).map(i => [i.component, i.connector.split('@')[0]]));
  const pins = new Map(), covered = new Set();
  for (const n of geometry.nodes) if (n.mesh !== null && n.extras.featureType === 'contact') {
    const id = n.extras.interfaceId;
    pins.set(id, (pins.get(id) ?? 0) + 1);
  }
  for (const row of inventory?.expected ?? []) {
    const type = row.connector ?? row.component;
    const unavailable = row.sources.filter(id => unavailableSources.has(id));
    if (unavailable.length) reasons.push(type + ': source receipt could not be verified: ' + unavailable.join(', '));
    const matches = nodes.filter(n => row.connector
      ? connectorByComponent.get(n.extras.component) === type
      : n.extras.component === type);
    const ids = matches.map(n => n.extras.interfaceId);
    counts.push({...row, built: ids});
    for (const id of ids) covered.add(id);
    if (ids.length !== row.count) issues.push(type + ': expected ' + row.count + ' from ' + row.locator + ', built ' + ids.length + ' (' + (ids.join(', ') || 'none') + ')');
    if (row.contactsEach !== undefined) for (const node of matches) {
      const id = node.extras.interfaceId;
      const actual = pins.get(id) ?? 0;
      if (node.extras.contactEvidence?.status === 'estimated') {
        reasons.push(id + ': modeled contacts are inferred and cannot establish fitted population');
        continue;
      }
      if (actual !== row.contactsEach) issues.push(id + ': expected ' + row.contactsEach + ' contacts from ' + row.locator + ', built ' + actual);
    }
  }
  if (!inventory?.complete) reasons.push('The source inventory is still incomplete');
  if (!counts.length) reasons.push('No exact-part count by connector type was recorded');
  else {
    const uncovered = nodes.filter(n => n.extras.matingRole !== 'mount' && !covered.has(n.extras.interfaceId));
    if (uncovered.length) reasons.push('No source tally covers: ' + uncovered.map(n => n.extras.interfaceId).join(', '));
  }
  return {...check('inventory', issues, reasons), counts};
}

// Contacts (count, cells, pitch, gaps and gender tags) and interface frames of every built instance, measured from
// model.glb and asset.json.
function measureInstances({instances, models, geometry, asset}) {
  const contacts = [], frames = [], declared = new Map((asset?.interfaces ?? []).map(i => [i.id, i]));
  for (const instance of instances) {
    const resolved = models.get(variantKey(instance)), expected = resolved.mating.expected(), gender = resolved.component.gender;
    const tagged = contactCentres(geometry, instance.id), centres = tagged.map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    contacts.push(...measureContactGrid({centres, expected, toleranceMm: resolved.connector.toleranceMm, expectedToFrame: placementMatrix(instance.placement)}).issues.map(i => instance.id + ': ' + i));
    const wrong = tagged.filter(c => geometry.nodes[c.node].extras.gender !== gender);
    if (wrong.length) contacts.push(instance.id + ': ' + wrong.length + ' contacts are tagged ' + [...new Set(wrong.map(c => geometry.nodes[c.node].extras.gender))].join(', ') + ', but ' + resolved.connector.ref + ' gives gender ' + gender);
    const want = interfaceFrameMatrix(instance.placement, resolved.mating.frame()), node = geometry.byName.get('interface:' + instance.id), frame = declared.get(instance.id)?.frame;
    if (!node) frames.push(instance.id + ': model.glb has no node interface:' + instance.id);
    else frames.push(...compareFrames(scaleMatrix(node.world, 1000), want, DEFAULT_TOLERANCE_MM, instance.id + ' interface node'));
    if (!frame?.positionMm) frames.push(instance.id + ': asset.json has no frame');
    else frames.push(...compareFrames(fromTRS(frame.positionMm, frame.quaternion), want, DEFAULT_TOLERANCE_MM, instance.id + ' asset.json frame'));
  }
  return {contacts, frames};
}

// The manual cross-check: manual.pins against the connector's populated contacts (or an outline-only connector's
// contact count), and manual.pin1Side against the side of the housing centre where the built pin-1 contact lies. A
// field left out is unknown and checks nothing; a pin1Side whose locator names no visual cue (PIN1_CUE) is not
// compared, as it may only repeat the rotation chosen. This is what catches a wrong connector or a turned header.
function manualIssues({instances, models, geometry}) {
  const issues = [], reasons = [];
  for (const instance of instances.filter(i => i.manual)) {
    const {pins, pin1Side} = instance.manual, resolved = models.get(variantKey(instance)), expected = resolved.mating.expected();
    const count = expected.outlineOnly ? expected.contactCount : expected.populated;
    if (pins !== undefined && pins !== count) issues.push(instance.id + ': the manual gives ' + pins + ' pins (' + instance.manual.locator + '), but ' + resolved.connector.ref + ' has ' + count + ' contacts; the connector is the wrong type or size');
    if (pin1Side === undefined) continue;
    if (!PIN1_CUE.test(instance.manual.locator)) {
      reasons.push(instance.id + ': pin1Side is not compared: its locator names no visual cue it was read from (a wall, key, missing pin, silkscreen triangle or pin label)');
      continue;
    }
    const pin1 = contactCentres(geometry, instance.id).find(c => c.position === 1), centre = geometry.byName.get('interface:' + instance.id);
    if (!pin1?.center || !centre) {
      reasons.push(instance.id + ': no built pin-1 contact to compare with the manual\'s pin1Side');
      continue;
    }
    const k = pin1Side[1] === 'x' ? 0 : 2, offset = (pin1.center[k] - centre.world[12 + k]) * 1000, sign = pin1Side[0] === '+' ? 1 : -1;
    const along = contactCentres(geometry, instance.id).filter(c => c.center).map(c => c.center[k] * 1000);
    if (Math.max(...along) - Math.min(...along) < PIN1_LINE_MM) {
      const cue = resolved.connector.standard.orientation?.text;
      reasons.push(instance.id + ': pin1Side ' + pin1Side + ' is not compared: every contact lies on one line across ' + pin1Side[1] + ', so the side only says where the row sits in its housing (' + round(Math.abs(offset), 2) + ' mm off the centre), which a tall post\'s parallax on a photo flips; give the end of the row pin 1 is at' + (cue ? ' (' + resolved.connector.ref + ': ' + cue + ')' : ''));
      continue;
    }
    if (sign * offset <= PIN1_MIN_MM) issues.push(instance.id + ': the manual puts pin 1 on the ' + pin1Side + ' side (' + instance.manual.locator + '), but the built pin 1 lies ' + round(offset, 2) + ' mm along ' + pin1Side[1] + ' from the housing centre; turn it by 180° or 90°, or fix the connector\'s numbering');
  }
  return {issues, reasons};
}

// The footprint of a built instance on the board plane: the corners [x, z] of its own bounding box, in mm. A relief's
// overhang is left out: it is a top plate over other parts (an I/O cover over the rear ports, past the board edge).
function footprint(geometry, id) {
  const node = geometry.byName.get('instance:' + id), toLocal = invertRigid(node.world);
  const parts = geometry.subtree(node).filter(n => n.name !== id + '/relief-overhang');
  const box = bounds(parts.flatMap(n => geometry.vertices(n)).map(p => transformPoint(toLocal, p)));
  if (!box) return null;
  return [[box.min[0], box.min[2]], [box.max[0], box.min[2]], [box.max[0], box.max[2]], [box.min[0], box.max[2]]].map(([x, z]) => {
    const p = transformPoint(node.world, [x, 0, z]);
    return [p[0] * 1000, p[2] * 1000];
  });
}
// How deep two convex footprints overlap, by separating axes: 0 when apart or touching.
function overlapDepth(a, b) {
  let depth = Infinity;
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length], n = [z0 - z1, x1 - x0], length = Math.hypot(...n);
    if (!length) continue;
    const project = p => p.map(([x, z]) => (x * n[0] + z * n[1]) / length), pa = project(a), pb = project(b);
    depth = Math.min(depth, Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)));
    if (depth <= 0) return 0;
  }
  return depth;
}

// Each footprint inside the board outline (a rear I/O part may reach past the rear edge), and no two overlapping
// unless they share a stack id (ports stacked in one housing) or one declares the other in overlaps. Every issue is
// reported in one build.
// Whether [x, z] lies inside the polygon, or within tolerance of one of its edges.
function insidePolygon([x, z], polygon, tolerance) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j], dx = xj - xi, dz = zj - zi, length2 = dx * dx + dz * dz;
    const t = length2 ? Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / length2)) : 0;
    if (Math.hypot(x - xi - t * dx, z - zi - t * dz) <= tolerance) return true;
    if (zi > z !== zj > z && x < xi + ((z - zi) * dx) / dz) inside = !inside;
  }
  return inside;
}

// Each footprint inside the board outline (its polygon when outlineMm.points gives one; a rear I/O part may reach
// past the rear edge), and no two overlapping unless they share a stack id (ports stacked in one housing) or one
// declares the other in overlaps. With body.envelopeMm a relief is tested against the envelope instead
// (envelopeIssues): a card's cooler is longer than its PCB. A plug on a cable (instance cable: a fan's lead) is laid
// where the author puts it, inside neither. Every issue is reported in one build.
function outlineIssues({instances, geometry, body, placedRear, prints, reliefs, models, kind}) {
  const issues = [], {width, depth, points} = body.outlineMm;
  const outside = ([x, z], rear) => {
    if (rear && x < OUTLINE_TOLERANCE_MM) return false;
    if (points) return !insidePolygon([x, z], points, OUTLINE_TOLERANCE_MM);
    return x < -OUTLINE_TOLERANCE_MM || x > width + OUTLINE_TOLERANCE_MM || z < -OUTLINE_TOLERANCE_MM || z > depth + OUTLINE_TOLERANCE_MM;
  };
  for (const i of instances) {
    const f = prints.get(i.id);
    if (!f || (body.envelopeMm && (spatialKinds.has(kind) || reliefs.has(i.id) || (i.at?.xyzMm && models.get(variantKey(i))?.component.matingRole === 'mount'))) || words(i.cable) || words(i.accessory)) continue;
    // A keyed card edge can follow a stepped PCB. The bounding rectangle spans empty space between pads.
    const rear = placedRear.has(i.id);
    const edge = points && models.get(variantKey(i)).component.matingRole === 'card_edge';
    const protrudes = edge
      ? geometry.subtree(geometry.byName.get('instance:' + i.id)).some(n => geometry.vertices(n).some(([x, , z]) => outside([x * 1000, z * 1000], rear)))
      : f.some(p => outside(p, rear));
    if (protrudes) issues.push(i.id + ' reaches outside the board outline ' + (points ? '(body.outlineMm.points)' : width + ' x ' + depth + ' mm'));
  }
  // A fan on a radiator and the opposite panels of an enclosure share an XZ footprint.
  // Their physical bounds are checked in 3-D by envelopeIssues.
  if (spatialKinds.has(kind)) return issues;
  const declared = (a, b) => (words(a.stack) && a.stack === b.stack) || (a.overlaps ?? []).includes(b.id) || (b.overlaps ?? []).includes(a.id);
  for (let p = 0; p < instances.length; p++) for (let q = p + 1; q < instances.length; q++) {
    const [a, b] = [instances[p], instances[q]];
    if (!prints.has(a.id) || !prints.has(b.id) || declared(a, b)) continue;
    const d = overlapDepth(prints.get(a.id), prints.get(b.id));
    if (d > OVERLAP_TOLERANCE_MM) issues.push(a.id + ' and ' + b.id + ' overlap by ' + round(d, 2) + ' mm; move one, give ports stacked in one housing the same stack, or declare overlaps if one sits over the other (an M.2 under its heatsink)');
  }
  return issues;
}

// With body.envelopeMm, the maker's overall size placed in the board frame: every built part, reliefs included,
// inside it, each side within BOX_TOLERANCE_MM.
function envelopeIssues({instances, geometry, envelope}) {
  if (!envelope) return [];
  const issues = [];
  for (const i of instances) {
    const node = geometry.byName.get('instance:' + i.id), box = node && !words(i.cable) && !words(i.accessory) && bounds(geometry.subtree(node).flatMap(n => geometry.vertices(n)));
    if (!box) continue;
    const past = [];
    for (const [k, axis] of [[0, 'x'], [1, 'y'], [2, 'z']]) {
      const below = envelope.min[k] - box.min[k] * 1000, above = box.max[k] * 1000 - envelope.max[k];
      if (below > BOX_TOLERANCE_MM) past.push(round(below, 2) + ' mm past its -' + axis + ' side');
      if (above > BOX_TOLERANCE_MM) past.push(round(above, 2) + ' mm past its +' + axis + ' side');
    }
    if (past.length) issues.push(i.id + ' reaches outside body.envelopeMm by more than ' + BOX_TOLERANCE_MM + ' mm: ' + past.join(', '));
  }
  return issues;
}

// ---- Look parts ----

// part.json looks: [{id, shape (block|choke|cylinder|heatsink|fan), at: {view, box: [[x0, y0], [x1, y1]]} or {view,
// boxes: [box, ...]} on a registered top photo, height and base? (each {valueMm, sourceId, locator} or {valueMm,
// unknown}), locator (what the boxes are), axis? (a cylinder's), fins? {count, along?} (a heatsink's), blades,
// frame? and mirror? (a fan's), finish? {hex?, finish?, sourceId, locator}, photoTop? (default true), overlaps?, removable?}]. Each box is
// one part, '<id>.<n>' when there are several, drawn as a generic solid (generators/shared/looks.mjs) from the base
// (the board top by default) to the base plus the height. Its position is measured or estimated by its registration,
// its size and shape are estimated, and its colour is the photo's inside the box unless finish gives a hex. A look
// that is wrong is listed and left out, never blocking. {looks (the generator's), rows (report.json), issues, unknowns}.
async function resolveLooks(specs, {registrations, job, presets, taken, samplePhoto}) {
  const looks = [], rows = [], issues = [], unknowns = [], used = new Set(taken);
  if (specs !== undefined && !Array.isArray(specs)) return {looks, rows, issues: ['looks must be a list'], unknowns};
  for (const [index, spec] of (specs ?? []).entries()) {
    const name = 'look ' + (words(spec?.id) ? spec.id : '#' + index);
    try {
      if (!words(spec?.id) || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(spec.id)) throw Error('id must be letters, digits, _ or -');
      if (!LOOK_SHAPES.includes(spec.shape)) throw Error('shape must be one of ' + LOOK_SHAPES.join(', '));
      if (!words(spec.locator)) throw Error('locator must say what the boxes are on the photo');
      const boxes = spec.at?.boxes ?? (spec.at?.box !== undefined ? [spec.at.box] : null);
      if (!words(spec.at?.view) || !Array.isArray(boxes) || !boxes.length || !boxes.every(b => Array.isArray(b) && b.length === 2 && b.every(point2))) throw Error('at {view, box: [[x0, y0], [x1, y1]]} or {view, boxes: [box, ...]} names a registered top photo and two opposite corners of each part on it');
      const r = placingOn(spec.at.view, registrations, job, 'at');
      if (r.target !== 'top') throw Error('at is read on a top photo; ' + r.sourceId + ' is a ' + r.target + ' photo');
      const look = lookEvidence({height: spec.height, ...(spec.base !== undefined ? {base: spec.base} : {})}, job), f = spec.finish;
      if (f !== undefined && ((f.hex !== undefined && !HEX.test(f.hex)) || (f.finish !== undefined && !presets[f.finish]) || (f.hex === undefined && f.finish === undefined) || !job.sources.some(s => s.id === f.sourceId) || !words(f.locator))) look.issues.push('finish {hex?, finish?, sourceId, locator} gives a hex #rrggbb or a finish (' + Object.keys(presets).join(', ') + ') and cites the photo it was read from');
      if (spec.photoTargets !== undefined && (!Array.isArray(spec.photoTargets) || spec.photoTargets.some(t => t !== 'top' && !SIDE_TARGETS.includes(t)))) look.issues.push('photoTargets must list projection targets for this surface');
      if (spec.photoTop !== undefined && typeof spec.photoTop !== 'boolean') look.issues.push('photoTop must be true or false');
      if (spec.overlaps !== undefined && !(Array.isArray(spec.overlaps) && spec.overlaps.every(words))) look.issues.push('overlaps must list the ids of the parts it sits over or under');
      if (spec.removable !== undefined && !words(spec.removable)) look.issues.push('removable must say what the part is and when it comes off');
      if (look.issues.length) throw Error(look.issues.join('; '));
      const ids = boxes.map((_, n) => (boxes.length > 1 ? spec.id + '.' + (n + 1) : spec.id)), clash = ids.find(id => used.has(id));
      if (clash) throw Error('id ' + clash + ' is already an instance or a look');
      ids.forEach(id => used.add(id));
      unknowns.push(...look.unknowns.map(u => spec.id + ' ' + u));
      const inverse = invertHomography(r.homography), label = r.basis === 'checked' ? 'measured' : 'estimated', baseMm = spec.base?.valueMm ?? 0;
      for (const [n, [[x0, y0], [x1, y1]]] of boxes.entries()) {
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => projectPoint(inverse, p));
        const boxMm = {min: [0, 1].map(k => round(Math.min(...corners.map(c => c[k])))), max: [0, 1].map(k => round(Math.max(...corners.map(c => c[k]))))};
        // Its colour: the central 70% of its box on the photo, unless finish gives a hex.
        const [px0, px1, py0, py1] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
        const found = f?.hex ? null : await samplePhoto(r.sourceId, [px0 + 0.15 * (px1 - px0), py0 + 0.15 * (py1 - py0), px1 - 0.15 * (px1 - px0), py1 - 0.15 * (py1 - py0)]);
        const finish = f?.hex ? {hex: f.hex.toLowerCase(), finish: f.finish ?? 'matte-plastic'} : found ? {hex: found.albedo, finish: f?.finish ?? found.finishHint, sampled: true} : {hex: NEUTRAL_LOOK_HEX, finish: f?.finish ?? 'matte-plastic'};
        if (!f?.hex && !found) unknowns.push(ids[n] + ': no photo colour inside its box, so it is grey');
        looks.push({id: ids[n], shape: spec.shape, boxMm, baseMm, heightMm: spec.height.valueMm, finish, photoTop: spec.photoTop ?? true, ...(spec.photoTargets ? {photoTargets: spec.photoTargets} : {}), ...(spec.axis !== undefined ? {axis: spec.axis} : {}), ...(spec.fins !== undefined ? {fins: spec.fins} : {}), ...(spec.blades !== undefined ? {blades: spec.blades} : {}), ...(spec.frame !== undefined ? {frame: spec.frame} : {}), ...(spec.mirror !== undefined ? {mirror: spec.mirror} : {}), ...(spec.overlaps ? {overlaps: spec.overlaps} : {}), ...(spec.removable ? {removable: spec.removable} : {})});
        rows.push({id: ids[n], shape: spec.shape, position: label, size: 'estimated', lookOnly: true, on: r.sourceId, boxMm, baseMm, heightMm: spec.height.valueMm, colour: f?.hex ? 'given' : found ? 'photo-sampled' : 'neutral', locator: spec.locator});
      }
    } catch (e) {
      issues.push(name + ': ' + e.message);
    }
  }
  return {looks, rows, issues, unknowns};
}

// Each look part on the board when it rests on it (base 0), inside body.envelopeMm when one is given, and over no
// instance or other look unless one declares the other in overlaps, as instances are checked.
function lookIssues({looks, instances, prints, body}) {
  const issues = [], {width, depth, points} = body.outlineMm, envelope = body.envelopeMm;
  const corners = ({min, max}) => [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]];
  const outside = ([x, z]) => (points ? !insidePolygon([x, z], points, OUTLINE_TOLERANCE_MM) : x < -OUTLINE_TOLERANCE_MM || x > width + OUTLINE_TOLERANCE_MM || z < -OUTLINE_TOLERANCE_MM || z > depth + OUTLINE_TOLERANCE_MM);
  for (const look of looks) {
    if (look.baseMm === 0 && corners(look.boxMm).some(outside)) issues.push('look ' + look.id + ' reaches outside the board outline ' + (points ? '(body.outlineMm.points)' : width + ' x ' + depth + ' mm'));
    if (envelope) {
      const lo = [look.boxMm.min[0], look.baseMm, look.boxMm.min[1]], hi = [look.boxMm.max[0], look.baseMm + look.heightMm, look.boxMm.max[1]];
      if ([0, 1, 2].some(k => envelope.min[k] - lo[k] > BOX_TOLERANCE_MM || hi[k] - envelope.max[k] > BOX_TOLERANCE_MM)) issues.push('look ' + look.id + ' reaches outside body.envelopeMm by more than ' + BOX_TOLERANCE_MM + ' mm');
    }
  }
  const declared = (a, b) => (a.overlaps ?? []).includes(b.id) || (b.overlaps ?? []).includes(a.id);
  const message = (a, b, d) => a + ' and ' + b + ' overlap by ' + round(d, 2) + ' mm; move one, or declare overlaps if one sits over the other (a capacitor under a heatsink\'s overhang)';
  for (const look of looks) for (const i of instances) {
    const f = prints.get(i.id), d = f && !declared(look, i) ? overlapDepth(f, corners(look.boxMm)) : 0;
    if (d > OVERLAP_TOLERANCE_MM) issues.push(message(i.id, 'look ' + look.id, d));
  }
  for (let p = 0; p < looks.length; p++) for (let q = p + 1; q < looks.length; q++) {
    const d = declared(looks[p], looks[q]) ? 0 : overlapDepth(corners(looks[p].boxMm), corners(looks[q].boxMm));
    if (d > OVERLAP_TOLERANCE_MM) issues.push(message('look ' + looks[p].id, 'look ' + looks[q].id, d));
  }
  return issues;
}

// ---- Plug clearance ----

// CLEARANCE_MM: how far out from a connector's mating face its mate needs room (a plug's body and grip, a card).
const CLEARANCE_MM = 10;

// Look into the assembled rear opening from outside the board (-x). On a recessed port, its own first
// surface is the end of the visible bore. A cage or hood can fill that bore behind the nominal mating face.
function rearObstruction(triangles, target, [y, z], outsideX) {
  const origin = [outsideX, y, z], inward = [1, 0, 0];
  let own = Infinity, other = Infinity, blocker;
  for (const c of triangles) {
    if (y < c.min[1] || y > c.max[1] || z < c.min[2] || z > c.max[2]) continue;
    const distance = rayDistance(origin, inward, c.t);
    if (distance === null || distance < 0) continue;
    if (c.owner === target) own = Math.min(own, distance);
    else if (distance < other) { other = distance; blocker = c.owner; }
  }
  // An open-ended bore can show parts beyond it. Only compare hits when the port defines an endpoint.
  if (Number.isFinite(own) && other < own - 1e-4) return blocker;
}
// Each built connector's mate has room: rays from the centre and four corners of its mating face (each corner 10% of
// the way in, starting just off the face) out along its insertion axis, for CLEARANCE_MM, cross no triangle of another
// instance, a relief, a look part, a board feature or the rear plate. The PCB never blocks, nor a part that says it
// is removable (a pick-and-place cap over a socket, a dust cover), and a mount (a hole, a standoff, a cell holder) is
// not checked: its mate goes in with the part bare. A declared overlap does not exempt a blocker: a shroud over a power
// connector leaves no room for the plug, overlap or not.
function clearanceIssues({instances, models, geometry, looks, placedRear, rearShield}) {
  const issues = [], toMm = v => v.map(x => x * 1000);
  const removable = new Set([...instances.filter(i => words(i.removable)).map(i => 'instance:' + i.id), ...looks.filter(l => words(l.removable)).map(l => 'look:' + l.id)]);
  const owner = node => {
    let n = node;
    while (n && !/^(instance|look):/.test(n.name ?? '') && n.parent !== null) n = geometry.nodes[n.parent];
    return n && /^(instance|look):/.test(n.name ?? '') ? n.name : node.name;
  };
  const solids = geometry.nodes.filter(n => n.mesh !== null && n.name !== 'body' && !removable.has(owner(n))).map(n => ({owner: owner(n), triangles: geometry.triangles(n).map(t => t.vertices.map(toMm))}));
  const triangles = solids.flatMap(s => s.triangles.map(t => ({owner: s.owner, t, min: [0, 1, 2].map(k => Math.min(t[0][k], t[1][k], t[2][k])), max: [0, 1, 2].map(k => Math.max(t[0][k], t[1][k], t[2][k]))})));
  const outsideX = triangles.reduce((x, c) => Math.min(x, c.min[0]), 0) - 1;
  const apertures = new Map((rearShield?.apertures ?? []).map(a => [a.id, a.outlineMm]));
  for (const instance of instances) {
    // A fitted carrier can obstruct another port, but exposes no mating face of its own.
    if (instance.lookOnly) continue;
    const resolved = models.get(variantKey(instance)), face = resolved?.iface.matingFace, node = geometry.byName.get('instance:' + instance.id);
    const aperture = apertures.get(instance.id);
    if (node && (aperture || placedRear.has(instance.id))) {
      let y = node.world[13] * 1000, z = node.world[14] * 1000, height = 0;
      if (aperture) {
        // Shield coordinates are [z, -y]. Vent cutouts without an instance are never probed.
        const zs = aperture.map(p => p[0]), ys = aperture.map(p => -p[1]);
        y = (Math.min(...ys) + Math.max(...ys)) / 2;
        z = (Math.min(...zs) + Math.max(...zs)) / 2;
        height = Math.max(...ys) - Math.min(...ys);
      } else if (face) {
        const centre = transformPoint(node.world, face.min.map((v, k) => (v + face.max[k]) / 2000));
        [y, z] = centre.slice(1).map(v => v * 1000);
        height = face.max[1] - face.min[1];
      }
      // Probe both sides of a USB tongue as well as the centre. Only compare rays within the aperture.
      for (const offset of height ? [0, -0.25, 0.25] : [0]) {
        const sampleY = y + offset * height;
        if (aperture && !insidePolygon([z, -sampleY], aperture, 0)) continue;
        const blocker = rearObstruction(triangles, node.name, [sampleY, z], outsideX);
        if (blocker) {
          issues.push(instance.id + ': ' + blocker.replace(/^instance:/, '').replace(/^look:/, 'look ') + ' obstructs its rear opening before the port surface');
          break;
        }
      }
    }
    if (!face || !node || resolved.connector.standard.matingRole === 'mount') continue;
    const axis = resolved.connector.standard.insertionAxis, k = axisIndex(axis), across = [0, 1, 2].filter(j => j !== k);
    const direction = transformDirection(node.world, axis), length = Math.hypot(...direction), d = direction.map(v => v / length);
    const point = (f0, f1) => {
      const p = [...face.min];
      p[across[0]] = face.min[across[0]] + f0 * (face.max[across[0]] - face.min[across[0]]);
      p[across[1]] = face.min[across[1]] + f1 * (face.max[across[1]] - face.min[across[1]]);
      p[k] += Math.sign(axis[k]) * 0.01;
      return toMm(transformPoint(node.world, p.map(v => v / 1000)));
    };
    const starts = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]].map(([a, b]) => point(a, b));
    const reach = starts.flatMap(p => [p, p.map((v, j) => v + d[j] * CLEARANCE_MM)]), lo = [0, 1, 2].map(j => Math.min(...reach.map(p => p[j]))), hi = [0, 1, 2].map(j => Math.max(...reach.map(p => p[j])));
    let nearest = null;
    for (const c of triangles) {
      if (c.owner === node.name || c.min.some((v, j) => v > hi[j]) || c.max.some((v, j) => v < lo[j])) continue;
      for (const s of starts) {
        const t = rayDistance(s, d, c.t);
        if (t !== null && t > 1e-4 && t < CLEARANCE_MM && (!nearest || t < nearest.t)) nearest = {t, owner: c.owner};
      }
    }
    if (!nearest) continue;
    const name = nearest.owner.replace(/^instance:/, '').replace(/^look:/, 'look ');
    issues.push(instance.id + ': ' + name + ' lies ' + round(nearest.t + 0.01, 2) + ' mm out from its mating face along its insertion axis, within the ' + CLEARANCE_MM + ' mm its mate needs');
  }
  return issues;
}

// Each instance placed by its box: the built footprint's edges against the box's, in the board frame, each within
// BOX_TOLERANCE_MM. This is what catches a size no drawing gives (a socket frame estimated short), a part turned a
// quarter turn, or a wrong size override.
function boxIssues({instances, prints, boxed}) {
  const issues = [], extent = b => round(b.max[0] - b.min[0], 2) + ' x ' + round(b.max[1] - b.min[1], 2) + ' mm';
  for (const i of instances) {
    const box = boxed.get(i.id), f = prints.get(i.id);
    if (!box || !f) continue;
    const built = {min: [0, 1].map(k => Math.min(...f.map(p => p[k]))), max: [0, 1].map(k => Math.max(...f.map(p => p[k])))}, off = [];
    for (const [k, axis] of [[0, 'x'], [1, 'z']]) for (const [end, sign] of [['min', '-'], ['max', '+']]) {
      // Past the box when the built edge lies outside it, short of it when inside.
      const past = (sign === '+' ? 1 : -1) * (built[end][k] - box.mm[end][k]);
      if (Math.abs(past) > BOX_TOLERANCE_MM) off.push({side: sign + axis, mm: round(Math.abs(past), 2), past: past > 0});
    }
    if (off.length) issues.push(i.id + ': the built footprint (' + extent(built) + ') misses its box on ' + box.on + ' (' + extent(box.mm) + ') by more than ' + BOX_TOLERANCE_MM + ' mm: ' + off.map((e, n) => 'its ' + e.side + ' edge ' + (n ? '' : 'is ') + e.mm + ' mm ' + (e.past ? 'past' : 'short') + (n ? '' : e.past ? ' the box' : ' of the box')).join(', ') + '; correct the part\'s size (component.json dimensions) or the box');
  }
  return issues;
}

// The IDs that stand for a kind rule's sources (given a part, the ones it uses for that part: a form factor's own
// standard): each lib: ID and each job source with the same bytes.
const sourcesOf = (rule, part) => (part && rule.sourcesFor ? rule.sourcesFor(part) : rule.sources);
async function ruleSourceIds(rule, job, roots, part = null) {
  const sources = sourcesOf(rule, part), ids = new Set(sources);
  const {entries: found} = await librarySources(roots.libraryRoot, sources);
  for (const entry of found.values()) for (const s of job.sources) if (s.sha256 === entry.sha256) ids.add(s.id);
  return ids;
}

// The kind rules that apply to the part (the form factor's outline and holes, the slot pitch): each instance whose
// position cites a rule's standard, by lib: ID or a job source with its bytes, is measured at its interface node, and
// the board outline against the rule. A rule that does not apply checks nothing.
async function kindRuleIssues({generator, part, instances, models, geometry, job, roots, prints}) {
  const issues = [];
  for (const rule of (generator.kindRules ?? []).filter(r => r.applies(part))) {
    const ids = await ruleSourceIds(rule, job, roots, part), centreOf = id => {
      const node = geometry.byName.get('interface:' + id);
      return node ? [node.world[12] * 1000, node.world[14] * 1000] : null;
    };
    const body = geometry.byName.get('body'), box = body && bounds(geometry.subtree(body).flatMap(n => geometry.vertices(n)));
    if (!box) {
      issues.push('kind rule ' + rule.id + ': model.glb has no body to measure');
      continue;
    }
    const claims = instances.filter(i => (i.evidence?.position?.sources ?? []).some(id => ids.has(id))).map(i => ({id: i.id, centreMm: centreOf(i.id)}));
    const all = instances.map(i => {
      const c = models.get(variantKey(i)).component;
      return {id: i.id, family: c.family, matingRole: c.matingRole, centreMm: centreOf(i.id), footprint: prints.get(i.id) ?? null};
    });
    issues.push(...rule.measure({part, outline: {min: box.min.map(v => v * 1000), max: box.max.map(v => v * 1000)}, claims, instances: all}).issues.map(i => 'kind rule ' + rule.id + ': ' + i));
  }
  return issues;
}

// Older reviews were bound only to the GLB. New reviews also identify the assembly contract they inspected.
export function reviewMatches(review, modelSha256, assetSha256, hasAccessories = false) {
  return !!review && review.modelSha256 === modelSha256 && ((!hasAccessories && review.assetSha256 === undefined) || review.assetSha256 === assetSha256);
}

export function knownIssues(checks, reviews, modelSha256, assetSha256, hasAccessories = false) {
  const latest = reviews.at(-1), review = reviewMatches(latest, modelSha256, assetSha256, hasAccessories) ? latest : null;
  return [...checks.filter(c => c.status === 'fail').flatMap(c => c.issues.map(issue => ({check: c.id, issue}))), ...(review?.issues ?? []).map(i => ({review: review.round, ...i}))];
}

// ---- part_build ----

// A digest of what a build reads from the job, so part_status can tell a stale report.
export async function buildInputs(root) {
  const read = file => readFile(path.join(root, file)).then(hash, () => null), files = {};
  for (const name of await readdir(path.join(root, LAYOUT.components)).catch(() => [])) for (const file of Object.keys(MODEL_LAYOUT)) files[componentFile(name, file)] = await read(componentFile(name, file));
  for (const id of await readdir(path.join(root, LAYOUT.connectors)).catch(() => [])) for (const version of await readdir(path.join(root, LAYOUT.connectors, id)).catch(() => [])) for (const file of ['standard.json', 'core.mjs']) files[LAYOUT.connectors + '/' + id + '/' + version + '/' + file] = await read(LAYOUT.connectors + '/' + id + '/' + version + '/' + file);
  const inputs = {job: await read(LAYOUT.job), part: await read(LAYOUT.part), registrations: await read(LAYOUT.registrations), files};
  const job = await readJob(root);
  if (exportsProductFacts(job.part.kind)) inputs.knowledge = await read(LAYOUT.knowledge);
  return jsonDigest(inputs);
}

export async function partBuild(root, roots) {
  root = path.resolve(root);
  const job = await readJob(root), generator = await loadGenerator(roots.generatorsRoot, job.generator);
  const crops = await recreateCrops(root, job);
  const sourceIssues = [], unavailableSources = new Set();
  for (const source of job.sources) await sourceBytes(root, source).catch(e => {
    sourceIssues.push(e.message);
    unavailableSources.add(source.id);
  });
  const part = await json(path.join(root, LAYOUT.part)).catch(e => Promise.reject(Error(LAYOUT.part + ' is missing or not JSON: ' + e.message)));
  const registrations = {};
  for (const [id, r] of entries(await readRegistrations(root))) {
    if (job.sources.find(s => s.id === id)?.sha256 === r.sourceSha256) registrations[id] = r;
    else sourceIssues.push('registration of ' + id + ' was made from other bytes; register the photo again');
  }
  const connectors = new Map(), models = new Map(), modelIssues = [], conform = [], boxes = new Map(), unknowns = [];
  for (const instance of part.instances ?? []) {
    const key = variantKey(instance);
    if (models.has(key) || modelIssues.some(m => m.key === key)) continue;
    try {
      const resolved = await resolveModel(root, instance.component, roots, job, instance, connectors, registrations), {issues, box} = await conformance(resolved);
      models.set(key, resolved);
      boxes.set(key, box);
      conform.push(...issues);
      sourceIssues.push(...resolved.sourceIssues);
    } catch (e) {
      modelIssues.push({key, issue: e.message});
    }
  }
  // A cited photograph can describe an illustrative pose without dimensioning its bounds.
  const body = structuredClone(part.body ?? {});
  for (const dimension of [body.outlineMm, body.envelopeMm]) {
    if (dimension) dimension.label = dimension.sources?.length && dimension.label !== 'estimated' ? 'drawn' : 'estimated';
  }
  if (!(body.thicknessMm?.value > 0)) {
    body.thicknessMm = {value: DEFAULT_THICKNESS_MM, label: 'estimated'};
    // A part with no PCB (body.pcb false, for example a fan) draws no board, so its thickness only sets the plane.
    if (body.pcb !== false) unknowns.push('body thickness: none given, ' + DEFAULT_THICKNESS_MM + ' mm assumed');
  } else body.thicknessMm.label = body.thicknessMm.sources?.length ? 'drawn' : 'estimated';
  // Placements and labels: an instance is built when its model resolves, has a housing to draw and at places it.
  // A position citing a placing rule's standard is drawn when the rule applies to the part and uses that standard
  // for it (its form factor's), else estimated.
  const ruleIds = new Set(), otherRuleIds = new Set();
  for (const rule of (generator.kindRules ?? []).filter(r => r.placesPositions)) {
    if (rule.applies(part)) for (const id of await ruleSourceIds(rule, job, roots, part)) ruleIds.add(id);
    for (const id of await ruleSourceIds(rule, job, roots)) otherRuleIds.add(id);
  }
  for (const id of ruleIds) otherRuleIds.delete(id);
  const interfaces = [], visualDetails = [], built = [], placedRear = new Set(), boxed = new Map(), placeIssues = [], manualSchema = [];
  for (const instance of part.instances ?? []) {
    const key = variantKey(instance), resolved = models.get(key), row = {id: instance.id, component: instance.component, connector: resolved?.connector.ref ?? null, origin: resolved?.origin ?? null};
    if (instance.lookOnly) visualDetails.push(row);
    else interfaces.push(row);
    if (instance.manual !== undefined && (!words(instance.manual?.locator) || (instance.manual.pins !== undefined && !(Number.isInteger(instance.manual.pins) && instance.manual.pins >= 0)) || (instance.manual.pin1Side !== undefined && !PIN1_SIDES.includes(instance.manual.pin1Side)))) manualSchema.push(instance.id + ': manual needs a locator, pins a whole number and pin1Side one of ' + PIN1_SIDES.join(', ') + ' (the board plane is x, z; +y is the board normal)');
    if (!resolved) Object.assign(row, {position: 'unknown', shape: 'unknown', notBuilt: modelIssues.find(m => m.key === key).issue});
    else if (!resolved.housing || !boxes.get(key)) Object.assign(row, {position: 'unknown', shape: 'unknown', notBuilt: resolved.housing ? 'its model did not build' : resolved.connector.ref + ' is outline-only with no envelope: give look width, depth and height, or a model.mjs'});
    else if (instance.at === undefined && !resolved.relief) Object.assign(row, {position: 'unknown', shape: resolved.shapeLabel, notBuilt: 'no at in ' + LAYOUT.part});
    else {
      try {
        const placed = placeInstance(instance, resolved, boxes.get(key), {registrations, job, ruleIds, otherRuleIds, body});
        if (placed.rear) placedRear.add(instance.id);
        if (placed.boxMm) boxed.set(instance.id, {mm: placed.boxMm, on: placed.on});
        if (instance.photoTop !== undefined && typeof instance.photoTop !== 'boolean') throw Error('photoTop must be true or false');
        if (instance.accessory !== undefined && !words(instance.accessory)) throw Error('accessory must identify the separately supplied item drawn in its loose pose');
        if (instance.cable !== undefined && !words(instance.cable)) throw Error('cable must say what the plug hangs on (its lead and length) and where it is laid');
        if (instance.removable !== undefined && !words(instance.removable)) throw Error('removable must say what the part is and when it comes off (a pick-and-place cap, removed before the CPU goes in)');
        const notes = [placed.why, resolved.overrides.length ? 'job dimensions ' + resolved.overrides.map(o => o.dimension + ' ' + o.valueMm + ' mm (library ' + o.libraryMm + ' mm)').join(', ') : null].filter(Boolean);
        Object.assign(row, {position: placed.label, shape: resolved.shapeLabel, housing: resolved.housing, ...(placed.on ? {placedOn: placed.on} : {}), ...(notes.length ? {note: notes.join('; ')} : {}), ...overlayMarks(resolved)});
        built.push({...instance, placement: placed.placement, photoTop: instance.photoTop ?? resolved.photoTop, placedOn: placed.on ?? null, evidence: {...instance.evidence, identity: instance.evidence?.identity ?? {sources: [], locator: ''}, position: placed.evidence}, labels: {position: placed.label, shape: resolved.shapeLabel}});
      } catch (e) {
        placeIssues.push(instance.id + ': ' + e.message);
        Object.assign(row, {position: 'unknown', shape: resolved.shapeLabel, notBuilt: 'at: ' + e.message});
      }
    }
    if (row.notBuilt) unknowns.push(instance.id + ': ' + row.notBuilt);
    if (instance.inferredContacts) unknowns.push(instance.id + ': ' + instance.inferredContacts.locator);
    for (const u of resolved?.lookUnknowns ?? []) unknowns.push(instance.id + ' ' + u);
  }
  for (const entry of part.unplaced ?? []) {
    interfaces.push({id: entry.id, component: entry.component, position: 'unknown', shape: 'unknown', notBuilt: 'unplaced: ' + entry.hidden});
    unknowns.push(entry.id + ': unplaced, ' + entry.hidden);
  }
  if (!built.length) throw Error('Nothing to build: no instance of ' + LAYOUT.part + ' is placed with a model that resolves; ' + (placeIssues[0] ?? unknowns[0] ?? 'list the instances'));
  // Appearance views without their own registration take the photo's saved registration, checked or not, and are
  // labelled by it; a view whose photo has none is listed and not projected.
  const views = [], appearance = [];
  for (const view of part.appearance?.views ?? []) {
    const r = registrations[view.source];
    if (view.registration) {
      views.push(view);
      appearance.push({id: view.id, source: view.source, target: view.target, registration: 'given in part.json'});
    } else if (!r) unknowns.push('appearance view ' + view.id + ': ' + view.source + ' is not registered, so it is not projected');
    else {
      const boardMm = r.points.slice(0, 4).map(p => p.boardMm);
      views.push({...view, registration: {boardMm, imagePx: boardMm.map(p => projectPoint(r.homography, p))}});
      appearance.push({id: view.id, source: view.source, target: view.target, registration: registrationText(r), ...(r.check?.maxPx != null ? {residualPx: r.check.maxPx} : {}), ...(r.interpolationErrorPx != null ? {interpolationErrorPx: r.interpolationErrorPx} : {})});
    }
  }
  // With no top view, the board top takes the registered top photo (the front view first), as photoTop parts do.
  // Keep the GPU's independent camera reference out of implicit texture and finish selection.
  // An author can explicitly project it. The renderer then reports that it also supplied a texture.
  const reviewId = job.part.kind === 'gpu' && part.appearance?.reviewPhoto?.source;
  const reserved = reviewId ? samePhotoIds(reviewId, job.sources) : new Set();
  const isPhoto = id => !reserved.has(id) && isPartPhoto(job.sources.find(s => s.id === id));
  const photoRegistrations = target => Object.values(registrations).filter(r => r.target === target && isPhoto(r.sourceId)).sort((a, b) => (job.sources.find(s => s.id === b.sourceId)?.view === 'front') - (job.sources.find(s => s.id === a.sourceId)?.view === 'front'));
  if (!views.some(v => v.target === 'top') && photoRegistrations('top').length) {
    const r = photoRegistrations('top')[0], boardMm = r.points.slice(0, 4).map(p => p.boardMm);
    views.push({id: 'top-photo', source: r.sourceId, target: 'top', method: 'by default, the registered top photo projected onto the board top', registration: {boardMm, imagePx: boardMm.map(p => projectPoint(r.homography, p))}});
    appearance.push({id: 'top-photo', source: r.sourceId, target: 'top', default: true, registration: registrationText(r), ...(r.check?.maxPx != null ? {residualPx: r.check.maxPx} : {}), ...(r.interpolationErrorPx != null ? {interpolationErrorPx: r.interpolationErrorPx} : {})});
  }
  // Each registered bottom or edge photo, by default, onto the faces of the photoTop parts toward it.
  for (const target of SIDE_TARGETS) {
    if (views.some(v => v.target === target) || !photoRegistrations(target).length) continue;
    const r = photoRegistrations(target)[0], boardMm = r.points.slice(0, 4).map(p => p.boardMm), id = TARGETS[target].slug + '-photo';
    views.push({id, source: r.sourceId, target, method: 'by default, the registered ' + target + ' photo projected onto the faces of the photoTop parts toward it', registration: {boardMm, imagePx: boardMm.map(p => projectPoint(r.homography, p))}});
    appearance.push({id, source: r.sourceId, target, default: true, registration: registrationText(r), ...(r.check?.maxPx != null ? {residualPx: r.check.maxPx} : {}), ...(r.interpolationErrorPx != null ? {interpolationErrorPx: r.interpolationErrorPx} : {})});
  }
  // How each view is projected, after img2threejs bake_projected_texture.py: a registered photo onto the board's
  // surfaces through UVs (the homography), and what it cannot see left to the roles' finishes.
  for (const a of appearance) Object.assign(a, {projectionMode: 'registered-photo homography to UVs', unseenRegionStrategy: 'leave-unprojected: sides keep their finishes', limitations: 'the photo\'s lighting, shadows and the parallax of tall parts are baked in'});
  const images = new Map();
  for (const view of views) {
    const source = job.sources.find(s => s.id === view.source);
    if (!source || images.has(source.id) || !isPartPhoto(source)) continue;
    const bytes = await sourceBytes(root, source), info = imageInfo(bytes);
    images.set(source.id, {bytes, mimeType: 'image/' + info.format, width: info.width, height: info.height});
  }
  // Per-region evidence: each built instance's region of its photo (its own, the rear one for a rear part, else the
  // top one) gives the albedo and roughness hint its main role takes when the job gives that role no colour.
  const decoded = new Map(), photoEvidence = {};
  const decodedPhoto = async id => {
    if (!decoded.has(id)) decoded.set(id, await sourceBytes(root, job.sources.find(s => s.id === id)).then(decodePng).catch(() => null));
    return decoded.get(id);
  };
  for (const instance of built) {
    const own = instance.placedOn && isPhoto(instance.placedOn) ? registrations[instance.placedOn] : null, rear = placedRear.has(instance.id);
    const r = own && own.target === (rear ? 'rear' : 'top') ? own : photoRegistrations(rear ? 'rear' : 'top')[0], photo = r && await decodedPhoto(r.sourceId);
    const box = models.get(variantKey(instance)).iface.envelope ?? boxes.get(variantKey(instance));
    if (!photo || !box) continue;
    const matrix = placementMatrix(instance.placement), inner = k => [0.15, 0.85].map(f => box.min[k] + f * (box.max[k] - box.min[k]));
    const corners = inner(0).flatMap(x => inner(1).flatMap(y => inner(2).map(z => projectPoint(r.homography, onPlane(r.target, transformPoint(matrix, [x, y, z]))))));
    const found = regionEvidence(photo, [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1])), Math.max(...corners.map(c => c[0])), Math.max(...corners.map(c => c[1]))]);
    if (!found) continue;
    photoEvidence[instance.id] = {sourceId: r.sourceId, locator: 'the central 70% of ' + instance.id + '\'s footprint, px box [' + found.boxPx.join(', ') + '] on ' + r.sourceId, ...found};
    instance.sampled = {hex: found.albedo, finish: found.finishHint};
  }
  if (built.some(i => i.photoTop) && !views.some(v => v.target === 'top')) unknowns.push('photoTop: no registered top photo, so the parts that take it keep their finishes on top');
  const {FINISHES} = await import('../generators/shared/finishes.mjs');
  const taken = [...(part.instances ?? []), ...(part.unplaced ?? [])].map(i => i?.id);
  const looked = await resolveLooks(part.looks, {registrations, job, presets: FINISHES, taken, samplePhoto: async (id, box) => {
    const photo = await decodedPhoto(id);
    return photo && regionEvidence(photo, box);
  }});
  placeIssues.push(...looked.issues);
  unknowns.push(...looked.unknowns);
  const {looks: _looks, ...spec} = part;
  const buildPart = {...spec, body, instances: built, ...(looked.looks.length ? {looks: looked.looks} : {}), ...(part.appearance || views.length ? {appearance: {...part.appearance, views}} : {})};
  if (exportsProductFacts(job.part.kind)) {
    const knowledge = await readJsonOr(path.join(root, LAYOUT.knowledge), {});
    if (Array.isArray(knowledge.facts)) buildPart.facts = knowledge.facts;
  }
  // The library sources part.json cites (a form factor's holes, a rear shield), for asset.json and the library digest.
  const {entries: cited} = await librarySources(roots.libraryRoot, [...citedSourceIds(buildPart)].filter(id => id?.startsWith('lib:')));
  const files = await generator.generate({part: buildPart, partSha256: hash(await readFile(path.join(root, LAYOUT.part))), sources: job.sources, components: models, images, libraries: [...cited.values()], layout: LAYOUT});
  const glb = files[LAYOUT.glb], asset = JSON.parse(files[LAYOUT.asset]), accessories = accessoryCatalog(asset);
  const outputs = [...accessories.map(a => a.glb), ...BUILD_OUTPUTS];
  if (JSON.stringify(Object.keys(files).sort()) !== JSON.stringify([...outputs].sort())) throw Error('Generator ' + job.generator + ' must return exactly ' + outputs.join(', '));
  const loose = new Set(accessories.flatMap(a => a.members));
  const objects = [{file: LAYOUT.glb, owns: id => !loose.has(id)}, ...accessories.map(a => {
    if (hash(files[a.glb]) !== a.sha256) throw Error(a.glb + ' differs from its assembly contract');
    const members = new Set(a.members);
    return {file: a.glb, owns: id => members.has(id)};
  })].map(({file, owns}) => ({file, geometry: readGeometry(files[file]), instances: built.filter(i => owns(i.id)), looks: looked.looks.filter(i => owns(i.id))}));
  const primary = objects[0];
  for (const object of objects) {
    const members = new Set([...object.instances, ...object.looks].map(i => i.id));
    for (const node of object.geometry.nodes) if (/^(look|instance):/.test(node.name ?? '') && !members.delete(node.name.slice(node.name.indexOf(':') + 1)))
      throw Error(object.file + ' has an undeclared or repeated member ' + node.name);
    if (members.size) throw Error(object.file + ' lacks ' + [...members].join(', '));
  }
  // The roles the job left without a colour (grey) or a finish (assumed), read back from the model's material names.
  const {FINISH_NAME} = await import('../generators/shared/finishes.mjs'), unset = new Map();
  for (const {geometry} of objects) for (const node of geometry.nodes) for (const name of geometry.materialNames(node)) {
    const found = FINISH_NAME.exec(name), instance = node.name?.split('/')[0];
    if (!found || (found[2] && found[4] !== 'finish assumed')) continue;
    const component = built.find(i => i.id === instance)?.component ?? null, key = component + ' ' + found[1];
    if (!unset.has(key)) unset.set(key, {component, role: found[1], missing: found[2] ? 'finish (' + found[2] + ' assumed)' : 'hex and finish (neutral grey)', instances: new Set()});
    unset.get(key).instances.add(instance);
  }
  const unsetFinishes = [...unset.values()].map(u => ({...u, instances: [...u.instances].sort()}));

  // The checks.
  const matingInstances = built.filter(i => !i.lookOnly);
  const measured = {contacts: [], frames: []}, manual = {issues: [], reasons: []}, mating = [], clearance = [];
  const prints = new Map();
  for (const object of objects) {
    const {geometry, instances, looks} = object, matingHere = instances.filter(i => !i.lookOnly);
    const measurements = measureInstances({instances: matingHere, models, geometry, asset}), readings = manualIssues({instances: matingHere, models, geometry});
    measured.contacts.push(...measurements.contacts);
    measured.frames.push(...measurements.frames);
    manual.issues.push(...readings.issues);
    manual.reasons.push(...readings.reasons);
    clearance.push(...clearanceIssues({instances, models, geometry, looks, placedRear, rearShield: object === primary ? body.rearShield : null}));
    for (const instance of instances) {
      const footprintMm = footprint(geometry, instance.id);
      if (footprintMm) prints.set(instance.id, footprintMm);
    }
    if (typeof generator.facingIssue === 'function') for (const instance of matingHere) {
      const node = geometry.byName.get('interface:' + instance.id), resolved = models.get(variantKey(instance));
      const issue = node && generator.facingIssue({rear: placedRear.has(instance.id), insertionAxis: resolved.connector.standard.insertionAxis, side: instance.placement.side, normal: transformDirection(node.world, [0, 0, 1])});
      if (issue) mating.push(instance.id + ': ' + issue);
    }
  }
  const registration = [], registrationNa = [];
  for (const r of Object.values(registrations)) {
    if (r.check?.status === 'fail') registration.push(r.sourceId + ': held-out residual ' + r.check.maxPx + ' px at ' + r.check.maxAt + ' exceeds ' + r.check.limitPx + ' px (' + r.check.method + '); ' + (SIDE_TARGETS.includes(r.target) ? 'its sheets are drawn through it' : 'positions read through it are estimated'));
    else if (r.check?.status !== 'pass') registrationNa.push(r.sourceId + ': ' + (r.check?.reason ?? 'no check'));
  }
  const connectorIssues = [...modelIssues.map(m => m.issue)];
  for (const c of connectors.values()) connectorIssues.push(...c.schemaIssues.map(i => c.ref + ': ' + i));
  let format;
  try {
    const issues = [];
    for (const {file} of objects) {
      const report = await validateGlb(files[file]);
      if (report.errors || report.warnings) issues.push(file + ': ' + report.errors + ' errors, ' + report.warnings + ' warnings: ' + report.messages.join('; '));
    }
    format = check('format', issues);
  } catch (e) {
    format = {id: 'format', status: 'not_assessable', reasons: ['the Khronos glTF Validator cannot run (' + e.message + '); run npm ci']};
  }
  const {geometry, instances: attached, looks: attachedLooks} = primary;
  const size = physicalSize({geometry, instances: attached, body, facts: buildPart.facts, toleranceMm: BOX_TOLERANCE_MM});
  const reliefs = new Set(built.filter(i => models.get(variantKey(i))?.relief).map(i => i.id));
  const checks = [
    check('sources', [...new Set(sourceIssues)]), inventoryCheck(part.inventory, interfaces, {nodes: objects.flatMap(o => o.geometry.nodes)}, unavailableSources, generator.assemblyIssues?.(asset)), check('connectors', connectorIssues), check('conformance', conform), check('contacts', measured.contacts), check('frames', measured.frames),
    check('manual', [...manualSchema, ...manual.issues], manual.reasons), check('mating', mating), check('outline', [...placeIssues, ...size.issues, ...outlineIssues({instances: attached, geometry, body, placedRear, prints, reliefs, models, kind: job.part.kind}), ...envelopeIssues({instances: attached, geometry, envelope: body.envelopeMm}), ...boxIssues({instances: built, prints, boxed}), ...lookIssues({looks: attachedLooks, instances: attached, prints, body})]),
    check('clearance', clearance), check('registration', registration, registrationNa), check('kind-rules', await kindRuleIssues({generator, part: buildPart, instances: attached.filter(i => !i.lookOnly), models, geometry, job, roots, prints})), format
  ];
  const count = (key, label) => interfaces.filter(i => i[key] === label).length;
  const confidence = {
    interfaces: interfaces.length, built: matingInstances.length,
    position: Object.fromEntries(LABELS.map(l => [l, count('position', l)])), shape: Object.fromEntries(LABELS.map(l => [l, count('shape', l)])),
    score: round(interfaces.reduce((s, i) => s + ['drawn', 'measured'].includes(i.position) + ['drawn', 'measured'].includes(i.shape), 0) / Math.max(1, 2 * interfaces.length), 3)
  };
  // The library digest: every library file the build used, connectors and their cited sources, by sha256.
  const libraryFiles = {};
  for (const c of connectors.values()) if (c.origin === 'library') Object.assign(libraryFiles, c.files);
  for (const resolved of models.values()) for (const s of resolved.sources) libraryFiles['sources/' + s.file] = s.sha256;
  for (const s of cited.values()) libraryFiles['sources/' + s.file] = s.sha256;
  for (const rule of (generator.kindRules ?? []).filter(r => r.applies(buildPart))) for (const s of (await librarySources(roots.libraryRoot, sourcesOf(rule, buildPart))).entries.values()) libraryFiles['sources/' + s.file] = s.sha256;
  const jobConnectors = [...connectors.values()].filter(c => c.origin === 'job').map(c => ({connector: c.ref, sources: c.standard.sources ?? [], instances: [...interfaces, ...visualDetails].filter(i => i.connector === c.ref).map(i => i.id), shape: 'estimated'}));
  // Each job model's overrides of its connector's dimensions, once per model.
  const overrides = [...new Map([...models.values()].flatMap(m => m.overrides.map(o => [m.name + ' ' + o.dimension, {component: m.name, connector: m.connector.ref, ...o}]))).values()];
  const modelSha256 = hash(glb), assetSha256 = hash(files[LAYOUT.asset]);
  const reviews = (await readJsonOr(path.join(root, LAYOUT.review), {reviews: []})).reviews;
  const report = {
    job: path.basename(root), modelSha256, assetSha256, inputs: await buildInputs(root), library: {digest: jsonDigest(libraryFiles), files: Object.fromEntries(Object.entries(libraryFiles).sort())},
    confidence, checks, ...(size.measurements.length && {sizeMeasurements: size.measurements}), interfaces, ...(visualDetails.length && {visualDetails}), jobConnectors, ...(overrides.length ? {overrides} : {}), ...(appearance.length ? {appearance} : {}), ...(looked.rows.length ? {looks: looked.rows} : {}), unsetFinishes, photoEvidence, unknowns, knownIssues: knownIssues(checks, reviews, modelSha256, assetSha256, !!accessories.length)
  };
  for (const name of outputs) await saveBytes(await confined(root, name, false), files[name]);
  await pruneAccessoryFiles(root, new Set(accessories.map(a => a.glb)));
  await save(await confined(root, LAYOUT.report, false), report);
  const failing = checks.filter(c => c.status === 'fail');
  // The outline's issues are listed in full, so every overlap can be fixed in one pass; the others' first three.
  return {
    passed: !failing.length, built: matingInstances.length, of: interfaces.length, modelSha256, confidence: {score: confidence.score, position: confidence.position, shape: confidence.shape},
    checks: Object.fromEntries(checks.map(c => [c.id, c.status])), failing: failing.flatMap(c => (c.id === 'outline' ? c.issues : c.issues.slice(0, 3)).map(i => c.id + ': ' + i)),
    ...(failing.length ? {failingCounts: Object.fromEntries(failing.map(c => [c.id, c.issues.length]))} : {}),
    unknowns: unknowns.length, unsetFinishes: unsetFinishes.length, photoSampled: Object.keys(photoEvidence).length, jobConnectors: jobConnectors.map(c => c.connector), crops: crops.length ? crops.length + ' recreated' : undefined, report: LAYOUT.report,
    next: failing.length ? 'fix what you can and part_build again; what stays failing goes to the reviewer as known issues' : 'part_render, then the reviewer'
  };
}

// Job models: each board's own model of one part, at spec/components/<name>/ (paths.mjs MODEL_LAYOUT). component.json
// names the standard it implements and that standard's params, and adds what varies from board to board: the look
// dimensions, each citing a photo_measure record or a drawing in resources/, the colours, each citing the photo it
// was read from, and the housing features seen. model.mjs exports build({params, dims, look, colors, core}), which
// draws the housing with '#kernel/1/...' only; it is passed the standard's core (contacts, mating face, envelope,
// landmarks and optionally buildCore) and dimensions, so it never imports the standard by path. The conformance gate
// compares every built model with its standard (standards.mjs conformanceIssues). part.json instances pin a model by
// name, and one model is placed as many times as the board has that part.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {confined, hash, json} from './job-files.mjs';
import {librarySources} from './sources.mjs';
import {readGeometry} from './glb-reader.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {DIMENSION_SOURCE_TIERS, dimensionSourceIssue, lowestTier, photoMeasureRecord} from './policies.mjs';
import {codeIssues, conformanceIssues, exportGlb, forbiddenImports, frameQuaternion, jsonDigest, resolveStandard, standardInterface, validateParams} from './standards.mjs';
import {LAYOUT, MODEL_LAYOUT, componentFile, dimensionFile} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';

export const MODEL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const MODEL_KEYS = ['implements', 'title', 'params', 'look', 'colors', 'housingProfile'];
const words = v => typeof v === 'string' && v.trim() !== '';
const entries = value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : []);

// The tier of each look dimension and why any is refused: one citing a photo_measure record of this job
// (evidence/measurements/dimensions/<name>.json) is T1 and lies within the record's distance and uncertainty; one
// citing a job receipt takes the tier of its kind (a drawing, CAD or standard gives T2). A refused dimension is T0.
async function lookEvidence(root, state, look) {
  const issues = [], tiers = {}, receipts = new Map((state?.sources ?? []).map(s => [s.id, s]));
  for (const [name, d] of entries(look)) {
    const where = 'look ' + name;
    tiers[name] = 'T0';
    if (!NAME.test(name)) issues.push(where + ' must be a camelCase name, so model.mjs reads it as look.' + name);
    if (!(Number.isFinite(d?.valueMm) && d.valueMm > 0)) {
      issues.push(where + ' needs valueMm > 0');
      continue;
    }
    if ((d.measurement === undefined) === (d.sourceId === undefined)) {
      issues.push(where + ' cites either measurement, a photo_measure record in ' + LAYOUT.dimensions + '/, or sourceId and locator, a drawing in ' + LAYOUT.resources + '/');
      continue;
    }
    if (d.measurement !== undefined) {
      let bytes = null;
      try {
        bytes = await readFile(await confined(root, dimensionFile(d.measurement)));
      } catch {}
      const {record, issues: malformed} = bytes ? photoMeasureRecord(bytes) : {record: null, issues: []};
      if (!bytes) issues.push(where + ' cites measurement ' + d.measurement + ', which is not in ' + LAYOUT.dimensions + '/; measure it with photo_measure');
      else if (!record || malformed.length) issues.push(where + ' cites ' + dimensionFile(d.measurement) + ', which is not a photo_measure record');
      else if (Math.abs(d.valueMm - record.distanceMm) > record.uncertaintyMm + 1e-9) issues.push(where + ' is ' + d.valueMm + ' mm, outside measurement ' + d.measurement + ', which measures ' + record.distanceMm + ' ± ' + record.uncertaintyMm + ' mm');
      else tiers[name] = DIMENSION_SOURCE_TIERS.physical_measurement;
      continue;
    }
    const receipt = receipts.get(d.sourceId);
    if (!receipt) issues.push(where + ' cites unknown source receipt ' + d.sourceId);
    else if (!words(d.locator)) issues.push(where + ' needs the locator of the value in ' + d.sourceId);
    else {
      const refused = dimensionSourceIssue(receipt.kind, receipt.id, where);
      if (refused) issues.push(refused + (receipt.kind === 'manufacturer_photo' ? '; measure the photo with photo_measure' : ''));
      else tiers[name] = DIMENSION_SOURCE_TIERS[receipt.kind];
    }
  }
  return {issues, tiers};
}

// The component.json rules that need only the job's receipts: colours read from photos, and the housing features
// seen, each with the receipts it was seen in and the node that models it, or null.
function modelSchemaIssues(model, state) {
  const issues = [], receipts = new Map((state?.sources ?? []).map(s => [s.id, s]));
  for (const key of Object.keys(model)) if (!MODEL_KEYS.includes(key)) issues.push('component.json key ' + key + ' is not one of ' + MODEL_KEYS.join(', '));
  for (const key of ['look', 'colors']) if (model[key] !== undefined && (!model[key] || typeof model[key] !== 'object' || Array.isArray(model[key]))) issues.push(key + ' must be an object');
  for (const [name, c] of entries(model.colors)) {
    if (!NAME.test(name)) issues.push('colour ' + name + ' must be a camelCase name, so model.mjs reads it as colors.' + name);
    if (typeof c?.hex !== 'string' || !HEX.test(c.hex)) issues.push('colour ' + name + ' needs hex #rrggbb');
    const receipt = receipts.get(c?.sourceId);
    if (!receipt || receipt.kind !== 'manufacturer_photo' || !words(c?.locator)) issues.push('colour ' + name + ' needs sourceId, the manufacturer_photo receipt it was read from, and a locator');
  }
  const features = model.housingProfile?.features;
  if (!Array.isArray(features)) issues.push('housingProfile.features must list every housing feature seen, [{name, seenIn, modelledAs}]');
  const names = new Set();
  (Array.isArray(features) ? features : []).forEach((f, index) => {
    const seen = Array.isArray(f?.seenIn) && f.seenIn.length > 0 && f.seenIn.every(id => receipts.has(id));
    const modelled = f?.modelledAs === null || words(f?.modelledAs);
    if (!words(f?.name) || !seen || !modelled) issues.push('housing feature ' + (words(f?.name) ? f.name : index + 1) + ' needs name, seenIn [job source receipt IDs] and modelledAs, a node of the model or null');
    else if (names.has(f.name)) issues.push('housing feature ' + f.name + ' is listed twice');
    names.add(f?.name);
  });
  return issues;
}

// A job model resolved for the build, in the shape the generator, the contract and the gates read:
//   component: the interface (family, matingRole, gender, pinoutRequired, contacts.pinout and keying, from the
//              standard), shapeTier (the lower of the standard's tier and the look dimensions' tiers), interfaceTier
//              (the standard's), the standard's dimension table and its insertion axis;
//   mating:    build() and expected(), in the standard frame; the mating frame turns +Z onto the insertion axis;
//   landmarks: the standard's, {landmarks, issues};
//   standardIssues: why the standard cannot ship (the standards gate); modelIssues: the component.json and model.mjs
//              rules (the conformance gate, with the measured conformance).
// Throws when the model cannot be built: an unknown name or standard, invalid params, a forbidden import.
export async function resolveModel(root, name, {libraryRoot}, state) {
  if (typeof name !== 'string' || !MODEL_NAME.test(name)) throw Error('An instance component names a job model, a directory under ' + LAYOUT.components + '/ of lowercase letters, digits and dashes: ' + name);
  let model, source;
  try {
    model = await json(await confined(root, componentFile(name, 'component')));
    source = await readFile(await confined(root, componentFile(name, 'model')));
  } catch (e) {
    throw Error('Unknown job model ' + name + ': write ' + componentFile(name, 'component') + ' and ' + componentFile(name, 'model') + (e.code === 'ENOENT' ? '' : ' (' + e.message + ')'));
  }
  if (!model || typeof model !== 'object' || Array.isArray(model)) throw Error(componentFile(name, 'component') + ' must be a JSON object');
  const standard = await resolveStandard({libraryRoot}, model.implements);
  const params = model.params ?? {};
  const paramIssues = validateParams(standard.standard.params, params);
  if (paramIssues.length) throw Error(componentFile(name, 'component') + ' params are invalid for ' + standard.ref + ': ' + paramIssues.join('; '));
  const iface = standardInterface(standard, params);
  if (iface.issues.length) throw Error(standard.ref + ' ' + JSON.stringify(params) + ' breaks its own interface: ' + iface.issues.join('; '));
  const text = source.toString('utf8'), modelSha256 = hash(source);
  const forbidden = forbiddenImports(text, MODEL_LAYOUT.model);
  if (forbidden.length) throw Error(name + ': ' + forbidden.join('; '));
  // A job anywhere on disk: the resolve hook resolves the model's '#kernel/...' imports from the repository.
  registerResolveHooks();
  const module = await import(pathToFileURL(await confined(root, componentFile(name, 'model'))).href + '?sha256=' + modelSha256);
  if (typeof module.build !== 'function') throw Error(componentFile(name, 'model') + ' must export build({params, dims, look, colors, core})');
  const look = await lookEvidence(root, state, model.look);
  const sources = await librarySources({libraryRoot}, standard.standard.sources ?? []);
  const s = standard.standard, axis = s.insertionAxis;
  const input = Object.freeze({
    params: Object.freeze(structuredClone(params)), dims: standard.dims, core: standard.core,
    look: Object.freeze(Object.fromEntries(entries(model.look).map(([k, d]) => [k, d?.valueMm]))),
    colors: Object.freeze(Object.fromEntries(entries(model.colors).map(([k, c]) => [k, c?.hex])))
  });
  const frame = {positionMm: [0, 0, 0], quaternion: frameQuaternion(axis)};
  const positions = iface.expected.positions.map(p => p.position);
  return {
    name, ref: name, model, module, params, iface, landmarks: iface.landmarks, standard,
    component: {
      family: s.family, matingRole: s.matingRole, gender: s.gender, pinoutRequired: s.pinoutRequired, contacts: s.pinout ? {pinout: s.pinout} : {}, keying: s.keying ?? null,
      shapeTier: lowestTier([standard.tier, ...Object.values(look.tiers)]), interfaceTier: standard.tier, implements: standard.ref,
      dimensions: Object.fromEntries(Object.entries(s.dimensions).map(([k, d]) => [k, {value: d.valueMm, toleranceMm: d.toleranceMm, source: d.source}])),
      frame: {insertionAxis: axis}
    },
    mating: {
      build() {
        const object3d = module.build(input);
        if (!object3d?.isObject3D) throw Error(componentFile(name, 'model') + ' build() must return a three.js object, the model\'s group');
        return {object3d, contacts: [...positions], frame: structuredClone(frame), keepOut: []};
      },
      expected: () => structuredClone(iface.expected)
    },
    sources: [...sources.entries].map(([id, entry]) => ({...entry, id})),
    componentSha256: jsonDigest(model), modelSha256, releaseSha256: standard.releaseSha256,
    standardIssues: [...standard.issues, ...sources.issues.map(i => standard.ref + ': ' + i)],
    modelIssues: [...modelSchemaIssues(model, state), ...look.issues, ...codeIssues(text, {file: MODEL_LAYOUT.model, table: 'component.json look'})]
  };
}

// The conformance gate of one resolved model: its component.json and model.mjs rules, then the model built twice,
// exported and read back, which must give the same bytes and conform to its standard within the standard's
// tolerance, with a node for every modelled housing feature. Each issue names the model.
export async function conformance(resolved) {
  const issues = [...resolved.modelIssues];
  let bytes;
  try {
    bytes = await exportGlb(resolved.mating.build().object3d);
    if (!(await exportGlb(resolved.mating.build().object3d)).equals(bytes)) issues.push('building twice gave different GLB bytes; build() is not pure');
  } catch (e) {
    return [...issues, 'build() failed: ' + e.message].map(i => resolved.name + ': ' + i);
  }
  const geometry = readGeometry(bytes), {standard} = resolved;
  issues.push(...conformanceIssues({geometry, iface: resolved.iface, toleranceMm: standard.toleranceMm, axis: standard.standard.insertionAxis}));
  for (const f of resolved.model.housingProfile?.features ?? []) {
    if (typeof f?.modelledAs === 'string' && !geometry.byName.has(f.modelledAs)) issues.push('housing feature ' + f.name + ': node ' + f.modelledAs + ' is not in the model');
  }
  return issues.map(i => resolved.name + ': ' + i);
}

// Whether a model is keyed for the review rubric and one part per verdict: its standard states a keying or has
// landmarks, or its landmarks cannot be read.
export function modelKeyed(resolved) {
  const keying = statedKeying(resolved.component, resolved.iface.expected);
  return (keying !== null && keying !== 'none') || resolved.landmarks.landmarks.length > 0 || resolved.landmarks.issues.length > 0;
}

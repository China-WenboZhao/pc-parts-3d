// Job models: each board's own model of one part, at spec/components/<name>/ (paths.mjs MODEL_LAYOUT). component.json
// names the standard it implements and that standard's params, and adds what varies from board to board: the look
// dimensions, each citing a photo_measure record or a drawing in resources/, the colours, each citing the photo it
// was read from, and the housing features seen. model.mjs exports build({params, dims, look, colors, core}), which
// draws the housing with '#shapes/...' only; it is passed the standard's core (contacts, mating face, envelope,
// landmarks and optionally buildCore) and dimensions, so it never imports the standard by path. The conformance gate
// compares every built model with its standard (standards.mjs conformanceIssues). part.json instances pin a model by
// name, and one model is placed as many times as the board has that part. An instance may give params of its own
// (effectiveParams), so one model serves several variants: it is resolved, built and checked once per variant.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {confined, hash, json} from './job-files.mjs';
import {librarySources, measurementReceipt} from './sources.mjs';
import {readGeometry} from './glb-reader.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {tierIndex} from '../generators/shared/tiers.mjs';
import {DIMENSION_SOURCE_TIERS, dimensionSourceIssue, lowestTier, photoMeasureRecord} from './policies.mjs';
import {OUTLINE_ONLY_UNKNOWN as OUTLINE_ONLY_REASON, OUTLINE_ONLY_UPGRADE} from './tiers.mjs';
import {codeIssues, conformanceIssues, exportGlb, forbiddenImports, frameQuaternion, isOutlineOnly, jsonDigest, resolveStandard, standardInterface, validateParams} from './standards.mjs';
import {LAYOUT, MODEL_LAYOUT, componentFile, dimensionFile} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {UNCHECKED} from './registration.mjs';

export const MODEL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const MODEL_KEYS = ['implements', 'title', 'params', 'look', 'colors', 'housingProfile'];
const words = v => typeof v === 'string' && v.trim() !== '';
const entries = value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : []);

// The tier of each look dimension and why any is refused: one citing a photo_measure record of this job
// (evidence/measurements/dimensions/<name>.json) is T1 and lies within the record's distance and uncertainty; one
// citing a job receipt takes the tier of its kind (a drawing, CAD or standard gives T2), and a physical_measurement
// receipt counts only as the job's own photo_measure record, within its distance (measurementReceipt). A refused
// dimension is T0.
// A look dimension no photo or drawing gives is {valueMm, unknown: "<why>"}: missing evidence lowers the tier and is
// recorded, so it is T0 and listed in notAssessable, as is one measured through a registration accepted without the
// blind cross-check, which takes one tier lower than T1. notAssessable: [{check: 'dimension', reason}].
async function lookEvidence(root, state, look) {
  const issues = [], tiers = {}, notAssessable = [], receipts = new Map((state?.sources ?? []).map(s => [s.id, s]));
  const outside = (where, valueMm, name, record) => (Math.abs(valueMm - record.distanceMm) > record.uncertaintyMm + 1e-9 ? where + ' is ' + valueMm + ' mm, outside measurement ' + name + ', which measures ' + record.distanceMm + ' ± ' + record.uncertaintyMm + ' mm' : null);
  const unchecked = (name, record) => {
    if (record?.basis !== UNCHECKED) return false;
    notAssessable.push({check: 'dimension', reason: 'look ' + name + ' is measured through registration ' + record.registrationId + ', accepted without the blind cross-check'});
    return true;
  };
  for (const [name, d] of entries(look)) {
    const where = 'look ' + name;
    tiers[name] = 'T0';
    if (!NAME.test(name)) issues.push(where + ' must be a camelCase name, so model.mjs reads it as look.' + name);
    if (!(Number.isFinite(d?.valueMm) && d.valueMm > 0)) {
      issues.push(where + ' needs valueMm > 0');
      continue;
    }
    if (d.unknown !== undefined) {
      if (!words(d.unknown) || d.measurement !== undefined || d.sourceId !== undefined) issues.push(where + ' is unknown: give unknown, why no photo or drawing gives it, and cite neither a measurement nor a source');
      else notAssessable.push({check: 'dimension', reason: where + ' is unknown: ' + d.unknown});
      continue;
    }
    if ((d.measurement === undefined) === (d.sourceId === undefined)) {
      issues.push(where + ' cites either measurement, a photo_measure record in ' + LAYOUT.dimensions + '/, or sourceId and locator, a drawing in ' + LAYOUT.resources + '/; or, when no photo or drawing gives it, says why as unknown');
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
      else if (outside(where, d.valueMm, d.measurement, record)) issues.push(outside(where, d.valueMm, d.measurement, record));
      else if (!unchecked(name, record)) tiers[name] = DIMENSION_SOURCE_TIERS.physical_measurement;
      continue;
    }
    const receipt = receipts.get(d.sourceId);
    if (!receipt) issues.push(where + ' cites unknown source receipt ' + d.sourceId);
    else if (!words(d.locator)) issues.push(where + ' needs the locator of the value in ' + d.sourceId);
    else {
      const refused = dimensionSourceIssue(receipt.kind, receipt.id, where);
      const measured = refused ? {} : await measurementReceipt(root, receipt);
      if (refused) issues.push(refused + (receipt.kind === 'manufacturer_photo' ? '; measure the photo with photo_measure' : ''));
      else if (measured.issue) issues.push(where + ': ' + measured.issue);
      else if (measured.record && outside(where, d.valueMm, measured.record.name, measured.record)) issues.push(outside(where, d.valueMm, measured.record.name, measured.record));
      else if (!unchecked(name, measured.record)) tiers[name] = DIMENSION_SOURCE_TIERS[receipt.kind];
    }
  }
  return {issues, tiers, notAssessable};
}

// The job receipts a job model's look dimensions cite at T2 or better: those whose kind gives the tier, a drawing, CAD
// or a standard, which no tool can check. The reviewer confirms each is what its kind says in the model's housing
// verdict (rubric R-SOURCE-1); a no fails the housing. model: component.json. Returns [{id, kind, title, file, url,
// origin, dimensions: ['look <name> at <locator>']}], by ID. No model.mjs is loaded.
export async function dimensionSources(root, state, model) {
  const {tiers} = await lookEvidence(root, state, model?.look);
  const receipts = new Map((state?.sources ?? []).map(s => [s.id, s])), found = new Map();
  for (const [name, d] of entries(model?.look)) {
    const receipt = receipts.get(d?.sourceId);
    if (!receipt || tierIndex(tiers[name]) < tierIndex('T2')) continue;
    if (!found.has(receipt.id)) found.set(receipt.id, {id: receipt.id, kind: receipt.kind, title: receipt.title ?? null, file: receipt.file, url: receipt.url ?? null, origin: receipt.origin ?? null, dimensions: []});
    found.get(receipt.id).dimensions.push('look ' + name + ' at ' + d.locator);
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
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

// The params a job model builds with for one instance: its component.json params, which the standard must accept on
// their own, then the params the instance gives in part.json, if any, each of which the standard must declare with a
// value of its type or enum. Returns {params} or {issue}, why they are refused.
export function effectiveParams(name, model, standard, instance) {
  const declared = standard.standard.params, own = model.params ?? {};
  const modelIssues = validateParams(declared, own);
  if (modelIssues.length) return {issue: componentFile(name, 'component') + ' params are invalid for ' + standard.ref + ': ' + modelIssues.join('; ')};
  const given = instance?.params;
  if (given === undefined) return {params: own};
  const where = instance.id + ' params ' + JSON.stringify(given);
  if (!given || typeof given !== 'object' || Array.isArray(given)) return {issue: where + ' must be an object of ' + standard.ref + ' params'};
  const params = {...own, ...given}, issues = validateParams(declared, params);
  return issues.length ? {issue: where + ' are invalid for ' + standard.ref + ': ' + issues.join('; ')} : {params};
}

// A job model resolved for the build, in the shape the generator, the contract and the gates read:
//   component: the interface (family, matingRole, gender, pinoutRequired, contacts.pinout and keying, from the
//              standard), shapeTier (the lower of the standard's tier and the look dimensions' tiers), interfaceTier
//              (the standard's), the standard's dimension table and its insertion axis;
//   mating:    build() {object3d, frame}, frame() and expected(), in the standard frame; the mating frame turns +Z
//              onto the insertion axis;
//   landmarks: the standard's, {landmarks, issues};
//   standardIssues: why the standard cannot ship (the standards gate); modelIssues: the component.json and model.mjs
//              rules (the conformance gate, with the measured conformance);
//   label:     the name the conformance issues of the built geometry give, the instance's variantKey.
// instance: the part.json instance whose params the model builds with, or none for component.json's params alone.
// Throws when the model cannot be built: an unknown name or standard, invalid params, a forbidden import.
export async function resolveModel(root, name, {libraryRoot}, state, instance = null) {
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
  const {params, issue} = effectiveParams(name, model, standard, instance);
  if (issue) throw Error(issue);
  const iface = standardInterface(standard, params);
  if (iface.issues.length) throw Error(standard.ref + ' ' + JSON.stringify(params) + ' breaks its own interface: ' + iface.issues.join('; '));
  const text = source.toString('utf8'), modelSha256 = hash(source);
  const forbidden = forbiddenImports(text, MODEL_LAYOUT.model);
  if (forbidden.length) throw Error(name + ': ' + forbidden.join('; '));
  // A job anywhere on disk: the resolve hook resolves the model's '#shapes/...' imports from the repository.
  registerResolveHooks();
  const module = await import(pathToFileURL(await confined(root, componentFile(name, 'model'))).href + '?sha256=' + modelSha256);
  if (typeof module.build !== 'function') throw Error(componentFile(name, 'model') + ' must export build({params, dims, look, colors, core})');
  const look = await lookEvidence(root, state, model.look);
  const sources = await librarySources({libraryRoot}, standard.standard.sources ?? []);
  const s = standard.standard, axis = s.insertionAxis, outline = isOutlineOnly(s);
  // An outline-only standard gives no housing, so this board's photos give all of it: every look dimension cites a
  // photo_measure record (T1) or is recorded unknown, and there is at least one.
  const outlineIssues = !outline ? [] : !entries(model.look).length
    ? [s.id + '@' + s.version + ' is outline-only, so the housing comes from this board\'s photos: give look dimensions, each measured with photo_measure']
    : entries(model.look).filter(([, d]) => d?.sourceId !== undefined).map(([name]) => 'look ' + name + ' cites a source receipt, but ' + s.id + '@' + s.version + ' is outline-only: measure every housing dimension on this board\'s photos with photo_measure');
  const input = Object.freeze({
    params: Object.freeze(structuredClone(params)), dims: standard.dims, core: standard.core,
    look: Object.freeze(Object.fromEntries(entries(model.look).map(([k, d]) => [k, d?.valueMm]))),
    colors: Object.freeze(Object.fromEntries(entries(model.colors).map(([k, c]) => [k, c?.hex])))
  });
  const frame = {positionMm: [0, 0, 0], quaternion: frameQuaternion(axis)};
  return {
    name, label: instance?.params === undefined ? name : variantKey(instance), model, params, iface, landmarks: iface.landmarks, standard,
    component: {
      family: s.family, matingRole: s.matingRole, gender: s.gender, pinoutRequired: s.pinoutRequired, contacts: s.pinout ? {pinout: s.pinout} : {}, keying: s.keying ?? null,
      shapeTier: lowestTier([standard.tier, ...Object.values(look.tiers)]), interfaceTier: standard.tier, implements: standard.ref,
      // An outline-only standard: the contact count its source gives, and why its contacts stay unknown.
      ...(outline ? {outlineOnly: {contactCount: s.outlineOnly.contactCount ?? 0, reason: OUTLINE_ONLY_REASON, upgrade: OUTLINE_ONLY_UPGRADE}} : {}),
      // The look dimensions that are not assessable: unknown, or measured through a registration with no cross-check.
      notAssessable: look.notAssessable,
      dimensions: Object.fromEntries(Object.entries(s.dimensions ?? {}).map(([k, d]) => [k, {value: d.valueMm, toleranceMm: d.toleranceMm, source: d.source}])),
      frame: {insertionAxis: axis}
    },
    mating: {
      build() {
        const object3d = module.build(input);
        if (!object3d?.isObject3D) throw Error(componentFile(name, 'model') + ' build() must return a three.js object, the model\'s group');
        return {object3d, frame: structuredClone(frame)};
      },
      frame: () => structuredClone(frame),
      expected: () => structuredClone(iface.expected)
    },
    sources: [...sources.entries].map(([id, entry]) => ({...entry, id})),
    componentSha256: jsonDigest(model), modelSha256, releaseSha256: standard.releaseSha256,
    standardIssues: [...standard.issues, ...sources.issues.map(i => standard.ref + ': ' + i)],
    modelIssues: [...modelSchemaIssues(model, state), ...look.issues, ...outlineIssues, ...codeIssues(text, {file: MODEL_LAYOUT.model, table: 'component.json look'})]
  };
}

// The conformance gate of one resolved model: its component.json and model.mjs rules, then the model built twice with
// its params, exported and read back, which must give the same bytes and conform to its standard with those params
// within the standard's tolerance, with a node for every modelled housing feature. The rules' issues name the model,
// the built geometry's its label, so each variant of a model is checked and named on its own.
export async function conformance(resolved) {
  const rules = resolved.modelIssues.map(i => resolved.name + ': ' + i), issues = [];
  let bytes;
  try {
    bytes = await exportGlb(resolved.mating.build().object3d);
    if (!(await exportGlb(resolved.mating.build().object3d)).equals(bytes)) issues.push('building twice gave different GLB bytes; build() is not pure');
  } catch (e) {
    return [...rules, resolved.label + ': build() failed: ' + e.message];
  }
  const geometry = readGeometry(bytes), {standard} = resolved;
  issues.push(...conformanceIssues({geometry, iface: resolved.iface, toleranceMm: standard.toleranceMm, axis: standard.standard.insertionAxis}));
  for (const f of resolved.model.housingProfile?.features ?? []) {
    if (typeof f?.modelledAs === 'string' && !geometry.byName.has(f.modelledAs)) issues.push('housing feature ' + f.name + ': node ' + f.modelledAs + ' is not in the model');
  }
  return [...rules, ...issues.map(i => resolved.label + ': ' + i)];
}

// Whether a model is keyed for the review rubric and one part per verdict: its standard states a keying or has
// landmarks, or its landmarks cannot be read.
export function modelKeyed(resolved) {
  const keying = statedKeying(resolved.component, resolved.iface.expected);
  return (keying !== null && keying !== 'none') || resolved.landmarks.landmarks.length > 0 || resolved.landmarks.issues.length > 0;
}

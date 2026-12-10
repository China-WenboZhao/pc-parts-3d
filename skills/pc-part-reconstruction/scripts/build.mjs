// part_build: resolve part.json's job models and the standards they implement, run the job's generator on the placed
// instances, read model.glb back and run every check, and write output/report.json with each interface's position
// and shape label, each check as pass, fail or not_assessable with its reason, and the unknowns. Missing evidence
// lowers a label and is listed; only a failed check keeps the job from being done. No three.js at import: the
// generator, the standards and the job models load it when part_build runs.
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, jsonDigest, readJsonOr, saveBytes, save, confined, imageInfo, words} from './files.mjs';
import {readJob, sourceBytes, librarySources, DRAWING_KINDS} from './sources.mjs';
import {readMarks, readRegistrations, recreateCrops, measureCorners, measureDistance, axisDifference, judgeLandmark} from './photo.mjs';
import {resolveStandard, standardInterface, conformanceIssues, codeIssues, forbiddenImports, validateParams, frameQuaternion, exportGlb, isOutlineOnly, interfaceKeyed, standardFiles, parseStandardRef} from './standards.mjs';
import {readGeometry, contactCentres, bounds, measureContactGrid, compareFrames, placementMatrix, interfaceFrameMatrix, scaleMatrix, fromTRS, invertRigid, transformPoint, validateGlb, DEFAULT_TOLERANCE_MM} from './glb.mjs';
import {LAYOUT, BUILD_OUTPUTS, MODEL_LAYOUT, componentFile} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {onPlane, projectPoint} from '../generators/shared/appearance.mjs';
import {lowestLabel, LABELS} from '../generators/shared/contract.mjs';

export const MODEL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const NAME = /^[a-z][A-Za-z0-9]*$/, HEX = /^#[0-9a-fA-F]{6}$/;
const MODEL_KEYS = ['implements', 'title', 'params', 'look', 'colors', 'housingProfile'];
// The board thickness part_build assumes when part.json gives none, labelled estimated: a common PCB thickness.
export const DEFAULT_THICKNESS_MM = 1.6;
const POSITION_TOLERANCE_MM = 0.01, ROTATION_TOLERANCE_DEG = 0.01;
const entries = value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : []);
const round = (v, places = 4) => Math.round(v * 10 ** places) / 10 ** places;

// <generatorsRoot>/<id>/generate.mjs exports generator {id, version}, generate(input) and optionally kindRules,
// checkPoints and checkPointPositions.
export async function loadGenerator(generatorsRoot, id) {
  registerResolveHooks();
  const module = await import(pathToFileURL(path.join(generatorsRoot, id, 'generate.mjs')).href).catch(e => Promise.reject(Error('Cannot load generator ' + id + ': ' + e.message)));
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// The kind rules' check-point sets with where their standard puts each point: [{subject, view, count, what, points}].
export async function kindCheckSets(root, {generatorsRoot, libraryRoot}, job = null) {
  job ??= await readJob(root);
  const generator = await loadGenerator(generatorsRoot, job.generator), part = await readJsonOr(path.join(root, LAYOUT.part), {});
  const roles = await modelRoles(root, part, libraryRoot);
  const mounts = (part.instances ?? []).filter(i => roles.get(i?.component) === 'mount').length;
  const sets = typeof generator.checkPoints === 'function' ? generator.checkPoints(part, {mounts}) : [];
  const positions = typeof generator.checkPointPositions === 'function' ? generator.checkPointPositions(part) : [];
  return sets.map(set => ({...set, points: positions.find(p => p.subject === set.subject)?.points ?? []}));
}

// The matingRole of each job model's standard, read from the JSON files alone: Map model name -> role.
async function modelRoles(root, part, libraryRoot) {
  const roles = new Map();
  for (const name of new Set((part.instances ?? []).map(i => i?.component).filter(n => typeof n === 'string' && MODEL_NAME.test(n)))) {
    try {
      const {id, version} = parseStandardRef((await json(path.join(root, componentFile(name, 'component')))).implements);
      roles.set(name, (await json(path.join(libraryRoot, 'standards', id, version, 'standard.json'))).matingRole);
    } catch {}
  }
  return roles;
}

// The params a model builds with for one instance: component.json's, then the instance's own, each declared by the
// standard. {params} or {issue}.
export function effectiveParams(name, model, standard, instance) {
  const declared = standard.standard.params, own = model.params ?? {};
  const modelIssues = validateParams(declared, own);
  if (modelIssues.length) return {issue: componentFile(name, 'component') + ' params are invalid for ' + standard.ref + ': ' + modelIssues.join('; ')};
  if (instance?.params === undefined) return {params: own};
  const params = {...own, ...instance.params}, issues = validateParams(declared, params);
  return issues.length ? {issue: instance.id + ' params ' + JSON.stringify(instance.params) + ' are invalid for ' + standard.ref + ': ' + issues.join('; ')} : {params};
}

// ---- Look dimensions and the job model rules ----

// Each look dimension's label and why any is refused. {valueMm, mark: <look mark id>} is measured when the mark's
// photo is registered (estimated through an unchecked registration) and must lie within the measured distance and
// its uncertainty; {valueMm, sourceId, locator} is drawn from a drawing, CAD, standard or manual, else estimated;
// {valueMm, unknown: "<why>"} is estimated and listed.
function lookEvidence(look, {job, marks, registrations}) {
  const issues = [], labels = {}, unknowns = [];
  for (const [name, d] of entries(look)) {
    const where = 'look ' + name;
    labels[name] = 'estimated';
    if (!NAME.test(name) || !(d?.valueMm > 0)) {
      issues.push(where + ' needs a camelCase name and valueMm > 0');
      continue;
    }
    if (words(d.unknown)) unknowns.push(where + ': ' + d.unknown);
    else if (d.mark !== undefined) {
      const mark = marks.find(m => m.id === d.mark), registration = mark && registrations[mark.sourceId];
      if (mark?.purpose !== 'look' || !mark.imagePx) issues.push(where + ' cites ' + d.mark + ', which is not a look mark');
      else if (!registration || registration.sourceSha256 !== mark.sourceSha256) unknowns.push(where + ': ' + mark.sourceId + ' is not registered, so mark ' + d.mark + ' cannot be measured');
      else {
        const m = measureDistance(registration, mark.imagePx);
        if (Math.abs(d.valueMm - m.distanceMm) > m.uncertaintyMm + 1e-9) issues.push(where + ' is ' + d.valueMm + ' mm, but mark ' + d.mark + ' measures ' + m.distanceMm + ' ± ' + m.uncertaintyMm + ' mm');
        else labels[name] = registration.basis === 'checked' ? 'measured' : 'estimated';
      }
    } else if (d.sourceId !== undefined && words(d.locator)) {
      const source = job.sources.find(s => s.id === d.sourceId);
      if (!source) issues.push(where + ' cites unknown source ' + d.sourceId);
      else if ([...DRAWING_KINDS, 'manufacturer_manual'].includes(source.kind)) labels[name] = 'drawn';
    } else issues.push(where + ' cites a look mark, or a sourceId and locator, or says why it is unknown');
  }
  return {issues, labels, unknowns};
}

function modelSchemaIssues(model, job) {
  const issues = Object.keys(model).filter(key => !MODEL_KEYS.includes(key)).map(key => 'component.json key ' + key + ' is not one of ' + MODEL_KEYS.join(', '));
  for (const [name, c] of entries(model.colors)) {
    if (!NAME.test(name) || !HEX.test(c?.hex ?? '')) issues.push('colour ' + name + ' needs a camelCase name and hex #rrggbb');
    if (job.sources.find(s => s.id === c?.sourceId)?.kind !== 'manufacturer_photo' || !words(c?.locator)) issues.push('colour ' + name + ' needs sourceId, the photo it was read from, and a locator');
  }
  const features = model.housingProfile?.features;
  if (features !== undefined && !Array.isArray(features)) issues.push('housingProfile.features must list the housing features seen, [{name, seenIn, modelledAs}]');
  for (const f of Array.isArray(features) ? features : []) if (!words(f?.name) || !Array.isArray(f.seenIn) || !f.seenIn.every(id => job.sources.some(s => s.id === id)) || !(f.modelledAs === null || words(f.modelledAs))) issues.push('housing feature ' + (f?.name ?? '?') + ' needs name, seenIn [job source IDs] and modelledAs, a node of the model or null');
  return issues;
}

// One job model resolved for one variant, in the shape the generator and the checks read. housing: 'model'
// (model.mjs), 'standard' (the standard's housing()), 'block' (envelope or look block) or null when nothing gives
// its size. Throws when it cannot be resolved: an unknown model or standard, invalid params, a forbidden import.
export async function resolveModel(root, name, roots, job, instance, context) {
  if (typeof name !== 'string' || !MODEL_NAME.test(name)) throw Error('component must name a job model under ' + LAYOUT.components + '/: ' + name);
  const model = await confined(root, componentFile(name, 'component')).then(json).catch(e => Promise.reject(Error('job model ' + name + ' needs ' + componentFile(name, 'component') + ' (' + (e.code ?? e.message) + ')')));
  if (!context.standards.has(model.implements)) context.standards.set(model.implements, await resolveStandard(roots, model.implements));
  const standard = context.standards.get(model.implements), s = standard.standard;
  const {params, issue} = effectiveParams(name, model, standard, instance);
  if (issue) throw Error(issue);
  const iface = standardInterface(standard, params);
  if (iface.issues.length) throw Error(standard.ref + ' ' + JSON.stringify(params) + ' breaks its own interface: ' + iface.issues.join('; '));
  const look = lookEvidence(model.look, {job, ...context});
  const modelFile = path.join(root, componentFile(name, 'model')), source = await readFile(modelFile).catch(() => null);
  const input = Object.freeze({params: Object.freeze(structuredClone(params)), dims: standard.dims, core: standard.core, look: Object.freeze(Object.fromEntries(entries(model.look).map(([k, d]) => [k, d?.valueMm]))), colors: Object.freeze(Object.fromEntries(entries(model.colors).map(([k, c]) => [k, c?.hex])))});
  const modelIssues = [...modelSchemaIssues(model, job), ...look.issues];
  let build, housing;
  if (source) {
    const text = source.toString('utf8');
    const forbidden = forbiddenImports(text, MODEL_LAYOUT.model);
    if (forbidden.length) throw Error(name + ': ' + forbidden.join('; '));
    modelIssues.push(...codeIssues(text, {file: MODEL_LAYOUT.model, table: 'component.json look'}));
    registerResolveHooks();
    const module = await import(pathToFileURL(await confined(root, componentFile(name, 'model'))).href + '?sha256=' + hash(source));
    if (typeof module.build !== 'function') throw Error(componentFile(name, 'model') + ' must export build({params, dims, look, colors, core})');
    build = () => module.build(input);
    housing = 'model';
  } else {
    const {defaultHousing} = await import('../generators/shared/default-housing.mjs');
    const made = () => defaultHousing({...input, iface, axis: s.insertionAxis});
    housing = made()?.kind ?? null;
    build = () => made().object3d;
  }
  const labels = [isOutlineOnly(s) && housing !== 'model' ? 'estimated' : 'drawn', ...Object.values(look.labels), ...(housing === 'block' ? ['estimated'] : [])];
  const frame = {positionMm: [0, 0, 0], quaternion: frameQuaternion(s.insertionAxis)};
  const libraries = await librarySources(roots.libraryRoot, s.sources ?? []);
  return {
    name, label: instance?.params === undefined ? name : variantKey(instance), model, params, iface, landmarks: iface.landmarks, standard, housing,
    shapeLabel: housing === null ? 'unknown' : lowestLabel(labels), keyed: interfaceKeyed(s, iface), lookUnknowns: look.unknowns,
    component: {
      family: s.family, matingRole: s.matingRole, gender: s.gender, pinoutRequired: s.pinoutRequired, contacts: s.pinout ? {pinout: s.pinout} : {}, keying: s.keying ?? null, implements: standard.ref,
      interfaceLabel: isOutlineOnly(s) ? 'estimated' : 'drawn',
      ...(isOutlineOnly(s) ? {outlineOnly: {contactCount: s.outlineOnly.contactCount ?? 0, reason: 'no public drawing gives the contacts', upgrade: 'a new standard version from a drawing'}} : {}),
      dimensions: Object.fromEntries(entries(s.dimensions).map(([k, d]) => [k, {value: d.valueMm, toleranceMm: d.toleranceMm, source: d.source}])),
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
    sources: [...libraries.entries.values()],
    componentSha256: jsonDigest(model), modelSha256: source ? hash(source) : null, standardFilesSha256: (await standardFiles(standard.dir)).filesSha256, frozen: standard.frozen,
    modelIssues
  };
}

// The conformance of one resolved variant: its rules, then the model built twice, exported and read back, which
// must give the same bytes and conform to its standard, with a node for every modelled housing feature.
export async function conformance(resolved) {
  const issues = resolved.modelIssues.map(i => resolved.name + ': ' + i);
  let bytes;
  try {
    bytes = await exportGlb(resolved.mating.build().object3d);
    if (!(await exportGlb(resolved.mating.build().object3d)).equals(bytes)) issues.push(resolved.label + ': building twice gave different GLB bytes; build() is not pure');
  } catch (e) {
    return [...issues, resolved.label + ': build() failed: ' + e.message];
  }
  const geometry = readGeometry(bytes), {standard} = resolved;
  issues.push(...conformanceIssues({geometry, iface: resolved.iface, toleranceMm: standard.toleranceMm, axis: standard.standard.insertionAxis, block: resolved.housing !== 'model'}).map(i => resolved.label + ': ' + i));
  for (const f of resolved.model.housingProfile?.features ?? []) if (typeof f?.modelledAs === 'string' && !geometry.byName.has(f.modelledAs)) issues.push(resolved.label + ': housing feature ' + f.name + ': node ' + f.modelledAs + ' is not in the model');
  return issues;
}

// ---- Checks on the built model ----

const check = (id, issues, notAssessable = []) => ({id, status: issues.length ? 'fail' : notAssessable.length ? 'not_assessable' : 'pass', ...(issues.length ? {issues} : {}), ...(notAssessable.length ? {reasons: notAssessable} : {})});

// Contacts and interface frames of every built instance, measured from model.glb and asset.json.
function measureInstances({instances, models, geometry, asset}) {
  const contacts = [], frames = [], declared = new Map((asset?.interfaces ?? []).map(i => [i.id, i]));
  for (const instance of instances) {
    const resolved = models.get(variantKey(instance)), expected = resolved.mating.expected();
    const centres = contactCentres(geometry, instance.id).map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    contacts.push(...measureContactGrid({centres, expected, toleranceMm: resolved.standard.toleranceMm, expectedToFrame: placementMatrix(instance.placement)}).issues.map(i => instance.id + ': ' + i));
    const want = interfaceFrameMatrix(instance.placement, resolved.mating.frame()), node = geometry.byName.get('interface:' + instance.id), frame = declared.get(instance.id)?.frame;
    if (!node) frames.push(instance.id + ': model.glb has no node interface:' + instance.id);
    else frames.push(...compareFrames(scaleMatrix(node.world, 1000), want, DEFAULT_TOLERANCE_MM, instance.id + ' interface node'));
    if (!frame?.positionMm) frames.push(instance.id + ': asset.json has no frame');
    else frames.push(...compareFrames(fromTRS(frame.positionMm, frame.quaternion), want, DEFAULT_TOLERANCE_MM, instance.id + ' asset.json frame'));
  }
  return {contacts, frames};
}

// The kind rules (the ATX holes): each instance whose position cites the rule's standard, by lib: ID or a job source
// with its bytes, is measured at its interface node, and the board outline against the rule.
async function kindRuleIssues({generator, part, instances, geometry, job, roots}) {
  const issues = [], ruled = new Set();
  for (const rule of generator.kindRules ?? []) {
    const {entries: found} = await librarySources(roots.libraryRoot, [rule.source]), entry = found.get(rule.source);
    const ids = new Set([rule.source, ...job.sources.filter(s => entry && s.sha256 === entry.sha256).map(s => s.id)]);
    const citing = instances.filter(i => (i.evidence?.position?.sources ?? []).some(id => ids.has(id)));
    if (!rule.applies(part)) {
      issues.push(...citing.map(i => i.id + ' position cites ' + rule.source + ', but the ' + rule.id + ' rule covers only ' + rule.scope));
      continue;
    }
    const body = geometry.byName.get('body'), box = body && bounds(geometry.subtree(body).flatMap(n => geometry.vertices(n)));
    if (!box) {
      issues.push('kind rule ' + rule.id + ': model.glb has no body to measure');
      continue;
    }
    const claims = citing.map(i => {
      const node = geometry.byName.get('interface:' + i.id);
      return {id: i.id, centreMm: node ? [node.world[12] * 1000, node.world[14] * 1000] : null};
    });
    const result = rule.measure({outline: {min: box.min.map(v => v * 1000), max: box.max.map(v => v * 1000)}, claims});
    issues.push(...result.issues.map(i => 'kind rule ' + rule.id + ': ' + i));
    for (const id of result.verified) ruled.add(id);
  }
  return {issues, ruled};
}

// The long axis of a built instance in its own frame, 'x' or 'z'.
function footprintAxis(geometry, id) {
  const node = geometry.byName.get('instance:' + id), points = node ? geometry.subtree(node).flatMap(n => geometry.vertices(n)) : [];
  if (!points.length) return null;
  const local = points.map(p => transformPoint(invertRigid(node.world), p)), extent = k => Math.max(...local.map(p => p[k])) - Math.min(...local.map(p => p[k]));
  return extent(0) >= extent(2) ? 'x' : 'z';
}

// The latest placement mark of an instance on a registered photo, with its measurement, or null.
function placementOf(id, marks, registrations) {
  for (const mark of [...marks].reverse()) {
    const registration = registrations[mark.sourceId];
    if (mark.purpose === 'placement' && mark.subject === id && mark.imagePx && registration?.sourceSha256 === mark.sourceSha256) return {mark, registration, measured: measureCorners(registration, mark.imagePx)};
  }
  return null;
}

// The position label of a placed instance and how part_build checks it.
function positionLabel(instance, {marks, registrations, ruleIds, job}) {
  const placed = placementOf(instance.id, marks, registrations);
  if (placed) return {label: placed.registration.basis === 'checked' ? 'measured' : 'estimated', placed, why: placed.registration.basis === 'checked' ? null : 'placed on ' + placed.mark.sourceId + ', registered ' + placed.registration.basis.replace('_', ' ')};
  const cited = instance.evidence?.position?.sources ?? [];
  if (cited.some(id => ruleIds.has(id))) return {label: 'drawn', ruled: true};
  if (cited.some(id => [...DRAWING_KINDS, 'manufacturer_manual'].includes(job.sources.find(s => s.id === id)?.kind) && !job.sources.find(s => s.id === id)?.derivedFrom)) return {label: 'drawn'};
  return {label: 'estimated', why: 'no placement mark on a registered photo and no drawing gives the position'};
}

// ---- part_build ----

// A digest of what a build reads from the job, so part_status can tell a stale report.
export async function buildInputs(root) {
  const read = file => readFile(path.join(root, file)).then(hash, () => null);
  const components = {};
  for (const name of await readdir(path.join(root, LAYOUT.components)).catch(() => [])) for (const file of Object.values(MODEL_LAYOUT)) components[name + '/' + file] = await read(componentFile(name, file === 'model.mjs' ? 'model' : 'component'));
  return jsonDigest({job: await read(LAYOUT.job), part: await read(LAYOUT.part), marks: await read(LAYOUT.marks), registrations: await read(LAYOUT.registrations), components});
}

export async function partBuild(root, roots) {
  root = path.resolve(root);
  const job = await readJob(root), generator = await loadGenerator(roots.generatorsRoot, job.generator);
  const crops = await recreateCrops(root, job);
  const sourceIssues = [];
  for (const source of job.sources) await sourceBytes(root, source).catch(e => sourceIssues.push(e.message));
  const part = await json(path.join(root, LAYOUT.part)).catch(e => Promise.reject(Error(LAYOUT.part + ' is missing or not JSON: ' + e.message)));
  const marks = await readMarks(root), registrations = {};
  for (const [id, r] of entries(await readRegistrations(root))) {
    if (job.sources.find(s => s.id === id)?.sha256 === r.sourceSha256) registrations[id] = r;
    else sourceIssues.push('registration of ' + id + ' was made from other bytes; register the photo again');
  }
  const context = {standards: new Map(), marks, registrations}, models = new Map(), modelIssues = [], unknowns = [];
  for (const instance of part.instances ?? []) {
    const key = variantKey(instance);
    if (models.has(key) || modelIssues.some(m => m.key === key)) continue;
    try {
      models.set(key, await resolveModel(root, instance.component, roots, job, instance, context));
    } catch (e) {
      modelIssues.push({key, issue: e.message});
    }
  }
  // Labels and what is built: a placed instance whose model resolved and has a housing to draw.
  const ruleIds = new Set((generator.kindRules ?? []).map(r => r.source));
  for (const rule of generator.kindRules ?? []) {
    const entry = (await librarySources(roots.libraryRoot, [rule.source])).entries.get(rule.source);
    for (const s of job.sources) if (entry && s.sha256 === entry.sha256) ruleIds.add(s.id);
  }
  const interfaces = [], built = [], positions = new Map();
  for (const instance of part.instances ?? []) {
    const resolved = models.get(variantKey(instance)), row = {id: instance.id, component: instance.component, standard: resolved?.standard.ref ?? null};
    interfaces.push(row);
    if (!resolved) Object.assign(row, {position: instance.placement ? 'estimated' : 'unknown', shape: 'unknown', notBuilt: modelIssues.find(m => m.key === variantKey(instance)).issue});
    else if (!instance.placement) Object.assign(row, {position: 'unknown', shape: resolved.shapeLabel, frozen: resolved.frozen, notBuilt: 'no placement in ' + LAYOUT.part});
    else if (!resolved.housing) Object.assign(row, {position: positionLabel(instance, {marks, registrations, ruleIds, job}).label, shape: 'unknown', frozen: resolved.frozen, notBuilt: resolved.standard.ref + ' is outline-only with no envelope: give look width, depth and height, or a model.mjs'});
    else {
      const position = positionLabel(instance, {marks, registrations, ruleIds, job});
      positions.set(instance.id, position);
      // The landmarks where the model puts them on the board, for part_render's overlays and the reviewer.
      const landmarks = resolved.landmarks.landmarks.map(l => ({id: l.id, kind: l.kind, view: l.view, toleranceMm: l.toleranceMm, boardMm: landmarkPoints(instance.placement, l, resolved.iface.expected.outlineMm).modelled.map(v => round(v))}));
      Object.assign(row, {position: position.label, shape: resolved.shapeLabel, housing: resolved.housing, frozen: resolved.frozen, keyed: resolved.keyed, ...(landmarks.length ? {landmarks} : {}), ...(position.why ? {note: position.why} : {})});
      built.push({...instance, evidence: {identity: instance.evidence?.identity ?? {sources: [], locator: ''}, ...(instance.evidence?.position ? {position: instance.evidence.position} : {})}, labels: {position: position.label, shape: resolved.shapeLabel}});
    }
    if (row.notBuilt) unknowns.push(instance.id + ': ' + row.notBuilt);
    for (const u of resolved?.lookUnknowns ?? []) unknowns.push(instance.id + ' ' + u);
  }
  for (const entry of part.unplaced ?? []) {
    interfaces.push({id: entry.id, component: entry.component, position: 'unknown', shape: 'unknown', notBuilt: 'unplaced: ' + entry.hidden});
    unknowns.push(entry.id + ': unplaced, ' + entry.hidden);
  }
  if (!built.length) throw Error('Nothing to build: no instance of ' + LAYOUT.part + ' is placed with a model that resolves; ' + (unknowns[0] ?? 'list the instances'));
  // The board: its outline is drawn when cited, its thickness estimated when part.json gives none.
  const body = structuredClone(part.body ?? {});
  if (body.outlineMm) body.outlineMm.label = body.outlineMm.sources?.length ? 'drawn' : 'estimated';
  if (!(body.thicknessMm?.value > 0)) {
    body.thicknessMm = {value: DEFAULT_THICKNESS_MM, label: 'estimated'};
    unknowns.push('body thickness: none given, ' + DEFAULT_THICKNESS_MM + ' mm assumed');
  } else body.thicknessMm.label = body.thicknessMm.sources?.length ? 'drawn' : 'estimated';
  // Appearance views without their own registration take the photo's registration: its first four points.
  const views = (part.appearance?.views ?? []).map(view => {
    const r = registrations[view.source];
    if (view.registration || !r) return view;
    const boardMm = r.points.slice(0, 4).map(p => p.boardMm);
    return {...view, registration: {boardMm, imagePx: boardMm.map(p => projectPoint(r.homography, p))}};
  });
  const images = new Map();
  for (const view of views) {
    const source = job.sources.find(s => s.id === view.source);
    if (!source || images.has(source.id) || source.kind !== 'manufacturer_photo') continue;
    const bytes = await sourceBytes(root, source), info = imageInfo(bytes);
    images.set(source.id, {bytes, mimeType: 'image/' + info.format, width: info.width, height: info.height});
  }
  const buildPart = {...part, body, instances: built, ...(part.appearance ? {appearance: {...part.appearance, views}} : {})};
  const partBytes = await readFile(path.join(root, LAYOUT.part));
  const files = await generator.generate({part: buildPart, partSha256: hash(partBytes), sources: job.sources, components: models, images, layout: LAYOUT});
  if (JSON.stringify(Object.keys(files).sort()) !== JSON.stringify([...BUILD_OUTPUTS].sort())) throw Error('Generator ' + job.generator + ' must return exactly ' + BUILD_OUTPUTS.join(', '));
  const glb = files[LAYOUT.glb], geometry = readGeometry(glb), asset = JSON.parse(files[LAYOUT.asset].toString('utf8'));

  // The checks.
  const conform = [];
  for (const resolved of models.values()) conform.push(...await conformance(resolved));
  const measured = measureInstances({instances: built, models, geometry, asset});
  const kind = await kindRuleIssues({generator, part: buildPart, instances: built, geometry, job, roots});
  const placement = [], placementNa = [], landmarks = [], landmarkNa = [];
  for (const instance of built) {
    const position = positions.get(instance.id), m = position.placed?.measured;
    if (!m) {
      if (!position.ruled) placementNa.push(instance.id + ': ' + (position.label === 'drawn' ? 'placed from a cited drawing' : position.why));
    } else {
      const planar = onPlane(m.target, instance.placement.positionMm), offset = Math.hypot(planar[0] - m.centreMm[0], planar[1] - m.centreMm[1]);
      if (offset > Math.max(POSITION_TOLERANCE_MM, m.uncertaintyMm)) placement.push(instance.id + ' is ' + round(offset) + ' mm from placement mark ' + position.placed.mark.id + ' at [' + m.centreMm.join(', ') + '] (tolerance ' + Math.max(POSITION_TOLERANCE_MM, m.uncertaintyMm) + ' mm)');
      const axis = m.target === 'top' && m.axisDeg !== null ? footprintAxis(geometry, instance.id) : null;
      if (axis && axisDifference(instance.placement.rotationDeg - (axis === 'x' ? 0 : 90), m.axisDeg) > Math.max(ROTATION_TOLERANCE_DEG, m.axisUncertaintyDeg)) placement.push(instance.id + ' rotation ' + instance.placement.rotationDeg + '° does not match mark ' + position.placed.mark.id + ': its long axis (local ' + axis + ') is at ' + m.axisDeg + '° ± ' + m.axisUncertaintyDeg + '°');
    }
    const resolved = models.get(variantKey(instance)), photos = Object.values(registrations);
    for (const landmark of resolved.landmarks.landmarks) {
      const points = landmarkPoints(instance.placement, landmark, resolved.iface.expected.outlineMm);
      const result = judgeLandmark({subject: instance.id + ' ' + landmark.id, landmark, points, registrations: photos, marks, author: job.author});
      if (result.status === 'fail') landmarks.push(result.reason);
      if (result.status === 'not_assessable') landmarkNa.push(instance.id + ' ' + landmark.id + ': ' + result.reason);
    }
  }
  const standardIssues = [], unfrozen = [];
  for (const s of context.standards.values()) {
    standardIssues.push(...s.schemaIssues.map(i => s.ref + ': ' + i), ...s.freezeIssues.map(i => s.ref + ': ' + i + '; make a new version'));
    if (s.frozen === 'unfrozen') unfrozen.push(s.ref + ' is unfrozen');
  }
  let format;
  try {
    const report = await validateGlb(glb);
    format = check('format', report.errors || report.warnings ? [report.errors + ' errors, ' + report.warnings + ' warnings: ' + report.messages.join('; ')] : []);
  } catch (e) {
    format = {id: 'format', status: 'not_assessable', reasons: ['the Khronos glTF Validator cannot run (' + e.message + '); run npm ci']};
  }
  const checks = [
    check('sources', sourceIssues), check('models', modelIssues.map(m => m.issue)), check('standards', standardIssues, unfrozen), check('conformance', conform),
    check('contacts', measured.contacts), check('frames', measured.frames), check('kind-rules', kind.issues),
    check('placement', placement, placementNa), check('landmarks', landmarks, landmarkNa), format
  ];
  const count = (key, label) => interfaces.filter(i => i[key] === label).length;
  const confidence = {
    interfaces: interfaces.length, built: built.length,
    position: Object.fromEntries(LABELS.map(l => [l, count('position', l)])), shape: Object.fromEntries(LABELS.map(l => [l, count('shape', l)])),
    score: round(interfaces.reduce((s, i) => s + ['drawn', 'measured'].includes(i.position) + ['drawn', 'measured'].includes(i.shape), 0) / Math.max(1, 2 * interfaces.length), 3)
  };
  const modelSha256 = hash(glb);
  const report = {job: path.basename(root), modelSha256, inputs: await buildInputs(root), confidence, checks, interfaces, unknowns};
  for (const name of BUILD_OUTPUTS) await saveBytes(await confined(root, name, false), files[name]);
  await save(await confined(root, LAYOUT.report, false), report);
  const failing = checks.filter(c => c.status === 'fail');
  return {
    passed: !failing.length, built: built.length, of: interfaces.length, modelSha256, confidence: {score: confidence.score, position: confidence.position, shape: confidence.shape},
    checks: Object.fromEntries(checks.map(c => [c.id, c.status])), failing: failing.flatMap(c => c.issues.slice(0, 3).map(i => c.id + ': ' + i)).slice(0, 8),
    unknowns: unknowns.length, crops: crops.length ? crops.length + ' recreated' : undefined, report: LAYOUT.report,
    next: failing.length ? 'fix the failing checks, then part_build again' : 'part_render, then the reviewer\'s part_review'
  };
}

// The board points of one landmark: as modelled, turned 180° about the instance's vertical axis, and with the
// contact numbering mirrored across the long axis of the outline (the frame origin for an outline-only standard).
export function landmarkPoints(placement, landmark, outline) {
  const box = outline ?? {min: [0, 0, 0], max: [0, 0, 0]}, centre = [0, 1, 2].map(k => (box.min[k] + box.max[k]) / 2);
  const place = (point, rotationDeg = placement.rotationDeg) => transformPoint(placementMatrix({...placement, rotationDeg}), point);
  const [x, y, z] = landmark.localMm, longX = box.max[0] - box.min[0] >= box.max[2] - box.min[2];
  return {modelled: place(landmark.localMm), turned: place(landmark.localMm, placement.rotationDeg + 180), mirrored: place(longX ? [x, y, 2 * centre[2] - z] : [2 * centre[0] - x, y, z])};
}

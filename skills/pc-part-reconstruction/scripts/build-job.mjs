// Generated jobs: resolve part.json against the library, run the job's generator, and check the outputs on disk.
// A part may pin draft or candidate library components. They are built, so the model can be inspected, but the
// library gate fails, which blocks release. Job-local components are never built.
import path from 'node:path';
import {readFile, mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {hash, json, confined, saveBytes} from './job-files.mjs';
import {resolveComponent, componentSources, librarySources, validateParams, contactTolerance, componentLandmarks} from './library.mjs';
import {readGeometry, bounds, contactCentres} from './glb-reader.mjs';
import {fromTRS, scaleMatrix, transformDirection, transformPoint} from './transform.mjs';
import {DEFAULT_TOLERANCE_MM, measureContactGrid, placementMatrix, interfaceFrameMatrix, compareFrames, rebuildIssues} from './measured-checks.mjs';
import {interfaceViews, partViews, encodePng} from './render.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
import {receiptBytes} from './sources.mjs';
import {imageInfo} from './image-info.mjs';
import {reconstructionIssues} from './policies.mjs';
import {mmPerPx, readRegistration, registrationQuad} from './registration.mjs';
import {placementIssues} from './placements.mjs';
import {LANDMARK_LIMIT_MIN_PX, landmarkGate, landmarkPoints, onPlane, readRegistrations} from './landmarks.mjs';
import {MARK_COLORS, MIN_CROP_PX, decodePng, drawMarks, gridStep, griddedCrop, photoReceipt} from './photo.mjs';
import {projectPoint} from '../generators/shared/appearance.mjs';
import {wholePartViews} from './review-vocabulary.mjs';
import {BUILD_OUTPUTS, LAYOUT, closeupFile, overlayFile, registrationFile, viewFile} from './paths.mjs';

// The outputs part_build writes, by job-relative path: the generator returns its files keyed by these paths.
export {BUILD_OUTPUTS};
export const GENERATOR_ID = /^[a-z0-9][a-z0-9-]*$/;

// <generatorsRoot>/<id>/generate.mjs (skills/pc-part-reconstruction/generators/ by default) must export generator
// {id, version} and generate(input).
export async function loadGenerator(generatorsRoot, id) {
  if (typeof id !== 'string' || !GENERATOR_ID.test(id)) throw Error('workflow.json build.generator must name a generator directory');
  const file = path.join(generatorsRoot, id, 'generate.mjs');
  let module;
  try {
    module = await import(pathToFileURL(file).href);
  } catch (e) {
    throw Error('Cannot load generator ' + id + ': ' + e.message);
  }
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// Everything a generator needs, resolved from the job and the library. Throws when the build cannot run.
// Problems that only block release (a component that is not released, a stale release record, a missing
// library source) are returned as libraryIssues.
export async function resolveBuild(root, state, roots) {
  const generator = await loadGenerator(roots.generatorsRoot, state.build?.generator);
  let partBytes;
  try {
    partBytes = await readFile(await confined(root, LAYOUT.part));
  } catch (e) {
    throw Error(LAYOUT.part + ' is missing or unreadable: ' + e.message);
  }
  let part;
  try {
    part = JSON.parse(partBytes.toString('utf8'));
  } catch (e) {
    throw Error(LAYOUT.part + ' is not valid JSON: ' + e.message);
  }
  const instances = Array.isArray(part?.instances) ? part.instances : [];
  const refs = [...new Set(instances.map(i => i?.component).filter(ref => typeof ref === 'string'))].sort();
  const components = new Map();
  const libraryIssues = [];
  for (const ref of refs) {
    const resolved = await resolveComponent({libraryRoot: roots.libraryRoot, jobRoot: root}, ref);
    if (resolved.origin === 'job') throw Error('Cannot build ' + ref + ': it is a job-local component in ' + LAYOUT.components + '/; promote it to library/components to build');
    const sources = await librarySources(roots, [...componentSources(resolved.component)]);
    libraryIssues.push(...resolved.issues, ...sources.issues.map(issue => ref + ': ' + issue));
    components.set(ref, {...resolved, sources: [...sources.entries].map(([id, entry]) => ({...entry, id}))});
  }
  const paramIssues = [];
  for (const instance of instances) {
    const resolved = components.get(instance?.component);
    if (resolved) paramIssues.push(...validateParams(resolved.component, instance.params ?? {}).map(issue => instance.id + ': ' + issue));
  }
  if (paramIssues.length) throw Error(LAYOUT.part + ' params are invalid: ' + paramIssues.join('; '));
  // Appearance views project photo receipts; the generator embeds their bytes. An unknown source is left for
  // the generator's part.json validation to report.
  const sources = state.sources ?? [], images = new Map();
  for (const view of Array.isArray(part?.appearance?.views) ? part.appearance.views : []) {
    const receipt = sources.find(s => s.id === view?.source);
    if (!receipt || images.has(receipt.id)) continue;
    // Only photo receipts are read here; validatePart reports a view whose source is not a photo.
    if (receipt.kind !== 'manufacturer_photo') continue;
    let bytes;
    try {
      bytes = await receiptBytes(root, receipt);
    } catch (e) {
      throw Error('Appearance source ' + receipt.id + ' is unreadable: ' + e.message);
    }
    const info = imageInfo(bytes);
    if (!info) throw Error('Appearance source ' + receipt.id + ' is not a PNG or JPEG image');
    // An image without positive dimensions would give viewUv NaN texture coordinates, so it is refused here.
    if (!(info.width > 0) || !(info.height > 0)) throw Error('View source ' + receipt.id + ' has invalid image dimensions');
    images.set(receipt.id, {bytes, mimeType: 'image/' + info.format, width: info.width, height: info.height});
  }
  // A view that cites a photo_register registration takes its fitted quad, which reproduces the fitted homography;
  // the manifest pins each registration file by sha256.
  const registrations = [];
  if (Array.isArray(part?.appearance?.views) && part.appearance.views.some(v => v?.registrationId !== undefined)) {
    const views = [];
    for (const view of part.appearance.views) {
      if (view?.registrationId === undefined) {
        views.push(view);
        continue;
      }
      if (view.registration !== undefined) throw Error('Appearance view ' + view.id + ' gives both registration and registrationId; cite the registration only');
      const {registration, sha256} = await readRegistration(root, view.registrationId, state);
      if (registration.sourceId !== view.source || registration.target !== view.target) throw Error('Appearance view ' + view.id + ' cites registration ' + view.registrationId + ', which registers ' + registration.sourceId + ' onto ' + registration.target + ', not ' + view.source + ' onto ' + view.target);
      registrations.push({id: view.registrationId, sha256});
      views.push({...view, registration: registrationQuad(registration)});
    }
    part = {...part, appearance: {...part.appearance, views}};
  }
  return {generator, part, partSha256: hash(partBytes), sources, components, libraryIssues, images, registrations};
}

// Run the generator, which names its files by the job layout it is given. Returns the output bytes by job-relative
// path, and the resolution they came from.
export async function generateJob(root, state, roots) {
  const resolved = await resolveBuild(root, state, roots);
  const files = await resolved.generator.generate({part: resolved.part, partSha256: resolved.partSha256, sources: resolved.sources, components: resolved.components, images: resolved.images, registrations: resolved.registrations, layout: LAYOUT});
  const names = Object.keys(files ?? {}).sort();
  if (JSON.stringify(names) !== JSON.stringify([...BUILD_OUTPUTS].sort())) throw Error('Generator ' + resolved.generator.generator.id + ' must return exactly ' + BUILD_OUTPUTS.join(', '));
  return {files, resolved};
}

async function currentBytes(root, name) {
  try {
    return await readFile(await confined(root, name));
  } catch {
    return null;
  }
}

const parseJson = bytes => {
  try {
    return bytes ? JSON.parse(bytes.toString('utf8')) : null;
  } catch {
    return null;
  }
};

// Contacts and frames for every instance, measured from model.glb and asset.json on disk.
function measureInstances({resolved, glb, asset}) {
  const issues = [];
  const byInterface = {};
  let geometry = null;
  try {
    geometry = readGeometry(glb);
  } catch (e) {
    issues.push(LAYOUT.glb + ' cannot be read: ' + e.message);
  }
  const contract = new Map((asset?.interfaces ?? []).map(i => [i.id, i]));
  for (const instance of resolved.part.instances) {
    const component = resolved.components.get(instance.component);
    const params = instance.params ?? {};
    const expected = component.mating.expected(structuredClone(params));
    const built = component.mating.build(structuredClone(params));
    const result = {contacts: 'fail', frames: 'fail'};
    byInterface[instance.id] = result;
    if (!geometry) continue;
    const centres = contactCentres(geometry, instance.id).map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    const contacts = measureContactGrid({centres, expected, toleranceMm: contactTolerance(component.component), expectedToFrame: placementMatrix(instance.placement)});
    issues.push(...contacts.issues.map(issue => instance.id + ' contacts: ' + issue));
    // A connector with no modelled contacts has nothing to measure: its contacts are unknown, never passed.
    result.contacts = component.component.matingRole !== 'mount' && expected.populated === 0 ? 'unknown' : contacts.status;
    const expectedFrame = interfaceFrameMatrix(instance.placement, built.frame);
    const frameIssues = [];
    const node = geometry.byName.get('interface:' + instance.id);
    if (!node) frameIssues.push(LAYOUT.glb + ' has no node interface:' + instance.id);
    else frameIssues.push(...compareFrames(scaleMatrix(node.world, 1000), expectedFrame, DEFAULT_TOLERANCE_MM, 'interface:' + instance.id));
    const declared = contract.get(instance.id)?.frame;
    if (!declared?.positionMm || !declared?.quaternion) frameIssues.push(LAYOUT.asset + ' has no frame for ' + instance.id);
    else frameIssues.push(...compareFrames(fromTRS(declared.positionMm, declared.quaternion), expectedFrame, DEFAULT_TOLERANCE_MM, LAYOUT.asset + ' frame'));
    issues.push(...frameIssues.map(issue => instance.id + ' frame: ' + issue));
    result.frames = frameIssues.length ? 'fail' : 'pass';
  }
  return {issues, byInterface, geometry};
}

// Kind rules, exported by the generator as kindRules (generators/<id>/kind-rules.mjs). A rule runs when it applies to
// the part, or when the board outline or an instance position cites the rule's standard: a job receipt with the
// bytes of the rule's library source. Each citing instance is measured at its interface node, and its placement
// passes only when the rule verifies it. A rule that cannot run fails the measured gate: an exception thrown by its
// applies() or measure(), or a body with nothing to measure, is a measured issue, so buildGates never throws.
async function measureKindRules({resolved, geometry, roots}) {
  const issues = [], placement = {};
  const part = resolved.part;
  for (const rule of resolved.generator.kindRules ?? []) {
    const where = 'kind rule ' + rule.id + ': ';
    const {entries, issues: sourceIssues} = await librarySources(roots, [rule.source]);
    const entry = entries.get(rule.source);
    const standard = new Set(resolved.sources.filter(s => entry && s.sha256 === entry.sha256).map(s => s.id));
    const cites = sources => (sources ?? []).some(id => standard.has(id));
    const citing = part.instances.filter(i => cites(i.evidence?.position?.sources));
    const outlineCites = cites(part.body?.outlineMm?.sources);
    let applies;
    try {
      applies = rule.applies(part);
    } catch (e) {
      issues.push(where + 'applies() failed: ' + e.message);
      for (const instance of citing) placement[instance.id] = 'fail';
      continue;
    }
    if (!applies && !citing.length && !outlineCites) continue;
    for (const instance of citing) placement[instance.id] = 'fail';
    if (!entry) {
      issues.push(...sourceIssues.map(issue => where + issue));
      continue;
    }
    if (!applies) {
      const outside = what => where + what + ' cites ' + rule.source + ', but the rule covers only ' + rule.scope;
      if (outlineCites) issues.push(outside('body.outlineMm'));
      for (const instance of citing) issues.push(outside(instance.id + ' position'));
      continue;
    }
    const body = geometry.byName.get('body');
    if (!body) {
      issues.push(where + LAYOUT.glb + ' has no body node to measure');
      continue;
    }
    const box = bounds(geometry.subtree(body).flatMap(n => geometry.vertices(n)));
    if (!box) {
      issues.push(where + LAYOUT.glb + ' body has no vertices to measure');
      continue;
    }
    const outline = {min: box.min.map(v => v * 1000), max: box.max.map(v => v * 1000)};
    const claims = citing.map(instance => {
      const node = geometry.byName.get('interface:' + instance.id);
      return {id: instance.id, centreMm: node ? [node.world[12] * 1000, node.world[14] * 1000] : null};
    });
    try {
      const result = rule.measure({outline, claims});
      issues.push(...result.issues.map(issue => where + issue));
      for (const id of result.verified) placement[id] = 'pass';
    } catch (e) {
      issues.push(where + 'measure() failed: ' + e.message);
    }
  }
  return {issues, placement};
}

// The evidence rules for instance positions. No earlier model counts as evidence (spec §2.1): a position citing a
// reconstruction is a measured issue, and its placement counts as T0. Returns {issues, failed: [instance IDs]}.
function placementPolicy(resolved) {
  const issues = [], failed = [];
  for (const instance of resolved.part.instances) {
    const found = reconstructionIssues(instance.evidence?.position?.sources, resolved.sources, instance.id + ' position');
    if (!found.length) continue;
    issues.push(...found);
    failed.push(instance.id);
  }
  return {issues, failed};
}

// The library, measured and rebuild gates of a generated job. Never throws: when the build cannot run, all
// three gates fail with the reason. The rebuild gate marks integrityError when an output no longer matches
// build-manifest.json, which means it was changed outside part_build.
export async function buildGates(root, state, roots) {
  let generated;
  try {
    generated = await generateJob(root, state, roots);
  } catch (e) {
    const fail = id => ({id, status: 'fail', issues: [e.message]});
    return {gates: [fail('library'), fail('measured'), fail('rebuild')], measured: {}, resolved: null};
  }
  const {files, resolved} = generated;
  const current = {};
  const bytes = {};
  for (const name of BUILD_OUTPUTS) {
    bytes[name] = await currentBytes(root, name);
    current[name] = bytes[name] ? hash(bytes[name]) : null;
  }
  const manifest = parseJson(bytes[LAYOUT.manifest]);
  const rebuilt = Object.fromEntries(BUILD_OUTPUTS.map(name => [name, hash(files[name])]));
  const rebuild = rebuildIssues({rebuilt, current, manifestOutputs: manifest?.outputs ?? null, manifestFile: LAYOUT.manifest});
  if (manifest && manifest.part?.sha256 !== resolved.partSha256) rebuild.issues.unshift(LAYOUT.part + ' changed after the last part_build; run part_build');
  for (const {id, sha256} of resolved.registrations) {
    const built = (manifest?.registrations ?? []).find(r => r.id === id);
    if (built && built.sha256 !== sha256) rebuild.issues.unshift(registrationFile(id) + ' changed after the last part_build; run part_build');
  }
  const measured = bytes[LAYOUT.glb] ? measureInstances({resolved, glb: bytes[LAYOUT.glb], asset: parseJson(bytes[LAYOUT.asset])}) : {issues: [LAYOUT.glb + ' is missing; run part_build'], byInterface: {}};
  let kindRuled = new Set();
  if (measured.geometry) {
    const kind = await measureKindRules({resolved, geometry: measured.geometry, roots});
    measured.issues.push(...kind.issues);
    for (const [id, status] of Object.entries(kind.placement)) measured.byInterface[id].placement = status;
    kindRuled = new Set(Object.keys(kind.placement));
  }
  const policy = placementPolicy(resolved);
  measured.issues.push(...policy.issues);
  for (const id of policy.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  // Every other position cites a placement measurement (spec §5), and a measured position is T0 (D9).
  if (measured.geometry) {
    const placements = await placementIssues({root, state, resolved, geometry: measured.geometry, kindRuled});
    measured.issues.push(...placements.issues);
    for (const id of placements.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
  }
  // The landmark gate (spec §6.3): a miss fails the measured gate. A landmark not observed or hidden is listed in its
  // unknowns without failing it, and the interface then lacks measured.landmarks for T0 (decision D6).
  const landmarks = await landmarkGate({root, state, resolved});
  measured.issues.push(...landmarks.issues);
  for (const [id, status] of Object.entries(landmarks.byInterface)) if (measured.byInterface[id]) measured.byInterface[id].landmarks = status;
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('library', resolved.libraryIssues),
      gate('measured', measured.issues, landmarks.unknowns.length ? {unknowns: landmarks.unknowns} : {}),
      gate('rebuild', rebuild.issues, rebuild.tampered ? {integrityError: true} : {})
    ],
    measured: measured.byInterface,
    resolved
  };
}

// part_build: generate, then, under the job lock, write the changed outputs and record a model revision when
// the GLB is new. A new GLB needs revision budget; without it the build is refused and nothing is written.
// A GLB already recorded (an identical rebuild, or a revert) writes outputs without a new revision.
export async function partBuild(root, roots, {reason}) {
  root = path.resolve(root);
  const state = await json(await confined(root, LAYOUT.workflow));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_build runs only for generated jobs');
  if (state.target !== 'tiered') throw Error('part_build runs only for target tiered');
  const {files, resolved} = await generateJob(root, state, roots);
  const modelSha256 = hash(files[LAYOUT.glb]);
  return updateWorkflow(root, async current => {
    // Generation ran unlocked; refuse if part.json changed meanwhile, so outputs always match their manifest.
    if (hash(await readFile(await confined(root, LAYOUT.part))) !== resolved.partSha256) throw Error(LAYOUT.part + ' changed during part_build; run part_build again');
    const isNew = !current.revisions.some(r => r.modelSha256 === modelSha256);
    if (isNew && current.revisions.length >= current.maxModelRevisions) {
      throw Error('Revision budget exhausted (' + current.revisions.length + ' of ' + current.maxModelRevisions + '); nothing was written. Acquire evidence, request review, or call budget_extend with a reason');
    }
    // An interrupted write loop leaves outputs the rebuild gate reports as changed outside part_build; re-running part_build rewrites them.
    const written = [];
    for (const name of BUILD_OUTPUTS) {
      const before = await currentBytes(root, name);
      if (before && hash(before) === hash(files[name])) continue;
      await saveBytes(await confined(root, name, false), files[name]);
      written.push(name);
    }
    let revision = null;
    if (isNew) {
      current.revisions.push({modelSha256, assetSha256: hash(files[LAYOUT.asset]), buildManifestSha256: hash(files[LAYOUT.manifest]), reason, recordedAt: new Date().toISOString()});
      revision = current.revisions.length;
    }
    return {
      built: true, written, revision, modelSha256,
      revisionsUsed: current.revisions.length, maxModelRevisions: current.maxModelRevisions,
      libraryIssues: resolved.libraryIssues,
      next: resolved.libraryIssues.length
        ? 'Built for inspection; release stays blocked until every pinned component is released: ' + resolved.libraryIssues.join('; ')
        : 'Run part_render for interface close-ups, then part_next'
    };
  });
}

export const CLOSEUP_VIEWPORT = [384, 384];
export const RENDERER = {name: 'pc-part-reconstruction software renderer', colorSpace: 'srgb', toneMapping: 'none', lighting: 'flat Lambert, 0.3 ambient, one light above and right of the camera', exposure: 1};
export const VIEW_VIEWPORT = [1024, 1024];
export const RENDER_INDEX = LAYOUT.renders;
// The whole-part views a part's appearance review compares, the same list the appearance gate requires.
export {wholePartViews};

// The captures part_render made from the current model.glb, by render file. part_review cites only these.
export async function currentRenders(root, modelSha256) {
  let index;
  try {
    index = await json(await confined(root, RENDER_INDEX));
  } catch {
    return new Map();
  }
  return new Map(index.modelSha256 === modelSha256 && Array.isArray(index.captures) ? index.captures.map(c => [c.renderFile, c]) : []);
}

export const OVERLAY_DIR = LAYOUT.overlays;
const OVERLAY_MARGIN_PX = 20, OVERLAY_MIN_PX = 50, OVERLAY_MAX_PX = 1480;
// The eight corners of a box, numbered by the bits x, y, z, and its twelve edges.
const boxCorners = ({min, max}) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const BOX_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

// One side of an overlay box: the span from lo to hi with the margin on both ends, from OVERLAY_MIN_PX to
// OVERLAY_MAX_PX long, moved inside 0..limit where it would cross an edge of the photo.
function overlaySide(lo, hi, margin, limit) {
  const size = Math.ceil(Math.min(OVERLAY_MAX_PX, Math.max(OVERLAY_MIN_PX, hi - lo + 2 * margin)));
  let from = Math.floor((lo + hi) / 2 - size / 2), to = from + size;
  if (from < 0) [from, to] = [0, size];
  if (to > limit) [from, to] = [Math.max(0, limit - size), limit];
  return [from, to];
}

// The photo box an overlay shows: the bounds of the projected points with a margin of 20 px and a tenth of their
// size. null when the points lie outside the photo.
function overlayBox(points, {width, height}) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const point of points) {
    for (const k of [0, 1]) {
      lo[k] = Math.min(lo[k], point[k]);
      hi[k] = Math.max(hi[k], point[k]);
    }
  }
  if (hi[0] < 0 || hi[1] < 0 || lo[0] > width || lo[1] > height) return null;
  const margin = OVERLAY_MARGIN_PX + 0.1 * Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const [x0, x1] = overlaySide(lo[0], hi[0], margin, width), [y0, y1] = overlaySide(lo[1], hi[1], margin, height);
  return [x0, y0, x1, y1];
}

// part_render mode overlay (spec §6.5): for each instance and each registration of a view that shows it, the photo
// around the instance as a gridded crop with the model's outline, contacts and landmarks drawn on top, written to
// review/overlays/<ID>-<registration id>.png. A top registration shows the top-side instances; a rear registration
// shows the instances inserted sideways, such as the rear I/O. Each landmark is a ring at the landmark gate's limit,
// and contact 1 is green. The marks come from part.json and the components, as the landmark gate places them.
// Overlays are for instance reviewers and the user, never for observers. ids: the instances to draw, or null for all.
async function renderOverlays(root, state, roots, ids) {
  const resolved = await resolveBuild(root, state, roots);
  const instances = resolved.part.instances;
  for (const id of ids ?? []) if (!instances.some(i => i.id === id)) throw Error(LAYOUT.part + ' has no instance ' + id);
  const problems = [];
  const registrations = await readRegistrations(root, state, problems);
  if (problems.length) throw Error(problems.join('; '));
  if (!registrations.length) throw Error('This job has no registration; register a photo with photo_register before rendering overlays');
  const photos = new Map(), overlays = [];
  for (const {id: registrationId, registration, sha256} of registrations) {
    if (!photos.has(registration.sourceId)) photos.set(registration.sourceId, decodePng((await photoReceipt(root, registration.sourceId)).bytes));
    const photo = photos.get(registration.sourceId);
    const plane = point => onPlane(registration.target, point);
    const toPx = point => projectPoint(registration.homography, plane(point));
    for (const instance of instances) {
      if (ids && !ids.includes(instance.id)) continue;
      const component = resolved.components.get(instance.component);
      const upright = component.component.frame?.insertionAxis?.[1] === 1;
      if (registration.target === 'top' ? instance.placement.side !== 'top' : upright) continue;
      const params = instance.params ?? {};
      const expected = component.mating.expected(structuredClone(params));
      const place = point => transformPoint(placementMatrix(instance.placement), point);
      const outline = boxCorners(expected.outlineMm).map(corner => toPx(place(corner)));
      const contacts = expected.positions.map(p => ({position: p.position, px: toPx(place(p.mm))}));
      const landmarks = componentLandmarks(component, params).landmarks.filter(l => l.view === registration.target).map(l => {
        const modelled = landmarkPoints(instance.placement, l, expected.outlineMm).modelled;
        return {px: toPx(modelled), limitPx: Math.max(LANDMARK_LIMIT_MIN_PX, l.toleranceMm / mmPerPx(registration.homography, plane(modelled)))};
      });
      const box = overlayBox([...outline, ...contacts.map(c => c.px), ...landmarks.map(l => l.px)], photo);
      if (!box) continue;
      const scale = Math.ceil(MIN_CROP_PX / Math.max(box[2] - box[0], box[3] - box[1]));
      const image = griddedCrop(photo, box, gridStep(box), scale);
      drawMarks(image, [
        ...BOX_EDGES.map(([a, b]) => ({type: 'line', from: image.toCrop(outline[a]), to: image.toCrop(outline[b]), color: MARK_COLORS.outline})),
        ...contacts.map(c => ({type: 'dot', at: image.toCrop(c.px), radius: Math.max(1, Math.round(scale / 2)), color: c.position === 1 ? MARK_COLORS.pin1 : MARK_COLORS.contact})),
        ...landmarks.map(l => ({type: 'ring', at: image.toCrop(l.px), radius: l.limitPx * scale, color: MARK_COLORS.landmark}))
      ]);
      const png = encodePng(image.width, image.height, image.rgb);
      const renderFile = overlayFile(instance.id, registrationId);
      overlays.push({png, capture: {interfaceId: instance.id, framing: 'overlay', mode: 'overlay', registrationId, registrationSha256: sha256, sourceId: registration.sourceId, boxPx: box, scale, renderFile, renderSha256: hash(png)}});
    }
  }
  for (const id of ids ?? []) if (!overlays.some(o => o.capture.interfaceId === id)) throw Error(id + ' lies in no registered photo; register a photo of its view with photo_register');
  await mkdir(await confined(root, OVERLAY_DIR, false), {recursive: true});
  for (const {png, capture} of overlays) await saveBytes(await confined(root, capture.renderFile, false), png);
  return overlays.map(o => o.capture);
}

// Write review/renders.json: renders of an older model drop out of the index, and renders of this model are replaced
// by file.
async function indexCaptures(root, glb, captures) {
  const modelSha256 = hash(glb), kept = [...(await currentRenders(root, modelSha256)).values()].filter(c => !captures.some(n => n.renderFile === c.renderFile));
  await saveBytes(await confined(root, RENDER_INDEX, false), Buffer.from(JSON.stringify({modelSha256, captures: [...kept, ...captures]}, null, 2) + '\n'));
  return {modelSha256, captures};
}

// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to review/closeups/<id>-<mode>.png, and, when views are named, whole-part beauty and
// geometry_only views, written to review/views/<view>-<mode>.png. With views and no interfaces, no close-ups
// are rendered. Mode overlay draws the model on the registered photos instead (renderOverlays). Every capture is
// listed in review/renders.json under the model hash it was rendered from. Returns capture records for review.json.
export async function partRender(root, {interfaces = null, views = null, mode} = {}, roots) {
  root = path.resolve(root);
  const state = await json(await confined(root, LAYOUT.workflow));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_render runs only for generated jobs');
  if (state.target !== 'tiered') throw Error('part_render runs only for target tiered');
  let glb;
  try {
    glb = await readFile(await confined(root, LAYOUT.glb));
  } catch {
    throw Error(LAYOUT.glb + ' is missing; run part_build first');
  }
  if (mode !== undefined && mode !== 'overlay') throw Error('mode must be overlay, or left out for close-ups and views');
  if (mode === 'overlay') {
    if (views) throw Error('mode overlay draws on registered photos; leave views out');
    return indexCaptures(root, glb, await renderOverlays(root, state, roots, interfaces));
  }
  const geometry = readGeometry(glb);
  const available = geometry.nodes.filter(n => n.extras.featureType === 'interface').map(n => n.extras.interfaceId);
  const ids = interfaces ?? (views ? [] : available);
  if (views) for (const view of views) if (!wholePartViews(state.part.kind).includes(view)) throw Error('A ' + state.part.kind + ' has whole-part views ' + wholePartViews(state.part.kind).join(', ') + ', not ' + view);
  for (const id of ids) if (!available.includes(id) || !geometry.byName.has('instance:' + id)) throw Error(LAYOUT.glb + ' has no interface ' + id);
  await mkdir(await confined(root, LAYOUT.closeups, false), {recursive: true});
  const captures = [];
  for (const id of ids) {
    const triangles = geometry.subtree(geometry.byName.get('instance:' + id)).flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    const normal = transformDirection(geometry.byName.get('interface:' + id).world, [0, 0, 1]);
    for (const view of interfaceViews({triangles, normal, viewport: CLOSEUP_VIEWPORT})) {
      const renderFile = closeupFile(id, view.mode);
      await saveBytes(await confined(root, renderFile, false), view.png);
      captures.push({interfaceId: id, framing: 'interface', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}, interfacePixels: view.interfacePixels});
    }
  }
  if (views?.length) {
    await mkdir(await confined(root, LAYOUT.views, false), {recursive: true});
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of partViews({triangles, views, viewport: VIEW_VIEWPORT})) {
      const renderFile = viewFile(view.view, view.mode);
      await saveBytes(await confined(root, renderFile, false), view.png);
      captures.push({view: view.view, framing: 'whole_part', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}});
    }
  }
  return indexCaptures(root, glb, captures);
}

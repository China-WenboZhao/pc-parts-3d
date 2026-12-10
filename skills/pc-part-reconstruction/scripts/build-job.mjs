// Generated jobs: resolve part.json's job models and the library standards they implement, run the job's
// generator, and check the outputs on disk. A model may implement an unreleased standard, or fail its conformance:
// it is built, so it can be inspected, but the standards or conformance gate fails, which blocks release.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {hash, json, confined, save, saveBytes} from './job-files.mjs';
import {librarySources, receiptBytes} from './sources.mjs';
import {conformance, resolveModel} from './job-models.mjs';
import {readGeometry, bounds, contactCentres} from './glb-reader.mjs';
import {fromTRS, scaleMatrix, transformDirection, transformPoint} from './transform.mjs';
import {DEFAULT_TOLERANCE_MM, measureContactGrid, placementMatrix, interfaceFrameMatrix, compareFrames, rebuildIssues} from './measured-checks.mjs';
import {interfaceViews, partViews, encodePng} from './render.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
import {imageInfo} from './image-info.mjs';
import {independenceIssues, jobStamps, reconstructionIssues, reviewerStamps, stampIssues, stampOf} from './policies.mjs';
import {receiptIssue, validateGlb} from './glb-validator.mjs';
import {mmPerPx, readRegistration, registrationQuad} from './registration.mjs';
import {placementIssues} from './placements.mjs';
import {LANDMARK_LIMIT_MIN_PX, landmarkGate, landmarkPoints, readRegistrations} from './landmarks.mjs';
import {MARK_COLORS, MIN_CROP_PX, decodePng, drawMarks, gridStep, griddedCrop, photoReceipt} from './photo.mjs';
import {onPlane, projectPoint} from '../generators/shared/appearance.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {wholePartViews} from './review-vocabulary.mjs';
import {BUILD_OUTPUTS, LAYOUT, closeupFile, overlayFile, registrationFile, viewFile} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';

export const GENERATOR_ID = /^[a-z0-9][a-z0-9-]*$/;

// <generatorsRoot>/<id>/generate.mjs (skills/pc-part-reconstruction/generators/ by default) must export generator
// {id, version} and generate(input).
export async function loadGenerator(generatorsRoot, id) {
  if (typeof id !== 'string' || !GENERATOR_ID.test(id)) throw Error('workflow.json build.generator must name a generator directory');
  const file = path.join(generatorsRoot, id, 'generate.mjs');
  let module;
  try {
    // A generators root outside the repository resolves three and '#shapes/...' through the resolve hook.
    registerResolveHooks();
    module = await import(pathToFileURL(file).href);
  } catch (e) {
    throw Error('Cannot load generator ' + id + ': ' + e.message);
  }
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// Everything a generator needs, resolved from the job and the library. Throws when the build cannot run.
// Problems that only block release are returned: standardIssues (a standard that is not released, deprecated or
// changed since release, a missing library source) and conformanceIssues (job-models.mjs conformance).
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
  // One resolution per job model and the params its instances give (part.mjs variantKey), keyed by variantKey:
  // instances that give the same params share it. A model's own issues are listed once, whatever its variants.
  const instances = Array.isArray(part?.instances) ? part.instances : [];
  const variants = new Map();
  for (const instance of instances) if (typeof instance?.component === 'string' && !variants.has(variantKey(instance))) variants.set(variantKey(instance), instance);
  const components = new Map(), standardIssues = new Set(), conformanceIssues = new Set();
  for (const key of [...variants.keys()].sort()) {
    const instance = variants.get(key);
    const resolved = await resolveModel(root, instance.component, roots, state, instance);
    resolved.conformance = await conformance(resolved);
    for (const issue of resolved.standardIssues) standardIssues.add(instance.component + ': ' + issue);
    for (const issue of resolved.conformance) conformanceIssues.add(issue);
    components.set(key, resolved);
  }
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
  return {generator, part, partSha256: hash(partBytes), sources, components, standardIssues: [...standardIssues], conformanceIssues: [...conformanceIssues], images, registrations};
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
    const component = resolved.components.get(variantKey(instance));
    const expected = component.mating.expected();
    const result = {contacts: 'fail', frames: 'fail'};
    byInterface[instance.id] = result;
    if (!geometry) continue;
    const centres = contactCentres(geometry, instance.id).map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    const contacts = measureContactGrid({centres, expected, toleranceMm: component.standard.toleranceMm, expectedToFrame: placementMatrix(instance.placement)});
    issues.push(...contacts.issues.map(issue => instance.id + ' contacts: ' + issue));
    // An outline-only standard models no contacts: none may be drawn, and the contacts stay unknown.
    result.contacts = expected.outlineOnly && contacts.status === 'pass' ? 'unknown' : contacts.status;
    const expectedFrame = interfaceFrameMatrix(instance.placement, component.mating.frame());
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

// The standards, conformance, measured and rebuild gates of a generated job. Never throws: when the build cannot
// run, all four gates fail with the reason. The rebuild gate marks integrityError when an output no longer matches
// build-manifest.json, which means it was changed outside part_build.
export const BUILD_GATES = ['standards', 'conformance', 'measured', 'rebuild'];
export async function buildGates(root, state, roots) {
  let generated;
  try {
    generated = await generateJob(root, state, roots);
  } catch (e) {
    return {gates: BUILD_GATES.map(id => ({id, status: 'fail', issues: [e.message]})), measured: {}, resolved: null};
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
  // Every other position cites a placement measurement (spec §5), and a measured position is T0 (D9). An instance
  // placed from the layout drawing, because every photo hides it, is marked drawn; one measured through a registration
  // accepted without the blind cross-check is marked unchecked, with the reason. Both are not assessable on a
  // cross-checked photo, so the tiers cap them.
  let drawn = new Set();
  const pending = [];
  if (measured.geometry) {
    const placements = await placementIssues({root, state, resolved, geometry: measured.geometry, kindRuled});
    measured.issues.push(...placements.issues);
    pending.push(...(placements.unknowns ?? []));
    for (const id of placements.failed) if (measured.byInterface[id]) measured.byInterface[id].placement = 'fail';
    drawn = new Set(placements.drawn ?? []);
    for (const id of drawn) if (measured.byInterface[id]) measured.byInterface[id].drawn = true;
    for (const [id, reason] of Object.entries(placements.unchecked ?? {})) if (measured.byInterface[id]) measured.byInterface[id].unchecked = reason;
  }
  // The landmark gate (spec §6.3): a miss fails the measured gate. A landmark not yet observed or on a view not yet
  // registered is pending: it is listed in the gate's unknowns without failing it, and the interface lacks
  // measured.landmarks for T0 (decision D6). A landmark every photo hides, or one the photos cannot tell from a turned
  // or mirrored position, is not assessable: T0 does not ask for it and the tiers cap the interface. The landmarks of a
  // drawn instance cannot be seen, so they are not judged.
  const landmarks = await landmarkGate({root, state, resolved, drawn});
  measured.issues.push(...landmarks.issues);
  for (const [id, status] of Object.entries(landmarks.byInterface)) if (measured.byInterface[id]) measured.byInterface[id].landmarks = status;
  for (const [id, reason] of Object.entries(landmarks.notAssessable ?? {})) if (measured.byInterface[id]) measured.byInterface[id].landmarkReason = reason;
  pending.push(...landmarks.unknowns);
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('standards', resolved.standardIssues),
      gate('conformance', resolved.conformanceIssues),
      gate('measured', measured.issues, pending.length ? {unknowns: pending} : {}),
      gate('rebuild', rebuild.issues, rebuild.tampered ? {integrityError: true} : {})
    ],
    measured: measured.byInterface,
    resolved
  };
}

// The build records part_build keeps in evidence/build.json (paths.mjs LAYOUT.build), oldest first: [{id, author,
// reason, partSha256, modelSha256, outputs: {<output path>: sha256}, revision, builtAt}]. author is the stamp of the
// agent that wrote part.json and the job models, which no reviewer and no observer may share (policies.mjs
// jobStamps). The last record names the outputs part_regenerate must reproduce.
export async function readBuilds(root) {
  try {
    return (await json(await confined(root, LAYOUT.build))).builds ?? [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw Error(LAYOUT.build + ' cannot be read: ' + e.message);
  }
}

// part_build: generate, then, under the job lock, write the changed outputs and record a model revision when
// the GLB is new. A new GLB needs revision budget; without it the build is refused and nothing is written.
// A GLB already recorded (an identical rebuild, or a revert) writes outputs without a new revision. Every build is
// stamped with its author and recorded in evidence/build.json, and the Khronos glTF Validator's receipt of the GLB
// is written to evidence/format.json for the record; the format gate runs the validator on the GLB itself.
export async function partBuild(root, roots, {reason, author, session}) {
  root = path.resolve(root);
  const stamp = stampOf({agent: author, session}, 'author');
  const stampProblems = stampIssues(stamp, 'author');
  if (stampProblems.length) throw Error('part_build needs the stamp of the author who wrote ' + LAYOUT.part + ' and the job models: ' + stampProblems.join('; '));
  const state = await json(await confined(root, LAYOUT.workflow));
  if (!state.build?.generator) throw Error('This job has no build.generator; part_build runs only for generated jobs');
  if (state.target !== 'tiered') throw Error('part_build runs only for target tiered');
  const independence = independenceIssues(stamp, await jobStamps(root));
  if (independence.length) throw Error(independence.join('; '));
  // The reverse of part_review's rule: an agent that recorded a verdict of this job does not build it.
  const review = await confined(root, LAYOUT.review).then(json).catch(() => null);
  const reviewer = reviewerStamps(review).find(r => r.id === author || r.session === session);
  if (reviewer) throw Error('The author shares ' + (reviewer.id === author ? 'id ' + author : 'session ' + session) + ' with a reviewer in ' + LAYOUT.review + '; the agent that builds a job is never its reviewer');
  const {files, resolved} = await generateJob(root, state, roots);
  const modelSha256 = hash(files[LAYOUT.glb]);
  // The validator reads only the new bytes. When it cannot run, the build still completes and the format gate reports why.
  let format = null, formatIssue = null;
  try {
    format = await validateGlb(files[LAYOUT.glb]);
    formatIssue = receiptIssue(format);
  } catch (e) {
    formatIssue = 'The Khronos glTF Validator cannot run from node_modules (' + e.message + '); run npm ci';
  }
  return updateWorkflow(root, async current => {
    // Generation ran unlocked; refuse if part.json changed meanwhile, so outputs always match their manifest.
    if (hash(await readFile(await confined(root, LAYOUT.part))) !== resolved.partSha256) throw Error(LAYOUT.part + ' changed during part_build; run part_build again');
    const isNew = !current.revisions.some(r => r.modelSha256 === modelSha256);
    if (isNew && current.revisions.length >= current.maxModelRevisions) {
      throw Error('Revision budget exhausted (' + current.revisions.length + ' of ' + current.maxModelRevisions + '); nothing was written. Acquire evidence, request review, or call budget_extend with a reason');
    }
    const builds = await readBuilds(root);
    // An interrupted write loop leaves outputs the rebuild gate reports as changed outside part_build; re-running part_build rewrites them.
    const written = [];
    for (const name of BUILD_OUTPUTS) {
      const before = await currentBytes(root, name);
      if (before && hash(before) === hash(files[name])) continue;
      await saveBytes(await confined(root, name, false), files[name]);
      written.push(name);
    }
    if (format) {
      const bytes = Buffer.from(JSON.stringify(format, null, 2) + '\n'), before = await currentBytes(root, LAYOUT.format);
      if (!before || hash(before) !== hash(bytes)) await saveBytes(await confined(root, LAYOUT.format, false), bytes);
    }
    let revision = null;
    if (isNew) {
      current.revisions.push({modelSha256, assetSha256: hash(files[LAYOUT.asset]), buildManifestSha256: hash(files[LAYOUT.manifest]), reason, recordedAt: new Date().toISOString()});
      revision = current.revisions.length;
    }
    const build = {
      id: 'build-' + (builds.length + 1), author: stamp, reason, partSha256: resolved.partSha256, modelSha256,
      outputs: Object.fromEntries(BUILD_OUTPUTS.map(name => [name, hash(files[name])])),
      revision: current.revisions.findIndex(r => r.modelSha256 === modelSha256) + 1, builtAt: new Date().toISOString()
    };
    await save(await confined(root, LAYOUT.build, false), {builds: [...builds, build]});
    const blocking = [...resolved.standardIssues, ...resolved.conformanceIssues];
    return {
      built: true, buildId: build.id, written, revision, modelSha256,
      revisionsUsed: current.revisions.length, maxModelRevisions: current.maxModelRevisions,
      standardIssues: resolved.standardIssues, conformanceIssues: resolved.conformanceIssues,
      format: format ? {errors: format.errors, warnings: format.warnings, validatorVersion: format.validatorVersion} : null, formatIssue,
      next: blocking.length
        ? 'Built for inspection; release stays blocked until every standard is released and every job model conforms: ' + blocking.join('; ')
        : formatIssue ? 'Built, but the format gate fails: ' + formatIssue
        : 'Run part_render for interface close-ups, then part_next'
    };
  });
}

export const CLOSEUP_VIEWPORT = [384, 384];
export const RENDERER = {name: 'pc-part-reconstruction software renderer', colorSpace: 'srgb', toneMapping: 'none', lighting: 'flat Lambert, 0.3 ambient, one light above and right of the camera', exposure: 1};
export const VIEW_VIEWPORT = [1024, 1024];
export const RENDER_INDEX = LAYOUT.renders;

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
// work/overlays/<ID>-<registration id>.png. A top registration shows the top-side instances; a rear registration
// shows the instances inserted sideways, such as the rear I/O. Each landmark is a ring at the landmark gate's limit,
// and contact 1 is green. The marks come from part.json and the components, as the landmark gate places them.
// Overlays are for instance reviewers and the user, never for observers. ids: the instances to draw, or null for all.
// Returns [{png, capture}], rendered and not yet written.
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
      const component = resolved.components.get(variantKey(instance));
      const upright = component.component.frame?.insertionAxis?.[1] === 1;
      if (registration.target === 'top' ? instance.placement.side !== 'top' : upright) continue;
      const expected = component.mating.expected();
      const place = point => transformPoint(placementMatrix(instance.placement), point);
      // An outline-only standard with no envelope: the outline shrinks to the frame origin, the housing centre.
      const outline = boxCorners(expected.outlineMm ?? {min: [0, 0, 0], max: [0, 0, 0]}).map(corner => toPx(place(corner)));
      const contacts = expected.positions.map(p => ({position: p.position, px: toPx(place(p.mm))}));
      const landmarks = component.landmarks.landmarks.filter(l => l.view === registration.target).map(l => {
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
  return overlays;
}

// Write evidence/renders.json: renders of an older model drop out of the index, and renders of this model are replaced
// by file.
async function indexCaptures(root, glb, captures) {
  const modelSha256 = hash(glb), kept = [...(await currentRenders(root, modelSha256)).values()].filter(c => !captures.some(n => n.renderFile === c.renderFile));
  await saveBytes(await confined(root, RENDER_INDEX, false), Buffer.from(JSON.stringify({modelSha256, captures: [...kept, ...captures]}, null, 2) + '\n'));
  return {modelSha256, captures};
}

// The captures part_render makes of the GLB bytes glb, rendered and not written: [{png, capture}]. Close-ups of the
// interfaces (default every interface, or none when views are given) and the whole-part views, or with mode overlay
// the overlays on the registered photos (renderOverlays). part_regenerate renders the captures evidence/renders.json
// records through the same function, so a regenerated render is byte for byte what part_render wrote.
export async function renderCaptures(root, state, roots, glb, {interfaces = null, views = null, mode} = {}) {
  if (mode !== undefined && mode !== 'overlay') throw Error('mode must be overlay, or left out for close-ups and views');
  if (mode === 'overlay') {
    if (views) throw Error('mode overlay draws on registered photos; leave views out');
    return renderOverlays(root, state, roots, interfaces);
  }
  const geometry = readGeometry(glb);
  const available = geometry.nodes.filter(n => n.extras.featureType === 'interface').map(n => n.extras.interfaceId);
  const ids = interfaces ?? (views ? [] : available);
  if (views) for (const view of views) if (!wholePartViews(state.part.kind).includes(view)) throw Error('A ' + state.part.kind + ' has whole-part views ' + wholePartViews(state.part.kind).join(', ') + ', not ' + view);
  for (const id of ids) if (!available.includes(id) || !geometry.byName.has('instance:' + id)) throw Error(LAYOUT.glb + ' has no interface ' + id);
  const renders = [];
  for (const id of ids) {
    const triangles = geometry.subtree(geometry.byName.get('instance:' + id)).flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    const normal = transformDirection(geometry.byName.get('interface:' + id).world, [0, 0, 1]);
    for (const view of interfaceViews({triangles, normal, viewport: CLOSEUP_VIEWPORT})) {
      const renderFile = closeupFile(id, view.mode);
      renders.push({png: view.png, capture: {interfaceId: id, framing: 'interface', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}, interfacePixels: view.interfacePixels}});
    }
  }
  if (views?.length) {
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of partViews({triangles, views, viewport: VIEW_VIEWPORT})) {
      const renderFile = viewFile(view.view, view.mode);
      renders.push({png: view.png, capture: {view: view.view, framing: 'whole_part', mode: view.mode, renderFile, renderSha256: hash(view.png), camera: view.camera, renderer: {...RENDERER, viewport: view.viewport}}});
    }
  }
  return renders;
}

// Write rendered captures to their work/ files (paths.mjs).
export async function writeRenders(root, renders) {
  for (const {png, capture} of renders) await saveBytes(await confined(root, capture.renderFile, false), png);
}

// The current model.glb of a generated job, for part_render and part_regenerate.
async function generatedGlb(root, state, tool) {
  if (!state.build?.generator) throw Error('This job has no build.generator; ' + tool + ' runs only for generated jobs');
  if (state.target !== 'tiered') throw Error(tool + ' runs only for target tiered');
  try {
    return await readFile(await confined(root, LAYOUT.glb));
  } catch {
    throw Error(LAYOUT.glb + ' is missing; run part_build first');
  }
}

// part_render: mating_face, oblique and geometry_only close-ups of each interface instance in the current
// model.glb, written to work/closeups/<id>-<mode>.png, and, when views are named, whole-part beauty and
// geometry_only views, written to work/views/<view>-<mode>.png. With views and no interfaces, no close-ups
// are rendered. Mode overlay draws the model on the registered photos instead (renderOverlays). Every capture is
// listed in evidence/renders.json under the model hash it was rendered from. Returns capture records for review.json.
export async function partRender(root, {interfaces = null, views = null, mode} = {}, roots) {
  root = path.resolve(root);
  const state = await json(await confined(root, LAYOUT.workflow));
  const glb = await generatedGlb(root, state, 'part_render');
  const renders = await renderCaptures(root, state, roots, glb, {interfaces, views, mode});
  await writeRenders(root, renders);
  return indexCaptures(root, glb, renders.map(r => r.capture));
}

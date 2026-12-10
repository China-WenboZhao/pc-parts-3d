// The review stage and the job's status. part_render draws what the reviewer reads: close-ups of every built
// interface, whole-part views, and overlays of the model on every registered photo. part_review records one verdict.
// part_status says what is done, missing or failing and what to do next; with role reviewer it lists the blind-mark
// subjects and the verdicts needed. The reviewer marks every subject blind before reading any render or overlay.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {hash, json, readJsonOr, save, saveBytes, withFileLock, confined, imageInfo, words} from './files.mjs';
import {readJob, sourceBytes} from './sources.mjs';
import {readMarks, readRegistrations, blindMarks, decodePng, griddedCrop, gridStep, drawMarks, MARK_COLORS, MIN_CROP_PX, croppable, mmPerPx, LANDMARK_LIMIT_MIN_PX, MIN_CHECK_POINTS} from './photo.mjs';
import {readGeometry, bounds, invertRigid, transformPoint, transformDirection} from './glb.mjs';
import {interfaceViews, partViews, encodePng, wholePartViews} from './render.mjs';
import {resolveStandard, standardInterface, standardVerdict, readStandardReview, standardFiles, parseStandardRef} from './standards.mjs';
import {effectiveParams, kindCheckSets, buildInputs, MODEL_NAME} from './build.mjs';
import {LAYOUT, STANDARD_LAYOUT, componentFile, closeupFile, viewFile, overlayFile, libraryPaths} from './paths.mjs';
import {onPlane, projectPoint} from '../generators/shared/appearance.mjs';
import {variantKey} from '../generators/shared/variants.mjs';

// The photo view each registration target and landmark view is seen in.
export const PHOTO_VIEW = Object.freeze({top: 'front', rear: 'rear_io'});
const SHOWN = 8;
const list = items => items.slice(0, SHOWN).concat(items.length > SHOWN ? ['and ' + (items.length - SHOWN) + ' more'] : []);

// ---- part_render ----

const OVERLAY_MARGIN_PX = 20, OVERLAY_MIN_PX = 50, OVERLAY_MAX_PX = 1480;
const BOX_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
function overlaySide(lo, hi, margin, limit) {
  const size = Math.ceil(Math.min(OVERLAY_MAX_PX, Math.max(OVERLAY_MIN_PX, hi - lo + 2 * margin)));
  let from = Math.floor((lo + hi) / 2 - size / 2), to = from + size;
  if (from < 0) [from, to] = [0, size];
  if (to > limit) [from, to] = [Math.max(0, limit - size), limit];
  return [from, to];
}
// The photo box around projected points, with a margin; null when they lie outside the photo.
function overlayBox(points, {width, height}) {
  const lo = [0, 1].map(k => Math.min(...points.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...points.map(p => p[k])));
  if (hi[0] < 0 || hi[1] < 0 || lo[0] > width || lo[1] > height) return null;
  const margin = OVERLAY_MARGIN_PX + 0.1 * Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const [x0, x1] = overlaySide(lo[0], hi[0], margin, width), [y0, y1] = overlaySide(lo[1], hi[1], margin, height);
  return [x0, y0, x1, y1];
}

// Overlays: for each registered photo and each built instance its view shows (a top photo the top-side instances,
// a rear photo the ones inserted sideways), the photo around it as a gridded crop with the model's outline (its
// bounding box in its own frame), its contacts, contact 1 in green, and each landmark as a ring at the landmark
// check's limit. For the reviewer and the user, after the blind marks.
async function overlays(root, job, geometry, report, ids) {
  const out = [], registrations = await readRegistrations(root);
  for (const registration of Object.values(registrations)) {
    const source = job.sources.find(s => s.id === registration.sourceId);
    if (source?.sha256 !== registration.sourceSha256) continue;
    const photo = decodePng(await sourceBytes(root, source)), plane = p => onPlane(registration.target, p), toPx = p => projectPoint(registration.homography, plane(p));
    for (const row of report.interfaces.filter(i => i.housing && (!ids || ids.includes(i.id)))) {
      const node = geometry.byName.get('instance:' + row.id), frame = geometry.byName.get('interface:' + row.id);
      if (!node || !frame) continue;
      const up = node.world[5] > 0, upright = transformDirection(frame.world, [0, 0, 1])[1] > 0.5;
      if (registration.target === 'top' ? !up : upright) continue;
      const toLocal = invertRigid(node.world), local = geometry.subtree(node).flatMap(n => geometry.vertices(n)).map(p => transformPoint(toLocal, p)), box = bounds(local);
      if (!box) continue;
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => transformPoint(node.world, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]).map(v => v * 1000)).map(toPx);
      const contacts = geometry.subtree(node).filter(n => n.extras.featureType === 'contact').map(n => ({position: n.extras.contactPosition, px: toPx(bounds(geometry.vertices(n)).center.map(v => v * 1000))}));
      const marks = (row.landmarks ?? []).filter(l => l.view === registration.target).map(l => ({px: toPx(l.boardMm), limitPx: Math.max(LANDMARK_LIMIT_MIN_PX, l.toleranceMm / mmPerPx(registration.homography, plane(l.boardMm)))}));
      const crop = overlayBox([...corners, ...contacts.map(c => c.px), ...marks.map(l => l.px)], photo);
      if (!crop) continue;
      const scale = Math.ceil(MIN_CROP_PX / Math.max(crop[2] - crop[0], crop[3] - crop[1])), image = griddedCrop(photo, crop, gridStep(crop), scale);
      drawMarks(image, [
        ...BOX_EDGES.map(([a, b]) => ({type: 'line', from: image.toCrop(corners[a]), to: image.toCrop(corners[b]), color: MARK_COLORS.outline})),
        ...contacts.map(c => ({type: 'dot', at: image.toCrop(c.px), radius: Math.max(1, Math.round(scale / 2)), color: c.position === 1 ? MARK_COLORS.pin1 : MARK_COLORS.contact})),
        ...marks.map(l => ({type: 'ring', at: image.toCrop(l.px), radius: l.limitPx * scale, color: MARK_COLORS.landmark}))
      ]);
      out.push({file: overlayFile(row.id, registration.sourceId), png: encodePng(image.width, image.height, image.rgb)});
    }
  }
  return out;
}

// part_render: close-ups of each built interface (or those given), whole-part views (or those given) and overlays,
// into work/renders/.
export async function partRender(root, {interfaces = null, views = null}) {
  const job = await readJob(root), glb = await readFile(path.join(root, LAYOUT.glb)).catch(() => Promise.reject(Error(LAYOUT.glb + ' is missing; run part_build first')));
  const report = await json(path.join(root, LAYOUT.report)), geometry = readGeometry(glb), files = [];
  const toMm = t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))});
  const ids = interfaces ?? report.interfaces.filter(i => i.housing).map(i => i.id);
  for (const id of ids) {
    const node = geometry.byName.get('instance:' + id), frame = geometry.byName.get('interface:' + id);
    if (!node || !frame) throw Error(LAYOUT.glb + ' has no built interface ' + id);
    const triangles = geometry.subtree(node).flatMap(n => geometry.triangles(n)).map(toMm);
    for (const view of interfaceViews({triangles, normal: transformDirection(frame.world, [0, 0, 1]), viewport: [384, 384]})) files.push({file: closeupFile(id, view.mode), png: view.png});
  }
  const kinds = views ?? (interfaces ? [] : wholePartViews(job.part.kind));
  if (kinds.length) for (const view of partViews({triangles: geometry.nodes.flatMap(n => geometry.triangles(n)).map(toMm), views: kinds, viewport: [1024, 1024]})) files.push({file: viewFile(view.view, view.mode), png: view.png});
  files.push(...await overlays(root, job, geometry, report, interfaces));
  for (const {file, png} of files) await saveBytes(await confined(root, file, false), png);
  const count = folder => files.filter(f => f.file.startsWith(folder)).length;
  return {modelSha256: hash(glb), closeups: count(LAYOUT.closeups), views: count(LAYOUT.views), overlays: count(LAYOUT.overlays), folder: LAYOUT.renders};
}

// ---- Blind subjects ----

// The intact PNG photos a reviewer can crop: [{source, view}].
async function croppablePhotos(root, job) {
  const photos = [];
  for (const source of job.sources.filter(s => s.kind === 'manufacturer_photo')) {
    const info = await sourceBytes(root, source).then(imageInfo, () => null);
    if (info?.format === 'png' && croppable(info)) photos.push(source);
  }
  return photos;
}

// Every job model variant's standard interface, without building anything: Map variantKey -> {ref, iface} or {issue}.
async function interfaces(root, roots, part) {
  const out = new Map(), standards = new Map();
  for (const instance of part.instances ?? []) {
    const key = variantKey(instance);
    if (out.has(key)) continue;
    try {
      if (!MODEL_NAME.test(instance.component ?? '')) throw Error(instance.id + ' needs a component, the job model it places');
      const model = await json(path.join(root, componentFile(instance.component, 'component'))).catch(() => Promise.reject(Error('job model ' + instance.component + ' needs ' + componentFile(instance.component, 'component'))));
      if (!standards.has(model.implements)) standards.set(model.implements, await resolveStandard(roots, model.implements));
      const standard = standards.get(model.implements), {params, issue} = effectiveParams(instance.component, model, standard, instance);
      if (issue) throw Error(issue);
      const iface = standardInterface(standard, params);
      if (iface.issues.length) throw Error(standard.ref + ' breaks its own interface: ' + iface.issues[0]);
      out.set(key, {ref: standard.ref, iface});
    } catch (e) {
      out.set(key, {issue: e.message});
    }
  }
  return {byVariant: out, standards: [...standards.keys()]};
}

// The blind-mark subjects, each {subject, on, done}: the kind rule's check points (all of a set on one photo of its
// view, marked or recorded hidden), every landmark "<instance> <landmark id>" (on one photo of its view), and the
// housing "<instance> housing" of every instance part.json records hidden (on every photo). A view with no photo
// has no subjects. A mark counts when it is the reviewer's, not the author's, on the photo's current bytes.
export async function blindSubjects(root, roots, job, part, resolved = null) {
  const marks = await readMarks(root), photos = await croppablePhotos(root, job), subjects = [];
  const on = (subject, source, latest = true) => blindMarks(marks, {subject, sourceId: source.id, sourceSha256: source.sha256, author: job.author, latest});
  const ofView = view => photos.filter(p => p.view === PHOTO_VIEW[view]);
  for (const set of await kindCheckSets(root, roots, job).catch(() => [])) {
    if (!ofView(set.view).length) continue;
    const enough = records => (set.count ? records.length >= set.count : records.filter(r => r.imagePx).length >= MIN_CHECK_POINTS || records.some(r => r.hidden));
    subjects.push({subject: set.subject, on: (set.count ?? 'at least ' + MIN_CHECK_POINTS) + ' on one ' + PHOTO_VIEW[set.view] + ' photo', done: ofView(set.view).some(p => enough(on(set.subject, p, false)))});
  }
  resolved ??= (await interfaces(root, roots, part)).byVariant;
  for (const instance of part.instances ?? []) for (const l of resolved.get(variantKey(instance))?.iface?.landmarks.landmarks ?? []) {
    if (!ofView(l.view).length) continue;
    const subject = instance.id + ' ' + l.id;
    subjects.push({subject, on: 'one ' + PHOTO_VIEW[l.view] + ' photo', done: ofView(l.view).some(p => on(subject, p).length)});
  }
  for (const instance of [...(part.instances ?? []), ...(part.unplaced ?? [])].filter(i => words(i.hidden))) {
    const subject = instance.id + ' housing';
    subjects.push({subject, on: 'every photo', done: photos.length > 0 && photos.every(p => on(subject, p).length)});
  }
  return subjects;
}

// ---- part_review ----

export const VERDICT_TARGETS = 'standard <id@version>, model <name>, instance <id> or appearance';
const FUNCTIONAL = ['key', 'latch', 'polarizing_wall', 'notch', 'ramp', 'lever', 'clip', 'landmark'];
const FEATURE_STATUS = ['modelled', 'missing', 'seen_not_modelled'];

// part_review: one verdict by a reviewer who is not the job's author, after their blind marks are complete. A
// standard's verdict goes to its review.json, bound to its files; the others to evidence/review.json, bound to the
// current model.glb. A model verdict lists the housing features checked: a functional one (key, latch, wall, notch,
// ramp, lever, clip, landmark) that is missing or not modelled fails it; a cosmetic one is recorded as seen, not
// modelled.
export async function partReview(root, {by, target, verdict, notes, features}, roots) {
  const job = await readJob(root);
  if (by === job.author) throw Error(by + ' is the author of this job; the reviewer is another agent');
  if (!['pass', 'fail'].includes(verdict)) throw Error('verdict must be pass or fail');
  const part = await json(path.join(root, LAYOUT.part)).catch(() => ({}));
  const pending = (await blindSubjects(root, roots, job, part)).filter(s => !s.done);
  if (pending.length) throw Error('Mark every subject blind first (' + pending.length + ' pending: ' + list(pending.map(s => s.subject)).join('; ') + '); part_status {role: reviewer} lists them');
  const [kind, ...rest] = String(target).split(' '), name = rest.join(' ');
  if (kind === 'standard') {
    const {id, version} = parseStandardRef(name), dir = libraryPaths(roots.libraryRoot).standardDir(id, version);
    const {filesSha256} = await standardFiles(dir).catch(() => Promise.reject(Error('Unknown standard ' + name)));
    const record = {by, verdict, notes, filesSha256, job: path.basename(root)};
    await save(path.join(dir, STANDARD_LAYOUT.review), {verdicts: [...await readStandardReview(dir), record]});
    return {target, verdict, bound: 'the files of ' + name};
  }
  const report = await json(path.join(root, LAYOUT.report)).catch(() => Promise.reject(Error('No ' + LAYOUT.report + '; run part_build and part_render first')));
  let recorded = verdict, why = null;
  if (kind === 'model') {
    if (!(part.instances ?? []).some(i => i.component === name)) throw Error('No instance places job model ' + name);
    if (!Array.isArray(features)) throw Error('A model verdict lists the housing features checked: features [{name, kind, status}], kind ' + [...FUNCTIONAL, 'cosmetic'].join('|') + ', status ' + FEATURE_STATUS.join('|'));
    for (const f of features) if (!words(f?.name) || ![...FUNCTIONAL, 'cosmetic'].includes(f?.kind) || !FEATURE_STATUS.includes(f?.status)) throw Error('feature ' + JSON.stringify(f) + ' needs name, kind ' + [...FUNCTIONAL, 'cosmetic'].join('|') + ' and status ' + FEATURE_STATUS.join('|'));
    const missing = features.filter(f => FUNCTIONAL.includes(f.kind) && f.status !== 'modelled');
    if (missing.length && verdict === 'pass') [recorded, why] = ['fail', 'functional features not modelled: ' + missing.map(f => f.name).join(', ')];
  } else if (kind === 'instance') {
    if (!report.interfaces.some(i => i.id === name && i.housing)) throw Error('Instance ' + name + ' is not built; part_build it first');
  } else if (kind !== 'appearance' || name) throw Error('target must be ' + VERDICT_TARGETS);
  const record = {target, by, verdict: recorded, notes, ...(features ? {features} : {}), ...(why ? {why} : {}), modelSha256: report.modelSha256};
  await withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => save(path.join(root, LAYOUT.review), {verdicts: [...(await readJsonOr(path.join(root, LAYOUT.review), {verdicts: []})).verdicts, record]}));
  return {target, verdict: recorded, ...(why ? {why} : {}), bound: 'model.glb ' + report.modelSha256.slice(0, 12)};
}

// ---- part_status ----

const DOCUMENTS = ['manufacturer_manual', 'manufacturer_drawing', 'manufacturer_cad'];

// The verdicts done needs, each {target, status: pass | fail | stale | missing}.
async function requiredVerdicts(root, roots, job, part, report, standards) {
  const verdicts = (await readJsonOr(path.join(root, LAYOUT.review), {verdicts: []})).verdicts.filter(v => v.by !== job.author);
  const glb = await readFile(path.join(root, LAYOUT.glb)).then(hash, () => null);
  const of = target => {
    const v = verdicts.filter(x => x.target === target).at(-1);
    return {target, status: !v ? 'missing' : v.modelSha256 !== glb ? 'stale' : v.verdict};
  };
  const needed = [];
  for (const ref of standards) {
    const {id, version} = parseStandardRef(ref), dir = libraryPaths(roots.libraryRoot).standardDir(id, version), v = await standardVerdict(dir);
    needed.push({target: 'standard ' + ref, status: v?.verdict ?? ((await readStandardReview(dir)).length ? 'stale' : 'missing')});
  }
  for (const name of new Set((part.instances ?? []).map(i => i.component))) needed.push(of('model ' + name));
  for (const row of report?.interfaces ?? []) if (row.housing && row.keyed) needed.push(of('instance ' + row.id));
  needed.push(of('appearance'));
  return needed;
}

// part_status: the phase (init, sources, spec, blind, placement, build, review, done), what is missing or failing
// and what to do next. Missing evidence is listed, never blocking; with role reviewer, the blind-mark subjects and
// the verdicts needed.
export async function partStatus(root, {role}, roots) {
  const result = phase => ({job: root, phase, done: phase === 'done'});
  let job;
  try {
    job = await readJob(root);
  } catch {
    return {...result('init'), next: 'part_init {job, kind, manufacturer, name, generator, author}'};
  }
  const sourceIssues = [];
  for (const source of job.sources) await sourceBytes(root, source).catch(e => sourceIssues.push(e.message));
  const photos = job.sources.filter(s => s.kind === 'manufacturer_photo');
  const counts = {sources: job.sources.length, photos: photos.length};
  if (!job.sources.some(s => DOCUMENTS.includes(s.kind)) || !photos.length || sourceIssues.length) {
    return {...result('sources'), counts, missing: list([...sourceIssues, ...(job.sources.some(s => DOCUMENTS.includes(s.kind)) ? [] : ['the exact part\'s manual or drawing']), ...(photos.length ? [] : ['a photo of each whole-part view (' + wholePartViews(job.part.kind).join(', ') + ')'])]), next: 'source_add the missing sources'};
  }
  const part = await json(path.join(root, LAYOUT.part)).catch(() => null), knowledge = await json(path.join(root, LAYOUT.knowledge)).catch(() => null);
  const specIssues = [];
  if (!part) specIssues.push(LAYOUT.part + ' is missing or not JSON');
  else if (part.inventory?.complete !== true) specIssues.push(LAYOUT.part + ' inventory.complete is not true');
  if (!knowledge?.facts?.length) specIssues.push(LAYOUT.knowledge + ' has no facts');
  const {byVariant, standards} = part ? await interfaces(root, roots, part) : {byVariant: new Map(), standards: []};
  specIssues.push(...[...byVariant.values()].filter(v => v.issue).map(v => v.issue));
  Object.assign(counts, {instances: part?.instances?.length ?? 0, placed: (part?.instances ?? []).filter(i => i.placement).length, standards: standards.length});
  if (specIssues.length) return {...result('spec'), counts, missing: list(specIssues), next: 'write ' + LAYOUT.part + ', ' + LAYOUT.knowledge + ' and the job models; author missing standards in the library'};
  const subjects = await blindSubjects(root, roots, job, part, byVariant), pending = subjects.filter(s => !s.done);
  counts.blind = {done: subjects.length - pending.length, total: subjects.length};
  const report = await json(path.join(root, LAYOUT.report)).catch(() => null);
  const verdicts = await requiredVerdicts(root, roots, job, part, report, standards);
  counts.verdicts = {passed: verdicts.filter(v => v.status === 'pass').length, total: verdicts.length};
  const reviewer = role === 'reviewer' ? {subjects: subjects.map(s => (s.done ? 'done ' : 'pending ') + s.subject + ' (' + s.on + ')'), verdicts: verdicts.map(v => v.status + ' ' + v.target)} : {};
  if (pending.length) return {...result('blind'), counts, missing: list(pending.map(s => s.subject + ' (' + s.on + ')')), next: 'a reviewer (not ' + job.author + ') crops and marks these blind with photo_mark purpose blind, before any render or overlay', ...reviewer};
  const registrations = await readRegistrations(root);
  const unregistered = Object.entries(PHOTO_VIEW).filter(([target]) => !Object.values(registrations).some(r => r.target === target) && photos.some(p => p.view === PHOTO_VIEW[target])).map(([target, view]) => 'a ' + target + ' registration of the ' + view + ' photo');
  const unplaced = (part.instances ?? []).filter(i => !i.placement).map(i => i.id + ' has no placement');
  if (unregistered.length || unplaced.length) return {...result('placement'), counts, missing: list([...unregistered, ...unplaced]), next: 'photo_register the photos, photo_mark purpose placement on each instance, and write the placements into ' + LAYOUT.part, ...reviewer};
  const stale = !report ? 'no ' + LAYOUT.report : report.inputs !== await buildInputs(root) ? LAYOUT.report + ' is older than the job\'s files' : null;
  const failing = (report?.checks ?? []).filter(c => c.status === 'fail').flatMap(c => c.issues.map(i => c.id + ': ' + i));
  if (stale || failing.length) return {...result('build'), counts, ...(stale ? {missing: [stale]} : {}), failing: list(failing), next: stale ? 'part_build' : 'fix the failing checks, then part_build', ...reviewer};
  const open = verdicts.filter(v => v.status !== 'pass');
  if (open.length) return {...result('review'), counts, confidence: report.confidence.score, missing: list(open.map(v => v.status + ' ' + v.target)), next: 'part_render, then a reviewer records part_review for each', ...reviewer};
  return {...result('done'), counts, confidence: report.confidence, unknowns: report.unknowns.length, next: 'commit the job; the commit is the release', ...reviewer};
}

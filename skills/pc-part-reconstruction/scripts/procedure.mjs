// The nine-step procedure of SKILL.md, from a part's name to its release. part_next reports where a tiered job
// stands: the step, the role that acts next (author, observer or reviewer), why, and the tools to run, all derived
// from the job's files and the audit's gates, so no agent has to remember the procedure. role_brief (role-brief.mjs)
// turns the same state into the observer's and the reviewer's briefs. A step is done when its files and gates say so;
// the first step that is not done is the job's step. Nothing here throws for a readable job: what it cannot read
// becomes a reason. No three.js at import; the generator, the standards and the job models load it when read.
import {readFile, access} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json} from './job-files.mjs';
import {librarySources, receiptBytes} from './sources.mjs';
import {readLedger, receiptBindingIssues} from './evidence-ledger.mjs';
import {imageInfo} from './image-info.mjs';
import {housingSubject, readObservations} from './observations.mjs';
import {readRegistrations} from './landmarks.mjs';
import {LAYOUT_DRAWING, MIN_CHECK_POINTS} from './registration.mjs';
import {croppable, isLayoutDrawing} from './photo.mjs';
import {readPlacements} from './placements.mjs';
import {currentRenders, loadGenerator} from './build-job.mjs';
import {missingRegenerable} from './regenerate.mjs';
import {INSTANCE_REVIEW_FEATURES, modelReview, tieredReviewFreshness} from './tiered-gates.mjs';
import {renderIssues, resolveStandard, standardInterface, standardJudgments} from './standards.mjs';
import {effectiveParams} from './job-models.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {effectiveVerdict} from './verdicts.mjs';
import {releaseStatus} from './workflow.mjs';
import {APPEARANCE_FEATURES, CLOSEUP_MODES, DETAIL_KINDS, VIEW_MODES, wholePartViews} from './review-vocabulary.mjs';
import {LAYOUT, STANDARD_LAYOUT, closeupFile, componentFile, viewFile} from './paths.mjs';

// The nine steps, each with the role that usually acts in it and its tools. SKILL.md lists the same steps.
export const STAGES = Object.freeze([
  {stage: 1, name: 'request', role: 'author', tools: ['part_init']},
  {stage: 2, name: 'resources', role: 'author', tools: ['source_fetch', 'source_import', 'source_attach', 'library_source_import']},
  {stage: 3, name: 'facts and inventory', role: 'author', tools: []},
  {stage: 4, name: 'observe', role: 'observer', tools: ['role_brief', 'photo_crop', 'photo_observe']},
  {stage: 5, name: 'register and place', role: 'author', tools: ['photo_crop', 'photo_register', 'placement_measure']},
  {stage: 6, name: 'model', role: 'author', tools: ['photo_measure', 'standard_render', 'standard_review', 'standard_release']},
  {stage: 7, name: 'build', role: 'author', tools: ['part_build', 'part_regenerate']},
  {stage: 8, name: 'review', role: 'reviewer', tools: ['part_render', 'role_brief', 'part_review', 'observation_resolve', 'escape_record', 'escape_close']},
  {stage: 9, name: 'release', role: 'author', tools: ['part_release', 'release_verify']}
]);

// The photo view a registration target, a landmark view and a check-point set are seen in.
export const PHOTO_VIEW = Object.freeze({top: 'front', rear: 'rear_io'});
const DOCUMENT_KINDS = ['manufacturer_manual', 'manufacturer_drawing', 'manufacturer_cad'];
const SHOWN = 5;
const list = items => items.slice(0, SHOWN).join('; ') + (items.length > SHOWN ? '; and ' + (items.length - SHOWN) + ' more' : '');
const exists = file => access(file).then(() => true, () => false);
const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

const step = (stage, role, reason, tools, files = []) => ({stage, stageName: STAGES[stage - 1].name, role, reason, tools, ...(files.length ? {files} : {})});
// The files the author writes for a new standard version at step 3, unreleased.
const STANDARD_FILES = {standard: STANDARD_LAYOUT.standard, core: STANDARD_LAYOUT.core, note: STANDARD_LAYOUT.note};

// Step 1 for a directory with no workflow.json.
export const requestStep = root => step(1, 'author', 'No ' + LAYOUT.workflow + ' in ' + root + ': start the job with part_init, giving the part\'s kind, manufacturer and full name and its generator', ['part_init']);

// The standard a job model implements, read from component.json without model.mjs, and the landmarks its params give,
// with the params of instance, when given, over component.json's (job-models.mjs effectiveParams).
async function modelStandard(root, name, roots, instance = null) {
  const where = componentFile(name, 'component');
  const hasModel = await confined(root, componentFile(name, 'model')).then(() => true, () => false);
  let component;
  try {
    component = await json(await confined(root, where));
  } catch (e) {
    return {hasModel, issue: 'job model ' + name + ' needs ' + where + ', naming the standard it implements (' + (e.code === 'ENOENT' ? 'missing' : e.message) + ')'};
  }
  let standard;
  try {
    standard = await resolveStandard(roots, component?.implements);
  } catch (e) {
    return {hasModel, component, issue: where + ': ' + e.message + '; write the standard now, as a new version in the library left unreleased (' + Object.values(STANDARD_FILES).join(', ') + ', from its sources; outline-only only as a recorded last resort); step 6 renders, reviews and releases it'};
  }
  const {params, issue} = effectiveParams(name, component, standard, instance);
  if (issue) return {hasModel, component, standard, issue};
  const iface = standardInterface(standard, params);
  if (iface.issues.length) return {hasModel, component, standard, issue: standard.ref + ' breaks its own interface: ' + iface.issues.join('; ')};
  return {hasModel, component, standard, landmarks: iface.landmarks.landmarks};
}

// The intact PNG photo receipts, which photo_crop can crop: [{sourceId, view, sha256, widthPx, heightPx}]. drawings:
// the layout drawings instead, manual pages attached as PNG with derivedFrom (photo.mjs isLayoutDrawing).
async function pngPhotos(root, state, {drawings = false} = {}) {
  const photos = [];
  for (const receipt of state.sources ?? []) {
    if (drawings ? !isLayoutDrawing(receipt) : receipt.kind !== 'manufacturer_photo') continue;
    const info = await receiptBytes(root, receipt).then(imageInfo, () => null);
    if (info?.format === 'png') photos.push({sourceId: receipt.id, view: receipt.view ?? null, sha256: receipt.sha256, widthPx: info.width, heightPx: info.height, croppable: croppable(info)});
  }
  return photos;
}

// What the steps read, once: the generator, part.json and its instances, each job model's standard and landmarks by
// model name (models), the same for each variant the instances place by part.mjs variantKey (variants), the PNG
// photos, the layout drawings, the observations and the accepted registrations.
export async function jobContext(root, state, roots) {
  const ctx = {root, state, roots, issues: [], generator: null, part: null, partError: null, instances: [], models: new Map(), variants: new Map(), photos: [], drawings: [], observations: [], registrations: []};
  try {
    ctx.generator = await loadGenerator(roots.generatorsRoot, state.build?.generator);
  } catch (e) {
    ctx.issues.push(e.message);
  }
  try {
    ctx.part = await json(await confined(root, LAYOUT.part));
  } catch (e) {
    ctx.partError = LAYOUT.part + (e.code === 'ENOENT' ? ' is missing' : ' is unreadable: ' + e.message);
  }
  ctx.instances = Array.isArray(ctx.part?.instances) ? ctx.part.instances.filter(i => i && typeof i === 'object') : [];
  // The inventoried instances every photo hides that are left unplaced: not modelled, so they need no job model.
  ctx.unplaced = Array.isArray(ctx.part?.unplaced) ? ctx.part.unplaced.filter(i => i && typeof i === 'object') : [];
  for (const name of new Set(ctx.instances.map(i => i.component).filter(n => typeof n === 'string'))) ctx.models.set(name, await modelStandard(root, name, roots));
  for (const instance of ctx.instances) {
    if (typeof instance.component !== 'string' || ctx.variants.has(variantKey(instance))) continue;
    ctx.variants.set(variantKey(instance), instance.params === undefined ? ctx.models.get(instance.component) : await modelStandard(root, instance.component, roots, instance));
  }
  ctx.photos = await pngPhotos(root, state);
  ctx.drawings = await pngPhotos(root, state, {drawings: true});
  try {
    const observations = await readObservations(root);
    ctx.observations = Array.isArray(observations) ? observations.filter(o => o && typeof o === 'object') : [];
  } catch (e) {
    ctx.issues.push(LAYOUT.observations + ' cannot be read: ' + e.message);
  }
  ctx.registrations = await readRegistrations(root, state, ctx.issues);
  return ctx;
}

export const photosOf = (ctx, target) => ctx.photos.filter(p => p.view === PHOTO_VIEW[target]);
const marksOn = (ctx, subject, photo) => ctx.observations.filter(o => o.subject === subject && o.sourceId === photo.sourceId && o.sourceSha256 === photo.sha256);
// The instances part.json records as hidden, {hidden: "<what covers it>"}: those placed from a lower-grade source, such
// as the layout drawing, and those left unplaced.
const isHidden = i => typeof i.hidden === 'string' && i.hidden.trim() !== '';
export const hiddenInstances = ctx => [...ctx.instances.filter(isHidden), ...(ctx.unplaced ?? []).filter(isHidden)];
// The registrations of photos, not of a layout drawing, which is not to scale.
const photoRegistrations = ctx => ctx.registrations.filter(r => r.registration.basis !== LAYOUT_DRAWING);

// A check-point set's tally on some images: per image the marks, and the marks plus the hidden records; the best
// image counts. A set with a count is pending until one image holds exactly that many records of it, marks plus
// hidden records; one with no count until one image holds MIN_CHECK_POINTS marks or a hidden record, since the
// observer looked and found too few: photo_register then accepts that photo without the blind cross-check.
function tally(ctx, set, images) {
  const tallies = images.map(photo => {
    const records = marksOn(ctx, set.subject, photo), marked = records.filter(o => o.imagePx).length;
    return {marked, accounted: marked + records.filter(o => o.hidden !== undefined).length};
  });
  const marked = Math.max(0, ...tallies.map(t => t.marked)), accounted = Math.max(0, ...tallies.map(t => t.accounted));
  return {marked, accounted, pending: set.count ? !tallies.some(t => t.accounted === set.count) : !tallies.some(t => t.marked >= MIN_CHECK_POINTS || t.accounted > t.marked)};
}

// The observer's task list: the check-point sets the generator's kind rules want, and every landmark subject of every
// instance, "<instance id> <landmark id>", each pending until it is marked or recorded hidden on a current PNG photo
// of its view. Every check point the kind rule defines is accounted for (tally), such as the mounting holes on the top
// and, on an ATX board, the rear I/O aperture corners. photo_register keeps its own rules. targets: the views marked.
// hidden: for each instance part.json records as hidden, placed or left unplaced, "<id> housing" on every PNG photo,
// marked where any of it shows or recorded hidden, pending until every photo holds a record. drawings: the top-view
// check points on each layout drawing, which is registered like a photo to place those instances.
export function observationTasks(ctx) {
  let sets = [];
  const mounts = ctx.instances.filter(i => ctx.models.get(i.component)?.standard?.standard?.matingRole === 'mount').length;
  try {
    sets = typeof ctx.generator?.checkPoints === 'function' ? ctx.generator.checkPoints(ctx.part ?? {}, {mounts}) : [];
  } catch (e) {
    ctx.issues.push('The generator\'s checkPoints() failed: ' + e.message);
  }
  const landmarks = [];
  for (const instance of ctx.instances) {
    const model = ctx.variants.get(variantKey(instance));
    for (const landmark of model?.landmarks ?? []) {
      const subject = instance.id + ' ' + landmark.id;
      landmarks.push({interfaceId: instance.id, subject, id: landmark.id, kind: landmark.kind, view: landmark.view, standard: model.standard.ref, pending: !photosOf(ctx, landmark.view).some(photo => marksOn(ctx, subject, photo).length)});
    }
  }
  const checkPoints = sets.map(set => {
    const count = Number.isInteger(set.count) && set.count > 0 ? set.count : null;
    return {...set, count, ...tally(ctx, {...set, count}, photosOf(ctx, set.view))};
  });
  // A photo too small to crop cannot be observed, so the housings are looked for on the others.
  const observable = ctx.photos.filter(p => p.croppable);
  const hidden = hiddenInstances(ctx).map(instance => {
    const subject = housingSubject(instance.id), missing = observable.filter(photo => !marksOn(ctx, subject, photo).length).map(p => p.sourceId);
    return {interfaceId: instance.id, subject, label: typeof instance.label === 'string' ? instance.label : null, missing, pending: !observable.length || missing.length > 0};
  });
  const drawings = ctx.drawings.flatMap(drawing => checkPoints.filter(s => s.view === 'top').map(set => ({sourceId: drawing.sourceId, subject: set.subject, what: set.what, count: set.count, bound: set.bound, ...tally(ctx, set, [drawing])})));
  return {checkPoints, landmarks, hidden, drawings, targets: [...new Set([...checkPoints.map(s => s.view), ...landmarks.map(l => l.view)])]};
}

// How many records of a check-point subject one photo takes, {count, bound}, or null when no count bounds it (a
// landmark subject, or a set the kind rule gives no count). photo_observe refuses a record beyond the count, so the
// observer's records of a set can reach the count and never pass it.
export async function checkPointLimit(root, state, roots, subject) {
  if (state.target !== 'tiered') return null;
  const set = observationTasks(await jobContext(root, state, roots)).checkPoints.find(s => s.subject === subject);
  return set?.count ? {count: set.count, bound: set.bound} : null;
}

// The kind rules' check-point set for a registration target, {subject, count}, or null when they give none for that
// view: photo_register then accepts the photo without the blind cross-check and caps what is measured through it.
export async function kindCheckSet(root, state, roots, target) {
  if (state.target !== 'tiered') return undefined;
  const set = observationTasks(await jobContext(root, state, roots)).checkPoints.find(s => s.view === target);
  return set ? {subject: set.subject, count: set.count} : null;
}

// Step 2: the exact-part document, a photo of every whole-part view, a PNG photo of every view the observer marks,
// and every receipt's bytes intact and its fields as its source tool bound them in the evidence ledger.
async function resourcesStep(ctx, tasks) {
  const {root, state} = ctx, sources = state.sources ?? [], issues = [];
  for (const receipt of sources) await receiptBytes(root, receipt).catch(e => issues.push(e.message));
  await readLedger(root).then(entries => issues.push(...receiptBindingIssues(entries, sources)), e => issues.push('Source receipts cannot be checked against the evidence ledger: ' + e.message));
  if (!sources.some(r => DOCUMENT_KINDS.includes(r.kind))) issues.push('no manufacturer manual, drawing or CAD of the exact part');
  for (const view of wholePartViews(state.part.kind)) if (!sources.some(r => r.kind === 'manufacturer_photo' && r.view === view)) issues.push('no manufacturer_photo with view ' + view);
  for (const target of tasks.targets) if (!photosOf(ctx, target).length) issues.push('no PNG manufacturer_photo with view ' + PHOTO_VIEW[target] + ' for the observer; photo_crop reads PNG only, so save a PNG copy in ' + LAYOUT.work + '/ and source_attach it');
  return issues.length ? step(2, 'author', 'Fetch the sources: ' + list(issues), STAGES[1].tools) : null;
}

// Step 3: knowledge.json with sourced facts, and part.json naming the part, its complete inventory and each instance's
// job model, whose component.json names a standard in the library. No positions are needed yet.
async function specStep(ctx) {
  const {root, state, part} = ctx, issues = [];
  let knowledge = null;
  try {
    knowledge = await json(await confined(root, LAYOUT.knowledge));
  } catch (e) {
    issues.push(LAYOUT.knowledge + (e.code === 'ENOENT' ? ' is missing' : ' is unreadable: ' + e.message));
  }
  if (knowledge) {
    const facts = Array.isArray(knowledge.facts) ? knowledge.facts : [], receipts = new Set((state.sources ?? []).map(s => s.id));
    if (!facts.length) issues.push(LAYOUT.knowledge + ' has no facts');
    for (const f of facts) {
      const cited = Array.isArray(f?.sourceIds) && f.sourceIds.length && f.sourceIds.every(id => receipts.has(id) || String(id).startsWith('lib:'));
      if (!f?.id || !f.subject || !f.predicate || !('value' in f) || !cited) issues.push('fact ' + (f?.id ?? '?') + ' needs id, subject, predicate, value and sourceIds citing source receipts');
    }
    // part_build names the asset; once it has, the knowledge must name the same one.
    const built = await confined(root, LAYOUT.asset).then(json).catch(() => null);
    if (built?.assetId && knowledge.assetId !== built.assetId) issues.push(LAYOUT.knowledge + ' assetId must be ' + built.assetId + ', the asset ' + LAYOUT.asset + ' names');
  }
  if (ctx.partError) issues.push(ctx.partError);
  else {
    for (const key of ['manufacturer', 'model']) if (state.part[key] != null && part?.identity?.[key] !== state.part[key]) issues.push(LAYOUT.part + ' identity.' + key + ' must be ' + state.part[key] + ', as ' + LAYOUT.workflow + ' says');
    if (part?.inventory?.complete !== true) issues.push(LAYOUT.part + ' inventory.complete is not true: list every connector, header, slot and mount, then set it');
    if (!ctx.instances.length) issues.push(LAYOUT.part + ' lists no instances');
    for (const i of ctx.instances) if (typeof i.id !== 'string' || typeof i.component !== 'string') issues.push('instance ' + (i.id ?? '?') + ' needs an id and a component, the job model it places');
    for (const issue of new Set([...ctx.models.values(), ...ctx.variants.values()].map(m => m.issue).filter(Boolean))) issues.push(issue);
  }
  return issues.length ? step(3, 'author', 'Write the facts and the inventory: ' + list(issues), [], [LAYOUT.knowledge, LAYOUT.part, componentFile('<name>', 'component')]) : null;
}

// Step 4: every check-point set and landmark subject marked blind.
function observeStep(tasks) {
  const pending = [
    ...tasks.checkPoints.filter(s => s.pending).map(s => s.subject + (s.count
      ? ' (all ' + s.count + ', ' + s.bound + ', each marked or recorded hidden on one ' + PHOTO_VIEW[s.view] + ' photo; ' + s.accounted + ' so far)'
      : ' (at least ' + MIN_CHECK_POINTS + ' on one ' + PHOTO_VIEW[s.view] + ' photo)')),
    ...tasks.landmarks.filter(l => l.pending).map(l => l.subject),
    ...tasks.hidden.filter(h => h.pending).map(h => h.subject + ' (on every PNG photo, marked where any of it shows or recorded hidden' + (h.missing.length ? '; not yet on ' + h.missing.join(', ') : '') + ')'),
    ...tasks.drawings.filter(d => d.pending).map(d => d.subject + ' on the layout drawing ' + d.sourceId + (d.count ? ' (all ' + d.count + ', ' + d.bound + '; ' + d.accounted + ' so far)' : ' (at least ' + MIN_CHECK_POINTS + ')'))
  ];
  return pending.length ? step(4, 'observer', 'Mark these blind before any model is placed: ' + list(pending) + '. Dispatch a separate observer with the text of role_brief {role: observer}', STAGES[3].tools) : null;
}

// The receipts with the bytes of a kind rule's library source, such as the ATX specification: a position citing one
// is measured by the rule, not by placement_measure.
async function kindRuleReceipts(ctx) {
  const ids = new Set();
  for (const rule of ctx.generator?.kindRules ?? []) {
    const entry = (await librarySources(ctx.roots, [rule.source])).entries.get(rule.source);
    for (const receipt of ctx.state.sources ?? []) if (entry && receipt.sha256 === entry.sha256) ids.add(receipt.id);
  }
  return ids;
}

// Step 5: an accepted registration of every view marked, and every instance placed from a placement measurement or
// a kind rule's standard. An instance every photo hides is placed on a registration of the layout drawing. While a
// view is unregistered, the step gives the author where the kind rule's standard puts its check points (checkPoints:
// [{subject, view, points: [{name, boardMm, sourceId, locator}]}]), which photo_register takes as checkPoints; the
// observer never sees them.
async function placeStep(ctx, tasks) {
  const issues = [], unregistered = [];
  for (const target of tasks.targets) {
    if (photoRegistrations(ctx).some(r => r.registration.target === target)) continue;
    unregistered.push(target);
    const marks = tasks.checkPoints.filter(s => s.view === target).map(s => s.subject);
    const hiddenMarks = tasks.checkPoints.filter(s => s.view === target && s.marked < MIN_CHECK_POINTS && !s.pending).map(s => s.subject);
    issues.push('no accepted ' + target + ' registration: register the ' + PHOTO_VIEW[target] + ' photo the observer marked with photo_register, from points a cited source places, such as the board corners' + (target === 'rear' ? ' on the top surface' : '')
      + (hiddenMarks.length ? ', with no checkPoints, since the observer recorded the ' + hiddenMarks.join(', ') + ' check points hidden; it is accepted without the blind cross-check, and what is measured through it is capped one tier lower'
        : marks.length ? ', checked against the ' + marks.join(', ') + ' marks, as checkPoints at the positions this step lists, with checkSubject ' + marks.join(', ')
          : ', with no checkPoints, since the kind rules give no check points for this view; it is accepted without the blind cross-check, and what is measured through it is capped one tier lower'));
  }
  // A placed instance every photo hides is placed on a registration of a lower-grade source, the layout drawing, or
  // moved to part.json unplaced: inventoried, not modelled, and listed as unknown.
  const hidden = new Set(ctx.instances.filter(isHidden).map(i => i.id));
  if (hidden.size && !ctx.registrations.some(r => r.registration.basis === LAYOUT_DRAWING)) issues.push('no accepted registration of a layout drawing for ' + list([...hidden]) + ', which ' + LAYOUT.part + ' records as hidden: render the manual\'s layout page to PNG in ' + LAYOUT.work + '/, source_attach it as kind manufacturer_manual with the page as its locator and derivedFrom the manual\'s receipt, have the observer mark its ' + tasks.checkPoints.filter(s => s.view === 'top').map(s => s.subject).join(', ') + ' check points, and register it with photo_register, target top, from the board corners; with no layout drawing, move each to ' + LAYOUT.part + ' unplaced, which models none and lists each as unknown');
  let placements = [];
  try {
    placements = await readPlacements(ctx.root);
  } catch (e) {
    issues.push(LAYOUT.placements + ' cannot be read: ' + e.message);
  }
  const ruled = await kindRuleReceipts(ctx);
  for (const instance of ctx.instances) {
    const p = instance.placement, position = instance.evidence?.position;
    if (!finite3(p?.positionMm) || !Number.isFinite(p?.rotationDeg) || !['top', 'bottom'].includes(p?.side)) issues.push(instance.id + ' has no placement {positionMm, rotationDeg, side}');
    else if (position?.measurementId !== undefined) {
      if (!placements.some(m => m.id === position.measurementId && m.interfaceId === instance.id)) issues.push(instance.id + ' cites placement measurement ' + position.measurementId + ', which does not measure it');
    } else if (!(position?.sources ?? []).some(id => ruled.has(id))) issues.push(instance.id + ' position cites neither a placement_measure measurement nor a kind rule\'s standard' + (hidden.has(instance.id) ? '; it is recorded hidden, so measure it with placement_measure on the layout drawing\'s registration' : ''));
  }
  if (!issues.length) return null;
  let positions = [];
  try {
    positions = unregistered.length && typeof ctx.generator?.checkPointPositions === 'function' ? ctx.generator.checkPointPositions(ctx.part ?? {}).filter(s => unregistered.includes(s.view) && tasks.checkPoints.some(c => c.subject === s.subject)) : [];
  } catch (e) {
    issues.push('The generator\'s checkPointPositions() failed: ' + e.message);
  }
  return {...step(5, 'author', 'Register the photos and place the parts: ' + list(issues), STAGES[4].tools, [LAYOUT.part]), ...(positions.length ? {checkPoints: positions} : {})};
}

// A standard version's review: the judgments with no current verdict, and those whose verdict failed.
export async function standardReviewState(loaded) {
  const judgments = standardJudgments(loaded.standard);
  const review = await json(path.join(loaded.dir, STANDARD_LAYOUT.review)).catch(() => null);
  const fresh = review?.standardSha256 === loaded.standardSha256 && review?.coreSha256 === loaded.coreSha256;
  const verdict = name => (fresh ? effectiveVerdict(review.judgments?.[name]) : null);
  return {judgments, failed: judgments.filter(name => verdict(name)?.status === 'fail'), pending: judgments.filter(name => !verdict(name))};
}

// The unreleased or unusable standards the job models implement, by reference.
export function jobStandards(ctx) {
  const standards = new Map();
  for (const model of ctx.models.values()) if (model.standard && !standards.has(model.standard.ref)) standards.set(model.standard.ref, model.standard);
  return [...standards.values()];
}

// Step 6: every job model drawn, and every standard released and usable: rendered by the author, reviewed by a
// separate reviewer, released by the author. Author work comes first, in the order the items are listed.
async function modelStep(ctx) {
  const items = [];
  for (const [name, model] of ctx.models) {
    if (!model.hasModel) items.push({order: 1, role: 'author', reason: 'write ' + componentFile(name, 'model') + ', which draws the housing of ' + name + ' from this board\'s photos around the core of ' + (model.standard?.ref ?? 'its standard') + ', with look dimensions from photo_measure', tools: ['photo_measure'], files: [componentFile(name, 'model'), componentFile(name, 'component')]});
  }
  for (const standard of jobStandards(ctx)) {
    if (standard.usable) continue;
    if (standard.released) {
      items.push({order: 5, role: 'author', reason: standard.ref + ' cannot ship (' + standard.issues.join('; ') + '): write a new version and point the job models at it', tools: []});
      continue;
    }
    const renders = await renderIssues(standard);
    if (renders.issues.length) {
      items.push({order: 0, role: 'author', reason: standard.ref + ': ' + renders.issues[0], tools: ['standard_render']});
      continue;
    }
    const review = await standardReviewState(standard);
    if (review.failed.length) items.push({order: 2, role: 'author', reason: standard.ref + ' failed review on ' + review.failed.join(', ') + ': fix standard.json or core.mjs from its sources, then standard_render again', tools: ['standard_render']});
    else if (review.pending.length) items.push({order: 3, role: 'reviewer', reason: standard.ref + ' needs verdicts on ' + review.pending.join(', ') + '. Dispatch a separate reviewer with the text of role_brief {role: reviewer}', tools: ['role_brief', 'standard_review']});
    else items.push({order: 4, role: 'author', reason: standard.ref + ' is reviewed: release it with standard_release', tools: ['standard_release']});
  }
  if (!items.length) return null;
  items.sort((a, b) => a.order - b.order);
  const chosen = items.filter(i => i.role === items[0].role);
  return step(6, items[0].role, 'Model the parts: ' + list(chosen.map(i => i.reason)), [...new Set(chosen.flatMap(i => i.tools))], [...new Set(chosen.flatMap(i => i.files ?? []))]);
}

// Step 7 before the first build.
// A fresh clone, or a deleted work/ or output/: the evidence records files the git-ignored folders no longer hold.
// part_regenerate rebuilds them from the evidence and checks every sha256, before any other step reads them.
async function regenerateStep(ctx) {
  const missing = await missingRegenerable(ctx.root);
  return missing.length ? step(7, 'author', 'Regenerate what the evidence records: ' + list(missing) + (missing.length === 1 ? ' is' : ' are') + ' missing. part_regenerate rebuilds ' + LAYOUT.output + '/ and ' + LAYOUT.work + '/ from the committed files and checks each sha256 against ' + LAYOUT.build + ', ' + LAYOUT.cropIndex + ' and ' + LAYOUT.renders, ['part_regenerate']) : null;
}

async function buildStep(ctx) {
  const built = await exists(path.join(ctx.root, LAYOUT.glb)) && await exists(path.join(ctx.root, LAYOUT.asset));
  return built ? null : step(7, 'author', 'Build the board with part_build, which writes ' + LAYOUT.output + '/ and runs every automatic gate', ['part_build']);
}

// The verdicts the review still needs, and those that failed, for the current build. A verdict counts only while the
// review is fresh, and a housing verdict only for the job model files it judged.
const readJob = (root, key) => confined(root, LAYOUT[key]).then(json).catch(() => null);
export async function verdictState(root, state, asset, glbHash) {
  const review = await readJob(root, 'review');
  const sha = key => confined(root, LAYOUT[key]).then(file => readFile(file)).then(hash, () => null);
  const fresh = !tieredReviewFreshness({review, glbHash, assetSha: await sha('asset'), inventorySha: await sha('inventory'), knowledgeSha: await sha('knowledge')}).length;
  const failed = [], pending = [];
  const judge = (label, value) => {
    const verdict = fresh ? effectiveVerdict(value) : null;
    if (verdict?.status === 'fail') failed.push(label + ' (' + verdict.reason + ')');
    else if (verdict?.status !== 'pass') pending.push(label);
  };
  for (const i of asset.interfaces ?? []) for (const feature of INSTANCE_REVIEW_FEATURES) judge(i.id + '/' + feature, review?.sockets?.find(s => s.interfaceId === i.id)?.features?.[feature]);
  const manifest = await readJob(root, 'manifest');
  for (const c of manifest?.components ?? []) {
    const entry = modelReview(review, c.name);
    judge(c.name + '/housing', entry?.componentSha256 === c.componentSha256 && entry?.modelSha256 === c.modelSha256 ? entry.features?.housing : null);
  }
  const appearance = review?.appearance?.modelSha256 === glbHash ? review.appearance : null;
  for (const feature of APPEARANCE_FEATURES) judge('appearance/' + feature, appearance?.verdicts?.[feature] ?? appearance?.features?.[feature]);
  for (const kind of DETAIL_KINDS) {
    const listed = (appearance?.details ?? []).some(d => d?.kind === kind);
    judge('detail/' + kind, listed ? {status: 'pass'} : appearance?.verdicts?.[kind]);
  }
  return {review, fresh, failed, pending};
}

// The part_render captures a reviewer needs and the current build lacks: close-ups of every interface, the whole-part
// views, and overlays once a photo is registered.
async function missingRenders(ctx, asset, glbHash) {
  const renders = await currentRenders(ctx.root, glbHash), missing = [];
  const closeups = (asset.interfaces ?? []).filter(i => CLOSEUP_MODES.some(mode => !renders.has(closeupFile(i.id, mode)))).map(i => i.id);
  if (closeups.length) missing.push('close-ups of ' + list(closeups) + ' (part_render)');
  const views = wholePartViews(ctx.state.part.kind).filter(view => VIEW_MODES.some(mode => !renders.has(viewFile(view, mode))));
  if (views.length) missing.push('the whole-part views ' + views.join(', ') + ' (part_render with views)');
  if (ctx.registrations.length && ![...renders.values()].some(c => c.framing === 'overlay')) missing.push('overlays on the registered photos (part_render with mode overlay)');
  return missing;
}

// Steps 8 and 9 once every earlier gate passes: render, fix what failed, have the reviewer judge and close escapes,
// then release.
async function reviewStep(ctx, report, memory) {
  const failing = report.gates.filter(g => g.status !== 'pass');
  if (!failing.length) {
    const release = await releaseStatus(ctx.root, ctx.state);
    if (release.present && release.current) return {...step(9, 'author', 'Released: ' + LAYOUT.release + ' describes the current files; check it later with release_verify', ['release_verify']), done: true};
    return step(9, 'author', 'Every gate passes: release with part_release', ['part_release']);
  }
  const asset = (await readJob(ctx.root, 'asset')) ?? {interfaces: []};
  const verdicts = await verdictState(ctx.root, ctx.state, asset, report.modelSha256);
  const open = (memory.items ?? []).filter(f => f.blocking).map(f => f.id + ' ' + f.interfaceId + '/' + f.feature + ': ' + f.note);
  const fixes = [...verdicts.failed.map(v => 'the reviewer failed ' + v), ...open];
  if (fixes.length) return step(8, 'author', 'Fix the cause and rebuild with part_build, then resolve each finding with observation_resolve; if a verdict is wrong, have the reviewer judge again: ' + list(fixes), ['part_build', 'observation_resolve']);
  if (verdicts.pending.length) {
    const missing = await missingRenders(ctx, asset, report.modelSha256);
    if (missing.length) return step(8, 'author', 'Render for the reviewer: ' + missing.join('; '), ['part_render']);
    return step(8, 'reviewer', 'Verdicts needed: ' + list(verdicts.pending) + '. Dispatch a separate reviewer with the text of role_brief {role: reviewer}', ['role_brief', 'part_review']);
  }
  const escapes = failing.find(g => g.id === 'escapes');
  if (escapes) return step(8, 'reviewer', 'Close each escape with escape_close, naming the gate, test or rubric item that would have caught it, by a reviewer who did not find it: ' + list(escapes.issues), ['role_brief', 'escape_close']);
  return step(8, 'author', failing.map(g => g.id + ': ' + list(g.issues)).join('; ') + '. ' + (failing[0].action ?? ''), []);
}

// The step of a failing gate after the build. measured unknowns (landmarks not observed or on an unregistered view,
// and unplaced housings not yet looked for) are pending work that blocks T0 without failing the gate, so they are
// routed back to the step that settles them. A landmark hidden or ambiguous on every photo is not pending: it is not
// assessable, and caps the tier instead.
const GATE_STAGES = {configuration: 1, references: 2, identity: 3, inventory: 3, semantics: 3, knowledge: 3, standards: 6, conformance: 6, model: 7, rebuild: 7, format: 7, measured: 7};
async function gateStep(ctx, report, memory) {
  const integrity = report.gates.find(g => g.integrityError);
  if (integrity) return step(GATE_STAGES[integrity.id] ?? 8, 'author', 'Stop and investigate: the ' + integrity.id + ' gate reports an integrity error: ' + list(integrity.issues) + '. ' + integrity.action, []);
  const failing = report.gates.filter(g => g.status !== 'pass' && GATE_STAGES[g.id]).sort((a, b) => GATE_STAGES[a.id] - GATE_STAGES[b.id]);
  const gate = failing[0];
  if (gate) {
    const issues = gate.id + ': ' + list(gate.issues);
    if (gate.id === 'configuration') return step(1, 'author', issues, []);
    if (gate.id === 'references') return step(2, 'author', issues + '. ' + gate.action, STAGES[1].tools);
    if (GATE_STAGES[gate.id] === 3) return step(3, 'author', issues + '. ' + gate.action, [], [LAYOUT.knowledge, LAYOUT.part]);
    if (gate.id === 'standards') return step(6, 'author', issues, ['standard_render', 'standard_release']);
    if (gate.id === 'conformance') return step(6, 'author', issues + '; fix the job models, then part_build', ['part_build'], [componentFile('<name>', 'model'), componentFile('<name>', 'component')]);
    // part_build runs the Khronos glTF Validator from node_modules and records its report, so a failing format gate
    // means the GLB has errors or warnings, or the validator is not installed (npm ci installs it).
    if (gate.id === 'format') return step(7, 'author', issues + '; fix the job models until the validator reports no errors or warnings, then part_build', ['part_build'], [componentFile('<name>', 'model')]);
    if (gate.id === 'measured') return step(7, 'author', issues + '; correct ' + LAYOUT.part + ' or the job model from the measurements, then part_build', ['placement_measure', 'part_build'], [LAYOUT.part]);
    return step(7, 'author', issues + '. ' + (gate.action ?? ''), ['part_build']);
  }
  const unknowns = report.gates.find(g => g.id === 'measured')?.unknowns ?? [];
  const unregistered = unknowns.filter(u => / has no registered /.test(u)), unobserved = unknowns.filter(u => / not observed$/.test(u));
  if (unregistered.length) return step(5, 'author', list(unregistered), ['photo_crop', 'photo_register']);
  if (unobserved.length) return step(4, 'observer', list(unobserved) + ' on a registered photo. Dispatch the observer with the text of role_brief {role: observer}', STAGES[3].tools);
  // Anything else a photo cannot settle, such as a landmark every photo hides, is not assessable: the tiers cap it and
  // release.json lists it under unknowns, so the procedure moves on.
  return reviewStep(ctx, report, memory);
}

// The job's step for part_next. report: the audit; memory: the evidence ledger's findings.
export async function procedureStep({root, state, roots, report, memory}) {
  if (report.gates.some(g => g.id === 'configuration')) return gateStep({root, state, roots}, report, memory);
  const ctx = await jobContext(root, state, roots);
  const tasks = observationTasks(ctx);
  for (const check of [() => resourcesStep(ctx, tasks), () => regenerateStep(ctx), () => specStep(ctx), () => observeStep(tasks), () => placeStep(ctx, tasks), () => modelStep(ctx), () => buildStep(ctx)]) {
    const found = await check();
    if (found) return found;
  }
  return gateStep(ctx, report, memory);
}

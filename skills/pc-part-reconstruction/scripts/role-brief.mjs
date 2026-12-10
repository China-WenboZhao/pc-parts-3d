// role_brief: the brief a separate observer or reviewer agent works from, generated from the job's state into the
// fixed text of agents/<role>.md, so no brief is written by hand and none goes stale.
// - observer: the photos to mark, the check points the generator's kind rules want and every landmark subject of
//   every interface. Nothing that places anything: no position, model, placement, measurement or render.
// - reviewer: the standards and job verdicts still pending, the rubric items of each, the renders and overlays to
//   look at, the reference photos, the parts judged alone and the escapes to close.
// No three.js at import.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {confined, hash, json} from './job-files.mjs';
import {PHOTO_VIEW, jobContext, jobStandards, observationTasks, photosOf, standardReviewState, verdictState} from './procedure.mjs';
import {currentRenders} from './build-job.mjs';
import {renderIssues} from './standards.mjs';
import {asymmetricInterfaces} from './job-review.mjs';
import {escapeState} from './escapes.mjs';
import {findings, readLedger} from './evidence-ledger.mjs';
import {loadRubric, rubricBrief} from './rubric.mjs';
import {APPEARANCE_FEATURES, DETAIL_KINDS, SEEN_AS, wholePartViews} from './review-vocabulary.mjs';
import {INSTANCE_REVIEW_FEATURES} from './tiered-gates.mjs';
import {dimensionSources} from './job-models.mjs';
import {librarySources} from './sources.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {tierIndex} from '../generators/shared/tiers.mjs';
import {LAYOUT, componentFile, librarySourceFile} from './paths.mjs';

export const BRIEF_ROLES = ['observer', 'reviewer'];
export const briefTemplate = role => fileURLToPath(new URL('../agents/' + role + '.md', import.meta.url));

// Fill every {{name}} of a template; a name with no value, or a value with no place, is an error.
export function fillBrief(template, values) {
  const used = new Set();
  const text = template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw Error('The brief template names {{' + key + '}}, which role_brief does not fill');
    used.add(key);
    return values[key];
  });
  const unused = Object.keys(values).filter(key => !used.has(key));
  if (unused.length) throw Error('The brief template has no {{' + unused.join('}}, {{') + '}}');
  return text;
}

const code = text => '`' + text + '`';
const bullets = (lines, none) => (lines.length ? lines.map(line => '- ' + line).join('\n') : none);
// The part's full name: its model, led by the manufacturer unless the model already names it.
const partName = ({part: {manufacturer, model}}) => (manufacturer && !String(model ?? '').toLowerCase().startsWith(String(manufacturer).toLowerCase()) ? manufacturer + ' ' : '') + (model ?? '');

async function observerBrief(root, state, roots) {
  const ctx = await jobContext(root, state, roots);
  const tasks = observationTasks(ctx);
  // The photos of the views marked; every PNG photo it can crop when a housing is to be looked for on each; the layout
  // drawings.
  const shown = tasks.hidden.length ? [...tasks.targets.flatMap(target => photosOf(ctx, target)), ...ctx.photos.filter(p => p.croppable)] : tasks.targets.flatMap(target => photosOf(ctx, target));
  const photos = [...new Map(shown.map(p => [p.sourceId, {sourceId: p.sourceId, view: p.view, widthPx: p.widthPx, heightPx: p.heightPx}])).values()];
  const drawings = ctx.drawings.map(d => ({sourceId: d.sourceId, widthPx: d.widthPx, heightPx: d.heightPx}));
  const housings = tasks.hidden.map(h => ({subject: h.subject, label: h.label, pending: h.pending}));
  const drawingMarks = tasks.drawings.map(d => ({sourceId: d.sourceId, subject: d.subject, what: d.what, count: d.count ?? null, bound: d.bound ?? null, accounted: d.accounted, pending: d.pending}));
  const checkPoints = tasks.checkPoints.map(s => ({subject: s.subject, photoView: PHOTO_VIEW[s.view], what: s.what, count: s.count ?? null, bound: s.bound ?? null, accounted: s.accounted, pending: s.pending}));
  const interfaces = [];
  for (const instance of ctx.instances) {
    const model = ctx.variants.get(variantKey(instance));
    const landmarks = tasks.landmarks.filter(l => l.interfaceId === instance.id).map(l => ({subject: l.subject, kind: l.kind, photoView: PHOTO_VIEW[l.view], pending: l.pending}));
    if (!model?.landmarks) interfaces.push({interfaceId: instance.id, ready: false, landmarks: []});
    else if (landmarks.length) interfaces.push({interfaceId: instance.id, ready: true, standard: model.standard.ref, title: model.standard.standard.title ?? null, landmarks});
  }
  const text = fillBrief(await readFile(briefTemplate('observer'), 'utf8'), {
    part: partName(state),
    job: root,
    photos: bullets([
      ...photos.map(p => code(p.sourceId) + ': the ' + p.view + ' photo, ' + p.widthPx + ' x ' + p.heightPx + ' px.'),
      ...drawings.map(d => code(d.sourceId) + ': a layout drawing, a page of the board\'s manual, ' + d.widthPx + ' x ' + d.heightPx + ' px.')
    ], 'No PNG photo to mark yet; tell the author.'),
    housings: bullets(housings.map(h => code(h.subject) + (h.label ? ' (' + h.label + ')' : '') + (h.pending ? '' : ', done') + '.'), 'None.'),
    drawings: bullets(drawingMarks.map(d => code(d.subject) + ' on the layout drawing ' + code(d.sourceId) + ': ' + d.what + ', as the drawing shows it. ' + (d.count
      ? 'Account for all ' + d.count + ' (' + d.bound + ')' + (d.pending ? '; ' + d.accounted + ' so far.' : '; all are accounted for.')
      : 'Mark every one it shows' + (d.pending ? '.' : '; enough are marked.'))), 'None.'),
    checkPoints: bullets(checkPoints.map(s => code(s.subject) + ' on the ' + s.photoView + ' photo: ' + s.what + '. ' + (s.count
      ? 'Account for all ' + s.count + ' (' + s.bound + '): mark each one you can see and record each one you cannot as hidden, ' + s.count + ' records in all' + (s.pending ? '; ' + s.accounted + ' so far.' : '; all are accounted for.')
      : 'Mark every one you can see' + (s.pending ? '.' : '; enough are marked, so add only any you missed.'))), 'None.'),
    landmarks: bullets(interfaces.map(i => (i.ready
      ? code(i.interfaceId) + ', ' + (i.title ? i.title + ' ' : '') + '(' + code(i.standard) + '), on the ' + [...new Set(i.landmarks.map(l => l.photoView))].join(' and ') + ' photo: ' + i.landmarks.map(l => code(l.subject) + ' (' + SEEN_AS[l.kind] + (l.pending ? '' : ', done') + ')').join(', ') + '.'
      : code(i.interfaceId) + ': its standard is not settled yet, so skip it and tell the author.')), 'No interface has landmarks.')
  });
  return {role: 'observer', job: root, text, tasks: {tools: ['photo_crop', 'photo_observe'], photos, drawings, checkPoints, interfaces, housings, drawingMarks}};
}

// The rubric items of one target and feature, indented under a heading.
const rubricSection = (items, target, feature) => 'Rubric, ' + target + ' ' + feature + ':\n' + rubricBrief(items, {target, feature}).split('\n').map(line => '  ' + line).join('\n');

async function standardTasks(ctx) {
  const standards = [];
  for (const standard of jobStandards(ctx)) {
    if (standard.released) continue;
    const renders = await renderIssues(standard);
    if (renders.issues.length) {
      standards.push({standard: standard.ref, ready: false, reason: renders.issues[0]});
      continue;
    }
    const {pending} = await standardReviewState(standard);
    if (!pending.length) continue;
    const dimensions = Object.entries(standard.standard.dimensions ?? {}).filter(([name]) => pending.includes('dimension:' + name)).map(([name, d]) => ({name, source: d?.source, locator: d?.locator}));
    // An outline-only standard: its contact count is read from its source, and its drawing search from standard.json.
    const o = standard.standard.outlineOnly;
    const outlineOnly = o ? {contactCount: o.contactCount ?? null, source: o.source ?? null, locator: o.locator ?? null, attempts: Array.isArray(o.drawingSearch) ? o.drawingSearch.length : 0} : null;
    standards.push({standard: standard.ref, ready: true, folder: standard.dir, judgments: pending, renders: [...renders.files].sort(), dimensions, mount: standard.standard.matingRole === 'mount', ...(outlineOnly ? {outlineOnly} : {})});
  }
  return standards;
}

function standardsText(standards, items) {
  if (!standards.length) return 'None: every standard this job implements is released or fully judged.';
  const outlineText = s => !s.outlineOnly ? '' : ' It is outline-only: it models no contacts.'
    + (s.outlineOnly.contactCount !== null ? ' Read its contact count, ' + s.outlineOnly.contactCount + ', in ' + s.outlineOnly.source + ' at "' + s.outlineOnly.locator + '".' : '')
    + ' Judge its drawing search, the ' + s.outlineOnly.attempts + ' attempts in outlineOnly.drawingSearch of standard.json: open the URLs and run the queries yourself where you can.';
  const lines = standards.map(s => (s.ready
    ? code(s.standard) + ' in ' + s.folder + ': judge ' + s.judgments.join(', ') + '. Its renders, in that folder: ' + s.renders.join(', ') + '.' + (s.dimensions.length ? ' Read each dimension from its source: ' + s.dimensions.map(d => d.name + ' in ' + d.source + ' at "' + d.locator + '"').join('; ') + '.' : '') + outlineText(s)
    : code(s.standard) + ': not ready for review (' + s.reason + '); the author renders it first.'));
  const features = [...new Set(standards.flatMap(s => s.judgments ?? []).map(j => (j.startsWith('dimension:') ? 'dimension' : j)))];
  return [bullets(lines), 'contactLayout is not_applicable only for a mount, and polarization only for a mount or an unkeyed standard.', ...features.map(f => rubricSection(items, 'standard', f))].join('\n\n');
}

async function jobTasks(root, state, roots) {
  const glb = await confined(root, LAYOUT.glb).then(file => readFile(file)).catch(() => null);
  const asset = await confined(root, LAYOUT.asset).then(json).catch(() => null);
  const photos = Object.fromEntries(wholePartViews(state.part.kind).map(view => [view, (state.sources ?? []).filter(s => s.kind === 'manufacturer_photo' && s.view === view).map(s => s.id)]));
  if (!glb || !Array.isArray(asset?.interfaces)) return {built: false, photos, instances: [], models: [], appearance: null};
  const glbHash = hash(glb), verdicts = await verdictState(root, state, asset, glbHash);
  const pending = label => verdicts.pending.includes(label);
  const captures = [...(await currentRenders(root, glbHash)).values()];
  const keyed = new Map((await asymmetricInterfaces(root, roots, state, asset, asset.interfaces.map(i => i.id))).map(a => [a.id, a.what]));
  const instances = asset.interfaces.map(i => ({
    interfaceId: i.id, keyed: keyed.has(i.id), why: keyed.get(i.id) ?? null,
    features: INSTANCE_REVIEW_FEATURES.filter(f => pending(i.id + '/' + f)),
    renders: captures.filter(c => c.interfaceId === i.id).map(c => c.renderFile)
  })).filter(i => i.features.length);
  const manifest = await confined(root, LAYOUT.manifest).then(json).catch(() => null);
  const models = [];
  for (const c of manifest?.components ?? []) {
    if (!pending(c.name + '/housing')) continue;
    const component = await confined(root, componentFile(c.name, 'component')).then(json).catch(() => null);
    const placedBy = asset.interfaces.filter(i => i.component === c.name).map(i => i.id);
    const sources = (await dimensionSources(root, state, component)).map(s => s.id);
    models.push({component: c.name, implements: c.implements, placedBy, declared: (component?.housingProfile?.features ?? []).map(f => f?.name).filter(Boolean), sources, renders: captures.filter(r => r.framing === 'interface' && placedBy.includes(r.interfaceId)).map(r => r.renderFile)});
  }
  const appearance = {
    features: APPEARANCE_FEATURES.filter(f => pending('appearance/' + f)),
    details: DETAIL_KINDS.filter(k => pending('detail/' + k)),
    views: captures.filter(c => c.framing === 'whole_part').map(c => c.renderFile)
  };
  return {built: true, photos, instances, models, appearance};
}

function instancesText(job, items) {
  if (!job.built) return 'The job is not built yet, so no job verdict is pending.';
  if (!job.instances.length) return 'None pending.';
  const photos = 'Reference photos, by view, for referenceSourceIds: ' + Object.entries(job.photos).map(([view, ids]) => view + ' ' + (ids.map(code).join(', ') || 'none')).join('; ') + '.';
  const alone = job.instances.filter(i => i.keyed), shared = job.instances.filter(i => !i.keyed);
  const lines = job.instances.map(i => code(i.interfaceId) + ': ' + i.features.join(', ') + '. Renders: ' + (i.renders.join(', ') || 'none yet; ask the author to run part_render') + '.');
  const features = INSTANCE_REVIEW_FEATURES.filter(f => job.instances.some(i => i.features.includes(f)));
  return [
    photos,
    alone.length ? 'Judge alone, one verdict each: ' + alone.map(i => code(i.interfaceId) + ' (' + i.why + ')').join('; ') + '.' : 'No part is keyed.',
    shared.length ? 'May share a verdict: ' + shared.map(i => code(i.interfaceId)).join(', ') + '.' : '',
    bullets(lines),
    ...features.map(f => rubricSection(items, 'instance', f))
  ].filter(Boolean).join('\n\n');
}

function modelsText(job, items) {
  if (!job.built || !job.models.length) return 'None pending.';
  const lines = job.models.map(m => code(m.component) + ' (implements ' + code(m.implements) + '), placed by ' + m.placedBy.map(code).join(', ') + ': list every housing feature you see in the photos, the receipts you saw it in, and the node that draws it, or null. component.json declares: ' + (m.declared.join(', ') || 'none') + '. ' + (m.sources.length ? 'Answer R-SOURCE-1 for ' + m.sources.map(code).join(', ') + ', listed under Sources. ' : '') + 'Close-ups: ' + (m.renders.join(', ') || 'none yet') + '.');
  return [bullets(lines), rubricSection(items, 'model', 'housing')].join('\n\n');
}

// Every source a dimension of this job cites at T2 or better, the tier its kind gives, with its kind and origin: the
// job receipts the job models' look dimensions cite, which each model's housing verdict confirms (R-SOURCE-1), and
// the library sources the dimensions of its standards cite, which a standard's review confirms before its release.
async function sourceTasks(root, state, ctx) {
  const sources = new Map();
  const add = (source, citation, judgedIn) => {
    if (!sources.has(source.id)) sources.set(source.id, {...source, citedBy: [], judgedIn: []});
    const entry = sources.get(source.id);
    entry.citedBy.push(citation);
    if (!entry.judgedIn.includes(judgedIn)) entry.judgedIn.push(judgedIn);
  };
  for (const [name, model] of ctx.models) {
    if (!model.component) continue;
    for (const {dimensions, ...source} of await dimensionSources(root, state, model.component)) for (const d of dimensions) add(source, code(name) + ' ' + d, 'R-SOURCE-1 of the ' + code(name) + ' housing verdict');
  }
  for (const standard of jobStandards(ctx)) {
    const cited = Object.entries(standard.standard.dimensions ?? {}).filter(([, d]) => typeof d?.source === 'string' && tierIndex(d.tier) >= tierIndex('T2'));
    const {entries} = await librarySources(ctx.roots, [...new Set(cited.map(([, d]) => d.source))]);
    for (const [name, d] of cited) {
      const entry = entries.get(d.source);
      add({id: d.source, kind: entry?.kind ?? null, title: entry?.title ?? null, file: entry ? 'library/' + librarySourceFile(entry.file) : null, url: entry?.url ?? null, origin: null}, code(standard.ref) + ' dimension ' + name + ' at ' + d.locator, standard.released ? 'the review of ' + code(standard.ref) + ' before its release; if it is not what its kind says, say so in your reply' : 'R-DIM-1 of each ' + code(standard.ref) + ' dimension verdict that cites it');
    }
  }
  return [...sources.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function sourcesText(sources) {
  if (!sources.length) return 'None: no dimension of this job cites a source at T2 or better.';
  return ['A manufacturer_drawing, manufacturer_cad or standard gives the dimensions citing it T2, and the author chose the kind when recording the source. Check each one from its file and its origin URL.', bullets(sources.map(s => code(s.id) + ': kind ' + (s.kind ?? 'unknown') + (s.title ? ', "' + s.title + '"' : '') + '; file ' + (s.file ?? 'missing') + '; origin URL ' + (s.url ?? 'none recorded') + (s.origin ? ', imported from ' + s.origin : '') + '. Cited by ' + s.citedBy.join('; ') + '. Judged in ' + s.judgedIn.join('; ') + '.'))].join('\n\n');
}

function appearanceText(job) {
  const a = job.appearance;
  if (!job.built || (!a.features.length && !a.details.length)) return 'None pending.';
  return bullets([
    ...(a.features.length ? ['Features: ' + a.features.join(', ') + ', each judged on the whole-part views against one photo per view.'] : []),
    ...(a.details.length ? ['Details: ' + a.details.join(', ') + ', each naming the model.glb node or material that carries it (implementedBy) and the photo that shows it.'] : []),
    'Views: ' + (a.views.join(', ') || 'none yet; ask the author to run part_render with views') + '.'
  ]);
}

// Open escapes whose linked findings are resolved, which a reviewer who did not find them closes.
async function escapeTasks(root, state) {
  try {
    const open = escapeState(await readLedger(root)).open;
    const blocking = new Set((await findings(root, state)).items.filter(f => f.blocking && f.escapeId).map(f => f.escapeId));
    return open.map(e => ({escapeId: e.id, interfaceIds: e.interfaceIds, feature: e.feature, foundBy: e.foundBy, description: e.description, closable: !blocking.has(e.id)}));
  } catch (e) {
    return [{error: e.message}];
  }
}

function escapesText(escapes) {
  if (!escapes.length) return 'None open.';
  return bullets(escapes.map(e => (e.error
    ? 'The escapes cannot be read: ' + e.error
    : code(e.escapeId) + ' (' + e.interfaceIds.join(', ') + '/' + e.feature + ', found by ' + e.foundBy.type + ' ' + e.foundBy.id + '): ' + e.description + '. ' + (e.closable
      ? 'Close it with escape_close: name the gate, test or rubric item that would have caught it, and show how. You must not be ' + e.foundBy.id + '.'
      : 'Its linked findings are still open; the author fixes them first.'))));
}

async function reviewerBrief(root, state, roots) {
  const ctx = await jobContext(root, state, roots);
  const items = await loadRubric();
  const standards = await standardTasks(ctx), job = await jobTasks(root, state, roots), sources = await sourceTasks(root, state, ctx), escapes = await escapeTasks(root, state);
  const text = fillBrief(await readFile(briefTemplate('reviewer'), 'utf8'), {
    part: partName(state), job: root,
    standards: standardsText(standards, items), instances: instancesText(job, items), sources: sourcesText(sources), models: modelsText(job, items),
    appearance: appearanceText(job), escapes: escapesText(escapes)
  });
  return {role: 'reviewer', job: root, text, tasks: {tools: ['standard_review', 'part_review', 'escape_close'], standards, ...job, sources, escapes}};
}

// role_brief {job, role}.
export async function roleBrief(root, state, role, roots) {
  if (!BRIEF_ROLES.includes(role)) throw Error('role must be ' + BRIEF_ROLES.join(' or ') + '; the author works from SKILL.md and part_next');
  if (state.target !== 'tiered') throw Error('role_brief runs only for target tiered');
  return role === 'observer' ? observerBrief(root, state, roots) : reviewerBrief(root, state, roots);
}

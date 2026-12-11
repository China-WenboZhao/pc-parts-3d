// The review and the job's status. part_render draws what the reviewer reads: the whole-part views and contact
// sheets, each instance's model beside the same region of its registered photo or layout drawing. part_review records
// one review round, bound to model.glb. part_status says the phase, what is missing or failing and what to do next.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {hash, json, readJsonOr, save, saveBytes, withFileLock, confined, words} from './files.mjs';
import {readJob, sourceBytes} from './sources.mjs';
import {readRegistrations, decodePng, drawText, ADVANCE, GLYPH_HEIGHT} from './photo.mjs';
import {readGeometry, bounds, transformPoint, invertRigid} from './glb.mjs';
import {partViews, wholePartViews, renderTriangles, encodePng} from './render.mjs';
import {resolveConnector, connectorInterface, libraryVersions, parseRef} from './connectors.mjs';
import {effectiveParams, buildInputs, loadGenerator, knownIssues, MODEL_NAME} from './build.mjs';
import {LAYOUT, componentFile, sheetFile, viewFile} from './paths.mjs';
import {onPlane, projectPoint} from '../generators/shared/appearance.mjs';
import {variantKey} from '../generators/shared/variants.mjs';

export const ROUNDS = 3, SEVERITIES = ['major', 'minor'];
const SHOWN = 8;
const list = items => items.slice(0, SHOWN).concat(items.length > SHOWN ? ['and ' + (items.length - SHOWN) + ' more'] : []);
export const readReviews = async root => (await readJsonOr(path.join(root, LAYOUT.review), {reviews: []})).reviews;

// ---- part_render ----

const CELL = 200, PAIRS = 3, ROWS = 4, PAD = 8, LABEL = GLYPH_HEIGHT + 6, MARGIN_PX = 12, PIN1 = [0, 0.8, 0.2];
const PAIR_W = 2 * CELL + 4, SHEET_W = PAD + PAIRS * (PAIR_W + PAD), ROW_H = LABEL + CELL + PAD;

// The registration an instance is compared on: the one it was placed on, else the rear photo for a rear-facing part
// or a top photo, else a layout drawing.
function comparedOn(row, normal, registrations) {
  if (row.placedOn && registrations[row.placedOn]) return registrations[row.placedOn];
  const all = Object.values(registrations), rear = normal[0] < -0.5;
  return all.find(r => r.target === (rear ? 'rear' : 'top') && r.basis !== 'layout_drawing') ?? all.find(r => r.basis === 'layout_drawing' && !rear) ?? null;
}

// The marks drawn over the photo cell, so a part turned or mirrored on the board shows against the photo: the
// model's footprint outline, pin 1 (a green ring) and, in magenta, each missing position (a ring) and the side of
// the housing the key or wall is on (a bar), from the report row's marks.
const OUTLINE = [255, 214, 0], PIN1_RING = [0, 210, 60], KEY = [235, 40, 205];
function drawLine(rgb, [x0, y0], [x1, y1], colour) {
  const steps = Math.min(4 * CELL, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps), y = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (const [i, j] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) if (i >= 0 && j >= 0 && i < CELL && j < CELL) rgb.set(colour, (j * CELL + i) * 3);
  }
}
const polygon = (rgb, points, colour) => points.forEach((p, k) => drawLine(rgb, p, points[(k + 1) % points.length], colour));
const ring = (rgb, [x, y], r, colour) => polygon(rgb, Array.from({length: 20}, (_, k) => [x + r * Math.cos((k * Math.PI) / 10), y + r * Math.sin((k * Math.PI) / 10)]), colour);
function overlay(cell, {geometry, node, registration, marks, toCell}) {
  const toLocal = invertRigid(node.world), toBoard = mm => transformPoint(node.world, mm.map(v => v / 1000)).map(v => v * 1000);
  const local = bounds(geometry.subtree(node).flatMap(n => geometry.vertices(n)).map(p => transformPoint(toLocal, p)));
  if (local) {
    const [lo, hi] = [local.min.map(v => v * 1000), local.max.map(v => v * 1000)];
    if (registration.target === 'top') polygon(cell, [[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]].map(([x, z]) => toCell(toBoard([x, 0, z]))), OUTLINE);
    else {
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(k => toCell(toBoard([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]])));
      const [x0, x1, y0, y1] = [Math.min(...corners.map(c => c[0])), Math.max(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1])), Math.max(...corners.map(c => c[1]))];
      polygon(cell, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], OUTLINE);
    }
  }
  const pin1 = geometry.subtree(node).filter(n => n.extras.featureType === 'contact' && n.extras.contactPosition === 1).flatMap(n => geometry.vertices(n));
  if (pin1.length) ring(cell, toCell(bounds(pin1).center.map(v => v * 1000)), 6, PIN1_RING);
  for (const mm of marks?.missingMm ?? []) ring(cell, toCell(toBoard(mm)), 5, KEY);
  if (marks?.keySide) {
    const {min, max} = marks.envelopeMm, [sign, axis] = [marks.keySide[0], marks.keySide[1] === 'x' ? 0 : 2], other = 2 - axis, at = sign === '+' ? max[axis] : min[axis];
    const end = v => {
      const p = [0, max[1], 0];
      [p[axis], p[other]] = [at, v];
      return toCell(toBoard(p));
    };
    const [a, b] = [end(min[other]), end(max[other])];
    drawLine(cell, a, b, KEY);
    drawLine(cell, a.map(v => v + 2), b.map(v => v + 2), KEY);
  }
}

// One instance's pair of cells: its model drawn through the registration (board mm to photo px, nearer the camera
// in front) and the same square of the photo, with the overlay marks on it; pin 1 in green on both.
function pairCells(geometry, node, registration, photo, marks) {
  const tris = geometry.subtree(node).flatMap(n => geometry.triangles(n).map(t => ({...t, color: n.extras.featureType === 'contact' && n.extras.contactPosition === 1 ? PIN1 : t.color})));
  const toPx = p => {
    const mmPoint = p.map(v => v * 1000), [u, v] = projectPoint(registration.homography, onPlane(registration.target, mmPoint));
    return [u, registration.target === 'rear' ? -mmPoint[0] : mmPoint[1], v];
  };
  const mapped = tris.map(t => ({color: t.color, vertices: t.vertices.map(toPx)})), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const t of mapped) for (const p of t.vertices) for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k], p[k]), Math.max(hi[k], p[k])];
  const centre = [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], side = Math.max(hi[0] - lo[0], hi[2] - lo[2]) * 1.3 + 2 * MARGIN_PX, top = hi[1] + 1e3;
  const camera = {projection: 'orthographic', position: [centre[0], top, centre[1]], target: [centre[0], top - 1, centre[1]], up: [0, 0, -1], orthographicScale: side / 2};
  const model = renderTriangles({triangles: mapped, camera, viewport: [CELL, CELL]});
  const crop = Buffer.alloc(CELL * CELL * 3, 255);
  for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const x = Math.floor(centre[0] - side / 2 + ((i + 0.5) * side) / CELL), y = Math.floor(centre[1] - side / 2 + ((j + 0.5) * side) / CELL);
    if (x >= 0 && y >= 0 && x < photo.width && y < photo.height) photo.rgb.copy(crop, (j * CELL + i) * 3, (y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3);
  }
  const toCell = boardMm => {
    const [u, v] = projectPoint(registration.homography, onPlane(registration.target, boardMm));
    return [((u - (centre[0] - side / 2)) * CELL) / side, ((v - (centre[1] - side / 2)) * CELL) / side];
  };
  overlay(crop, {geometry, node, registration, marks, toCell});
  return [model.rgb, crop];
}

// Contact sheets of PAIRS x ROWS instances each: the label (id, connector, labels), the model, the photo.
async function contactSheets(root, job, geometry, rows) {
  const registrations = await readRegistrations(root), photos = new Map(), sheets = [];
  const photoOf = async r => {
    if (!photos.has(r.sourceId)) photos.set(r.sourceId, decodePng(await sourceBytes(root, job.sources.find(s => s.id === r.sourceId))));
    return photos.get(r.sourceId);
  };
  for (let start = 0; start < rows.length; start += PAIRS * ROWS) {
    const batch = rows.slice(start, start + PAIRS * ROWS), height = PAD + Math.ceil(batch.length / PAIRS) * ROW_H;
    const image = {width: SHEET_W, height, rgb: Buffer.alloc(SHEET_W * height * 3, 235)};
    for (const [k, row] of batch.entries()) {
      const x0 = PAD + (k % PAIRS) * (PAIR_W + PAD), y0 = PAD + Math.floor(k / PAIRS) * ROW_H;
      const node = geometry.byName.get('instance:' + row.id), frame = geometry.byName.get('interface:' + row.id);
      const normal = [8, 9, 10].map(i => frame.world[i]), registration = comparedOn(row, normal, registrations);
      const text = (row.id + ' ' + row.connector + ' ' + row.position + '/' + row.shape).slice(0, Math.floor(PAIR_W / ADVANCE));
      drawText(image, text, x0, y0 + 2);
      const cells = registration ? pairCells(geometry, node, registration, await photoOf(registration), row.marks) : null;
      for (const [c, cell] of [0, 1].map(c => [c, cells?.[c]])) for (let j = 0; j < CELL; j++) {
        const at = ((y0 + LABEL + j) * SHEET_W + x0 + c * (CELL + 4)) * 3;
        if (cell) cell.copy(image.rgb, at, j * CELL * 3, (j + 1) * CELL * 3);
        else image.rgb.fill(200, at, at + CELL * 3);
      }
      if (!cells) drawText(image, 'NO REGISTERED PHOTO', x0 + 8, y0 + LABEL + CELL / 2);
    }
    sheets.push({file: sheetFile(sheets.length + 1), png: encodePng(image.width, image.height, image.rgb), instances: batch.map(r => r.id)});
  }
  return sheets;
}

// part_render: the whole-part views (or those given) and the contact sheets of every built instance (or those given),
// into work/renders/, indexed in work/renders/index.json with the model they show.
export async function partRender(root, {interfaces = null, views = null}) {
  const job = await readJob(root), glb = await readFile(path.join(root, LAYOUT.glb)).catch(() => Promise.reject(Error(LAYOUT.glb + ' is missing; run part_build first')));
  const report = await json(path.join(root, LAYOUT.report)), geometry = readGeometry(glb), files = [];
  const rows = report.interfaces.filter(i => i.housing && (!interfaces || interfaces.includes(i.id)));
  for (const id of interfaces ?? []) if (!rows.some(r => r.id === id)) throw Error(LAYOUT.glb + ' has no built interface ' + id);
  const kinds = views ?? (interfaces ? [] : wholePartViews(job.part.kind));
  const toMm = t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))});
  if (kinds.length) for (const view of partViews({triangles: geometry.nodes.flatMap(n => geometry.triangles(n)).map(toMm), views: kinds, viewport: [1024, 1024]})) files.push({file: viewFile(view.view, view.mode), png: view.png});
  const sheets = await contactSheets(root, job, geometry, rows);
  for (const {file, png} of [...files, ...sheets]) await saveBytes(await confined(root, file, false), png);
  const index = {modelSha256: hash(glb), views: files.map(f => f.file), sheets: sheets.map(({file, instances}) => ({file, instances}))};
  await save(await confined(root, LAYOUT.renderIndex, false), index);
  return {modelSha256: index.modelSha256, views: files.length, sheets: sheets.length, folder: LAYOUT.renders, index: LAYOUT.renderIndex};
}

// ---- part_review ----

// The state the review and the status read: the report, whether it is current, and the model on disk.
async function current(root) {
  const report = await json(path.join(root, LAYOUT.report)).catch(() => null);
  const glb = await readFile(path.join(root, LAYOUT.glb)).then(hash, () => null);
  const fresh = !!report && report.inputs === await buildInputs(root) && report.modelSha256 === glb;
  return {report, glb, fresh};
}

// part_review {by, verdict: ship | fix, issues}: one review round by a reviewer who is not the job's author, bound to
// the current model.glb, after part_render. After ROUNDS rounds the reviewer records a final ship with what remains
// as known issues. The round's issues join report.json's knownIssues.
export async function partReview(root, {by, verdict, issues = []}) {
  const job = await readJob(root);
  if (by === job.author) throw Error(by + ' is the author of this job; the reviewer is another agent');
  if (!['ship', 'fix'].includes(verdict)) throw Error('verdict must be ship or fix');
  const {report, glb, fresh} = await current(root);
  if (!fresh) throw Error('The build is missing or older than the job\'s files; the author runs part_build and part_render first');
  const rendered = await readJsonOr(path.join(root, LAYOUT.renderIndex), null);
  if (rendered?.modelSha256 !== glb) throw Error('The renders are missing or show another model.glb; the author runs part_render first');
  const part = await json(path.join(root, LAYOUT.part)), ids = new Set([...(part.instances ?? []), ...(part.unplaced ?? [])].map(i => i.id));
  for (const i of issues) if (!words(i?.issue) || !SEVERITIES.includes(i?.severity) || (i.instance !== undefined && !ids.has(i.instance)) || Object.keys(i).some(k => !['instance', 'issue', 'severity'].includes(k))) throw Error('issue ' + JSON.stringify(i) + ' needs issue, severity major|minor and, optionally, instance, an instance id of part.json');
  if (verdict === 'fix' && !issues.length) throw Error('A fix lists the issues to fix');
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    const reviews = await readReviews(root);
    if (verdict === 'fix' && reviews.length >= ROUNDS) throw Error('The revision budget of ' + ROUNDS + ' rounds is spent: record ship, listing what remains as issues; they ship as known issues');
    const record = {round: reviews.length + 1, by, verdict, issues, modelSha256: glb};
    await save(path.join(root, LAYOUT.review), {reviews: [...reviews, record]});
    await save(path.join(root, LAYOUT.report), {...report, knownIssues: knownIssues(report.checks, [...reviews, record], glb)});
    return {round: record.round, verdict, issues: issues.length, bound: 'model.glb ' + glb.slice(0, 12), roundsLeft: Math.max(0, ROUNDS - record.round), done: verdict === 'ship'};
  });
}

// ---- part_status ----

const DOCUMENTS = ['manufacturer_manual', 'manufacturer_drawing', 'manufacturer_cad'];

// The spec's issues without building anything: each job model and its connector resolve, each instance is placed
// on a registered photo or cites its position. Also the connectors used, for the notes.
async function specIssues(root, roots, job, part, registrations) {
  const issues = [], connectors = new Map(), seen = new Set();
  for (const instance of part.instances ?? []) {
    if (instance.at === undefined) issues.push(instance.id + ' has no at: place it, or list it under unplaced');
    else if (instance.at?.view !== undefined && !registrations[instance.at.view] && !Object.values(registrations).some(r => job.sources.find(s => s.id === r.sourceId)?.view === instance.at.view)) issues.push(instance.id + ' is placed on ' + instance.at.view + ', which is not registered: photo_register it');
    const key = variantKey(instance);
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      if (!MODEL_NAME.test(instance.component ?? '')) throw Error(instance.id + ' needs a component, the job model it places');
      const model = await json(path.join(root, componentFile(instance.component, 'component'))).catch(() => Promise.reject(Error('job model ' + instance.component + ' needs ' + componentFile(instance.component, 'component'))));
      if (!connectors.has(model.implements)) connectors.set(model.implements, await resolveConnector(roots, model.implements, root, job));
      const connector = connectors.get(model.implements), {params, issue} = effectiveParams(instance.component, model, connector, instance);
      if (issue) throw Error(issue);
      const iface = connectorInterface(connector, params);
      if (iface.issues.length || connector.schemaIssues.length) throw Error(connector.ref + ': ' + [...connector.schemaIssues, ...iface.issues][0]);
    } catch (e) {
      issues.push(e.message);
    }
  }
  return {issues, connectors: [...connectors.values()]};
}

// part_status: the phase (init, sources, spec, build, review, done), what is missing or failing and what to do
// next. Missing evidence is listed, never blocking; notes say what is worth knowing but asks nothing.
export async function partStatus(root, roots) {
  const result = phase => ({job: root, phase, done: phase === 'done'});
  let job;
  try {
    job = await readJob(root);
  } catch {
    return {...result('init'), next: 'part_init {job, kind, manufacturer, name, generator, author}'};
  }
  const sourceIssues = [];
  for (const source of job.sources) await sourceBytes(root, source).catch(e => sourceIssues.push(e.message));
  const photos = job.sources.filter(s => s.kind === 'manufacturer_photo'), counts = {sources: job.sources.length, photos: photos.length};
  const documents = job.sources.some(s => DOCUMENTS.includes(s.kind));
  if (!documents || !photos.length || sourceIssues.length) return {...result('sources'), counts, missing: list([...sourceIssues, ...(documents ? [] : ['the exact part\'s manual or drawing']), ...(photos.length ? [] : ['a photo of each whole-part view (' + wholePartViews(job.part.kind).join(', ') + ')'])]), next: 'source_add the missing sources'};
  const part = await json(path.join(root, LAYOUT.part)).catch(() => null), knowledge = await json(path.join(root, LAYOUT.knowledge)).catch(() => null);
  const registrations = await readRegistrations(root), missing = [], INVENTORY = LAYOUT.part + ' inventory.complete is not true';
  if (!part) missing.push(LAYOUT.part + ' is missing or not JSON');
  else if (part.inventory?.complete !== true) missing.push(INVENTORY);
  if (!knowledge?.facts?.length) missing.push(LAYOUT.knowledge + ' has no facts');
  const spec = part ? await specIssues(root, roots, job, part, registrations) : {issues: [], connectors: []};
  missing.push(...spec.issues);
  const notes = [];
  for (const c of spec.connectors) {
    if (c.origin === 'job') notes.push('job connector ' + c.ref + ' is labelled estimated; library_promote it between batches if it is a real connector interface');
    else {
      const newest = (await libraryVersions(roots.libraryRoot, c.standard.id)).at(-1);
      if (newest > Number(parseRef(c.ref).version)) notes.push('a newer version ' + c.standard.id + '@' + newest + ' exists');
    }
  }
  const reviews = await readReviews(root);
  Object.assign(counts, {instances: part?.instances?.length ?? 0, placed: (part?.instances ?? []).filter(i => i.at !== undefined).length, registered: Object.keys(registrations).length, rounds: reviews.length});
  const withNotes = notes.length ? {notes: list(notes)} : {};
  if (missing.length) {
    const generator = await loadGenerator(roots.generatorsRoot, job.generator).catch(() => null);
    const points = part && typeof generator?.registrationPoints === 'function' ? generator.registrationPoints(part).filter(set => !Object.values(registrations).some(r => r.target === set.target && r.basis !== 'layout_drawing')) : [];
    const onlyInventory = missing.length === 1 && missing[0] === INVENTORY;
    if (onlyInventory) return {...result('spec'), counts, missing, ...withNotes, next: 'only inventory.complete: false is left: set it to true in ' + LAYOUT.part + ' once every part the inventory sources list is an instance or in unplaced, then part_build'};
    return {...result('spec'), counts, missing: list(missing), ...withNotes, ...(points.length ? {registrationPoints: points} : {}), next: 'write ' + LAYOUT.part + ', ' + LAYOUT.knowledge + ' and the job models (a connector the library lacks goes in ' + LAYOUT.connectors + '/), photo_register the photos, and give each instance at and rotationDeg'};
  }
  const {report, glb, fresh} = await current(root);
  if (!fresh) return {...result('build'), counts, missing: [report ? LAYOUT.report + ' is older than the job\'s files' : 'no ' + LAYOUT.report], ...withNotes, next: 'part_build'};
  const failing = report.checks.filter(c => c.status === 'fail').flatMap(c => c.issues.map(i => c.id + ': ' + i)), latest = reviews.at(-1);
  const state = {counts, confidence: report.confidence.score, ...(failing.length ? {failing: list(failing)} : {}), knownIssues: report.knownIssues.length, ...withNotes};
  if (latest?.verdict === 'ship' && latest.modelSha256 === glb) return {...result('done'), ...state, unknowns: report.unknowns.length, next: 'commit the job: git commit -- ' + path.relative(roots.repoRoot, root) + '; the commit is the release'};
  const rendered = (await readJsonOr(path.join(root, LAYOUT.renderIndex), null))?.modelSha256 === glb;
  const spent = reviews.length >= ROUNDS, round = reviews.length + 1;
  let next;
  if (latest?.verdict === 'fix' && latest.modelSha256 === glb && !spent) next = 'fix the reviewer\'s round ' + latest.round + ' issues, part_build and part_render, then the reviewer reviews round ' + round + ' of ' + ROUNDS;
  else if (!rendered) next = 'part_render, then dispatch the reviewer (agents/reviewer.md) for round ' + Math.min(round, ROUNDS) + ' of ' + ROUNDS;
  else if (spent) next = 'the revision budget of ' + ROUNDS + ' rounds is spent: the reviewer records a final ship with the remaining issues, which ship as known issues';
  else next = 'dispatch the reviewer (agents/reviewer.md) for round ' + round + ' of ' + ROUNDS + ': part_review {job, by, verdict, issues}';
  return {...result('review'), ...state, ...(latest ? {latest: {round: latest.round, verdict: latest.verdict, issues: latest.issues.length, onCurrentModel: latest.modelSha256 === glb}} : {}), next};
}

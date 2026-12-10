// Escapes (spec §8.1 and §8.2): a defect that got past the workflow and was found afterwards, by the user, an agent or
// a gate. escape_record keeps it in the evidence ledger with its root cause, together with a linked observation
// defect on every interface it covers, so it blocks release as any open finding does and survives revisions.
// escape_close records the prevention, a gate, a test or a rubric item that would have caught the defect, confirmed by
// a reviewer who did not find it. An open escape fails the escapes gate. Fixing the model is separate: the linked
// findings close through observation_resolve with new evidence.
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {confined, json} from './job-files.mjs';
import {OBSERVATION_FEATURES, appendLocked, evidenceFiles, readLedger, snapshot} from './evidence-ledger.mjs';
import {loadRubric} from './rubric.mjs';
import {jobStamps, reviewerIndependenceIssue} from './policies.mjs';
import {LAYOUT} from './paths.mjs';

export const ESCAPE_STEPS = ['registration', 'placement', 'landmark', 'component-shape', 'component-dimensions', 'inventory', 'knowledge', 'review', 'other'];
export const FOUND_BY = ['human', 'agent', 'gate'];
export const PREVENTION_KINDS = ['gate', 'test', 'rubric'];
// The check scripts a test prevention may name, relative to the repository root.
export const CHECK_DIRS = ['skills/pc-part-reconstruction/scripts', '.claude/hooks'];

// The escapes of a ledger in order, each with its closure or null. Both are ledger entries of type escape (decision
// D7): action record, written by escape_record, and action close, written by escape_close. A close entry is only
// counted when its sequence is after the record it names; an earlier one is ignored.
export function escapeState(entries) {
  const records = entries.filter(e => e.type === 'escape' && e.payload?.action === 'record');
  const closes = entries.filter(e => e.type === 'escape' && e.payload?.action === 'close');
  const closures = new Map();
  for (const close of closes) {
    const record = records.find(r => r.payload.id === close.payload.escapeId);
    if (record && close.sequence > record.sequence) closures.set(close.payload.escapeId, close.payload);
  }
  const escapes = records.map(r => ({...r.payload, closure: closures.get(r.payload.id) ?? null}));
  return {escapes, open: escapes.filter(e => !e.closure), closed: escapes.filter(e => e.closure)};
}

const ESCAPES_ACTION = 'Close each escape with escape_close: name the gate, test or rubric item that would have caught it, confirmed by a reviewer who did not find it. Fix the model separately and resolve its linked findings with observation_resolve';

// The escapes gate: an open escape blocks release. It never throws (spec §10): a ledger that cannot be read is an issue.
export async function escapesGate(root) {
  try {
    const state = escapeState(await readLedger(root));
    const issues = state.open.map(e => e.id + ': ' + (e.interfaceId ?? e.componentRef) + '/' + e.feature + ' found by ' + e.foundBy.type + ' ' + e.foundBy.id + ' — ' + e.description);
    return {id: 'escapes', status: issues.length ? 'fail' : 'pass', issues, action: ESCAPES_ACTION};
  } catch (e) {
    return {id: 'escapes', status: 'fail', issues: ['The escapes cannot be read: ' + e.message], action: ESCAPES_ACTION};
  }
}

// For part_next and handoff_export: how many escapes are open and closed. It never throws.
export async function escapeCounts(root) {
  try {
    const state = escapeState(await readLedger(root));
    return {open: state.open.length, closed: state.closed.length};
  } catch (e) {
    return {open: null, closed: null, error: e.message};
  }
}

const words = value => typeof value === 'string' && value.trim() !== '';

// escape_record: one escape entry, then one linked observation defect per covered interface, appended together.
// interfaceId names one interface; componentRef covers every interface of the job whose contract pins that component.
export async function escapeRecord(root, input) {
  const state = await json(await confined(root, LAYOUT.workflow));
  const asset = await json(await confined(root, LAYOUT.asset));
  if ((input.interfaceId === undefined) === (input.componentRef === undefined)) throw Error('Give interfaceId, the interface with the defect, or componentRef, the component whose interfaces in this job all have it; not both');
  const interfaceIds = (asset.interfaces ?? []).filter(i => (input.interfaceId !== undefined ? i.id === input.interfaceId : i.component === input.componentRef)).map(i => i.id);
  if (!interfaceIds.length) throw Error(input.interfaceId !== undefined ? 'Unknown interface ID: ' + input.interfaceId : 'No interface of this job uses ' + input.componentRef);
  if (!OBSERVATION_FEATURES.includes(input.feature)) throw Error('Choose a socket feature: ' + OBSERVATION_FEATURES.join(', '));
  const found = input.foundBy;
  if (!found || typeof found !== 'object' || Array.isArray(found)) throw Error('foundBy must be a JSON object');
  if (!FOUND_BY.includes(found?.type) || !words(found?.id)) throw Error('foundBy must be {type: human|agent|gate, id}');
  if (!words(input.description)) throw Error('Describe the defect as it was found');
  const cause = input.rootCause;
  if (!ESCAPE_STEPS.includes(cause?.step) || !words(cause?.explanation)) throw Error('rootCause must be {step, explanation}, with step one of ' + ESCAPE_STEPS.join(', '));
  const evidence = await evidenceFiles(root, state, input.sourceIds ?? [], input.artifactFiles ?? []);
  const binding = await snapshot(root, state);
  const written = await appendLocked(root, entries => {
    const id = 'escape-' + (escapeState(entries).escapes.length + 1);
    const covers = input.interfaceId !== undefined ? {interfaceId: input.interfaceId} : {componentRef: input.componentRef};
    const escape = {action: 'record', id, ...covers, interfaceIds, feature: input.feature, foundBy: {type: found.type, id: found.id}, description: input.description, rootCause: {step: cause.step, explanation: cause.explanation}, evidence, binding};
    const linked = interfaceIds.map((interfaceId, k) => ({
      type: 'observation',
      data: {id: 'finding-' + (entries.length + 2 + k), interfaceId, feature: input.feature, verdict: 'defect', note: id + ': ' + input.description, evidence, binding, escapeId: id}
    }));
    return [{type: 'escape', data: escape}, ...linked];
  });
  return {escape: written[0].payload, findings: written.slice(1).map(e => e.payload.id), sequence: written[0].sequence};
}

// The test names of one check script: the first argument of every test(...) call, unescaped.
function testNames(text) {
  return [...text.matchAll(/\btest\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map(m => m[2].replace(/\\(.)/g, '$1'));
}

// Where a prevention lives: a gate the audit runs on this job, a test in a check-*.mjs file, or a rubric item.
// Returns the extra fields to record, such as the file of a test; throws when the prevention does not exist.
async function preventionWhere(prevention, {gateIds, repoRoot}) {
  const {kind, ref} = prevention;
  if (kind === 'gate') {
    if (['escapes', 'findings'].includes(ref)) throw Error('prevention gate ' + ref + ' only reports defects already recorded; name a gate that checks the model, a test or a rubric item');
    const ids = await gateIds();
    if (!ids.includes(ref)) throw Error('prevention gate ' + ref + ' is not a gate the audit runs on this job; it runs ' + ids.join(', '));
    return {};
  }
  if (kind === 'rubric') {
    if (!(await loadRubric()).some(item => item.id === ref)) throw Error('prevention rubric item ' + ref + ' is not in references/review-rubric.json');
    return {};
  }
  for (const dir of CHECK_DIRS) {
    let files = [];
    try {
      files = (await readdir(path.join(repoRoot, dir))).filter(name => /^check-.*\.mjs$/.test(name)).sort();
    } catch {}
    for (const name of files) {
      if (testNames(await readFile(path.join(repoRoot, dir, name), 'utf8')).includes(ref)) return {file: dir + '/' + name};
    }
  }
  throw Error('prevention test "' + ref + '" is not a test in any check-*.mjs file; write the test first');
}

// escape_close: the prevention and its demonstration, confirmed by a reviewer who did not find the escape and holds
// no author stamp of the job. gateIds: an async function giving the gates the audit runs on this job, called only for
// a gate prevention; repoRoot: the repository whose check scripts a test prevention names.
export async function escapeClose(root, input, {gateIds, repoRoot}) {
  const state = await json(await confined(root, LAYOUT.workflow));
  const prevention = input.prevention;
  if (!PREVENTION_KINDS.includes(prevention?.kind) || !words(prevention?.ref)) throw Error('prevention must be {kind: gate|test|rubric, ref}: the gate, test or rubric item that would have caught the defect');
  const demonstration = input.demonstration;
  if (!words(demonstration?.note)) throw Error('demonstration needs a note on how the prevention catches the original defect');
  if (!words(input.reviewer) || !words(input.session)) throw Error('The closing reviewer needs reviewer and session');
  const shared = reviewerIndependenceIssue(await jobStamps(root), input.reviewer, input.session);
  if (shared) throw Error(shared);
  const where = await preventionWhere(prevention, {gateIds, repoRoot});
  const evidence = await evidenceFiles(root, state, [], demonstration.artifactFiles ?? []);
  const entry = await appendLocked(root, entries => {
    const escape = escapeState(entries).escapes.find(e => e.id === input.escapeId);
    if (!escape) throw Error('Unknown escape ' + input.escapeId + '; escape_record names them escape-<n>');
    if (escape.closure) throw Error(input.escapeId + ' is already closed; an escape closes once');
    if (escape.foundBy.id === input.reviewer) throw Error('The reviewer who closes ' + input.escapeId + ' must not be ' + input.reviewer + ', who found it');
    return {type: 'escape', data: {action: 'close', escapeId: input.escapeId, prevention: {kind: prevention.kind, ref: prevention.ref, ...where}, demonstration: {note: demonstration.note, evidence}, reviewer: {type: 'agent', id: input.reviewer, session: input.session}}};
  });
  return {...entry.payload, sequence: entry.sequence};
}

// The evidence policies of the workflow-produced evidence design (spec §2), as pure functions the tools and gates share.
// - No earlier model counts as evidence: a `reconstruction` source never backs a position, an orientation or a dimension.
// - Dimensions take their tier from their source kind, and a component's shape tier is the lowest of them.
// - Independence: the author of placements and registrations is never the observer of landmarks or check points.
// - Fresh versions: components authored under these rules start at 2.0.0.
// No three.js: tools import this module.
import path from 'node:path';
import {readFile, readdir} from 'node:fs/promises';

export const ROLES = ['author', 'observer'];
export const RECONSTRUCTION = 'reconstruction';

// A tool's stamp: who made the fact, in which session, in which role. Tools are called by agents, so type is 'agent'.
export function stampOf({agent, session}, role) {
  return {type: 'agent', id: agent, session, role};
}

export function stampIssues(stamp, role) {
  const issues = [];
  if (!ROLES.includes(role)) issues.push('role must be ' + ROLES.join(' or '));
  if (!['agent', 'human'].includes(stamp?.type)) issues.push('stamp type must be agent or human');
  for (const key of ['id', 'session']) if (typeof stamp?.[key] !== 'string' || !stamp[key].trim()) issues.push('stamp ' + key + ' must be a nonempty string');
  if (stamp?.role !== role) issues.push('stamp role must be ' + role);
  return issues;
}

// The job files that carry tool stamps, relative to the job root. A directory entry covers its *.json files.
export const STAMP_FILES = ['registrations/', 'measurements/placements.json', 'measurements/dimensions/', 'review/observations.json'];

// Every stamp held anywhere in a JSON value, as {type, id, session, role}.
function stampsIn(value, found = []) {
  if (Array.isArray(value)) value.forEach(v => stampsIn(v, found));
  else if (value && typeof value === 'object') {
    if (ROLES.includes(value.role) && typeof value.id === 'string' && typeof value.session === 'string') found.push({type: value.type, id: value.id, session: value.session, role: value.role});
    for (const child of Object.values(value)) stampsIn(child, found);
  }
  return found;
}

async function readJsonIfPresent(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw Error(file + ' is not valid JSON: ' + e.message);
  }
}

// Every stamp in a job's tool-written evidence files: [{type, id, session, role, file}]. Missing files hold none.
export async function jobStamps(root) {
  const stamps = [];
  for (const entry of STAMP_FILES) {
    const files = [];
    if (entry.endsWith('/')) {
      const names = await readdir(path.join(root, entry)).catch(e => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
      files.push(...names.filter(n => n.endsWith('.json')).sort().map(n => entry + n));
    } else files.push(entry);
    for (const file of files) {
      const value = await readJsonIfPresent(path.join(root, file));
      if (value !== null) for (const stamp of stampsIn(value)) stamps.push({...stamp, file});
    }
  }
  return stamps;
}

// Independence (spec §2.3): an observer whose id or session matches any author in the job is refused, and the reverse.
export function independenceIssues(stamp, stamps) {
  const other = stamp.role === 'observer' ? 'author' : 'observer';
  const issues = [];
  for (const s of stamps.filter(s => s.role === other)) {
    const same = s.id === stamp.id ? 'id ' + s.id : s.session === stamp.session ? 'session ' + s.session : null;
    if (same) issues.push('The ' + stamp.role + ' shares ' + same + ' with the ' + other + ' stamp in ' + s.file + '; an ' + stamp.role + ' must be a separate agent with its own session');
  }
  return [...new Set(issues)];
}

// No earlier model counts as evidence (spec §2.1). sourceIds: the IDs cited; receipts: [{id, kind}] job receipts or
// library sources. what: the claim, such as 'TPM position' or 'registration point A'.
export function reconstructionIssues(sourceIds, receipts, what) {
  const kinds = new Map(receipts.map(r => [r.id, r.kind]));
  return (Array.isArray(sourceIds) ? sourceIds : [])
    .filter(id => kinds.get(id) === RECONSTRUCTION)
    .map(id => what + ' cites ' + id + ', a reconstruction; no earlier model counts as evidence for a position, an orientation or a dimension');
}

// Source order for dimensions (spec §2.2): the tier each source kind gives a dimension.
export const DIMENSION_SOURCE_TIERS = {manufacturer_drawing: 'T2', manufacturer_cad: 'T2', standard: 'T2', physical_measurement: 'T1'};
const TIER_ORDER = ['T0', 'T1', 'T2', 'T3'];

// A component's shape tier: the lowest tier among its dimensions. kinds: [source kind of each dimension's source].
// Returns {tier, issues}; tier is null when there are no dimensions or a source kind gives no tier.
export function derivedShapeTier(kinds) {
  if (!kinds.length) return {tier: null, issues: ['a component needs at least one sourced dimension to have a shape tier']};
  const issues = kinds.filter(kind => !DIMENSION_SOURCE_TIERS[kind]).map(kind => 'a ' + kind + ' source gives no dimension tier; use ' + Object.keys(DIMENSION_SOURCE_TIERS).join(', '));
  if (issues.length) return {tier: null, issues: [...new Set(issues)]};
  const lowest = kinds.map(kind => TIER_ORDER.indexOf(DIMENSION_SOURCE_TIERS[kind])).reduce((a, b) => Math.min(a, b));
  return {tier: TIER_ORDER[lowest], issues: []};
}

// A photo_measure record, measurements/dimensions/<name>.json as photoMeasure in placements.mjs writes it, is the only
// physical_measurement a library source may be, and such a record may be no other kind (spec §2.2: it gives T1).
// Returns {record, issues}. record is null for bytes that are not JSON with a record's distanceMm or registrationId;
// any other JSON object is a record, and issues lists each field that is not as photo_measure writes it.
export function photoMeasureRecord(bytes) {
  let value;
  try {
    value = JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    return {record: null, issues: []};
  }
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('distanceMm' in value || 'registrationId' in value)) return {record: null, issues: []};
  const issues = [];
  const words = v => typeof v === 'string' && v.trim() !== '';
  const point = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  if (typeof value.name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(value.name)) issues.push('name must be lowercase letters, digits and dashes');
  for (const key of ['registrationId', 'registrationSha256', 'sourceId', 'sourceSha256', 'target', 'note', 'method']) if (!words(value[key])) issues.push(key + ' must be text');
  for (const key of ['aPx', 'bPx', 'aMm', 'bMm']) if (!point(value[key])) issues.push(key + ' must be [x, y]');
  for (const key of ['distanceMm', 'uncertaintyMm', 'mmPerPx']) if (!(Number.isFinite(value[key]) && value[key] > 0)) issues.push(key + ' must be a positive number' + (key === 'mmPerPx' ? '' : ' of millimetres'));
  if (value.author?.role !== 'author' || !words(value.author?.id) || !words(value.author?.session)) issues.push('author must be the author stamp {type, id, session, role: author}');
  return {record: value, issues};
}

// Fresh versions (spec §2.5): the evidence rules apply from major version 2.
export const EVIDENCE_RULES_MAJOR = 2;
export const evidenceRulesApply = version => Number.parseInt(String(version).split('.')[0], 10) >= EVIDENCE_RULES_MAJOR;

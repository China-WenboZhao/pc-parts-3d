// Audit pieces for target "tiered": generated jobs whose interfaces earn quality tiers (design spec section 3).
// workflow.mjs calls these at fixed points of its audit; the dimensioned and visual_reference targets never do.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {JUDGMENTS, effectiveVerdict, verdictStampIssues, librarySources} from './library.mjs';
import {PART_FILE, buildGates, loadGenerator, GENERATOR_ID} from './build-job.mjs';
import {FEATURE_TIERS, RELEASE_FLOOR, effectiveRequiredTiers, interfaceTier, partTiers, requiredTiersIssues, tierIndex} from './tiers.mjs';

const GENERATED_FILES = {asset: 'asset.json', inventory: 'inventory.json', model: 'model.json'};
// part_review's verdicts. The project hook protects a tiered job's review.json by that name, so it cannot move.
const REVIEW_FILE = 'review.json';
export const INSTANCE_REVIEW_FEATURES = ['type', 'position', 'orientation'];
export const blocksRelease = i => tierIndex(FEATURE_TIERS[i.feature] ?? 'T0') <= tierIndex(RELEASE_FLOOR.interfaces);

export function tieredConfigurationIssues(state) {
  const issues = [];
  if (typeof state?.build?.generator !== 'string' || !GENERATOR_ID.test(state.build.generator)) issues.push('Target tiered needs build.generator naming a directory under generators/');
  issues.push(...requiredTiersIssues(state?.requiredTiers));
  for (const [key, file] of Object.entries(GENERATED_FILES)) if (state?.files?.[key] !== file) issues.push('Target tiered writes ' + file + '; files.' + key + ' must be ' + file);
  if (state?.files?.review !== REVIEW_FILE) issues.push('Target tiered keeps its part_review verdicts in ' + REVIEW_FILE + '; files.review must be ' + REVIEW_FILE);
  return issues;
}

// part_init for target tiered: the generator must load, and the job starts at the release floor.
export async function tieredInit(state, opts, roots) {
  if (!opts.generator) throw Error('Target tiered needs --generator, such as motherboard');
  for (const key of Object.keys(GENERATED_FILES)) if (opts[key]) throw Error('Target tiered writes its own ' + GENERATED_FILES[key] + '; do not pass ' + key);
  if (opts.review && opts.review !== REVIEW_FILE) throw Error('Target tiered keeps its verdicts in ' + REVIEW_FILE + '; do not pass review');
  if (!GENERATOR_ID.test(opts.generator)) throw Error('Cannot load generator ' + opts.generator + ': --generator must name a directory under generators/');
  await loadGenerator(roots.generatorsRoot, opts.generator);
  state.build = {generator: opts.generator};
  state.requiredTiers = {...RELEASE_FLOOR};
}

// Library sources cited by asset.json (lib:<id>) count as receipts when they resolve to intact store bytes
// with the hash part_build recorded.
export async function libraryReceiptIds(roots, asset) {
  const cited = asset.sources.filter(s => typeof s.id === 'string' && s.id.startsWith('lib:'));
  const {entries, issues} = await librarySources(roots, cited.map(s => s.id));
  const ids = new Set();
  for (const source of cited) {
    const entry = entries.get(source.id);
    if (!entry) continue;
    if (entry.sha256 !== source.sha256) issues.push('Library source ' + source.id + ' changed after part_build; run part_build');
    else ids.add(source.id);
  }
  return {ids, issues};
}

// The per-instance review: type, position and orientation, each with a stamped verdict, on hashed renders and
// cited sources. Contact gender, counts, layout and keying come from measured checks and component judgments.
// The instance review is current only for the model, contract, inventory and knowledge it was made against.
// The review gate and the tier checks both use this, so a stale review never counts toward a tier.
export function tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}) {
  const issues = [];
  if (review?.knowledgeSha256 !== knowledgeSha || review?.inventorySha256 !== inventorySha) issues.push('Inventory/knowledge review missing or stale');
  if (!review || review.modelSha256 !== glbHash || review.assetSha256 !== assetSha) issues.push('Review missing or stale after model/contract changes');
  return issues;
}

export async function tieredReviewGate({root, asset, assetSha, review, receiptIds, glbHash, inventorySha, knowledgeSha}) {
  const issues = tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha});
  for (const i of asset.interfaces) {
    const socket = review?.sockets?.find(s => s.interfaceId === i.id);
    if (!socket) {
      issues.push('No instance review: ' + i.id);
      continue;
    }
    for (const feature of INSTANCE_REVIEW_FEATURES) {
      const value = socket.features?.[feature];
      const stamps = verdictStampIssues(value, i.id + '/' + feature);
      if (stamps.length) issues.push(...stamps);
      else if (effectiveVerdict(value).status !== 'pass') issues.push(i.id + ': ' + feature + ' not passed');
    }
    if (!socket.renderFiles?.length || !socket.referenceSourceIds?.length) issues.push('Missing visual evidence: ' + i.id);
    for (const id of socket.referenceSourceIds ?? []) if (!receiptIds.has(id)) issues.push('Unknown/changed instance review source: ' + id);
    for (const file of socket.renderFiles ?? []) {
      try {
        const bytes = await readFile(await confined(root, file));
        if (review.renderSha256?.[file] !== hash(bytes)) issues.push('Review render hash missing or stale: ' + file);
        if (!imageInfo(bytes)) issues.push('Review render is not a PNG or JPEG image: ' + file);
      } catch {
        issues.push('Missing review render: ' + file);
      }
    }
  }
  return {id: 'review', status: issues.length ? 'fail' : 'pass', issues, action: 'Run part_render, compare each interface close-up with cited sources, and record stamped type, position and orientation verdicts'};
}

// Tiered appearance verdicts come from part_review and are stamped like instance verdicts. Every recorded feature
// verdict, its history and every implemented detail must carry a stamp, so a hand-written pass without a reviewer
// never counts. part_review lists a detail only while its verdict passes, so a listed detail is a pass.
export function appearanceStampIssues(appearance) {
  const issues = [];
  for (const [name, value] of Object.entries(appearance?.features ?? {})) if (value) issues.push(...verdictStampIssues(value, 'appearance/' + name));
  for (const [name, value] of Object.entries(appearance?.verdicts ?? {})) issues.push(...verdictStampIssues(value, 'appearance verdicts/' + name));
  for (const detail of appearance?.details ?? []) issues.push(...verdictStampIssues({status: 'pass', reason: detail?.reason, reviewer: detail?.reviewer}, 'appearance detail ' + detail?.kind));
  return issues;
}

// The appearance gate of a tiered job: the fidelity checks plus the verdict stamps.
export function tieredAppearanceGate(gate, review) {
  const issues = [...gate.issues, ...appearanceStampIssues(review?.appearance)];
  return {...gate, status: issues.length ? 'fail' : 'pass', issues};
}

// Judgments of a pinned component that pass or are justifiably not applicable. Only usable (released,
// intact) versions count: their judgments were gated at release.
async function componentJudgments(resolved) {
  const passed = new Set();
  if (!resolved?.usable) return passed;
  let review;
  try {
    review = await json(path.join(resolved.dir, 'review.json'));
  } catch {
    return passed;
  }
  for (const name of JUDGMENTS) if (['pass', 'not_applicable'].includes(effectiveVerdict(review.judgments?.[name])?.status)) passed.add(name);
  return passed;
}

// Check names (tiers.mjs REQUIRED_CHECKS) that passed for one interface.
function passedChecks({contract, gltf, appearancePassed, judged, socket, reviewFresh, measured, rebuildPassed}) {
  const passed = new Set();
  if (gltf && (gltf.nodes ?? []).some(n => n.name === contract.nodeName) && !contactEvidence(gltf, contract).issues.length) passed.add('annotation');
  if (appearancePassed) passed.add('appearance');
  for (const name of ['housingProfile', 'matingFace', 'contactShape', 'contactLayout', 'polarization']) if (judged.has(name)) passed.add('socket.' + name);
  for (const feature of INSTANCE_REVIEW_FEATURES) if (reviewFresh && effectiveVerdict(socket?.features?.[feature])?.status === 'pass' && !verdictStampIssues(socket.features[feature], feature).length) passed.add('review.' + feature);
  if (passed.has('review.orientation')) passed.add('socket.orientation');
  if (measured?.landmarks === 'pass') passed.add('measured.landmarks');
  if (measured?.contacts === 'pass') {
    passed.add('measured.contacts');
    passed.add('review.pinCount');
    if (judged.has('contactShape')) passed.add('review.contactGender');
    if (judged.has('contactLayout')) passed.add('review.pinLayout');
  }
  if (judged.has('polarization')) passed.add('review.keying');
  if (measured?.frames === 'pass') passed.add('measured.frames');
  if (rebuildPassed) passed.add('measured.rebuild');
  return passed;
}

// The audit of a tiered job with no asset.json yet: write part.json first, then part_build generates the rest.
export async function tieredUnbuilt(root) {
  const written = await confined(root, PART_FILE).then(() => true, () => false);
  const action = written
    ? 'Run part_build to generate asset.json, model.glb and the other outputs from part.json'
    : 'Write part.json from cited sources: identity, body, inventory, and instances pinned to library components with placement evidence; then run part_build';
  return {
    ready: false,
    status: written ? 'needs_work' : 'needs_evidence',
    gates: [{id: 'identity', status: 'unknown', issues: [written ? 'Not built yet: part_build generates asset.json from part.json' : 'part.json is missing'], action}],
    next: action,
    independentWork: written ? [] : ['Gather the manufacturer manual, front, rear I/O and side references, and the drawings that place each component']
  };
}

// The build gates (library, measured, rebuild) plus the tiers gate, which holds the release floor.
// openFindings: the {open} result from evidence-ledger openFindings(), already filtered to blocking items.
export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, inventorySha, knowledgeSha, gates, open = []}) {
  const build = await buildGates(root, state, roots);
  const rebuildPassed = build.gates.find(g => g.id === 'rebuild').status === 'pass';
  const appearancePassed = gates.find(g => g.id === 'appearance')?.status === 'pass';
  const reviewFresh = tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}).length === 0;
  const instances = new Map((build.resolved?.part.instances ?? []).map(i => [i.id, i]));
  const details = {};
  for (const contract of asset.interfaces) {
    const instance = instances.get(contract.id);
    const resolved = build.resolved?.components.get(instance?.component);
    const judged = await componentJudgments(resolved);
    const passed = passedChecks({contract, gltf, appearancePassed, judged, socket: review?.sockets?.find(s => s.interfaceId === contract.id), reviewFresh, measured: build.measured[contract.id], rebuildPassed});
    // A position citing a kind rule's standard counts only when the rule verifies it; a failed claim counts as T0.
    const placementTier = build.measured[contract.id]?.placement === 'fail' ? 'T0' : instance?.evidence.position.tier;
    details[contract.id] = resolved
      ? interfaceTier({matingRole: resolved.component.matingRole, pinoutRequired: resolved.component.pinoutRequired, shapeTier: resolved.component.shapeTier, placementTier, landmarks: build.measured[contract.id]?.landmarks !== undefined, contract, passed, findings: open.filter(f => f.interfaceId === contract.id)})
      : {tier: null, missing: {T0: ['interface is not a part.json instance that part_build can resolve'], T1: [], T2: [], T3: []}, cappedBy: []};
  }
  const requiredTiers = effectiveRequiredTiers(state.requiredTiers);
  const summary = partTiers({appearancePassed, interfaces: Object.fromEntries(Object.entries(details).map(([id, d]) => [id, d.tier])), requiredTiers});
  const issues = [...summary.belowFloor];
  for (const [id, d] of Object.entries(details)) {
    if (tierIndex(d.tier) >= tierIndex(RELEASE_FLOOR.interfaces)) continue;
    const next = ['T0', 'T1'].find(t => d.missing[t].length);
    if (next) issues.push(id + ' needs for ' + next + ': ' + d.missing[next].join('; '));
    if (d.cappedBy.length) issues.push(id + ' is capped by ' + d.cappedBy.join(', '));
  }
  const tiersGate = {id: 'tiers', status: issues.length ? 'fail' : 'pass', issues, action: 'Raise every interface to T1 and appearance to T0: pass the instance review, release pinned components, and verify identity with sources'};
  return {gates: [...build.gates.map(g => ({...g, action: buildActions[g.id]})), tiersGate], tiers: {...summary, requiredTiers, details}};
}

const buildActions = {
  library: 'Release every pinned component version (component_release), or pin released versions in part.json, then part_build',
  measured: 'Regenerate with part_build; a measured mismatch in a fresh build is a generator or component defect',
  rebuild: 'Run part_build; never edit generated outputs by hand'
};

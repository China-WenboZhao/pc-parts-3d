// Audit pieces for target "tiered", the target of every job: generated jobs whose interfaces earn quality tiers
// (design spec section 3). workflow.mjs calls these at fixed points of its audit.
import {readFile} from 'node:fs/promises';
import {confined, hash} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {contactEvidence} from './model-evidence.mjs';
import {effectiveVerdict, verdictStampIssues} from './verdicts.mjs';
import {librarySources} from './sources.mjs';
import {buildGates, loadGenerator, GENERATOR_ID} from './build-job.mjs';
import {FEATURE_TIERS, LAYOUT_DRAWING_UNKNOWN, OUTLINE_ONLY_UNKNOWN, OUTLINE_ONLY_UPGRADE, RELEASE_FLOOR, UNPLACED_UNKNOWN, effectiveRequiredTiers, interfaceTier, partTiers, requiredTiersIssues, tierIndex} from './tiers.mjs';
import {variantKey} from '../generators/shared/variants.mjs';
import {LAYOUT} from './paths.mjs';

export const INSTANCE_REVIEW_FEATURES = ['type', 'position', 'orientation'];
export const blocksRelease = i => tierIndex(FEATURE_TIERS[i.feature] ?? 'T0') <= tierIndex(RELEASE_FLOOR.interfaces);

// The job layout is fixed (paths.mjs), so a tiered job's configuration is its generator and required tiers.
export function tieredConfigurationIssues(state) {
  const issues = [];
  if (typeof state?.build?.generator !== 'string' || !GENERATOR_ID.test(state.build.generator)) issues.push('Target tiered needs build.generator naming a directory under skills/pc-part-reconstruction/generators/');
  issues.push(...requiredTiersIssues(state?.requiredTiers));
  return issues;
}

// part_init: the generator must load, and the job starts at the release floor.
export async function tieredInit(state, opts, roots) {
  if (!opts.generator) throw Error('part_init needs generator, a directory under skills/pc-part-reconstruction/generators/, such as motherboard');
  if (!GENERATOR_ID.test(opts.generator)) throw Error('Cannot load generator ' + opts.generator + ': generator must name a directory under skills/pc-part-reconstruction/generators/');
  await loadGenerator(roots.generatorsRoot, opts.generator);
  state.build = {generator: opts.generator};
  state.requiredTiers = {...RELEASE_FLOOR};
}

// Library sources cited by asset.json (lib:<id>) count as receipts when they resolve to intact library source bytes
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
// cited sources. Contact gender, counts, layout and keying come from measured checks and the job model's judgments (modelJudgments).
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

// The socket judgments an instance's job model earns. The interface ones (matingFace, contactShape, contactLayout,
// polarization) come from its standard, whose review judged them before release, once the standard is usable and
// the model conforms to it. housingProfile comes from the job: a passing part_review housing verdict of the model,
// made against the current review hashes and the current component.json and model.mjs.
export const MODEL_REVIEW_FEATURES = ['housing'];
export const modelReview = (review, name) => (Array.isArray(review?.models) ? review.models.find(m => m?.component === name) ?? null : null);
function modelJudgments(resolved, review, reviewFresh) {
  const passed = new Set();
  if (!resolved) return passed;
  if (resolved.standard.usable && !resolved.conformance.length) for (const name of ['matingFace', 'contactShape', 'contactLayout', 'polarization']) passed.add(name);
  const entry = modelReview(review, resolved.name), housing = entry?.features?.housing;
  const current = entry?.componentSha256 === resolved.componentSha256 && entry?.modelSha256 === resolved.modelSha256;
  if (reviewFresh && current && effectiveVerdict(housing)?.status === 'pass' && !verdictStampIssues(housing, 'housing').length) passed.add('housingProfile');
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
  const written = await confined(root, LAYOUT.part).then(() => true, () => false);
  const action = written
    ? 'Run part_build to generate ' + LAYOUT.asset + ', ' + LAYOUT.glb + ' and the other outputs from ' + LAYOUT.part
    : 'Write ' + LAYOUT.part + ' from cited sources: identity, body, inventory, and instances pinned to job models in ' + LAYOUT.components + '/ with placement evidence; then run part_build';
  return {
    ready: false,
    status: written ? 'needs_work' : 'needs_evidence',
    gates: [{id: 'identity', status: 'unknown', issues: [written ? 'Not built yet: part_build generates ' + LAYOUT.asset + ' from ' + LAYOUT.part : LAYOUT.part + ' is missing'], action}],
    next: action,
    independentWork: written ? [] : ['Gather the manufacturer manual, front, rear I/O and side references, and the drawings that place each component']
  };
}

// The build gates (standards, conformance, measured, rebuild) plus the tiers gate, which holds the release floor.
// openFindings: the {open} result from evidence-ledger openFindings(), already filtered to blocking items.
export async function tieredGates({root, state, roots, asset, review, gltf, glbHash, assetSha, inventorySha, knowledgeSha, gates, open = []}) {
  const build = await buildGates(root, state, roots);
  const rebuildPassed = build.gates.find(g => g.id === 'rebuild').status === 'pass';
  const appearancePassed = gates.find(g => g.id === 'appearance')?.status === 'pass';
  const reviewFresh = tieredReviewFreshness({review, glbHash, assetSha, inventorySha, knowledgeSha}).length === 0;
  const instances = new Map((build.resolved?.part.instances ?? []).map(i => [i.id, i]));
  // unknowns: each check that is not assessable, because the evidence it needs does not exist, with the reason; release.json
  // lists them (tiers.mjs NOT_ASSESSABLE_CAPS): an outline-only standard's contacts; a position placed from a
  // lower-grade source or through a registration with no blind cross-check; landmarks no photo can judge; a look
  // dimension that is unknown or measured through such a registration; an instance every photo hides, left unplaced.
  const details = {}, unknowns = [];
  for (const contract of asset.interfaces) {
    const instance = instances.get(contract.id), measured = build.measured[contract.id] ?? {};
    const resolved = instance ? build.resolved?.components.get(variantKey(instance)) : undefined;
    const judged = modelJudgments(resolved, review, reviewFresh);
    const passed = passedChecks({contract, gltf, appearancePassed, judged, socket: review?.sockets?.find(s => s.interfaceId === contract.id), reviewFresh, measured, rebuildPassed});
    // A position citing a kind rule's standard counts only when the rule verifies it; a failed claim counts as T0.
    const placementTier = measured.placement === 'fail' ? 'T0' : instance?.evidence.position.tier;
    // The interface geometry is the standard's: it has the standard's tier once the model conforms, else T0.
    const geometryTier = resolved && !resolved.conformance.length ? resolved.component.interfaceTier : 'T0';
    const outlineOnly = !!resolved?.component.outlineOnly;
    const notAssessable = [
      ...(outlineOnly ? [{check: 'contacts', reason: OUTLINE_ONLY_UNKNOWN, upgrade: OUTLINE_ONLY_UPGRADE, standard: resolved.component.implements}] : []),
      ...(measured.drawn ? [{check: 'position', reason: LAYOUT_DRAWING_UNKNOWN}] : []),
      ...(measured.unchecked ? [{check: 'position', reason: measured.unchecked}] : []),
      ...(measured.landmarks === 'not_assessable' ? [{check: 'landmarks', reason: measured.landmarkReason}] : []),
      ...(resolved?.component.notAssessable ?? [])
    ];
    unknowns.push(...notAssessable.map(n => ({interfaceId: contract.id, ...n})));
    details[contract.id] = resolved
      ? interfaceTier({matingRole: resolved.component.matingRole, pinoutRequired: resolved.component.pinoutRequired, shapeTier: geometryTier, placementTier, landmarks: measured.landmarks !== undefined, contract, passed, findings: open.filter(f => f.interfaceId === contract.id), outlineOnly, notAssessable})
      : {tier: null, missing: {T0: ['interface is not a part.json instance that part_build can resolve'], T1: [], T2: [], T3: []}, cappedBy: []};
  }
  // An inventoried instance every photo hides may stay unplaced: not modelled, with no tier, and listed as unknown.
  const unplaced = new Set();
  for (const entry of build.resolved?.part.unplaced ?? []) {
    unplaced.add(entry.id);
    details[entry.id] = {tier: null, missing: {T0: ['not modelled: ' + UNPLACED_UNKNOWN], T1: [], T2: [], T3: []}, cappedBy: []};
    unknowns.push({interfaceId: entry.id, check: 'position', reason: UNPLACED_UNKNOWN});
  }
  const requiredTiers = effectiveRequiredTiers(state.requiredTiers);
  const summary = partTiers({appearancePassed, interfaces: Object.fromEntries(Object.entries(details).map(([id, d]) => [id, d.tier])), requiredTiers, unplaced});
  // The tiers gate holds release only while a modelled interface has no tier: its T0 work is pending, or a T0 check
  // failed. An interface below the release floor or requiredTiers releases, listed in tierGap.
  const issues = summary.untiered.filter(line => line.startsWith('appearance'));
  for (const [id, d] of Object.entries(details)) {
    if (d.tier !== null || unplaced.has(id)) continue;
    issues.push(id + ' has no tier' + (d.missing.T0.length ? '; it needs for T0: ' + d.missing.T0.join('; ') : ''));
    if (d.cappedBy.length) issues.push(id + ' is capped by ' + d.cappedBy.join(', '));
  }
  const tiersGate = {id: 'tiers', status: issues.length ? 'fail' : 'pass', issues, action: 'Give every modelled interface and the appearance T0: pass the instance and housing reviews, implement released standards with conforming job models, and pass every check a photo can judge. A tier below the release floor or requiredTiers does not hold release: release.json lists it in tierGap'};
  return {gates: [...build.gates.map(g => ({...g, action: buildActions[g.id]})), tiersGate], tiers: {...summary, requiredTiers, details, unknowns}};
}

const buildActions = {
  standards: 'Release every standard the job models implement (standard_render, standard_review by a separate reviewer, standard_release), or implement a released version, then part_build',
  conformance: 'Fix each job model in ' + LAYOUT.components + '/ until it conforms to its standard and cites its look dimensions and colours, then part_build',
  measured: 'Regenerate with part_build; a measured mismatch in a fresh build is a generator or job model defect',
  rebuild: 'Run part_build; never edit generated outputs by hand'
};

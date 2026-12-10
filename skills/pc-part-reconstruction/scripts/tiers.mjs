// Quality tiers (the tiers gate; references/agent-loop.md). Pure functions: the caller supplies which checks passed.
import {TIERS, tierIndex} from '../generators/shared/tiers.mjs';

export {TIERS, tierIndex};
export const RELEASE_FLOOR = {appearance: 'T0', interfaces: 'T1'};

export const tierName = index => (index >= 0 ? TIERS[index] : null);
export const isTier = value => TIERS.includes(value);

// workflow.json requiredTiers: {appearance, interfaces}, each a tier at or above the release floor.
export function requiredTiersIssues(requiredTiers) {
  if (requiredTiers === undefined) return [];
  if (!requiredTiers || typeof requiredTiers !== 'object' || Array.isArray(requiredTiers)) return ['requiredTiers must be an object {appearance, interfaces}'];
  const issues = [];
  for (const key of Object.keys(requiredTiers)) if (!(key in RELEASE_FLOOR)) issues.push('requiredTiers.' + key + ' is not supported; use appearance and interfaces');
  for (const [key, floor] of Object.entries(RELEASE_FLOOR)) {
    const value = requiredTiers[key] ?? floor;
    if (!isTier(value) || tierIndex(value) < tierIndex(floor)) issues.push('requiredTiers.' + key + ' must be a tier from ' + floor + ' to T3');
  }
  return issues;
}

export const effectiveRequiredTiers = requiredTiers => ({...RELEASE_FLOOR, ...(requiredTiers ?? {})});

// A finding on a feature caps its interface below that feature's tier.
export const FEATURE_TIERS = {
  type: 'T0', position: 'T0', orientation: 'T0', opening: 'T0',
  contactGender: 'T1', pinCount: 'T1', pinLayout: 'T1', keying: 'T1', pinout: 'T1', electrical: 'T1',
  dimensions: 'T2', retention: 'T2',
  clearance: 'T3'
};

// Checks each tier needs, by name. The caller reports passed check names in a Set.
export const REQUIRED_CHECKS = {
  T0: ['annotation', 'appearance', 'socket.housingProfile', 'socket.matingFace', 'socket.orientation', 'review.type', 'review.position', 'review.orientation'],
  // When the standard has landmarks, orientation also needs the landmark gate to pass.
  T0landmarks: ['measured.landmarks'],
  T1: ['review.contactGender', 'review.pinCount', 'review.pinLayout', 'review.keying', 'socket.contactShape', 'socket.contactLayout', 'socket.polarization'],
  T2: ['measured.contacts', 'measured.frames', 'measured.rebuild'],
  T2mount: ['measured.frames', 'measured.rebuild'],
  T3: ['exact.dimensions', 'exact.envelope', 'exact.keepOut']
};

// The lower of the job model's shape tier and the placement evidence tier.
export function instanceTier(shapeTier, placementTier) {
  return tierName(Math.min(tierIndex(shapeTier), tierIndex(placementTier)));
}

const verified = field => field?.status === 'verified' && Array.isArray(field.sourceIds) && field.sourceIds.length > 0;

// Contract fields T1 needs verified with sources. pinout only when the standard declares pinoutRequired.
function contractGaps(contract, pinoutRequired) {
  const c = contract?.contacts ?? {};
  const fields = {gender: c.gender, positions: c.positions, populated: c.populated, layout: c.layout, pin1: c.pin1, polarization: contract?.polarization};
  if (pinoutRequired) fields.pinout = c.pinout;
  return Object.entries(fields).filter(([, field]) => !verified(field)).map(([name]) => 'contract.' + name + ' not verified with sources');
}

// Missing evidence lowers a tier and never blocks (SKILL.md). A check whose evidence does not exist is not assessable:
// it is recorded with its reason, release.json lists it under unknowns, and the interface's tier is capped below the
// tier that check belongs to. The reasons release.json and part_next give:
export const OUTLINE_ONLY_UNKNOWN = 'no public drawing; contacts not modelled';
export const OUTLINE_ONLY_UPGRADE = 'upgrade when a drawing is found';
export const LAYOUT_DRAWING_UNKNOWN = 'hidden in every photo; placed from the layout drawing';
export const UNPLACED_UNKNOWN = 'hidden in every photo; not placed or modelled';
// The tier each not-assessable check caps an interface below: a position or landmarks no cross-checked photo shows
// cap it at T0, an unknown dimension or the contacts of an outline-only standard at T1.
export const NOT_ASSESSABLE_CAPS = {position: 'T1', landmarks: 'T1', dimension: 'T2', contacts: 'T2'};

// input: {matingRole, pinoutRequired, shapeTier, placementTier, landmarks (the standard has landmarks), contract
// (asset.json interface), passed: Set<string>, findings: [{id, feature}], outlineOnly, notAssessable}
// outlineOnly: the job model implements an outline-only standard, which models no contacts. T1 then rests on the
// identity, the sourced contact count, a measured position and the measured housing (the conformance and housing
// checks of T0), and the interface never reaches T2.
// notAssessable: [{check, reason}], each check of NOT_ASSESSABLE_CAPS whose evidence does not exist. Landmarks no photo
// can judge are not asked for at T0.
// Returns {tier, missing: {T0: [...], T1: [...], T2: [...], T3: [...]}, cappedBy: [finding ids]}.
export function interfaceTier(input) {
  const mount = input.matingRole === 'mount';
  const passed = input.passed ?? new Set();
  const lacking = names => names.filter(name => !passed.has(name)).map(name => name + ' not passed');
  const placementGeometry = instanceTier(input.shapeTier, input.placementTier);
  const frameStatus = input.contract?.frame?.status;
  const notAssessable = input.notAssessable ?? [];
  const unjudged = notAssessable.some(n => n.check === 'landmarks');
  const missing = {T0: lacking([...REQUIRED_CHECKS.T0, ...(input.landmarks && !unjudged ? REQUIRED_CHECKS.T0landmarks : [])]), T1: [], T2: [], T3: []};
  for (const {check, reason} of notAssessable) missing[NOT_ASSESSABLE_CAPS[check] ?? 'T0'].push(check + ' not assessable: ' + reason);
  if (input.outlineOnly) {
    if (input.contract?.identityStatus !== 'verified') missing.T1.push('identity not verified');
    if (!mount && !verified(input.contract?.contacts?.positions)) missing.T1.push('contract.positions not verified with sources: the outline-only standard\'s contact count');
    if (!frameStatus || frameStatus === 'unknown') missing.T1.push('position unknown');
    if (!notAssessable.some(n => n.check === 'contacts')) missing.T2.push('contacts not assessable: ' + OUTLINE_ONLY_UNKNOWN);
  } else if (mount) {
    // Contactless mounts: T1 is identity plus position.
    if (input.contract?.identityStatus !== 'verified') missing.T1.push('identity not verified');
    if (!frameStatus || frameStatus === 'unknown') missing.T1.push('position unknown');
  } else {
    missing.T1.push(...lacking(REQUIRED_CHECKS.T1), ...contractGaps(input.contract, input.pinoutRequired));
  }
  if (tierIndex(placementGeometry) < 2) missing.T2.push('instance tier ' + (placementGeometry ?? 'none') + ' is below T2 (shape ' + input.shapeTier + ', placement ' + input.placementTier + ')');
  if (!['nominal', 'verified'].includes(frameStatus)) missing.T2.push('frame is ' + (frameStatus ?? 'missing') + ', not nominal or verified');
  missing.T2.push(...lacking(mount ? REQUIRED_CHECKS.T2mount : REQUIRED_CHECKS.T2));
  if (tierIndex(placementGeometry) < 3) missing.T3.push('instance tier ' + (placementGeometry ?? 'none') + ' is below T3');
  missing.T3.push(...lacking(REQUIRED_CHECKS.T3));
  let uncapped = -1;
  for (const tier of TIERS) {
    if (missing[tier].length) break;
    uncapped = tierIndex(tier);
  }
  const caps = (input.findings ?? []).map(f => ({id: f.id, cap: tierIndex(FEATURE_TIERS[f.feature] ?? 'T0') - 1}));
  const achieved = Math.min(uncapped, ...caps.map(c => c.cap));
  const cappedBy = caps.filter(c => c.cap < uncapped).map(c => c.id);
  return {tier: tierName(achieved), missing, cappedBy};
}

// Part-level summary: achieved tiers and the gap against the job's requiredTiers, which start at the release floor.
// The floor is a report, not a gate: an interface below it releases, listed in tierGap. Only an interface with no
// tier holds release (untiered), since T0 is the work every modelled interface gets: built, reviewed and, where a
// photo can judge them, its landmarks checked. unplaced: the IDs of the inventoried instances every photo hides that
// are not modelled; they have no tier, release, and stay in tierGap.
export function partTiers({appearancePassed, interfaces, requiredTiers, unplaced = new Set()}) {
  const appearance = appearancePassed ? 'T0' : null;
  const untiered = [];
  if (appearance === null) untiered.push('appearance has no tier');
  for (const [id, tier] of Object.entries(interfaces)) if (tier === null && !unplaced.has(id)) untiered.push(id + ' has no tier');
  const tierGap = {};
  if (requiredTiers?.appearance && tierIndex(appearance) < tierIndex(requiredTiers.appearance)) tierGap.appearance = {required: requiredTiers.appearance, achieved: appearance};
  for (const [id, tier] of Object.entries(interfaces)) {
    if (requiredTiers?.interfaces && tierIndex(tier) < tierIndex(requiredTiers.interfaces)) {
      tierGap.interfaces ??= {};
      tierGap.interfaces[id] = {required: requiredTiers.interfaces, achieved: tier};
    }
  }
  return {tiers: {appearance, interfaces}, untiered, tierGap};
}

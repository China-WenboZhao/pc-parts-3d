// Quality tiers (design spec section 3). Pure functions: the caller supplies which checks passed.
export const TIERS = ['T0', 'T1', 'T2', 'T3'];
export const RELEASE_FLOOR = {appearance: 'T0', interfaces: 'T1'};

// Tier index: -1 means no tier achieved.
export const tierIndex = tier => TIERS.indexOf(tier);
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
  // Spec §6.4: when the component has landmarks, orientation also needs the landmark gate to pass.
  T0landmarks: ['measured.landmarks'],
  T1: ['review.contactGender', 'review.pinCount', 'review.pinLayout', 'review.keying', 'socket.contactShape', 'socket.contactLayout', 'socket.polarization'],
  T1mount: [],
  T2: ['measured.contacts', 'measured.frames', 'measured.rebuild'],
  T2mount: ['measured.frames', 'measured.rebuild'],
  T3: ['exact.dimensions', 'exact.envelope', 'exact.keepOut']
};

// The lower of the component's shape tier and the placement evidence tier.
export function instanceTier(shapeTier, placementTier) {
  return tierName(Math.min(tierIndex(shapeTier), tierIndex(placementTier)));
}

const verified = field => field?.status === 'verified' && Array.isArray(field.sourceIds) && field.sourceIds.length > 0;

// Contract fields T1 needs verified with sources. pinout only when the component declares pinoutRequired.
function contractGaps(contract, pinoutRequired) {
  const c = contract?.contacts ?? {};
  const fields = {gender: c.gender, positions: c.positions, populated: c.populated, layout: c.layout, pin1: c.pin1, polarization: contract?.polarization};
  if (pinoutRequired) fields.pinout = c.pinout;
  return Object.entries(fields).filter(([, field]) => !verified(field)).map(([name]) => 'contract.' + name + ' not verified with sources');
}

// input: {matingRole, pinoutRequired, shapeTier, placementTier, landmarks (the component has landmarks), contract
// (asset.json interface), passed: Set<string>, findings: [{id, feature}]}
// Returns {tier, missing: {T0: [...], T1: [...], T2: [...], T3: [...]}, cappedBy: [finding ids]}.
export function interfaceTier(input) {
  const mount = input.matingRole === 'mount';
  const passed = input.passed ?? new Set();
  const lacking = names => names.filter(name => !passed.has(name)).map(name => name + ' not passed');
  const placementGeometry = instanceTier(input.shapeTier, input.placementTier);
  const frameStatus = input.contract?.frame?.status;
  const missing = {T0: lacking([...REQUIRED_CHECKS.T0, ...(input.landmarks ? REQUIRED_CHECKS.T0landmarks : [])]), T1: [], T2: [], T3: []};
  if (mount) {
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

// Part-level summary: achieved tiers, release floor and gap against the job's requiredTiers.
export function partTiers({appearancePassed, interfaces, requiredTiers}) {
  const appearance = appearancePassed ? 'T0' : null;
  const belowFloor = [];
  if (tierIndex(appearance) < tierIndex(RELEASE_FLOOR.appearance)) belowFloor.push('appearance below ' + RELEASE_FLOOR.appearance);
  for (const [id, tier] of Object.entries(interfaces)) if (tierIndex(tier) < tierIndex(RELEASE_FLOOR.interfaces)) belowFloor.push(id + (tier ? ' is ' + tier : ' has no tier') + ', below the release floor ' + RELEASE_FLOOR.interfaces);
  const tierGap = {};
  if (requiredTiers?.appearance && tierIndex(appearance) < tierIndex(requiredTiers.appearance)) tierGap.appearance = {required: requiredTiers.appearance, achieved: appearance};
  for (const [id, tier] of Object.entries(interfaces)) {
    if (requiredTiers?.interfaces && tierIndex(tier) < tierIndex(requiredTiers.interfaces)) {
      tierGap.interfaces ??= {};
      tierGap.interfaces[id] = {required: requiredTiers.interfaces, achieved: tier};
    }
  }
  return {tiers: {appearance, interfaces}, belowFloor, tierGap};
}

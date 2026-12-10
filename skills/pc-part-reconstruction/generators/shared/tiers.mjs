// The quality tiers in order, shared by the generated contract, part.json validation and the tools' tiers gate
// (scripts/tiers.mjs). Pure, with no imports, so the tools can load it without three.js.
export const TIERS = ['T0', 'T1', 'T2', 'T3'];

// Tier index: -1 means no tier.
export const tierIndex = tier => TIERS.indexOf(tier);

// Surface finishes: the one place a finish preset becomes metalness and roughness. A connector names surface roles
// (shapes/geometry.mjs role()); the job's component.json gives each role {hex, finish, sourceId, locator}, the hex
// sampled from the board's photo. The presets' values are the img2threejs material registry's starting priors
// (docs/materials/material-reference.json, schemaVersion 1, Apache-2.0; see THIRD_PARTY_NOTICES.md), each named by
// its registry profile. A metal preset without a hex takes the metal's own reflectance colour (linear F0, from the
// published measured values in Real-Time Rendering, 4th ed., table 9.2), so a contact's finish alone is enough.
import {THREE, roleOf} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';

export const FINISHES = Object.freeze({
  gold: {profile: 'metal.gold', metalness: 1, roughness: 0.22, f0: [1, 0.766, 0.336]},
  tin: {profile: 'metal.steel-brushed (the registry has no tin)', metalness: 1, roughness: 0.35, f0: [0.8, 0.8, 0.78]},
  nickel: {profile: 'metal.steel-polished (the registry has no nickel)', metalness: 1, roughness: 0.12, f0: [0.66, 0.609, 0.526]},
  aluminium: {profile: 'metal.aluminum', metalness: 1, roughness: 0.3, f0: [0.913, 0.922, 0.924]},
  copper: {profile: 'metal.copper', metalness: 1, roughness: 0.28, f0: [0.955, 0.638, 0.538]},
  'satin-coating': {profile: 'opaque satin surface, visual approximation', metalness: 0, roughness: 0.5},
  'matte-plastic': {profile: 'plastic.matte', metalness: 0, roughness: 0.68},
  'gloss-plastic': {profile: 'plastic.glossy', metalness: 0, roughness: 0.28},
  glass: {profile: 'tinted glass, visual approximation', metalness: 0, roughness: 0.12, opacity: 0.20},
  rubber: {profile: 'rubber.matte', metalness: 0, roughness: 0.88}
});
export const FINISH_NAMES = Object.keys(FINISHES);
// A role the job leaves unset renders in this neutral grey and is listed in the report's unsetFinishes. A cavity
// needs no source: it is near-black.
export const NEUTRAL_HEX = '#808080', CAVITY = {hex: '#141416', finish: 'matte-plastic'};
// The finish a role takes when the job gives its hex only (the earlier component.json colors): listed as unset.
export const PRIOR_FINISH = {pin: 'tin', contact: 'gold', shell: 'nickel'};
// The roles whose photo-sampled colour stands in when the job gives none, in order: the first one an instance draws.
export const MAIN_ROLES = ['housing', 'body', 'shell', 'insert'];
// Preview finishes for a library connector's close-up sheet, which has no job: shades that tell the roles apart.
export const ROLE_PREVIEW = {
  housing: {hex: '#3c3d42', finish: 'matte-plastic'}, body: {hex: '#4a4c52', finish: 'matte-plastic'}, insert: {hex: '#5d6168', finish: 'matte-plastic'},
  latch: {hex: '#6c6f76', finish: 'matte-plastic'}, cavity: CAVITY, pin: {finish: 'tin'}, contact: {finish: 'gold'}, shell: {finish: 'nickel'}
};

const linearHex = f0 => '#' + new THREE.Color().setRGB(...f0).getHexString();
const cache = new Map();
// The material of one role in one finish, shared by every mesh that has it. Its name says what it is, and part_build
// reads it back from model.glb for the report: 'role:<role> <finish> <hex>', with ' (finish assumed)' when the job gave
// the hex only or ' (photo-sampled)' when the colour is the instance's photo region, or 'role:<role> unset' in grey.
export const FINISH_NAME = /^role:([A-Za-z0-9]+) (?:unset|(\S+) (#[0-9a-f]{6})(?: \((finish assumed|photo-sampled)\))?)$/;
export function finishMaterial(roleName, entry) {
  const preset = FINISHES[entry?.finish] ?? null, hex = entry?.hex ?? (preset?.f0 ? linearHex(preset.f0) : null);
  const note = entry?.missing === 'finish' ? ' (finish assumed)' : entry?.sampled ? ' (photo-sampled)' : '';
  const name = hex ? 'role:' + roleName + ' ' + (entry.finish ?? 'matte-plastic') + ' ' + hex.toLowerCase() + note : 'role:' + roleName + ' unset';
  if (!cache.has(name)) {
    const values = preset ?? FINISHES['matte-plastic'], made = hexMaterial(name, hex ?? NEUTRAL_HEX, values.metalness, values.roughness);
    if (values.opacity !== undefined) {
      made.transparent = true;
      made.opacity = values.opacity;
      made.depthWrite = false;
    }
    made.userData.role = roleName;
    cache.set(name, made);
  }
  return cache.get(name);
}

// The finish of each role for one instance: the job's finishes, then (hex only) the earlier colors, then for the
// first main role the instance's photo-sampled colour, a cavity's near-black, else unset. sampled: {hex, finish}.
export function resolveFinish(roleName, finishes, sampled, mainRole) {
  const given = finishes?.[roleName];
  if (given?.hex || given?.finish) return {...given, finish: given.finish ?? PRIOR_FINISH[roleName] ?? 'matte-plastic', missing: given.finish ? null : 'finish'};
  if (roleName === mainRole && sampled?.hex) return {hex: sampled.hex, finish: roleName === 'shell' ? 'nickel' : sampled.finish, missing: null, sampled: true};
  if (roleName === 'cavity') return {...CAVITY, missing: null};
  return {hex: null, finish: null, missing: 'hex and finish'};
}

// Give every role material under object its finish, in place. Returns the roles drawn and the main role used.
export function applyFinishes(object, finishes, sampled = null) {
  const drawn = new Set();
  object.traverse(node => {
    if (node.isMesh) for (const m of [node.material].flat()) if (roleOf(m)) drawn.add(roleOf(m));
  });
  const mainRole = MAIN_ROLES.find(r => drawn.has(r)) ?? null, chosen = new Map([...drawn].map(r => [r, resolveFinish(r, finishes, sampled, mainRole)]));
  object.traverse(node => {
    if (!node.isMesh) return;
    const swap = m => (roleOf(m) ? finishMaterial(roleOf(m), chosen.get(roleOf(m))) : m);
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
  return {roles: [...drawn], mainRole, chosen};
}

// m2-key-m-socket 1.0.0: the m2 branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. The socket is 59 px long, registration.json's d for M2_1, M2_2 and M2_3.
// Shape tier T1. A module enters from -X, toward its standoff. The contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
// Mating frame: +Z along -X, where the module enters.
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const reinforcement = hexMaterial('Graphite reinforcement', '#55555b');
const D = 59;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: 'Key M', outlineMm: {min: [-9.5 * PX, 0, (-D / 2) * PX], max: [6.5 * PX, 9.5 * PX, (D / 2) * PX]}
  };
}

export function build() {
  const parts = [[block(0, 4, 0, 13, 8, D), graphite], [block(-5, 8, 0, 6, 3, D), reinforcement]];
  for (const z of [-1, 1]) parts.push([block(-6, 5, z * (D / 2 - 1), 7, 7, 2), graphite]);
  return {object3d: bakeScale(group('m2-key-m-socket', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

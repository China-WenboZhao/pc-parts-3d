// m2-standoff 1.0.0: the standoff branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. Shape tier T1. A contactless mount for an M.2 module's screw.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-6.5 * PX, 0, -6.5 * PX], max: [6.5 * PX, 4 * PX, 6.5 * PX]}
  };
}

export function build() {
  const post = bake([[extrude(circle(0, 0, 6.5), [circle(0, 0, 2.5)], 0, 4), nickel]]);
  return {object3d: bakeScale(group('m2-standoff', post), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

// coin-cell-holder 1.0.0: the battery branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX. Shape tier T1. Its contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-29 * PX, 0, -29 * PX], max: [29 * PX, 13 * PX, 29 * PX]}
  };
}

export function build() {
  const parts = [
    [extrude(circle(0, 0, 29), [circle(0, 0, 26)], 0, 10), graphite],
    [block(-25, 9, 0, 4, 8, 13), graphite],
    [block(26, 10, 0, 3.3, 6, 12), nickel]
  ];
  return {object3d: bakeScale(group('coin-cell-holder', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

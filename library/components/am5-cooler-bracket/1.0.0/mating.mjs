// am5-cooler-bracket 1.0.0: the e48523c model/build.js bracket() builder, ported line for line in registration
// pixels and scaled by PX. The bracket is 171 px long, registration.json's w for COOLER_BRACKET_1 and _2.
// Shape tier T1. A contactless mount: the two metal discs are the cooler screw points.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 171;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [(-W / 2) * PX, 1 * PX, -15 * PX], max: [(W / 2) * PX, 19 * PX, 15 * PX]}
  };
}

export function build() {
  const parts = [[extrude(roundedRect(0, 0, W, 29, 14), [], 1, 15), graphite], [extrude(roundedRect(0, 0, 19, 30, 3), [], 13, 6), graphite]];
  for (const x of [-71.5, 71.5]) parts.push([extrude(circle(x, 0, 7.5), [], 15, 2.2), nickel]);
  return {object3d: bakeScale(group('am5-cooler-bracket', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

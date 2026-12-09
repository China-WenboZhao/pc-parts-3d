// atx-mount-hole 1.0.0: the hole branch of the e48523c model/build.js misc() builder, ported line for line in
// registration pixels and scaled by PX: a plated ring around the 5.4 px drilled hole, which the board body cuts.
// Shape tier T1. A contactless mount.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [-10 * PX, -0.38 * PX, -10 * PX], max: [10 * PX, 0.22 * PX, 10 * PX]}
  };
}

export function build() {
  const ring = bake([[extrude(circle(0, 0, 10), [circle(0, 0, 5.4)], -0.38, 0.6), tin]]);
  return {object3d: bakeScale(group('atx-mount-hole', ring), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

// usb-type-e-receptacle 1.0.0: the default branch of the e48523c model/build.js misc() builder, which drew U5G_C7,
// ported line for line in registration pixels and scaled by PX. The 33 x 12 px face is U5G_C7's w and d in
// registration.json. Shape tier T1. Its contacts are not modelled.
import {group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, hexMaterial, roundedRing} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 33, D = 12;

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: [(-W / 2) * PX, 0, (-D / 2) * PX], max: [(W / 2) * PX, 15 * PX, (D / 2) * PX]}
  };
}

export function build() {
  const parts = [
    [roundedRing(0, 0, W, D, 2.2, 1.8, 0, 15), nickel],
    [block(0, 4, 0, W - 4, 8, D - 4), recess],
    [block(0, 9, 0, W - 7, 6, 2.2), graphite]
  ];
  return {object3d: bakeScale(group('usb-type-e-receptacle', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

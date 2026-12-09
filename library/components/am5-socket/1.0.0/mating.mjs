// am5-socket 1.0.0: the e48523c model/build.js socket() builder, ported line for line in registration pixels and
// scaled by PX. The 150 x 201 px base is AM5's w and d in registration.json. Shape tier T1. The 1718 LGA contacts
// are hidden under the load plate in every photo and are not modelled.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, extrude, hexMaterial, rod, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const W = 150, D = 201;
const LEVER = [[58, 14, 98], [72, 15, 98], [80, 15, 92], [80, 15, -42], [82, 16, -50], [95, 20, -60], [96, 22, -78]];
// Bounds of the geometry below in px, measured from it; the lever rod sets the +X and +Y limits.
const OUTLINE_PX = {min: [-75, 0, -100.5], max: [98.4092, 24.4809, 100.5]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: 'one CPU orientation only; the keys are not modelled', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const opening = roundedRect(0, 0, 104, 107, 10);
  const parts = [[extrude(roundedRect(0, 0, W, D, 5), [], 0, 6), graphite], [rod(LEVER, 2.5), nickel]];
  const features = [
    mesh('load-plate', extrude(roundedRect(0, 0, W - 5, D - 6, 7), [opening], 6, 10), nickel),
    mesh('seating-field', extrude(opening, [], 5.9, 1), recess)
  ];
  return {object3d: bakeScale(group('am5-socket', [...bake(parts), ...features]), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

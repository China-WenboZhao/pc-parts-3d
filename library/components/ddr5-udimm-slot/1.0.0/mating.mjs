// ddr5-udimm-slot 1.0.0: the e48523c model/build.js dimm() builder, ported line for line in registration pixels and
// scaled by PX. Shape tier T1. Each of the two contact rows has 67 contacts before the key notch and 77 after it,
// so the layout is four segments numbered 1-67, 68-144, 145-211 and 212-288 (build.js row * 144 + i + 1).
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const HOUSING = {graphite: hexMaterial('Graphite nylon', '#27282c'), gray: hexMaterial('Graphite reinforcement', '#55555b')};
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const L = 346;

// Contact i of a row (0..143) in px: 67 before the notch from z = -167, 77 after it from z = -9.
const contactZ = i => (i < 67 ? -167 + (i * 151) / 66 : -9 + ((i - 67) * 176) / 76);
const rowX = row => (row ? 1 : -1) * 3.7;

export function expected() {
  const positions = [], segments = [];
  for (let row = 0; row < 2; row++) {
    segments.push({firstPosition: row * 144 + 1, rows: 1, cols: 67, numbering: 'row_major', pin1Mm: [rowX(row) * PX, 13 * PX, -167 * PX], colStepMm: [0, 0, (151 / 66) * PX], rowStepMm: [0, 0, 0]});
    segments.push({firstPosition: row * 144 + 68, rows: 1, cols: 77, numbering: 'row_major', pin1Mm: [rowX(row) * PX, 13 * PX, -9 * PX], colStepMm: [0, 0, (176 / 76) * PX], rowStepMm: [0, 0, 0]});
    for (let i = 0; i < 144; i++) positions.push({position: row * 144 + i + 1, mm: [rowX(row) * PX, 13 * PX, contactZ(i) * PX]});
  }
  return {positions, populated: 288, missing: [], segments, outlineMm: {min: [-9 * PX, 0, -190 * PX], max: [9 * PX, 27 * PX, 190 * PX]}};
}

export function build({housing}) {
  const ma = HOUSING[housing], parts = [];
  for (const s of [-1, 1]) parts.push([block(s * 5.6, 11, 0, 4.6, 22, L), ma]);
  parts.push([block(0, 4, 0, 12, 8, L), recess], [block(0, 15, -13, 8.2, 16, 3.8), ma]);
  for (const s of [-1, 1]) {
    const z = s * (L / 2 + 7);
    parts.push([extrude([[-9, z - 10], [9, z - 10], [9, z + 5], [6, z + 10], [-6, z + 10], [-9, z + 5]], [], 1, 24), ma]);
    parts.push([block(0, 25, z + s * 3, 14, 4, 14), ma]);
  }
  const pins = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 144; i++) {
      const n = row * 144 + i + 1;
      pins.push(mesh('pin' + n, block(rowX(row), 13, contactZ(i), 1.05, 6.6, 0.72, [0, 0, (row ? 1 : -1) * 0.16]), gold, {featureType: 'contact', contactPosition: n}));
    }
  }
  const object3d = bakeScale(group('ddr5-udimm-slot', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

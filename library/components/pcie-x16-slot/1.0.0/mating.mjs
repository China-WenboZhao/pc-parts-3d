// pcie-x16-slot 1.0.0: the e48523c model/build.js pcie() builder, ported line for line in registration pixels and
// scaled by PX. Shape tier T1. armor 'metal' is the reinforced PCIEX16_G5 housing. population 'full' models its
// 2 x 82 contacts, 11 before the key gap and 71 after it, as four segments numbered 1-11, 12-82, 83-93 and 94-164
// (build.js r * 82 + j + 1). 'unknown' leaves the contacts unmodelled: e48523c did not resolve how the electrically
// short slots below the CPU slot are populated.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const reinforcement = hexMaterial('Graphite reinforcement', '#55555b');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const L = 230, CX = -20, END = CX - L / 2;
const OUTLINE = {min: [-138.5 * PX, 0, -18 * PX], max: [138 * PX, 24 * PX, 18 * PX]};

// Contact j of a row (0..81) in px: 11 before the key gap at 2.7 px pitch, 71 after it at 2.67 px.
const contactX = j => (j < 11 ? END + 3 + j * 2.7 : END + 39 + (j - 11) * 2.67);
const rowZ = r => (r ? 1 : -1) * 3.6;

export function expected({population}) {
  if (population === 'unknown') {
    return {positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: OUTLINE};
  }
  const positions = [], segments = [];
  for (let r = 0; r < 2; r++) {
    segments.push({firstPosition: r * 82 + 1, rows: 1, cols: 11, numbering: 'row_major', pin1Mm: [(END + 3) * PX, 11 * PX, rowZ(r) * PX], colStepMm: [2.7 * PX, 0, 0], rowStepMm: [0, 0, 0]});
    segments.push({firstPosition: r * 82 + 12, rows: 1, cols: 71, numbering: 'row_major', pin1Mm: [(END + 39) * PX, 11 * PX, rowZ(r) * PX], colStepMm: [2.67 * PX, 0, 0], rowStepMm: [0, 0, 0]});
    for (let j = 0; j < 82; j++) positions.push({position: r * 82 + j + 1, mm: [contactX(j) * PX, 11 * PX, rowZ(r) * PX]});
  }
  return {positions, populated: 164, missing: [], segments, outlineMm: OUTLINE};
}

export function build({armor, population}) {
  const metal = armor === 'metal', parts = [];
  parts.push([block(CX, 3, 0, L + 7, 6, 17), recess]);
  for (const s of [-1, 1]) parts.push([block(CX, 12, s * 6.2, L + 7, 21, 4), metal ? nickel : graphite]);
  for (const x of [END, CX + L / 2, END + 35]) parts.push([block(x, 13, 0, 2.9, 22, 13), metal ? ivory : graphite]);
  // The moulded insulating comb and the pivoting release lever are visible even on electrically short slots.
  for (let j = 0; j < 82; j++) {
    const x = END + 2 + (j * (L - 4)) / 81;
    for (const sign of [-1, 1]) parts.push([block(x, 20, sign * 4.75, 0.9, 4.4, 2.2), graphite]);
  }
  const x = 115;
  parts.push([extrude([[x - 17, -6], [x - 3, -18], [x + 23, -18], [x + 23, 18], [x - 3, 18], [x - 17, 7]], [], 1, 15), graphite]);
  parts.push([block(x + 8, 19, 0, 28, 7, 8), graphite]);
  for (const sign of [-1, 1]) parts.push([block(x + 9, 17, sign * 9, 23, 5, 5, [0, sign * 0.36, 0]), reinforcement]);
  const pins = [];
  if (population === 'full') {
    for (let r = 0; r < 2; r++) {
      for (let j = 0; j < 82; j++) {
        const n = r * 82 + j + 1;
        pins.push(mesh('pin' + n, block(contactX(j), 11, rowZ(r), 1.15, 7, 1.1), gold, {featureType: 'contact', contactPosition: n}));
      }
    }
  }
  const object3d = bakeScale(group('pcie-x16-slot', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

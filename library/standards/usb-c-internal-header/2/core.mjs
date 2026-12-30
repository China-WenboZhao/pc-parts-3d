// USB Type-C front panel internal connector (trade name USB 3.1/3.2 Type-E, Key-A), 20 positions at 0.80 mm, vertical,
// unshielded: the reference design of USB-IF's front panel internal cable and connector document Rev 1.1, Figure 2-2
// (p. 7), with Figure 2-7's footprint. Every number comes from standard.json dimensions.
// Frame: origin at the housing centre on the board's top surface, +y up out of the board (the insertion axis), +x along
// the housing length, +z across it. The cable plug's shell enters the opening (openingLength x openingWidth) down to
// its floor, and the plug's centre blade enters the central slot between two contact ridges. P1-P10 stand on the -z
// side of the slot and P11-P20 on the +z side, numbered as one zigzag: P1 at the -x end advancing along +x to P10,
// then P11 across from P10 back along -x to P20. Seen from the top with the P1 row at the bottom of the view, P1 is at
// the bottom right, as the Figure 2-2 top view draws it. The rows are staggered half a pitch (Figure 2-7: 0.40 between
// the P1 and P20 lines): P20 is endContactToCentre from the centre line at -x, P11 at +x, and the P1 row is the same
// turned a half turn, so each row is its own segment. The Key-A key is the opening's 0.50 x 45 degree chamfered
// corner beside P1, at -x, -z.
// Surface roles: housing (the body, the frame walls and the two contact ridges), contact (the 20 spring contacts).
// The shape, every number from standard.json:
// - the body: solid from the board to the bottom of the slot pocket (slotDepth below the mating face), then pierced
//   by the slot's pocket (slotWidth x ridgeLength) up to the opening floor, openingDepth below the mating face;
// - the frame walls from the floor up to the mating face, housingLength x housingDepth outside around the opening
//   with its Key-A chamfer: the node mating-face;
// - the two contact ridges either side of the slot, from slotWidth / 2 out to ridgeHalfWidth from the centre line,
//   ridgeLength long, rising contactAboveFloor above the floor;
// - each contact a thin blade contactWidth wide and contactThickness thick on its ridge's slot face, from
//   contactBelowFloor below the floor to contactAboveFloor above it, tagged as its contact.
// The metal hold-down tabs (14.00 over them, beyond the 12.85 body) and the contact cavities in the ridges' tops are
// not drawn.
import {box, role, mesh, group} from '#shapes/geometry.mjs';
import {extrude, rectangle} from '#shapes/profile.mjs';

const COUNT = 2 * (2 * 2 + 1);
const floorOf = d => d.housingHeight - d.openingDepth;
// The contacts' centre height and their z, on the slot faces inside the slot.
const contactY = d => floorOf(d) + (d.contactAboveFloor - d.contactBelowFloor) / 2;
const contactZ = d => d.slotWidth / 2 - d.contactThickness / 2;

// P1's x is -(contactSpan - endContactToCentre): the P1 row is the P11 row turned a half turn, so P1 lies across
// the centre line from P20.
export function contacts(d) {
  const y = contactY(d), z = contactZ(d), x1 = d.endContactToCentre - d.contactSpan;
  const segments = [
    {firstPosition: 1, rows: 1, cols: COUNT, numbering: 'row_major', pin1Mm: [x1, y, -z], colStepMm: [d.pitch, 0, 0], rowStepMm: [0, 0, 0]},
    {firstPosition: COUNT + 1, rows: 1, cols: COUNT, numbering: 'row_major', pin1Mm: [-x1, y, z], colStepMm: [-d.pitch, 0, 0], rowStepMm: [0, 0, 0]}
  ];
  const positions = segments.flatMap(s => Array.from({length: COUNT}, (_, i) => ({position: s.firstPosition + i, mm: [s.pin1Mm[0] + i * s.colStepMm[0], y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => ({min: [-d.housingLength / 2, 0, -d.housingDepth / 2], max: [d.housingLength / 2, d.housingHeight, d.housingDepth / 2]});

// The top of the frame walls, where the plug's shell enters the opening.
export const matingFace = d => ({min: [-d.housingLength / 2, d.housingHeight, -d.housingDepth / 2], max: [d.housingLength / 2, d.housingHeight, d.housingDepth / 2]});

// The opening's top-view outline, [x, z] points, its corner beside P1 (-x, -z) chamfered for Key-A.
function opening(d) {
  const x = d.openingLength / 2, z = d.openingWidth / 2, c = d.keyChamfer;
  return [[c - x, -z], [x, -z], [x, z], [-x, z], [-x, c - z]];
}

export function housing(d) {
  const floor = floorOf(d), pocket = d.housingHeight - d.slotDepth, outline = rectangle(0, 0, d.housingLength, d.housingDepth);
  const frame = mesh('mating-face', extrude(outline, [opening(d)], floor, d.openingDepth), role('housing'));
  const base = mesh('body', box([d.housingLength, pocket, d.housingDepth], [0, pocket / 2, 0]), role('housing'));
  const pierced = mesh('slot-pocket', extrude(outline, [rectangle(0, 0, d.ridgeLength, d.slotWidth)], pocket, floor - pocket), role('housing'));
  const width = d.ridgeHalfWidth - d.slotWidth / 2, middle = (d.ridgeHalfWidth + d.slotWidth / 2) / 2;
  const ridges = [-1, 1].map(s => mesh(s < 0 ? 'ridge-p1' : 'ridge-p11', box([d.ridgeLength, d.contactAboveFloor, width], [0, floor + d.contactAboveFloor / 2, s * middle]), role('housing')));
  return group('housing', [frame, base, pierced, ...ridges]);
}

// The spring contacts on the slot faces, each tagged with its contact position.
export function buildCore(d) {
  const height = d.contactAboveFloor + d.contactBelowFloor;
  return group('contacts', contacts(d).positions.map(p => mesh('contact' + p.position, box([d.contactWidth, height, d.contactThickness], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position})));
}

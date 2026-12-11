// Serial ATA 7-circuit signal plug, vertical (180 degree), through hole, with shroud (Foxconn 303-0000-2659, LE18
// series): seven blade contacts at 1.27 mm standing up along one face of an L-shaped tongue, the mating face parallel
// to the board. The tongue, its L leg, the pitch and the contacts' place on the tongue are the SATA mating interface
// of Molex SD-47080-001; the housing, the cavity, the blade heights and the tongue's place in the housing are
// Foxconn's. The long (first-mate) blades are circuits 1, 4 and 7. Every number comes from standard.json dimensions.
// Frame: inserted from the top, insertion axis +y, the origin at the housing centre on the board's top surface. +x
// along the row towards circuit 1, the L leg at -x (next to circuit 7, the LAST CIRCUIT); +z from the tongue's top
// face towards the foot of its L leg, the side its contacts face.
// Surface roles: housing (the body, its end standoffs and the tongue), cavity (the cavity floor, a skin one blade
// thickness deep), contact (the blades), pin (the solder tails between the standoffs).
// The detailed shape, after the earlier hand-built model's sata() (c1afc65 build.js), every number from standard.json:
// - the body, housingWidth x housingDepth, from standoffHeight above the board to the mating face, on two end
//   standoffs standoffHeight tall with standoffGap between them (the front view);
// - the cavity, cavityDepth deep from the mating face (the top view and SECTION A-A): cavityWidth across, from
//   plusZWall inside the +z face, and from cavityLeftToTongue beyond the tongue's L-leg end to cavityRightToTongue
//   beyond its other end; the side pocket beyond the right wall, to sidePocketToTongue beyond the tongue's end,
//   sidePocketWidth across and centred on the tongue; and the slot along the -z wall, slotLength long and centred on
//   the housing, reaching slotReach from the +z wall. All are drawn the cavity's full depth, without the C0.52
//   lead-in at the rim or the latch recesses under the -z lip;
// - the L-shaped tongue, the node mating-face, from the cavity floor to the mating face: the bar tongueWidth wide
//   from its top face to the blades' back, the leg legWidth wide to the foot of the L;
// - each blade bladeWidth wide and contactThickness thick, centred on the contact surface (contacts()), standing on
//   the cavity floor up to its tip (longContactHeight or shortContactHeight). Its last contactThickness, centred on
//   the tip, is the mesh tagged as the contact, so the tagged mesh's centre is the contact position;
// - each solder tail, tailWidth wide, where it crosses the gap between the body and the board: the long blades'
//   tails on the row groundRowFromEdge from the -z edge, the short ones signalRowOffset nearer that edge (the
//   recommended P.C.B. layout). The tails and pegs below the board are inside it and not drawn.
import {box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude, rectangle} from '#shapes/profile.mjs';

const frame = ({housingWidth, housingDepth, housingHeight, cavityDepth, contactSpan, circuit1ToPeg, pegToHousingEnd, groundRowFromEdge, contactThickness, contactToTongueCentre, tongueWidth, tongueTopToContact, tongueHeight}) => {
  const circuit1 = housingWidth / 2 - pegToHousingEnd - circuit1ToPeg, centre = circuit1 - contactSpan + contactToTongueCentre;
  // The long blades run straight into their tails (SECTION A-A), so the contact surface is half a blade thickness
  // from the row of the long blades' holes, on the side the contacts face.
  const contact = groundRowFromEdge - housingDepth / 2 + contactThickness / 2, top = contact - tongueTopToContact;
  return {circuit1, centre, left: centre - tongueWidth / 2, right: centre + tongueWidth / 2, contact, top, foot: top + tongueHeight, floor: housingHeight - cavityDepth, face: housingHeight};
};

export function contacts(dims) {
  const {pitch, contactSpan, longContactHeight, shortContactHeight} = dims, f = frame(dims);
  const count = Math.round(contactSpan / pitch) + 1;
  // Every third circuit from circuit 1 is a long blade; each contact sits at its blade tip, so each is its own segment.
  const tip = position => f.floor + ((position - 1) % (2 + 1) === 0 ? longContactHeight : shortContactHeight);
  const segments = Array.from({length: count}, (_, i) => ({firstPosition: i + 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm: [f.circuit1 - i * pitch, tip(i + 1), f.contact], colStepMm: [-pitch, 0, 0], rowStepMm: [0, 0, 0]}));
  const positions = segments.map(s => ({position: s.firstPosition, mm: [...s.pin1Mm]}));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope({housingWidth, housingDepth, housingHeight}) {
  return {min: [-housingWidth / 2, 0, -housingDepth / 2], max: [housingWidth / 2, housingHeight, housingDepth / 2]};
}

// The top end of the L-shaped tongue, flush with the shroud's mating face: the full tongue width, from its top face
// to the foot of its L leg.
export function matingFace(dims) {
  const f = frame(dims);
  return {min: [f.left, f.face, f.top], max: [f.right, f.face, f.foot]};
}

// An axis-aligned box from corner lo to corner hi.
const span = (lo, hi) => box([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]);
// One mesh of several pieces, each made non-indexed so that boxes and extrusions merge.
const solid = (name, pieces, surface) => mesh(name, merge(pieces.map(g => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.clearGroups();
  return flat;
})), role(surface));

// The cavity outline in the top view, [x, z]: the main cavity, the slot along the -z wall and the side pocket.
function cavityOutline(d, f) {
  const left = f.left - d.cavityLeftToTongue, right = f.right + d.cavityRightToTongue, pocket = f.right + d.sidePocketToTongue;
  const plus = d.housingDepth / 2 - d.plusZWall, minus = plus - d.cavityWidth, slot = plus - d.slotReach, half = d.slotLength / 2;
  const middle = (f.top + f.foot) / 2, low = middle - d.sidePocketWidth / 2, high = middle + d.sidePocketWidth / 2;
  return [[left, minus], [-half, minus], [-half, slot], [half, slot], [half, minus], [right, minus], [right, low], [pocket, low], [pocket, high], [right, high], [right, plus], [left, plus]];
}

// The body on its end standoffs, the cavity walls round the cavity, the cavity floor and the L-shaped tongue.
export function housing(d) {
  const f = frame(d), x = d.housingWidth / 2, z = d.housingDepth / 2, gap = d.standoffGap / 2, outline = cavityOutline(d, f);
  // The floor is a skin one blade thickness deep inside the cavity outline, the walls round it reach down as far,
  // and the body below stops there, so no two faces share a plane.
  const skin = f.floor - d.contactThickness;
  const body = solid('body', [
    span([-x, 0, -z], [-gap, d.standoffHeight, z]),
    span([gap, 0, -z], [x, d.standoffHeight, z]),
    span([-x, d.standoffHeight, -z], [x, skin, z]),
    extrude(rectangle(0, 0, d.housingWidth, d.housingDepth), [outline], skin, d.cavityDepth + d.contactThickness)
  ], 'housing');
  const floor = mesh('cavity-floor', extrude(outline, [], skin, d.contactThickness), role('cavity'));
  const back = f.contact - d.contactThickness / 2, leg = f.left + d.legWidth;
  const tongue = [[f.left, f.top], [f.right, f.top], [f.right, back], [leg, back], [leg, f.foot], [f.left, f.foot]];
  return group('housing', [body, floor, mesh('mating-face', extrude(tongue, [], f.floor, d.cavityDepth), role('housing'))]);
}

// Each blade on the tongue's contact side, its tip tagged as the contact, and its tail under the body.
export function buildCore(d) {
  const f = frame(d), t = d.contactThickness, w = d.bladeWidth / 2, tail = d.tailWidth / 2, longRow = d.groundRowFromEdge - d.housingDepth / 2;
  const parts = contacts(d).positions.flatMap(c => {
    const [x, tip, z] = c.mm, row = (c.position - 1) % (2 + 1) === 0 ? longRow : longRow - d.signalRowOffset;
    return [
      mesh('blade' + c.position, span([x - w, f.floor, z - t / 2], [x + w, tip - t / 2, z + t / 2]), role('contact')),
      mesh('contact' + c.position, box([d.bladeWidth, t, t], [x, tip, z]), role('contact'), {featureType: 'contact', contactPosition: c.position}),
      mesh('tail' + c.position, span([x - tail, 0, row - t / 2], [x + tail, d.standoffHeight, row + t / 2]), role('pin'))
    ];
  });
  return group('contacts', parts);
}

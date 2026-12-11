// Serial ATA 7-circuit signal plug, vertical (180 degree), through hole, with shroud (Foxconn 303-0000-2659, LE18
// series): seven blade contacts at 1.27 mm standing up along one face of an L-shaped tongue, the mating face parallel
// to the board. The tongue, its L leg, the pitch and the contacts' place on the tongue are the SATA mating interface
// of Molex SD-47080-001; the housing, the cavity, the blade heights and the tongue's place in the housing are
// Foxconn's. The long (first-mate) blades are circuits 1, 4 and 7. Every number comes from standard.json dimensions;
// see standard.md.
// Frame: inserted from the top, insertion axis +y, the origin at the housing centre on the board's top surface. +x
// along the row towards circuit 1, the L leg at -x (next to circuit 7, the LAST CIRCUIT); +z from the tongue's top
// face towards the foot of its L leg, the side its contacts face.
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

// The key: the tongue's L leg at the -x end, the full tongue height, halfway down the cavity. Seen from above, it
// turns 180 degrees with the plug.
export function landmarks(dims) {
  const {legWidth, cavityDepth} = dims, f = frame(dims);
  return [{id: 'key', kind: 'key', localMm: [f.left + legWidth / 2, f.face - cavityDepth / 2, (f.top + f.foot) / 2], view: 'top'}];
}

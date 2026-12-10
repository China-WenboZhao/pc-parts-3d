// Serial ATA 7-circuit signal plug, right angle, with shroud (Molex SD-47080-001): seven blade contacts at 1.27 mm
// under an L-shaped tongue, the mating face perpendicular to the board. The long (first-mate) blades are circuits
// 1, 4 and 7 (bottom view, SECTION B-B), the short ones 2, 3, 5 and 6 (SECTION C-C). Every number comes from
// standard.json dimensions; see standard.md.
// Frame: inserted from the side, insertion axis +z, the mating face facing +z. +y up, away from the board; +x to the
// right as seen looking into the mating face with the board below (the front view). The L leg of the tongue is at
// -x, and circuit 1 at the +x end (sheet 2). The envelope is centred on the origin in x, y and z, so the board's top
// surface is at y = -housingHeight / 2.
const frame = ({housingWidth, housingHeight, housingDepth, tongueWidth, tongueToRightFace, tongueTopHeight, tongueHeight}) => {
  const right = housingWidth / 2 - tongueToRightFace, top = tongueTopHeight - housingHeight / 2;
  return {right, left: right - tongueWidth, centre: right - tongueWidth / 2, top, bottom: top - tongueHeight, front: housingDepth / 2};
};

export function contacts(dims) {
  const {pitch, contactSpan, contactToTongueCentre, tongueTopToContact, cavityDepth, groundContactLength, signalContactLength} = dims, f = frame(dims);
  const count = Math.round(contactSpan / pitch) + 1, circuit1X = f.centre - contactToTongueCentre + contactSpan, y = f.top - tongueTopToContact;
  // Every third circuit from circuit 1 is a long blade; each contact sits at its blade tip, so each is its own segment.
  const tip = position => f.front - cavityDepth + ((position - 1) % (2 + 1) === 0 ? groundContactLength : signalContactLength);
  const segments = Array.from({length: count}, (_, i) => ({firstPosition: i + 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm: [circuit1X - i * pitch, y, tip(i + 1)], colStepMm: [-pitch, 0, 0], rowStepMm: [0, 0, 0]}));
  const positions = segments.map(s => ({position: s.firstPosition, mm: [...s.pin1Mm]}));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope({housingWidth, housingHeight, housingDepth}) {
  return {min: [-housingWidth / 2, -housingHeight / 2, -housingDepth / 2], max: [housingWidth / 2, housingHeight / 2, housingDepth / 2]};
}

// The front face of the L-shaped tongue: the full tongue width, from its top to the foot of the L leg.
export function matingFace(dims) {
  const f = frame(dims);
  return {min: [f.left, f.bottom, f.front], max: [f.right, f.top, f.front]};
}

// The key: the tongue's L leg at the -x end, the full tongue height, from the rear of the cavity to the mating face.
export function landmarks(dims) {
  const {legWidth, tongueHeight, cavityDepth} = dims, f = frame(dims);
  return [{id: 'key', kind: 'key', localMm: [f.left + legWidth / 2, f.top - tongueHeight / 2, f.front - cavityDepth / 2], view: 'top'}];
}

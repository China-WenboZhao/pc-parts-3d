// USB Standard-A receptacle interface, one port (USB 2.0 Figure 6-7, PDF p. 123; Molex SD-48406-001 front view):
// the shell opening, the contact tongue and the contacts, for 4 contacts (USB 2.0) or 9 (USB 3.x SuperSpeed).
// Frame: origin at the centre of the opening, +y away from the board (the tongue side), +z out of the receptacle
// face along the insertion axis, +x to the right looking into the opening. The envelope is the opening cavity, from
// its back (z = -cavityDepth / 2) to the receptacle face (z = +cavityDepth / 2), the mating face. The tongue fills
// y = 0 .. tongueThickness: its contact face lies on the opening's centre line (Figure 6-7 side view, Center Line of
// 5.12), so the tongue sits in the half away from the board, the interface's only asymmetry.
// Contacts: on the tongue's contact face (y = 0), at the contact point, contactDepth from the back of the cavity.
// 1-4 left to right at -outer, -inner, +inner, +outer offsets; 5-9 (9 contacts only) right to left, 5 at
// +superSpeedOuterSpan / 2 and a step of superSpeedInnerSpan / 2, so 7 sits on the centre line. SD-48406-001 does not
// dimension the depth of contacts 5-9, so they take the same z as the USB 2.0 contact point, a convention.
const USB2 = 2 * 2;

export function contacts(dims, params) {
  const {outerContactOffset, innerContactOffset, superSpeedOuterSpan, superSpeedInnerSpan, cavityDepth, contactDepth} = dims;
  const z = contactDepth - cavityDepth / 2, superSpeed = params.contacts - USB2;
  const segment = (firstPosition, cols, x, stepX) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, 0, z], colStepMm: [stepX, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, 1, -outerContactOffset, 0), segment(2, 2, -innerContactOffset, 2 * innerContactOffset), segment(USB2, 1, outerContactOffset, 0)];
  if (superSpeed > 0) segments.push(segment(USB2 + 1, superSpeed, superSpeedOuterSpan / 2, -superSpeedInnerSpan / 2));
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * s.colStepMm[0], s.pin1Mm[1], s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = ({openingWidth, openingHeight, cavityDepth}) => ({min: [-openingWidth / 2, -openingHeight / 2, -cavityDepth / 2], max: [openingWidth / 2, openingHeight / 2, cavityDepth / 2]});

// The mating face: the opening in the receptacle face, datum A of Figure 6-7.
export const matingFace = ({openingWidth, openingHeight, cavityDepth}) => ({min: [-openingWidth / 2, -openingHeight / 2, cavityDepth / 2], max: [openingWidth / 2, openingHeight / 2, cavityDepth / 2]});

// The key: the tongue's centre, tongueThickness / 2 off the opening's centre line, seen from the rear through the
// opening. Its tolerance is half that offset, so a tongue drawn on the centre line, or turned to the board side, fails.
export const landmarks = ({tongueThickness, tongueLength, cavityDepth}) => [{id: 'key', kind: 'key', localMm: [0, tongueThickness / 2, (tongueLength - cavityDepth) / 2], view: 'rear', toleranceMm: tongueThickness / (2 * 2)}];

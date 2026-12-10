// DisplayPort receptacle, right angle (Molex SD-47272-001). Frame: origin at the envelope centre; +z out of the
// opening (the mating face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a viewer facing the
// opening. The seating plane is y = -envelopeHeight / 2. The front view gives each contact's x and the height of the
// tongue centreline but not how deep in the opening the contacts sit, so the contacts are placed in the plane of the
// opening, where the rear view sees them. Pin 1 is on the right as seen from the front; the pins run leftward at
// contactPitch, odd and even alternating.
const centre = d => d.contactHeight - d.envelopeHeight / 2;

export function contacts(d, {contacts: count}) {
  const pin1Mm = [d.contactOffset + (count / 2) * d.contactPitch, centre(d), d.envelopeDepth / 2];
  const segment = {firstPosition: 1, rows: 1, cols: count, numbering: 'row_major', pin1Mm, colStepMm: [-d.contactPitch, 0, 0], rowStepMm: [0, 0, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] - i * d.contactPitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, missing: [], segments: [segment]};
}

export const envelope = d => ({min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, -d.envelopeDepth / 2], max: [d.envelopeWidth / 2, d.envelopeHeight / 2, d.envelopeDepth / 2]});

export const matingFace = d => ({
  min: [-d.openingWidth / 2, centre(d) - d.openingHeight / 2, d.envelopeDepth / 2],
  max: [d.openingWidth / 2, centre(d) + d.openingHeight / 2, d.envelopeDepth / 2]
});

// The chamfered lower left corner of the opening, as seen from the front: the midpoint of the chamfer.
export const landmarks = d => [{
  id: 'key', kind: 'key', view: 'rear', toleranceMm: 1,
  localMm: [-d.openingWidth / 2 + d.chamferLeg / 2, centre(d) - d.openingHeight / 2 + d.chamferLeg / 2, d.envelopeDepth / 2]
}];

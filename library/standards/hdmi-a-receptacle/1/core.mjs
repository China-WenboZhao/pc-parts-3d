// HDMI type A receptacle, right angle SMT (TE C-1747981, sheet 6, without flange). Frame: origin at the envelope
// centre; +z out of the opening (the mating face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a
// viewer facing the opening. The seating plane is y = -envelopeHeight / 2. The front view gives each contact's x
// (odd #1-#19 on the upper side of the tongue, even #2-#18 on the lower side, centred on the connector centreline,
// #1 on the right) and the height of the tongue centreline, but neither the height of each side nor how deep in the
// opening the contacts sit; the contacts are placed on the tongue centreline in the plane of the opening.
const centre = d => d.contactHeight - d.envelopeHeight / 2;

export function contacts(d, {contacts: count}) {
  const pin1Mm = [((count - 1) / 2) * d.contactPitch, centre(d), d.envelopeDepth / 2];
  const segment = {firstPosition: 1, rows: 1, cols: count, numbering: 'row_major', pin1Mm, colStepMm: [-d.contactPitch, 0, 0], rowStepMm: [0, 0, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] - i * d.contactPitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, missing: [], segments: [segment]};
}

export const envelope = d => ({min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, -d.envelopeDepth / 2], max: [d.envelopeWidth / 2, d.envelopeHeight / 2, d.envelopeDepth / 2]});

export const matingFace = d => ({
  min: [-d.openingWidth / 2, centre(d) - d.openingHeight / 2, d.envelopeDepth / 2],
  max: [d.openingWidth / 2, centre(d) + d.openingHeight / 2, d.envelopeDepth / 2]
});

// The narrow (lower) edge of the trapezoid opening, between its two bevelled corners: the middle of that edge.
export const landmarks = d => [{
  id: 'key', kind: 'key', view: 'rear', toleranceMm: 1,
  localMm: [0, centre(d) - d.openingHeight / 2, d.envelopeDepth / 2]
}];

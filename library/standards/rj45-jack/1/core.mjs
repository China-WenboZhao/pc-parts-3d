// RJ45 modular jack, single port, shielded, right angle (TE C-5406298). Frame: origin at the envelope centre; +z out
// of the jack cavity (the front face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a viewer
// facing the cavity. The seating plane is y = -envelopeHeight / 2. The drawing dimensions the board terminals, not
// the mating contacts in the cavity (note 2: the cavity conforms to FCC Part 68 Subpart F), so the 8 contacts here
// are the terminals where they meet the seating plane: two rows, odd positions in the row nearer the pegs, even
// positions terminalStagger to the right and rowSpacing further back, centred between the two pegs.
export function contacts(d, {contacts: count}) {
  const cols = count / 2;
  const pin1Mm = [d.lastTerminalFromPeg - d.pegSpacing / 2 - (count - 1) * d.terminalStagger, -d.envelopeHeight / 2, d.envelopeDepth / 2 - d.pegFromFront - d.pegToFrontRow];
  const segment = {firstPosition: 1, rows: 2, cols, numbering: 'column_major', pin1Mm, colStepMm: [d.terminalPitch, 0, 0], rowStepMm: [d.terminalStagger, 0, -d.rowSpacing]};
  const positions = Array.from({length: count}, (_, i) => {
    const row = i % 2, col = (i - row) / 2;
    return {position: i + 1, mm: [pin1Mm[0] + col * d.terminalPitch + row * d.terminalStagger, pin1Mm[1], pin1Mm[2] - row * d.rowSpacing]};
  });
  return {positions, populated: count, missing: [], segments: [segment]};
}

export const envelope = d => ({min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, -d.envelopeDepth / 2], max: [d.envelopeWidth / 2, d.envelopeHeight / 2, d.envelopeDepth / 2]});

// The housing front, the full width of the front shield, from the seating plane to the top of the housing front.
export const matingFace = d => ({
  min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, d.envelopeDepth / 2],
  max: [d.envelopeWidth / 2, d.faceHeight - d.envelopeHeight / 2, d.envelopeDepth / 2]
});

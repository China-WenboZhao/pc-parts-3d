// 3.5 mm audio jack, right angle SMT (Same Sky SJ-3523-SMT, the three-terminal model of SJ-352X-SMT). Frame: origin
// at the envelope centre; +z out of the bore (the front of the collar, at z = (bodyDepth + collarLength) / 2), +y up
// from the board, +x to the right of a viewer facing the bore. The seating plane is y = -bodyHeight / 2. The datasheet
// places the terminals on the board but not the spring contacts inside the bore, so the three contacts here are the
// terminals at the seating plane, each at the centre of its recommended pad: 1 sleeve and 2 tip on the right, 3 ring on
// the left. They follow no grid, so each is its own one-cell segment.
const front = d => (d.bodyDepth - d.collarLength) / 2;

export function contacts(d, {contacts: count}) {
  const x = (d.padInner + d.padOuter) / 2, y = -d.bodyHeight / 2;
  const cells = [[x, y, front(d) - d.sleeveFromFront], [x, y, front(d) - d.tipFromFront], [-x, y, front(d) - d.ringFromFront]].slice(0, count);
  const positions = cells.map((mm, i) => ({position: i + 1, mm}));
  const segments = cells.map((pin1Mm, i) => ({firstPosition: i + 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm, colStepMm: [0, 0, 0], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => {
  const depth = d.bodyDepth + d.collarLength;
  return {min: [-d.terminalSpan / 2, -d.bodyHeight / 2, -depth / 2], max: [d.terminalSpan / 2, d.bodyHeight / 2, depth / 2]};
};

// The bore at the front of the collar.
export const matingFace = d => {
  const z = (d.bodyDepth + d.collarLength) / 2, y = d.bodyHeight / 2 - d.boreFromTop, r = d.boreDiameter / 2;
  return {min: [-r, y - r, z], max: [r, y + r, z]};
};

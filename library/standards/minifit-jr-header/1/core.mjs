// Mini-Fit Jr. vertical header (Molex SDA-44206-001): two rows at 4.20 mm, 8 or 24 circuits. Frame: origin at the
// housing centre on the board's top surface, +y up out of the board (the insertion axis), +x along the housing
// length, +z across it towards the latch. Positions 1..cols are the row away from the latch (the drawing's rib marks
// circuit 1 at the corner of that row), along +x from pin 1 at -x; positions cols+1..2*cols are the latch-side row
// in the same direction, so cols+1 is beside 1 (row_major). Seen from the top with the latch at the top of the view,
// circuit 1 is at the bottom right, as the drawing's top view shows it; the ASUS manual draws ATX_PWR and CPU_12V_1
// the same way turned a quarter turn (latch on the right, pin 1 bottom left). The latch-side row is latchFaceToRow
// in from the latch-side face. The drawing gives no height for the contacts inside the cavities, so they are put
// at half the housing height, a stated convention.

// The cavity polarization the top view draws, by circuit count: the drawing shows the 24-circuit header only, so
// the 8-circuit pattern is unknown.
const CAVITIES = {
  '24': 'cavity shapes by position, 1-12: S C C S S C C S S C C S; 13-24: C S S C C S S C C S S C (S square, C with its two corners on the side away from the latch chamfered)'
};
const span = (count, pitch) => (count - 1) * pitch;
const latchRowZ = d => d.housingDepth / 2 - d.latchFaceToRow;

export function contacts(d, {rows, cols}) {
  const pin1Mm = [-span(cols, d.pitch) / 2, d.housingHeight / 2, latchRowZ(d) - span(rows, d.pitch)];
  const positions = Array.from({length: rows * cols}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + (i % cols) * d.pitch, pin1Mm[1], pin1Mm[2] + Math.floor(i / cols) * d.pitch]}));
  return {positions, populated: positions.length, rows, cols, missing: [], numbering: 'row_major', pitchMm: {row: d.pitch, col: d.pitch}, pin1Mm, keying: CAVITIES[String(rows * cols)] ?? 'unknown'};
}

// The housing body: the latch's protrusion beyond the latch-side face and the end lugs of the mounting pegs are not
// dimensioned, so the envelope ends at the body.
export const envelope = (d, {cols}) => {
  const x = (span(cols, d.pitch) + d.housingLengthOverSpan) / 2;
  return {min: [-x, 0, -d.housingDepth / 2], max: [x, d.housingHeight, d.housingDepth / 2]};
};

// The mating face: the top of the housing, where the plug enters the cavities.
export const matingFace = (d, {cols}) => {
  const x = (span(cols, d.pitch) + d.housingLengthOverSpan) / 2;
  return {min: [-x, d.housingHeight, -d.housingDepth / 2], max: [x, d.housingHeight, d.housingDepth / 2]};
};

// The latch, seen from the top: centred on the length, on the latch-side face, at the mating end where the end view
// draws its ramp.
export const landmarks = d => [{id: 'latch', kind: 'latch', view: 'top', localMm: [0, d.housingHeight, d.housingDepth / 2]}];

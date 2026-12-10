// PCI Express x16 edge-card connector (Molex SD-87715-901, link width X16): two rows of 82 spring contacts at
// 1.00 mm either side of a 1.80 mm slot, a key after the 11th contact of each row. Every number comes from
// standard.json dimensions; see standard.md.
// Frame: +y up out of the board, y = 0 at the board's top surface (the seating plane); +x along the slot from the
// PIN #A1 IDENTIFIER end (-x) to the far end (+x); the A row (the identifier side) at -z, the side with the stepped
// tabs at +z. The envelope is centred on the origin in x and z, so the slot centreline sits off z = 0 by half the
// difference between the tab face offset and the plain face offset.
// Positions: 1-82 are A1-A82 (-z row), 83-164 are B1-B82 (+z row), each row from the identifier end; four segments.
const slotZ = ({upperFaceOffset, tabFaceOffset}) => (upperFaceOffset - tabFaceOffset) / 2;
const keyX = ({keyCentreFromEnd, housingLength}) => keyCentreFromEnd - housingLength / 2;

export function contacts(dims) {
  const {contactPitch: pitch, preKeySpan, postKeySpan, keyToNextContact, pegToTailShort, pegToTailLong, slotBottomHeight, contactHeight, contactGap} = dims;
  const before = Math.round(preKeySpan / pitch) + 1, after = Math.round(postKeySpan / pitch) + 1;
  // The first contact after the key is keyToNextContact past the key centreline; the last contact before it is the
  // tail spacing either side of PEG 1 (the tails drop straight below their contacts) back from that.
  const afterX = keyX(dims) + keyToNextContact, firstX = afterX - (pegToTailShort + pegToTailLong) - preKeySpan;
  const y = slotBottomHeight + contactHeight, zA = slotZ(dims) - contactGap / 2, zB = slotZ(dims) + contactGap / 2;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, before, firstX, zA), segment(1 + before, after, afterX, zA), segment(1 + before + after, before, firstX, zB), segment(1 + 2 * before + after, after, afterX, zB)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope({housingLength, housingHeight, upperFaceOffset, tabFaceOffset}) {
  const halfDepth = (upperFaceOffset + tabFaceOffset) / 2;
  return {min: [-housingLength / 2, 0, -halfDepth], max: [housingLength / 2, housingHeight, halfDepth]};
}

// The slot opening in the housing top: from the slot end on the identifier side, past the key, to the far end.
export function matingFace(dims) {
  const {slotBottomHeight, slotDepth, slotWidth, keyWidth, shortSlotLength, longSlotLength} = dims;
  const top = slotBottomHeight + slotDepth, x = keyX(dims), z = slotZ(dims);
  return {min: [x - keyWidth / 2 - shortSlotLength, top, z - slotWidth / 2], max: [x + keyWidth / 2 + longSlotLength, top, z + slotWidth / 2]};
}

// The key: the bridge across the slot between the short and the long section, from the slot bottom to the top.
export function landmarks(dims) {
  const {slotBottomHeight, slotDepth} = dims;
  return [{id: 'key', kind: 'key', localMm: [keyX(dims), slotBottomHeight + slotDepth / 2, slotZ(dims)], view: 'top'}];
}

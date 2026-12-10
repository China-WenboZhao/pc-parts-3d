// M.2 card socket (TE C-2199230): 75 positions at 0.50 mm in two staggered rows, the odd positions in the upper row
// and the even ones in the lower row, 8 positions left out at the key. The card enters the slot at an angle and is
// pressed flat, so the mating direction is along the slot: insertion axis +z, the slot opening facing +z. Every
// number comes from standard.json dimensions; see standard.md.
// Frame: +x along the socket from PIN 1 (-x) to PIN 75 (+x); +y up, away from the board; +z out of the slot opening.
// The envelope is centred on the origin in x, y and z, so the board's top surface (the seating plane) is at
// y = -housingHeight / 2 and the front of the lower lip at z = +housingDepth / 2.
const keyDims = (dims, key) => ({a: dims['key' + key + 'DimA'], b: dims['key' + key + 'DimB'], c: dims['key' + key + 'DimC'], d: dims['key' + key + 'DimD'], f: dims['key' + key + 'DimF'], g: dims['key' + key + 'DimG']});

function layout(dims, key) {
  const {pitch, keyGap, housingHeight, housingDepth, frontToPeg, pegToSlotBack, slotBottomHeight, slotOpening} = dims, k = keyDims(dims, key);
  // The odd row runs from PIN 1 through the key to PIN 75, centred on the connector centreline.
  const firstOdd = -(k.a + keyGap + k.b) / 2, keyX = firstOdd + k.a + k.f, firstEven = keyX - k.g - k.c;
  const odd = Math.round((k.a + keyGap + k.b) / pitch) + 1, even = Math.round((k.c + keyGap + k.d) / pitch) + 1;
  const board = -housingHeight / 2, peg = housingDepth / 2 - frontToPeg;
  return {k, keyX, firstOdd, firstEven, odd, even, lower: board + slotBottomHeight, upper: board + slotBottomHeight + slotOpening, slotBack: peg - pegToSlotBack, peg};
}

export function contacts(dims, {key}) {
  const {pitch, keyGap} = dims, l = layout(dims, key);
  // The contact points lie between the slot back wall and the solder peg line (section view); their depth is not
  // dimensioned, so both rows sit midway between the two.
  const z = l.slotBack + (l.peg - l.slotBack) / 2;
  const pin1Mm = [l.firstOdd, l.upper, z], rowStepMm = [l.firstEven - l.firstOdd, l.lower - l.upper, 0];
  // Positions 1 to 2 x even alternate odd (upper) and even (lower); the last odd position closes the upper row.
  const segments = [
    {firstPosition: 1, rows: 2, cols: l.even, numbering: 'column_major', pin1Mm, colStepMm: [pitch, 0, 0], rowStepMm},
    {firstPosition: 2 * l.even + 1, rows: 1, cols: l.odd - l.even, numbering: 'row_major', pin1Mm: [l.firstOdd + l.even * pitch, l.upper, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]}
  ];
  // The key takes the positions after the last contact of either row before it: keyGap / pitch - 1 per row.
  const lastOdd = 1 + 2 * Math.round(l.k.a / pitch), lastEven = 2 + 2 * Math.round(l.k.c / pitch);
  const firstMissing = Math.max(lastOdd, lastEven) + 1, missingCount = 2 * (Math.round(keyGap / pitch) - 1);
  const missing = Array.from({length: missingCount}, (_, i) => firstMissing + i);
  const positions = [];
  for (const s of segments) for (let i = 0; i < s.rows * s.cols; i++) {
    const position = s.firstPosition + i, row = s.numbering === 'column_major' ? i % s.rows : 0, col = s.numbering === 'column_major' ? Math.floor(i / s.rows) : i;
    if (!missing.includes(position)) positions.push({position, mm: [0, 1, 2].map(axis => s.pin1Mm[axis] + col * s.colStepMm[axis] + row * s.rowStepMm[axis])});
  }
  return {positions, populated: positions.length, missing, segments, keying: 'm2-key-' + key.toLowerCase()};
}

export function envelope({overallLength, housingHeight, housingDepth}) {
  return {min: [-overallLength / 2, -housingHeight / 2, -housingDepth / 2], max: [overallLength / 2, housingHeight / 2, housingDepth / 2]};
}

// The slot mouth: the slot width between the slot bottom and the upper lip, in the plane of the front of the lower lip.
export function matingFace(dims, {key}) {
  const {slotWidth, housingDepth} = dims, l = layout(dims, key);
  return {min: [-slotWidth / 2, l.lower, housingDepth / 2], max: [slotWidth / 2, l.upper, housingDepth / 2]};
}

// The key: the rib across the slot at the key centreline, at the card plane, midway between the slot back wall and
// the front of the lower lip.
export function landmarks(dims, {key}) {
  const {housingHeight, housingDepth, cardCentreHeight, keyWidth} = dims, l = layout(dims, key);
  return [{id: 'key', kind: 'key', localMm: [l.keyX, cardCentreHeight - housingHeight / 2, l.slotBack + (housingDepth / 2 - l.slotBack) / 2], view: 'top', toleranceMm: keyWidth / 2}];
}

// M.2 card socket (TE C-2199230): 75 positions at 0.50 mm in two staggered rows, the odd positions in the upper row
// and the even ones in the lower row, 8 positions left out at the key. The card enters the slot at an angle and is
// pressed flat, so the mating direction is along the slot: insertion axis +z, the slot opening facing +z. Every
// number comes from standard.json dimensions; see standard.md.
// Frame: +x along the socket from PIN 1 (-x) to PIN 75 (+x); +y up, away from the board; +z out of the slot opening.
// The envelope is centred on the origin in x, y and z, so the board's top surface (the seating plane) is at
// y = -housingHeight / 2 and the front of the lower lip at z = +housingDepth / 2.
// Surface roles: housing (the moulded body: the lower lip, the upper lip, the end walls, the rear body and the key),
// contact (the contacts: the tagged contact points and their springs).
// The detailed shape, after the earlier hand-built model's misc() m2 (c1afc65 build.js), every number from
// standard.json, after the drawing's section, front and top views:
// - the rear body, the whole overallLength, from the rear face to the slot back wall (pegToSlotBack behind the peg
//   line), from the board to the top; the end walls beside the slot (the slot is slotWidth wide) from the slot back
//   to the front of the lower lip;
// - the lower lip, from the board to the slot bottom (slotBottomHeight), from the slot back to the front, with a
//   groove (grooveWidth, grooveDepth) under each lower-row contact; its front frontCombDepth a comb whose slots run
//   down the front face, where the lower-row contacts go down to their tails;
// - the upper lip, from slotOpening above the slot bottom to the top, from the slot back to its nose upperLipSetback
//   behind the front of the lower lip, with a slot up to topSkin below the top over each upper-row contact;
// - the key post across the slot opening at the key, keyWidth wide, from the slot back to the nose;
// - the node mating-face: the key post and the two slot-end faces (the end walls' inner faces from the slot bottom to
//   the upper lip, out to the front), so it spans the slot mouth;
// - each contact point a contactWidth x 2 contactThickness x contactLength block centred on its contact, tagged: the
//   upper row's hangs from its slot in the upper lip, the lower row's rises from its groove, and each shows along the
//   slot from the mouth. Behind each, untagged, its spring: the upper one a cantilever from the slot back wall with
//   its tip rising towards the nose, the lower one lying in its groove from the slot back and running down the front
//   slot to the board. The tails beyond the housing and the solder pegs are outside the envelope and not drawn.
import {THREE, box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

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

// ---- The detailed shape ----

// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));
// A front-view outline [[x, y], ...] extruded along +z from z0, length long. extrude() rises along +y, so the outline
// is laid out as [x, -y] and turned a quarter about x, which takes the extrusion onto +z and -z onto +y.
function frontPrism(outline, z0, length) {
  const geometry = extrude(outline.map(([x, y]) => [x, -y]), [], z0, length);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
// A side-view profile [[z, y], ...] extruded along +x from x0, width wide: laid out as [-y, z] and turned a quarter
// about z, which takes the extrusion onto +x and -x onto +y.
function sidePrism(profile, x0, width) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, width);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}
// The x of every contact of the upper (odd) or lower (even) row.
const rowXs = (dims, key, odd) => contacts(dims, {key}).positions.filter(p => p.position % 2 === (odd ? 1 : 0)).map(p => p.mm[0]);
// One slot-end face of the mouth, an end wall's inner face from the slot bottom to the upper lip, facing into the slot.
function endFace(dims, l, sign) {
  const front = dims.housingDepth / 2, face = new THREE.PlaneGeometry(front - l.slotBack, l.upper - l.lower);
  face.rotateY(sign * Math.PI / 2);
  face.translate(-sign * dims.slotWidth / 2, (l.lower + l.upper) / 2, (front + l.slotBack) / 2);
  return mesh('slot-end' + (sign > 0 ? 1 : 2), face, role('housing'));
}

// The rear body, the end walls, the lower lip with its grooves and front comb, the upper lip with its contact slots,
// and the key post with the slot-end faces as the node mating-face.
export function housing(dims, {key}) {
  const d = dims, l = layout(d, key), half = d.overallLength / 2, slot = d.slotWidth / 2, g = d.grooveWidth / 2;
  const board = -d.housingHeight / 2, top = d.housingHeight / 2, front = d.housingDepth / 2, nose = front - d.upperLipSetback, comb = front - d.frontCombDepth;
  const lowerTop = [...rowXs(d, key, false)].reverse().flatMap(x => [[x + g, l.lower], [x + g, l.lower - d.grooveDepth], [x - g, l.lower - d.grooveDepth], [x - g, l.lower]]);
  const lowerLip = frontPrism([[-slot, board], [slot, board], [slot, l.lower], ...lowerTop, [-slot, l.lower]], l.slotBack, comb - l.slotBack);
  const edges = [-slot, ...rowXs(d, key, false).flatMap(x => [x - g, x + g]), slot], fingers = [];
  for (let i = 0; i < edges.length; i += 2) fingers.push(span([edges[i], board, comb], [edges[i + 1], l.lower, front]).toNonIndexed());
  const upperBottom = rowXs(d, key, true).flatMap(x => [[x - g, l.upper], [x - g, top - d.topSkin], [x + g, top - d.topSkin], [x + g, l.upper]]);
  const upperLip = frontPrism([[-slot, l.upper], ...upperBottom, [slot, l.upper], [slot, top], [-slot, top]], l.slotBack, nose - l.slotBack);
  const rear = mesh('rear-body', span([-half, board, -front], [half, top, l.slotBack]), role('housing'));
  const ends = [[-half, -slot], [slot, half]].map(([a, b], i) => mesh('end-wall' + (i + 1), span([a, board, l.slotBack], [b, top, front]), role('housing')));
  const keyPost = mesh('key', span([l.keyX - d.keyWidth / 2, l.lower, l.slotBack], [l.keyX + d.keyWidth / 2, l.upper, nose]), role('housing'));
  return group('housing', [rear, ...ends, mesh('lower-lip', merge([lowerLip, ...fingers]), role('housing')), mesh('upper-lip', upperLip, role('housing')), group('mating-face', [endFace(d, l, 1), keyPost, endFace(d, l, -1)])]);
}

// Each contact point a tagged block centred on its contact; behind it, untagged, its spring.
export function buildCore(dims, {key}) {
  const d = dims, l = layout(d, key), t = d.contactThickness, w = d.contactWidth, half = d.contactLength / 2;
  const board = -d.housingHeight / 2, front = d.housingDepth / 2, nose = front - d.upperLipSetback, comb = front - d.frontCombDepth;
  const ceiling = d.housingHeight / 2 - d.topSkin, floor = l.lower - d.grooveDepth, points = [], springs = [];
  for (const p of contacts(d, {key}).positions) {
    const [x, y, z] = p.mm;
    points.push(mesh('contact' + p.position, box([w, 2 * t, d.contactLength], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}));
    if (p.position % 2) {
      // The upper row: a cantilever from the slot back wall under its slot's ceiling down onto the contact point, its
      // tip rising again half-way to the nose.
      const under = [[l.slotBack, ceiling - t], [z - half, y + t], [z + half, y + t], [(z + half + nose) / 2, ceiling - t]];
      springs.push(sidePrism([...under, ...[...under].reverse().map(([a, b]) => [a, b + t])], x - w / 2, w));
    } else {
      // The lower row: lying in its groove from the slot back, rising under the contact point, back to the groove
      // floor at the front comb and down its slot to the board.
      const over = [[l.slotBack, floor + t], [z - half, y - t], [z + half, y - t], [comb, floor + t]];
      springs.push(sidePrism([...over, ...[...over].reverse().map(([a, b]) => [a, b - t])], x - w / 2, w));
      springs.push(span([x - w / 2, board, comb], [x + w / 2, floor + t, comb + t]).toNonIndexed());
    }
  }
  return group('contacts', [...points, mesh('springs', merge(springs), role('contact'))]);
}

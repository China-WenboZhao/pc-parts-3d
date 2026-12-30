// PCI Express x16 edge-card connector (Molex SD-87715-901, link width X16): two rows of 82 spring contacts at
// 1.00 mm either side of a 1.80 mm slot, a key after the 11th contact of each row. Every number comes from
// standard.json dimensions; see standard.md.
// Frame: +y up out of the board, y = 0 at the board's top surface (the seating plane); +x along the slot from the
// PIN #A1 IDENTIFIER end (-x) to the far end (+x); the A row (the identifier side) at -z, the side with the stepped
// tabs at +z. The envelope is centred on the origin in x and z, so the slot centreline sits off z = 0 by half the
// difference between the tab face offset and the plain face offset. With latch "lever" the card retention latch
// stands past the far (+x) end, the end of the long section away from the key and A1, and the origin is the centre of
// the housing and the latch together (a job's `at` is that centre, as the photo shows it, the latch included): the
// housing, the slot and every contact shift (latchArmLength + latchHeadLength) / 2 towards -x.
// Positions: 1-82 are A1-A82 (-z row), 83-164 are B1-B82 (+z row), each row from the identifier end; four segments.
// Surface roles: housing (the moulded body, its walls, combs, end walls, tabs, standoff feet and the key), cavity (the
// slot floor, and the latch's channel floor), contact (the spring contacts: the tagged contact point and its spring
// arms), pin (the solder tails between the housing bottom and the board), latch (the retention latch's arm and head).
// The detailed shape, after the earlier hand-built model's pcie() (c1afc65 build.js), every number from standard.json:
// - the base, from housingBottomHeight (the housing stands on a standoff foot at each end, footLength long) to the
//   slot bottom, round the slot; the slot floor below the card stop is a cavity;
// - each side wall from the slot bottom to the housing top: a comb of ribs with a pocket for every contact, open to the
//   slot and to the top (pocketWidth along the slot, pocketDepth into the wall), the ribs chamfered by leadIn at the
//   slot mouth (the chamfered lead-in round the slot), and an outer skin out to the housing face;
// - the end walls beyond the slot ends, and the key web across the slot, keyWidth wide, from the slot bottom to the
//   slot mouth (the node mating-face holds the slot floor and the key, so it spans the slot opening);
// - the stepped tabs on the +z face (the side view's 5.10 side): the housing length filled with tabs of about
//   tabLength and tabGap apart, each stepping out to tabFaceOffset tabStepBelowTop below the top, rising tabFaceHeight
//   and chamfering back to the face at the top;
// - each contact a spring in its pocket, after SECTION A-A: from the pocket's middle at the slot bottom it bows into
//   the slot to the contact point (contactHeight above the slot bottom, contactGap / 2 off the centreline) and back
//   into the pocket below the lead-in. The contact point is a contactWidth x contactWidth x contactThickness pad
//   centred on the contact, tagged; the arms are untagged and sit behind it, so the pad shows from the slot mouth;
// - a solder tail under each contact from the board to the housing bottom, A1, A3 ... and B1, B3 ... on the inner
//   rows (tailRowInner off the centreline), the even ones tailRowSpacing further out. The pegs and the tails below
//   the board are inside it and not drawn;
// - with latch "lever" (the default "none" has none), the retention latch the boards' photos show past the far end,
//   standing on the board up to latchHeight, centred on z = 0 so its widths never move the frame: an arm
//   latchArmLength long and latchArmWidth wide, the slot continued down its middle to the slot bottom (a cavity floor)
//   for the card's retention tab, then a wider head latchHeadLength long and latchHeadWidth wide. The Molex drawing has
//   no latch and no other drawing could be fetched, so its sizes are estimates labelled unknown in standard.json.
import {box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const slotZ = ({upperFaceOffset, tabFaceOffset}) => (upperFaceOffset - tabFaceOffset) / 2;
const keyX = ({keyCentreFromEnd, housingLength}) => keyCentreFromEnd - housingLength / 2;
// latch "lever": the retention latch past the far end, its reach beyond the housing, and the housing's x in the
// frame, half the reach towards -x so the housing and latch are centred on the origin.
const hasLatch = ({latch = 'none'} = {}) => latch === 'lever';
const latchReach = (d, params) => (hasLatch(params) ? d.latchArmLength + d.latchHeadLength : 0);
const housingX = (d, params) => (hasLatch(params) ? -latchReach(d, params) / 2 : 0);

export function contacts(dims, params = {}) {
  const {contactPitch: pitch, preKeySpan, postKeySpan, keyToNextContact, pegToTailShort, pegToTailLong, slotBottomHeight, contactHeight, contactGap} = dims;
  const before = Math.round(preKeySpan / pitch) + 1, after = Math.round(postKeySpan / pitch) + 1;
  // The first contact after the key is keyToNextContact past the key centreline; the last contact before it is the
  // tail spacing either side of PEG 1 (the tails drop straight below their contacts) back from that.
  const afterX = housingX(dims, params) + keyX(dims) + keyToNextContact, firstX = afterX - (pegToTailShort + pegToTailLong) - preKeySpan;
  const y = slotBottomHeight + contactHeight, zA = slotZ(dims) - contactGap / 2, zB = slotZ(dims) + contactGap / 2;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, before, firstX, zA), segment(1 + before, after, afterX, zA), segment(1 + before + after, before, firstX, zB), segment(1 + 2 * before + after, after, afterX, zB)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope(dims, params = {}) {
  const {housingLength, housingHeight, upperFaceOffset, tabFaceOffset} = dims, latch = hasLatch(params);
  const halfLength = housingLength / 2 + latchReach(dims, params) / 2;
  const halfDepth = Math.max((upperFaceOffset + tabFaceOffset) / 2, latch ? Math.max(dims.latchArmWidth, dims.latchHeadWidth) / 2 : 0);
  const top = latch ? Math.max(housingHeight, dims.latchHeight) : housingHeight;
  return {min: [-halfLength, 0, -halfDepth], max: [halfLength, top, halfDepth]};
}

// The slot opening in the housing top: from the slot end on the identifier side, past the key, to the far end.
export function matingFace(dims, params = {}) {
  const {slotBottomHeight, slotDepth, slotWidth, keyWidth, shortSlotLength, longSlotLength} = dims;
  const top = slotBottomHeight + slotDepth, x = housingX(dims, params) + keyX(dims), z = slotZ(dims);
  return {min: [x - keyWidth / 2 - shortSlotLength, top, z - slotWidth / 2], max: [x + keyWidth / 2 + longSlotLength, top, z + slotWidth / 2]};
}

// ---- The detailed shape ----

// The slot ends along x.
const slotEnds = d => [keyX(d) - d.keyWidth / 2 - d.shortSlotLength, keyX(d) + d.keyWidth / 2 + d.longSlotLength];
// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));
// A side-view profile [[d, y], ...] (d out from the slot centreline on one side, sign -1 for the A row at -z, 1 for
// the B row at +z) extruded along +x from x0, length long. extrude() rises along +y, so the profile is laid out as
// [-y, z] and turned a quarter about z, which takes the extrusion onto +x and -x onto +y.
function sidePrism(d, sign, profile, x0, length) {
  const geometry = extrude(profile.map(([out, y]) => [-y, slotZ(d) + sign * out]), [], x0, length);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}
// The contact x positions, shared by both rows.
const contactXs = d => {
  const positions = contacts(d).positions;
  return positions.slice(0, positions.length / 2).map(p => p.mm[0]);
};

// One side wall: the ribs between the pockets (each with the lead-in chamfer at the slot mouth) and the outer skin.
function sideWall(d, sign) {
  const [start, end] = slotEnds(d), top = d.housingHeight, inner = d.slotWidth / 2, back = inner + d.pocketDepth;
  const rib = [[inner, d.slotBottomHeight], [inner, top - d.leadIn], [inner + d.leadIn, top], [back, top], [back, d.slotBottomHeight]];
  const edges = [start, ...contactXs(d).flatMap(x => [x - d.pocketWidth / 2, x + d.pocketWidth / 2]), end];
  const ribs = [];
  for (let i = 0; i < edges.length; i += 2) ribs.push(sidePrism(d, sign, rib, edges[i], edges[i + 1] - edges[i]));
  const near = slotZ(d) + sign * back, face = slotZ(d) + sign * d.upperFaceOffset;
  const skin = span([start, d.slotBottomHeight, Math.min(near, face)], [end, top, Math.max(near, face)]).toNonIndexed();
  return mesh(sign < 0 ? 'wall-a' : 'wall-b', merge([...ribs, skin]), role('housing'));
}

// The stepped tabs on the +z face, filling the housing length.
function tabs(d) {
  const count = Math.round((d.housingLength + d.tabGap) / (d.tabLength + d.tabGap)), length = (d.housingLength - (count - 1) * d.tabGap) / count;
  const top = d.housingHeight, step = top - d.tabStepBelowTop;
  const profile = [[d.upperFaceOffset, step], [d.tabFaceOffset, step], [d.tabFaceOffset, step + d.tabFaceHeight], [d.upperFaceOffset, top]];
  return mesh('tabs', merge(Array.from({length: count}, (_, i) => sidePrism(d, 1, profile, -d.housingLength / 2 + i * (length + d.tabGap), length))), role('housing'));
}

// The base round the slot, the slot floor and key (mating-face), the side walls, end walls, tabs and standoff feet,
// and with latch "lever" the retention latch, drawn about the housing centre and moved to housingX.
export function housing(d, params = {}) {
  const [start, end] = slotEnds(d), half = d.housingLength / 2, z = slotZ(d), face = d.upperFaceOffset, bottom = d.housingBottomHeight, floor = d.slotBottomHeight;
  const footprint = [[-half, z - face], [half, z - face], [half, z + face], [-half, z + face]];
  const slot = [[start, z - d.slotWidth / 2], [end, z - d.slotWidth / 2], [end, z + d.slotWidth / 2], [start, z + d.slotWidth / 2]];
  const base = mesh('base', extrude(footprint, [slot], bottom, floor - bottom), role('housing'));
  const slotFloor = mesh('slot-floor', span([start, bottom, z - d.slotWidth / 2], [end, floor, z + d.slotWidth / 2]), role('cavity'));
  const key = mesh('key', span([keyX(d) - d.keyWidth / 2, floor, z - d.slotWidth / 2], [keyX(d) + d.keyWidth / 2, floor + d.slotDepth, z + d.slotWidth / 2]), role('housing'));
  const ends = [[-half, start], [end, half]].map(([a, b], i) => mesh('end-wall' + (i + 1), span([a, floor, z - face], [b, d.housingHeight, z + face]), role('housing')));
  const feet = [[-half, -half + d.footLength], [half - d.footLength, half]].map(([a, b], i) => mesh('foot' + (i + 1), span([a, 0, z - face], [b, bottom, z + face]), role('housing')));
  const latch = hasLatch(params) ? [retentionLatch(d)] : [];
  return group('housing', [base, group('mating-face', [slotFloor, key]), sideWall(d, -1), sideWall(d, 1), ...ends, tabs(d), ...feet, ...latch], [housingX(d, params), 0, 0]);
}

// The retention latch past the far end, in the housing's own x: the arm's two cheeks either side of the slot carried
// on down its middle, the channel's floor at the slot bottom, and the wider head at the arm's end.
function retentionLatch(d) {
  const from = d.housingLength / 2, armEnd = from + d.latchArmLength, headEnd = armEnd + d.latchHeadLength, top = d.latchHeight;
  const z = slotZ(d), slot = d.slotWidth / 2, arm = d.latchArmWidth / 2, head = d.latchHeadWidth / 2;
  const solid = [span([from, 0, -arm], [armEnd, top, z - slot]), span([from, 0, z + slot], [armEnd, top, arm]), span([armEnd, 0, -head], [headEnd, top, head])];
  const channel = mesh('latch-channel', span([from, 0, z - slot], [armEnd, d.slotBottomHeight, z + slot]), role('cavity'));
  return group('retention-latch', [mesh('latch-arm-and-head', merge(solid.map(g => g.toNonIndexed())), role('latch')), channel]);
}

// The springs: each contact point a tagged pad, the arms bowing to it from the pocket, and the solder tails.
export function buildCore(d, params = {}) {
  const {positions} = contacts(d, params), perRow = positions.length / 2, t = d.contactThickness, w = d.contactWidth, z = slotZ(d);
  const point = d.contactGap / 2, pocket = d.slotWidth / 2 + d.pocketDepth / 2, y = d.slotBottomHeight + d.contactHeight;
  // The arm's inner edge, from the pocket at the slot bottom to the back of the pad and back up into the pocket.
  const inner = [[pocket, d.slotBottomHeight], [point + t / 2, y - w / 2], [point + t / 2, y + w / 2], [pocket, d.housingHeight - d.leadIn]];
  const arm = [...inner, ...[...inner].reverse().map(([out, h]) => [out + t, h])];
  const pads = [], arms = [], tails = [];
  for (const p of positions) {
    const sign = p.mm[2] < z ? -1 : 1, inRow = p.position > perRow ? p.position - perRow : p.position, [x] = p.mm;
    pads.push(mesh('contact' + p.position, box([w, w, t], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}));
    arms.push(sidePrism(d, sign, arm, x - w / 2, w));
    const row = d.tailRowInner + (inRow % 2 ? 0 : d.tailRowSpacing);
    tails.push(box([w, d.housingBottomHeight, w], [x, d.housingBottomHeight / 2, z + sign * row]).toNonIndexed());
  }
  return group('contacts', [...pads, mesh('springs', merge(arms), role('contact')), mesh('tails', merge(tails), role('pin'))]);
}

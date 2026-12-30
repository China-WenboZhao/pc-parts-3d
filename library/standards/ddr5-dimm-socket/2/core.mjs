// DDR5 288-pin DIMM socket, vertical, with a latch at each end (or one end fixed): two rows of 144 spring contacts at
// 0.85 mm either side of the module slot, a key rib across the slot at the module's key notch. The module numbers
// (length, key, side notches) come from the Kingston KF552C40BB-16 module drawing and the pitch and thickness from
// the 288-pin module family; no DDR5 socket drawing could be fetched, so every socket size is an estimate labelled
// unknown in standard.json. Every number comes from standard.json dimensions.
// Frame: origin at the housing centre on the board's top surface, between the towers' ends; +x along the slot from
// the pin 1 end (-x) to the pin 144 end (+x); +y up out of the board, the way the module goes in (the insertion
// axis); +z towards the module's front side. Both towers are towerLength long by default, so the origin is the slot
// centre (the module centre) and the key rib sits keyFromEnd - moduleLength / 2 to +x of it. With a fixed end and
// fixedTower "short", the fixed end's tower is fixedTowerShortfall shorter than the latch tower, and the origin stays
// at the centre of the whole housing (a job's `at` is that centre, as the photo shows it, the latch tower and the
// short tower included): the slot centre and every contact shift fixedTowerShortfall / 2 towards the fixed end.
// The envelope is centred in x and z: the towers' ends in x, the body's faces in z, the board to the latch tabs in y.
// Positions: 1-144 the front row at +z, from the pin 1 end (75 before the key, 69 after it, after the Kingston
// artwork); 145-288 the back row at -z, pin 145 behind pin 1; four segments.
// Surface roles: housing (the moulded body: base, contact walls, key rib, end blocks, the towers' guide cheeks, and a
// fixed end's guide post), cavity (the slot floor), latch (the levers with their teeth and thumb tabs), contact (the
// spring contacts: the tagged contact points and their arms).
// The detailed shape, after the earlier hand-built model's dimm() (c1afc65 build.js: side walls, latch towers at the
// ends, tagged contacts), every number from standard.json:
// - the base from the board to the slot floor (floorHeight), each end's tower length beyond its slot end, round the
//   slot; the slot floor, the module length plus slotEndClearance at each end, is a cavity;
// - each contact wall from the slot floor to the body top (bodyHeight): a comb of ribs with a pocket for every
//   contact (pocketWidth along the slot, pocketDepth into the wall), the ribs chamfered by leadIn at the slot mouth,
//   and an outer skin out to the body face (bodyWidth);
// - the key rib across the slot, keyWidth less keyClearance either side, from the slot floor to the body top; the
//   node mating-face holds the slot floor and the key rib, so it spans the slot opening;
// - at each end the end block from the slot end to the tower's end, up to the body top, and above it the tower's two
//   guide cheeks either side of the slot, from guideOverlap inside the slot end, up to towerHeight;
// - a latch at each end (fixedEnd "none"), or at the far end only ("pin1-end") or the pin 1 end only ("far-end"),
//   drawn closed: the lever between the cheeks from the slot floor to its thumb tab above the tower, its tooth reaching
//   into the module's lower side notch (notchLow to notchHigh above the seated module's edge, notchDepth in from its
//   end); a fixed end has a guide post between its cheeks instead, and with fixedTower "short" its end block, cheeks
//   and guide post end fixedTowerShortfall nearer the slot (the photos' shorter fixed tower);
// - each contact a spring in its pocket: from the pocket's middle at the slot floor it bows into the slot to the
//   contact point (contactHeight above the floor, on the module's face) and back into the pocket below the lead-in.
//   The contact point is a contactWidth x contactWidth x contactThickness pad centred on the contact, tagged; the arms
//   are untagged and sit behind it, so the pad shows from the slot mouth.
// The solder tails and pegs under the body are not drawn.
import {box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude, rectangle} from '#shapes/profile.mjs';

const keyX = d => d.keyFromEnd - d.moduleLength / 2;
const slotEnd = d => d.moduleLength / 2 + d.slotEndClearance;
const latchTop = d => d.towerHeight + d.tabGap + d.tabHeight;
// The fixed end's side (1 the far end, -1 the pin 1 end, 0 none), how much shorter its tower is (fixedTower "short"),
// each end's tower length beyond its slot end, and the slot centre's x in the frame: half the shortfall towards the
// fixed end, so the housing stays centred on the origin.
const fixedSide = ({fixedEnd = 'none'} = {}) => (fixedEnd === 'far-end' ? 1 : fixedEnd === 'pin1-end' ? -1 : 0);
const shortfall = (d, params = {}) => (params.fixedTower === 'short' && fixedSide(params) !== 0 ? d.fixedTowerShortfall : 0);
const towerAt = (d, params, sign) => (sign === fixedSide(params) ? d.towerLength - shortfall(d, params) : d.towerLength);
const slotX = (d, params) => (shortfall(d, params) ? (fixedSide(params) * shortfall(d, params)) / 2 : 0);

export function contacts(d, params = {}) {
  const {pitch, preKeySpan, postKeySpan, keyGap, floorHeight, contactHeight, moduleThickness} = d;
  const before = Math.round(preKeySpan / pitch) + 1, after = Math.round(postKeySpan / pitch) + 1, perRow = before + after, key = slotX(d, params) + keyX(d);
  const firstX = key - keyGap / 2 - preKeySpan, afterX = key + keyGap / 2, y = floorHeight + contactHeight, face = moduleThickness / 2;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, before, firstX, face), segment(1 + before, after, afterX, face), segment(1 + perRow, before, firstX, -face), segment(1 + perRow + before, after, afterX, -face)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope(d, params = {}) {
  const end = slotEnd(d) + d.towerLength - shortfall(d, params) / 2;
  return {min: [-end, 0, -d.bodyWidth / 2], max: [end, latchTop(d), d.bodyWidth / 2]};
}

// The slot opening in the body top, the module length plus the end clearances, the slot width across.
export function matingFace(d, params = {}) {
  const end = slotEnd(d), x = slotX(d, params);
  return {min: [x - end, d.bodyHeight, -d.slotWidth / 2], max: [x + end, d.bodyHeight, d.slotWidth / 2]};
}

// ---- The detailed shape ----

// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));
// The x range [a, b] (0 < a < b) at the +x end (sign 1) or mirrored to the -x end (sign -1).
const along = (sign, a, b) => (sign > 0 ? [a, b] : [-b, -a]);
// A box at one end: x from a to b out from the centre, y and z as given.
const endSpan = (sign, a, b, [y0, y1], [z0, z1]) => {
  const [x0, x1] = along(sign, a, b);
  return span([x0, y0, z0], [x1, y1, z1]);
};
// A side-view profile [[out, y], ...] (out from the slot centreline, sign -1 for the back wall at -z, 1 for the front
// wall at +z) extruded along +x from x0, length long. extrude() rises along +y, so the profile is laid out as
// [-y, z] and turned a quarter about z, which takes the extrusion onto +x and -x onto +y.
function sidePrism(sign, profile, x0, length) {
  const geometry = extrude(profile.map(([out, y]) => [-y, sign * out]), [], x0, length);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}
// The contact x positions, shared by both rows.
const contactXs = d => {
  const positions = contacts(d).positions;
  return positions.slice(0, positions.length / 2).map(p => p.mm[0]);
};

// One contact wall: the ribs between the pockets (each with the lead-in chamfer at the slot mouth) and the outer skin.
function wall(d, sign) {
  const end = slotEnd(d), top = d.bodyHeight, inner = d.slotWidth / 2, back = inner + d.pocketDepth;
  const rib = [[inner, d.floorHeight], [inner, top - d.leadIn], [inner + d.leadIn, top], [back, top], [back, d.floorHeight]];
  const edges = [-end, ...contactXs(d).flatMap(x => [x - d.pocketWidth / 2, x + d.pocketWidth / 2]), end], ribs = [];
  for (let i = 0; i < edges.length; i += 2) ribs.push(sidePrism(sign, rib, edges[i], edges[i + 1] - edges[i]));
  const near = sign * back, face = sign * (d.bodyWidth / 2);
  const skin = span([-end, d.floorHeight, Math.min(near, face)], [end, top, Math.max(near, face)]).toNonIndexed();
  return mesh(sign > 0 ? 'wall-front' : 'wall-back', merge([...ribs, skin]), role('housing'));
}

// One end: the end block, the guide cheeks, and the closed latch (lever, tooth, thumb tab) or a fixed guide post,
// the tower length beyond the slot end.
function end(d, sign, fixed, length) {
  const s = slotEnd(d), outer = s + length, half = d.bodyWidth / 2, slot = d.slotWidth / 2, top = d.bodyHeight, name = sign > 0 ? 'far' : 'pin1';
  const parts = [mesh(name + '-end-block', endSpan(sign, s, outer, [d.floorHeight, top], [-half, half]), role('housing'))];
  const cheeks = [[slot, half], [-half, -slot]].map(z => endSpan(sign, s - d.guideOverlap, outer, [top, d.towerHeight], z).toNonIndexed());
  parts.push(mesh(name + '-cheeks', merge(cheeks), role('housing')));
  if (fixed) {
    parts.push(mesh(name + '-guide-post', endSpan(sign, s, outer, [top, d.towerHeight], [-slot, slot]), role('housing')));
  } else {
    const lever = slot - d.leverClearance, edge = d.floorHeight, face = d.moduleThickness / 2;
    const pieces = [
      endSpan(sign, s, outer - d.leverInset, [edge, latchTop(d)], [-lever, lever]),
      endSpan(sign, d.moduleLength / 2 - d.notchDepth + d.toothClearance, s, [edge + d.notchLow + d.toothClearance, edge + d.notchHigh - d.toothClearance], [-face, face]),
      endSpan(sign, s, outer, [d.towerHeight + d.tabGap, latchTop(d)], [-d.tabWidth / 2, d.tabWidth / 2])
    ];
    parts.push(mesh(name + '-latch', merge(pieces.map(p => p.toNonIndexed())), role('latch')));
  }
  return group(name + '-end', parts);
}

// The base round the slot, the slot floor and key rib (mating-face), the contact walls, and the two ends, drawn about
// the slot centre and moved to slotX, so the housing is centred on the origin.
export function housing(d, params = {}) {
  const {fixedEnd = 'none'} = params, s = slotEnd(d), slot = d.slotWidth / 2, rib = d.keyWidth / 2 - d.keyClearance;
  const pin1Tower = towerAt(d, params, -1), farTower = towerAt(d, params, 1), from = -(s + pin1Tower), to = s + farTower;
  const base = mesh('base', extrude(rectangle((from + to) / 2, 0, to - from, d.bodyWidth), [rectangle(0, 0, 2 * s, d.slotWidth)], 0, d.floorHeight), role('housing'));
  const slotFloor = mesh('slot-floor', span([-s, 0, -slot], [s, d.floorHeight, slot]), role('cavity'));
  const key = mesh('key', span([keyX(d) - rib, d.floorHeight, -slot], [keyX(d) + rib, d.bodyHeight, slot]), role('housing'));
  const ends = [end(d, -1, fixedEnd === 'pin1-end', pin1Tower), end(d, 1, fixedEnd === 'far-end', farTower)];
  return group('housing', [base, group('mating-face', [slotFloor, key]), wall(d, -1), wall(d, 1), ...ends], [slotX(d, params), 0, 0]);
}

// The springs: each contact point a tagged pad, the arms bowing to it from the pocket.
export function buildCore(d, params = {}) {
  const t = d.contactThickness, w = d.contactWidth, point = d.moduleThickness / 2, pocket = d.slotWidth / 2 + d.pocketDepth / 2, y = d.floorHeight + d.contactHeight;
  // The arm's inner edge, from the pocket at the slot floor to the back of the pad and back up into the pocket.
  const inner = [[pocket, d.floorHeight], [point + t / 2, y - w / 2], [point + t / 2, y + w / 2], [pocket, d.bodyHeight - d.leadIn]];
  const arm = [...inner, ...[...inner].reverse().map(([out, h]) => [out + t, h])];
  const pads = [], arms = [];
  for (const p of contacts(d, params).positions) {
    pads.push(mesh('contact' + p.position, box([w, w, t], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}));
    arms.push(sidePrism(p.mm[2] > 0 ? 1 : -1, arm, p.mm[0] - w / 2, w));
  }
  return group('contacts', [...pads, mesh('springs', merge(arms), role('contact'))]);
}

// DDR3 240-pin DIMM socket, vertical, with latches. No socket drawing was found: the contacts follow the module edge
// of the Kingston KVR1333D3N9/4G module drawing (133.35 long, the notch 54.68 from the pin 1 end) at the 1.0 mm DDR3
// pitch of the secondary source Wikipedia, 48 + 72 contacts per row either side of the key; the socket around them is
// estimated (standard.json, labelled unknown).
// Frame: +y up out of the board, y = 0 at the seating plane; +x along the slot from the pin 1 end (-x) to the far end;
// the module's centre over the origin. Positions 1-120 are the -z row and 121-240 the +z row, each from the pin 1 end,
// 121 opposite 1; four segments.
// Surface roles: housing (the body, its lips, ribs and walls, the key and a fixed post where a latch is left out),
// cavity (the slot floor and the contact cavities' floors, the top face of the base), latch (the latch levers),
// contact (the spring contacts).
// The detailed shape, after the earlier hand-built model's dimm() (c1afc65 build.js) and pci-slot@1, every number
// from standard.json:
// - the body, from the seating plane to housingHeight, as long as the slot (the module and slotEndClearance past
//   each end), an endWall and a towerLength at each end; its base to the slot bottom (slotBottomHeight), the top
//   face a dark floor, and above it the top block (the node mating-face, its top the mating face): the slot
//   slotWidth wide, either side a lip lipWidth wide, then a row of contact cavities, one cavityWidth opening per
//   contact between ribs, out to the side walls wallThickness thick;
// - the key in the slot at the notch, keyWidth along it and keyHeight above the slot bottom;
// - at each end a latch lever (params.latches; a fixed post of the same shape, in the housing role, where it is left
//   out): latchWidth across, standing on the tower from the body top, its arm latchThickness along the slot, its hook
//   reaching over the end wall into the module's latch notch (latchNotchBottom to latchNotchTop above the slot bottom,
//   latchNotchDepth into the module end), up to latchAboveNotch over the notch, its top flared out to the end of the
//   tower over the last thumbDrop;
// - each contact a spring: the contact point a box half a pitch along the slot and half the contact gap across,
//   tagged with its position, contactHeight above the slot bottom and contactGap across from its partner; and an
//   untagged spring arm, a round bar an eighth of a pitch in radius, from the slot bottom at the slot wall up to the
//   contact point's outer face and on through the lip to the middle of its cavity, half-way to the top.
// The solder tails and pegs below the seating plane are inside the board and not drawn.
import {box, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, rectangle, rod} from '#shapes/profile.mjs';

const notchX = d => d.notchFromEnd - d.moduleLength / 2;
const slotEnd = d => d.moduleLength / 2 + d.slotEndClearance;
const towerInner = d => slotEnd(d) + d.endWall;
const bodyEnd = d => towerInner(d) + d.towerLength;
const latchTop = d => d.slotBottomHeight + d.latchNotchTop + d.latchAboveNotch;

export function contacts(d) {
  const pitch = d.contactPitch, before = Math.round(d.preKeySpan / pitch) + 1, after = Math.round(d.postKeySpan / pitch) + 1;
  const firstX = notchX(d) - d.keyToContact - d.preKeySpan, afterX = notchX(d) + d.keyToContact;
  const y = d.slotBottomHeight + d.contactHeight, zA = -d.contactGap / 2, zB = d.contactGap / 2, row = before + after;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, before, firstX, zA), segment(1 + before, after, afterX, zA), segment(1 + row, before, firstX, zB), segment(1 + row + before, after, afterX, zB)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => ({min: [-bodyEnd(d), 0, -d.housingDepth / 2], max: [bodyEnd(d), latchTop(d), d.housingDepth / 2]});

// The body top, where the module enters.
export const matingFace = d => ({min: [-bodyEnd(d), d.housingHeight, -d.housingDepth / 2], max: [bodyEnd(d), d.housingHeight, d.housingDepth / 2]});

// The openings in the top: the slot, and each contact's cavity beyond the lip.
function openings(d) {
  const inner = d.slotWidth / 2 + d.lipWidth, outer = d.housingDepth / 2 - d.wallThickness, centre = (inner + outer) / 2;
  const cavities = contacts(d).positions.map(p => rectangle(p.mm[0], Math.sign(p.mm[2]) * centre, d.cavityWidth, outer - inner));
  return [rectangle(0, 0, 2 * slotEnd(d), d.slotWidth), ...cavities];
}

// One latch's side-view outline as [x, y] points for the +x end (s = 1) or the -x end (s = -1): the arm on the tower,
// the hook into the module's latch notch and the thumb flared out at the top.
function latchOutline(d, s) {
  const xi = towerInner(d), xo = bodyEnd(d), xm = d.moduleLength / 2 - d.latchNotchDepth, top = latchTop(d);
  const hookBottom = d.slotBottomHeight + d.latchNotchBottom, hookTop = d.slotBottomHeight + d.latchNotchTop, h = d.housingHeight;
  const points = [[xi, h], [xi + d.latchThickness, h], [xi + d.latchThickness, top - d.thumbDrop], [xo, top], [xi, top], [xi, hookTop], [xm, hookTop], [xm, hookBottom], [xi, hookBottom]];
  return points.map(([x, y]) => [s * x, y]);
}

// A solid of a side-view outline [x, y] from z0 to z1: extrude() rises along +y, so the outline is laid out as
// [x, -y] and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, z0, z1) {
  const geometry = extrude(outline.map(([x, y]) => [x, -y]), [], z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

// The base (its top the dark floor), the slotted top block (the node mating-face), the key and the two latches.
export function housing(d, {latches = 'both'} = {}) {
  const h = role('housing'), bottom = d.slotBottomHeight, length = 2 * bodyEnd(d);
  const base = mesh('base', box([length, bottom, d.housingDepth], [0, bottom / 2, 0]), [h, h, role('cavity'), h, h, h]);
  const top = mesh('mating-face', extrude(rectangle(0, 0, length, d.housingDepth), openings(d), bottom, d.housingHeight - bottom), h);
  const key = mesh('key', box([d.keyWidth, d.keyHeight, d.slotWidth], [notchX(d), bottom + d.keyHeight / 2, 0]), h);
  const lever = s => latches === 'both' || (latches === 'pin1-end') === (s < 0);
  const ends = [-1, 1].map(s => mesh((s < 0 ? 'pin1-end' : 'far-end') + (lever(s) ? '-latch' : '-post'), prism(latchOutline(d, s), -d.latchWidth / 2, d.latchWidth / 2), lever(s) ? role('latch') : h));
  return group('housing', [base, top, key, ...ends]);
}

// Each contact: the contact point, tagged with its position, and its spring arm.
export function buildCore(d) {
  const size = d.contactPitch / 2, radius = d.contactPitch / (2 * 2 * 2), bottom = d.slotBottomHeight;
  const centre = (d.slotWidth / 2 + d.lipWidth + d.housingDepth / 2 - d.wallThickness) / 2;
  const parts = contacts(d).positions.flatMap(p => {
    const [x, y, zc] = p.mm, side = Math.sign(zc);
    const arm = rod([[x, bottom, side * (d.slotWidth / 2 - radius)], [x, y, zc + side * d.contactGap / (2 * 2)], [x, (y + d.housingHeight) / 2, side * centre]], radius);
    return [mesh('contact' + p.position, box([size, size, d.contactGap / 2], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}), mesh('spring' + p.position, arm, role('contact'))];
  });
  return group('contacts', parts);
}

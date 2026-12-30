// Conventional PCI 32-bit edge-card slot, 5 V key (TE Connectivity C-5145154, 60 dual position, 1.27 mm card edge):
// two rows of 60 spring contacts at 1.27 mm either side of the card slot, each row a long segment of 49 contacts
// from pin 1, the key, and a short segment of 11.
// Frame: +y up out of the board, y = 0 at the seating plane (the standoff bottoms); +x along the slot from the pin 1
// end (-x, the end nearest the card's backplate) to the pin 60 end (+x); positions 1-60 are the -z row (the front
// view's side, sheet 3's PIN 1 to PIN 60) and 61-120 the +z row (PIN 61 to PIN 120), each from the pin 1 end; four
// segments. The drawing does not place the contacts along the housing: the card edge of sheet 2 runs 0.88 mm past
// the end pads at either end, and the front view draws the contact pattern centred within 0.15 mm, so it is centred.
// Surface roles: housing (the body, its lips, ribs, end walls, key and standoffs), cavity (the floor of the card
// slot and of the contact cavities, the top face of the base), contact (the spring contacts).
// The detailed shape, after the earlier hand-built model's pcie() (c1afc65 build.js), every number from standard.json:
// - two standoffs standoffHeight tall under the housing ends, out to the first tail row (the end of the contact
//   pattern less half a pitch);
// - the base from the standoffs to the bottom of the card slot (housingHeight less slotDepth), its top the cavity
//   floor;
// - above it, up to the top (the node mating-face, its top the mating face): the card slot slotWidth wide, from
//   slotEndWall in from each end, split by the key keyWidth wide; either side a lip lipWidth wide, then a row of
//   contact cavities, one cavityWidth opening per contact between ribs, out to the side walls wallThickness thick
//   (section L-L and the top view);
// - each contact a spring: the contact point a box half a pitch along the slot, half the contact gap across,
//   tagged with its position, contactHeight above the slot bottom and contactGap across from its partner; and an
//   untagged spring arm, a round bar an eighth of a pitch in radius, from the slot bottom at the slot wall up to the
//   contact point's outer face and on through the lip to the middle of its cavity, half-way to the top: the bow
//   section L-L draws.
// The pegs and solder tails below the seating plane are inside the board and not drawn.
import {box, role, mesh, group} from '#shapes/geometry.mjs';
import {extrude, rectangle, rod} from '#shapes/profile.mjs';

const segmentCounts = d => [Math.round(d.longSegmentSpan / d.contactPitch) + 1, Math.round(d.shortSegmentSpan / d.contactPitch) + 1];
const patternSpan = d => d.longSegmentSpan + 2 * d.keyToContact + d.shortSegmentSpan;
const firstX = d => -patternSpan(d) / 2;
const keyX = d => firstX(d) + d.longSegmentSpan + d.keyToContact;
const slotBottom = d => d.housingHeight - d.slotDepth;

export function contacts(d) {
  const pitch = d.contactPitch, [long, short] = segmentCounts(d), shortX = keyX(d) + d.keyToContact;
  const y = slotBottom(d) + d.contactHeight, zA = -d.contactGap / 2, zB = d.contactGap / 2;
  const segment = (firstPosition, cols, x, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [pitch, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, long, firstX(d), zA), segment(1 + long, short, shortX, zA), segment(1 + long + short, long, firstX(d), zB), segment(1 + 2 * long + short, short, shortX, zB)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * pitch, y, s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => ({min: [-d.housingLength / 2, 0, -d.housingDepth / 2], max: [d.housingLength / 2, d.housingHeight, d.housingDepth / 2]});

// The housing top, where the card enters.
export const matingFace = d => ({min: [-d.housingLength / 2, d.housingHeight, -d.housingDepth / 2], max: [d.housingLength / 2, d.housingHeight, d.housingDepth / 2]});

// The openings in the top: the card slot either side of the key, and each contact's cavity beyond the lip.
function openings(d) {
  const start = -d.housingLength / 2 + d.slotEndWall, end = d.housingLength / 2 - d.slotEndWall, k = keyX(d), half = d.keyWidth / 2;
  const slot = [rectangle((start + k - half) / 2, 0, k - half - start, d.slotWidth), rectangle((k + half + end) / 2, 0, end - k - half, d.slotWidth)];
  const inner = d.slotWidth / 2 + d.lipWidth, outer = d.housingDepth / 2 - d.wallThickness, centre = (inner + outer) / 2;
  const cavities = contacts(d).positions.map(p => rectangle(p.mm[0], Math.sign(p.mm[2]) * centre, d.cavityWidth, outer - inner));
  return [...slot, ...cavities];
}

// The standoffs, the base (its top the cavity floor) and the slotted top block (the node mating-face).
export function housing(d) {
  const h = role('housing'), bottom = slotBottom(d), standoffWidth = (d.housingLength - patternSpan(d) - d.contactPitch) / 2;
  const standoffs = [-1, 1].map(s => mesh(s < 0 ? 'standoff-pin1-end' : 'standoff-far-end', box([standoffWidth, d.standoffHeight, d.housingDepth], [s * (d.housingLength - standoffWidth) / 2, d.standoffHeight / 2, 0]), h));
  const base = mesh('base', box([d.housingLength, bottom - d.standoffHeight, d.housingDepth], [0, (bottom + d.standoffHeight) / 2, 0]), [h, h, role('cavity'), h, h, h]);
  const top = mesh('mating-face', extrude(rectangle(0, 0, d.housingLength, d.housingDepth), openings(d), bottom, d.slotDepth), h);
  return group('housing', [...standoffs, base, top]);
}

// Each contact: the contact point, tagged with its position, and its spring arm.
export function buildCore(d) {
  const size = d.contactPitch / 2, radius = d.contactPitch / (2 * 2 * 2), bottom = slotBottom(d);
  const centre = (d.slotWidth / 2 + d.lipWidth + d.housingDepth / 2 - d.wallThickness) / 2;
  const parts = contacts(d).positions.flatMap(p => {
    const [x, y, zc] = p.mm, side = Math.sign(zc);
    const arm = rod([[x, bottom, side * (d.slotWidth / 2 - radius)], [x, y, zc + side * d.contactGap / (2 * 2)], [x, (y + d.housingHeight) / 2, side * centre]], radius);
    return [mesh('contact' + p.position, box([size, size, d.contactGap / 2], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}), mesh('spring' + p.position, arm, role('contact'))];
  });
  return group('contacts', parts);
}

// PCI Express x1 edge-card connector (Molex SD-87715-901, link width X1): two rows of 18 spring contacts at 1.00 mm
// either side of a 1.80 mm slot, a key after the 11th contact of each row. The same drawing and frame as the
// library's pcie-cem-x16-slot@1; only the X1 row of the sheet 1 table differs (N = 6, DIM "A" 7.65, DIM "B" 25.00).
// Frame: +y up out of the board, y = 0 at the seating plane; +x along the slot from the PIN #A1 IDENTIFIER end (-x)
// to the far end (+x); the A row at -z, the side with the stepped tabs at +z. The envelope is centred on the origin,
// so the slot centreline sits half the difference of the two face offsets towards -z.
// Positions: 1-18 are A1-A18 (-z row), 19-36 are B1-B18 (+z row), each row from the identifier end; four segments.
// Surface roles: housing (the body, its slot walls, the key and the stepped tabs), cavity (the slot floor, the top
// face of the base, seen only down the slot), contact (the spring contacts).
// The detailed shape, after the earlier hand-built model's pcie() (c1afc65 build.js), every number from standard.json:
// - the body, housingLength long and upperFaceOffset either side of the slot centreline (the side view draws both
//   faces at 3.75), solid from the seating plane to the slot bottom (slotBottomHeight), the card stop;
// - above it the walls round the slot, up to the slot top (slotBottomHeight + slotDepth, 11.20 mm, within the 11.25
//   MAX of the front view): the slot slotWidth wide, from shortSlotLength before the key to longSlotLength after it,
//   the key keyWidth wide across it at keyCentreFromEnd from the identifier end; the slot's two long walls are drawn
//   again as the node mating-face, the faces the card enters between, so it spans the slot opening;
// - the stepped tabs on the +z face: five tabs of equal width with four tabGap gaps over the housing length (the X1
//   front and bottom views), each tabHeight tall down from the top, standing out to tabFaceOffset over its lower
//   tabFlat and sloping back to the body face at the top (the side view);
// - each contact a spring: the contact point a box half a pitch on a side (the drawing gives no contact width),
//   tagged with its position, at contactHeight above the slot bottom and contactGap across from its partner; and an
//   untagged spring arm, a round bar an eighth of a pitch in radius, from the slot bottom at the wall up to the
//   contact point's outer face and on up to the wall half-way to the top, the bow section A-A draws.
// The pegs and solder tails below the seating plane are inside the board and not drawn.
import {THREE, box, merge, role, mesh, group} from '#shapes/geometry.mjs';
import {extrude, rectangle, rod} from '#shapes/profile.mjs';

const contactMaterial = role('contact');
const slotZ = ({upperFaceOffset, tabFaceOffset}) => (upperFaceOffset - tabFaceOffset) / 2;
const keyX = ({keyCentreFromEnd, housingLength}) => keyCentreFromEnd - housingLength / 2;
const slotTop = d => d.slotBottomHeight + d.slotDepth;
const tabCount = 2 * 2 + 1;

export function contacts(dims) {
  const {contactPitch: pitch, preKeySpan, postKeySpan, keyToNextContact, pegToTailShort, pegToTailLong, slotBottomHeight, contactHeight, contactGap} = dims;
  const before = Math.round(preKeySpan / pitch) + 1, after = Math.round(postKeySpan / pitch) + 1;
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

// The two slot openings either side of the key, as [x, z] outlines.
function slotOpenings(d) {
  const x = keyX(d), z = slotZ(d), shortCentre = x - d.keyWidth / 2 - d.shortSlotLength / 2, longCentre = x + d.keyWidth / 2 + d.longSlotLength / 2;
  return [rectangle(shortCentre, z, d.shortSlotLength, d.slotWidth), rectangle(longCentre, z, d.longSlotLength, d.slotWidth)];
}

// The slot's two long walls as faces looking into the slot, from the slot bottom to the top: the node mating-face.
function slotWalls(d) {
  const face = matingFace(d), length = face.max[0] - face.min[0], height = d.slotDepth, centreX = (face.min[0] + face.max[0]) / 2, y = d.slotBottomHeight + height / 2;
  const near = new THREE.PlaneGeometry(length, height).translate(centreX, y, face.min[2]);
  const far = new THREE.PlaneGeometry(length, height).rotateY(Math.PI).translate(centreX, y, face.max[2]);
  return mesh('mating-face', merge([near, far]), role('housing'));
}

// One stepped tab's side-view profile as [z, y] points, extruded along +x from x0 over its width (see the fan
// header's wall: the profile laid out as [-y, z] and turned a quarter about z).
function tab(d, index, x0, width) {
  const face = slotZ(d) + d.upperFaceOffset, outer = slotZ(d) + d.tabFaceOffset, top = slotTop(d), bottom = top - d.tabHeight;
  const profile = [[face, top], [outer, bottom + d.tabFlat], [outer, bottom], [face, bottom]];
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, width);
  geometry.rotateZ(-Math.PI / 2);
  return mesh('tab' + (index + 1), geometry, role('housing'));
}

// The body (the base to the card stop and the walls round the slot and key), the slot walls as mating-face, and the
// stepped tabs.
export function housing(d) {
  const z = slotZ(d), depth = 2 * d.upperFaceOffset, top = slotTop(d);
  const h = role('housing'), base = mesh('base', box([d.housingLength, d.slotBottomHeight, depth], [0, d.slotBottomHeight / 2, z]), [h, h, role('cavity'), h, h, h]);
  const walls = mesh('slot-walls', extrude(rectangle(0, z, d.housingLength, depth), slotOpenings(d), d.slotBottomHeight, top - d.slotBottomHeight), role('housing'));
  const width = (d.housingLength - (tabCount - 1) * d.tabGap) / tabCount;
  const tabs = Array.from({length: tabCount}, (_, i) => tab(d, i, -d.housingLength / 2 + i * (width + d.tabGap), width));
  return group('housing', [base, walls, slotWalls(d), group('stepped-tabs', tabs)]);
}

// Each contact: the contact point, tagged with its position, and its spring arm from the slot bottom at the wall up
// to the point's outer face and on to the wall half-way to the top.
export function buildCore(dims) {
  const size = dims.contactPitch / 2, radius = dims.contactPitch / (2 * 2 * 2), z = slotZ(dims), top = slotTop(dims);
  const parts = contacts(dims).positions.flatMap(p => {
    const [x, y, zc] = p.mm, side = Math.sign(zc - z), wall = z + side * (dims.slotWidth / 2 - radius);
    const arm = rod([[x, dims.slotBottomHeight, wall], [x, y, zc + side * size / 2], [x, (y + top) / 2, wall]], radius);
    return [mesh('contact' + p.position, box([size, size, size], p.mm), contactMaterial, {featureType: 'contact', contactPosition: p.position}), mesh('spring' + p.position, arm, contactMaterial)];
  });
  return group('contacts', parts);
}

// 4-pin fan header with a friction-lock wall (Molex SD-47053-001, 47053-1000). Frame: origin at the housing centre
// on the board's top surface, +y up out of the board (the insertion axis), +x along the row, +z from the open side
// towards the wall. Pin 1 is at -x and the positions advance along +x: seen from the open side (the drawing's front
// view, wall behind the posts), circuit 1 is on the right, and seen from the top with the wall at the top of the
// view, pin 1 is on the right. The row sits frontFaceToRow behind the open-side face. The friction-lock wall stands
// at the back (+z); the front view draws it behind circuits 1 to 3 only, centred on circuit 2, its length not
// dimensioned.
// Surface roles: housing (the base strip and the friction-lock wall), pin (the four square posts).
// The detailed shape, after the earlier hand-built model's fan() (c1afc65 build.js), every number from standard.json:
// - the base strip, housingLength x housingDepth, housingHeight tall (the whole pin less its tail and its post), its
//   top the mating face;
// - the friction-lock wall at the back, wallHeight tall, from circuit 1 to circuit 3 (two pitches, centred on
//   circuit 2). Its profile follows the side view: the back face, the top, a lead-in down to the ramp tip rampGap
//   from the posts' wall-side face, the tip, and a return to the wall's inner face. The drawing dimensions neither
//   the wall's thickness nor the ramp's heights: the inner face is drawn half-way between the ramp tip and the back
//   face, where the side view draws it (2.35 against about 2.3 mm from the row), and the wall above the base is cut
//   in quarters: the lead-in over the top one, the tip over the second, the return to the inner face over the third;
// - each post a square postWidth shaft from the housing top to postAboveHousing above it, with the swaged tip of
//   profile.mjs squarePost(), tagged as its contact. The tails below the housing are inside the board and not drawn.
import {box, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, squarePost} from '#shapes/profile.mjs';

const count = 2 * 2;
// The housing height: the whole pin less its tail below the housing and its post above it (47053-1000).
const housingHeight = d => d.pinLength - d.tailLength - d.postAboveHousing;
const rowZ = d => d.frontFaceToRow - d.housingDepth / 2;
const pin1X = d => -(count - 1) * d.pitch / 2;

export function contacts(d) {
  const pin1Mm = [pin1X(d), housingHeight(d) + d.postAboveHousing / 2, rowZ(d)];
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + i * d.pitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, rows: 1, cols: count, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: d.pitch}, pin1Mm};
}

// From the board to the post tips; the friction-lock wall (wallHeight) stays below the tips.
export const envelope = d => ({min: [-d.housingLength / 2, 0, -d.housingDepth / 2], max: [d.housingLength / 2, d.pinLength - d.tailLength, d.housingDepth / 2]});

// The housing top, where the plug seats.
export const matingFace = d => ({min: [-d.housingLength / 2, housingHeight(d), -d.housingDepth / 2], max: [d.housingLength / 2, housingHeight(d), d.housingDepth / 2]});

// The wall's side-view profile as [z, y] points, from the foot of its back face round to the foot of its inner face.
function wallProfile(d) {
  const back = d.housingDepth / 2, tip = rowZ(d) + d.postWidth / 2 + d.rampGap, face = (tip + back) / 2;
  const base = housingHeight(d), top = d.wallHeight, quarter = (top - base) / (2 * 2);
  return [[back, 0], [back, top], [face, top], [tip, top - quarter], [tip, top - 2 * quarter], [face, base + quarter], [face, 0]];
}

// The profile extruded along +x from circuit 1 to circuit 3: extrude() rises along +y, so the profile is laid out as
// [-y, z] and turned a quarter about z, which takes the extrusion onto +x and -x onto +y.
function frictionLockWall(d) {
  const from = pin1X(d), geometry = extrude(wallProfile(d).map(([z, y]) => [-y, z]), [], from, 2 * d.pitch);
  geometry.rotateZ(-Math.PI / 2);
  return mesh('friction-lock-wall', geometry, role('housing'));
}

// The base strip (the node mating-face, its top the mating face) and the friction-lock wall.
export function housing(d) {
  const base = housingHeight(d);
  return group('housing', [mesh('mating-face', box([d.housingLength, base, d.housingDepth], [0, base / 2, 0]), role('housing')), frictionLockWall(d)]);
}

// The posts above the housing, square with swaged tips, each tagged with its contact position.
export function buildCore(d) {
  const base = housingHeight(d), top = base + d.postAboveHousing;
  return group('contacts', contacts(d).positions.map(p => mesh('post' + p.position, squarePost(p.mm[0], p.mm[2], base, top, d.postWidth), role('pin'), {featureType: 'contact', contactPosition: p.position})));
}

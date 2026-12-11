// 3-pin fan header with a friction-lock wall and ramp (Molex KK 254 22-27-2031, drawing SDAE-6410-N, the 6410
// series wafer for 0.64 mm square pins). Frame: origin at the housing centre on the board's top surface, +y up out of
// the board (the insertion axis), +x along the row, +z from the open side towards the wall. Pin 1 is at -x and the
// positions advance along +x: seen from the open side (the drawing's front view, wall behind the posts), circuit 1
// is on the right, and seen from the top with the wall at the top of the view, pin 1 is on the right, as on
// fan-header-4p@1 (the manual E6441 p. 2-18 figure draws PWR_FAN's GND on the right with the wall above).
// Surface roles: housing (the wafer and the friction-lock wall), pin (the three square posts).
// The detailed shape, after the earlier hand-built model's fan() (c1afc65 build.js), every number from standard.json:
// - the wafer, housingLength x housingDepth, housingHeight tall (the whole pin less its tail and its post, 3.16 mm
//   against the front view's 3.17 REF), its top (datum E) the mating face;
// - the friction-lock wall at the back, wallHeight tall, its outer face flush with the wafer's back face, wallThickness
//   thick above the ramp, its inner face rowToWallFace from the post centreline: so the row sits housingDepth / 2 less
//   those two from the centre, 0.02 mm. The front view draws each ramp over three posts, from the centre of one end
//   post to the centre of the third; on a 3-circuit wafer that is the whole row. Its side-view profile: the back face,
//   the top, the inner face down to the ramp, the ramp standing rampDepth out of the face, and the inner face again
//   down to the wafer. The drawing does not dimension the ramp's heights: read off the side view, its upper slope
//   starts about half-way up the wall above the wafer, its flat tip runs from about three eighths to seven sixteenths,
//   and its lower slope meets the face at about a quarter; the profile uses those eighths;
// - each post a square postWidth shaft from the wafer top to postAboveHousing above it, with the swaged tip of
//   profile.mjs squarePost(), tagged as its contact. The tails below the wafer are inside the board and not drawn.
import {box, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, squarePost} from '#shapes/profile.mjs';

const count = 2 + 1;
// The wafer height: the whole pin less its tail below the wafer and its post above it (AE-6410-NA, 3 circuits).
const housingHeight = d => d.pinLength - d.tailLength - d.postAboveHousing;
const rowZ = d => d.housingDepth / 2 - d.wallThickness - d.rowToWallFace;
const pin1X = d => -(count - 1) * d.pitch / 2;
const postTop = d => d.pinLength - d.tailLength;

export function contacts(d) {
  const pin1Mm = [pin1X(d), housingHeight(d) + d.postAboveHousing / 2, rowZ(d)];
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + i * d.pitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, rows: 1, cols: count, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: d.pitch}, pin1Mm};
}

// From the board to the top of the wall, which stands above the post tips.
export const envelope = d => ({min: [-d.housingLength / 2, 0, -d.housingDepth / 2], max: [d.housingLength / 2, Math.max(d.wallHeight, postTop(d)), d.housingDepth / 2]});

// The wafer top, where the plug seats.
export const matingFace = d => ({min: [-d.housingLength / 2, housingHeight(d), -d.housingDepth / 2], max: [d.housingLength / 2, housingHeight(d), d.housingDepth / 2]});

// The wall's side-view profile as [z, y] points, from the foot of its back face round to the foot of its inner face.
function wallProfile(d) {
  const back = d.housingDepth / 2, face = rowZ(d) + d.rowToWallFace, tip = face - d.rampDepth;
  const base = housingHeight(d), top = d.wallHeight, eighth = (top - base) / (2 * 2 * 2);
  const [lower, tipLow, tipHigh, upper] = [2, 2 + 1, 2 + 1 + 0.5, 2 * 2].map(k => base + k * eighth);
  return [[back, 0], [back, top], [face, top], [face, upper], [tip, tipHigh], [tip, tipLow], [face, lower], [face, 0]];
}

// The profile extruded along +x over the row: extrude() rises along +y, so the profile is laid out as [-y, z] and
// turned a quarter about z, which takes the extrusion onto +x and -x onto +y.
function frictionLockWall(d) {
  const geometry = extrude(wallProfile(d).map(([z, y]) => [-y, z]), [], pin1X(d), (count - 1) * d.pitch);
  geometry.rotateZ(-Math.PI / 2);
  return mesh('friction-lock-wall', geometry, role('housing'));
}

// The wafer (the node mating-face, its top the mating face) and the friction-lock wall.
export function housing(d) {
  const base = housingHeight(d);
  return group('housing', [mesh('mating-face', box([d.housingLength, base, d.housingDepth], [0, base / 2, 0]), role('housing')), frictionLockWall(d)]);
}

// The posts above the wafer, square with swaged tips, each tagged with its contact position.
export function buildCore(d) {
  const base = housingHeight(d), top = base + d.postAboveHousing;
  return group('contacts', contacts(d).positions.map(p => mesh('post' + p.position, squarePost(p.mm[0], p.mm[2], base, top, d.postWidth), role('pin'), {featureType: 'contact', contactPosition: p.position})));
}

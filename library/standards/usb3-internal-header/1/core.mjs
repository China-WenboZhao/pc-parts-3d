import {box, role, mesh, group} from '#shapes/geometry.mjs';
import {extrude, squarePost} from '#shapes/profile.mjs';
// Surface roles: housing (the shroud, its floor and its standoffs), pin (the posts).
// USB 3.0 internal connector board header (Intel USB 3.0 Internal Connector and Cable Specification Rev 1.0, Figure
// 2-1 p. 8 and Figure 3-1 pp. 17-18): two rows of ten 2.00 mm positions, 19 pins with position 20 removed, in a
// shroud keyed by a slot in the wall on the pin 1-10 side. Frame: origin at the housing centre on the board's top
// surface, +y up out of the board. Columns run along +x, rows along +z. Row 0, at -z next to the key wall, holds pins
// 1-10 from left to right; row 1 holds pins 11-19 from right to left, so pin 11 sits beside pin 10 and the removed
// position 20 beside pin 1: the zigzag numbering of Figure 2-1. Contacts sit at the middle of the exposed pin, which
// rises pinLength from the shroud floor; the floor lies cavityDepth below the mating face (Section D-D).
// The detailed shape, after the earlier hand-built model's header() (c1afc65 build.js), every number from
// standard.json (Figure 3-1):
// - the shroud walls, housingLength x housingWidth outside and cavityLength x cavityWidth inside, from the cavity
//   floor up to the mating face: the node mating-face. The -z wall has the key slot, keyWidth wide on the centre
//   line, cut from the mating face down to the floor (the front view draws it from the mating face; its depth is not
//   dimensioned and that view is not to scale in height);
// - the body below the floor, raised standoffHeight off the board on standoffs (the side view's 0.5Min), one at
//   each column boundary and one beyond each end pin, standoffWidth along the row and standoffDepth across it
//   (estimated from the front and side views);
// - each pin a square post pinWidth wide with the swaged tip of profile.mjs squarePost(), from the floor to pinLength
//   above it, tagged as its contact. The tails below the housing are not drawn. Detail F's retention indents (0.10 to
//   0.15 deep) and the front view's pin 1 triangle are not drawn.
const pinMaterial = role('pin');
const ROWS = 2;
const columns = ({pinSpan, pitch}) => Math.round(pinSpan / pitch) + 1;

export function contacts(dims) {
  const {pitch, housingHeight, cavityDepth, pinLength} = dims, cols = columns(dims), total = ROWS * cols;
  const pin1Mm = [-(cols - 1) * pitch / 2, housingHeight - cavityDepth + pinLength / 2, -pitch / 2];
  const positions = [];
  // Position 20, the last of the zigzag, is removed.
  for (let i = 0; i < total - 1; i++) {
    const row = Math.floor(i / cols), k = i % cols, col = row % 2 === 0 ? k : cols - 1 - k;
    positions.push({position: i + 1, mm: [pin1Mm[0] + col * pitch, pin1Mm[1], pin1Mm[2] + row * pitch]});
  }
  return {positions, populated: positions.length, rows: ROWS, cols, missing: [total], numbering: 'zigzag', pitchMm: {row: pitch, col: pitch}, pin1Mm};
}

export const envelope = ({housingLength, housingWidth, housingHeight}) => ({min: [-housingLength / 2, 0, -housingWidth / 2], max: [housingLength / 2, housingHeight, housingWidth / 2]});

// The mating face is the top of the shroud, the whole housing outline at its full height.
export const matingFace = ({housingLength, housingWidth, housingHeight}) => ({min: [-housingLength / 2, housingHeight, -housingWidth / 2], max: [housingLength / 2, housingHeight, housingWidth / 2]});

// The shroud walls' top-view outline, [x, z] points: the outer rectangle and the cavity joined through the key slot in
// the -z wall, one C-shaped outline.
function wallOutline({housingLength, housingWidth, cavityLength, cavityWidth, keyWidth}) {
  const x = housingLength / 2, z = housingWidth / 2, cx = cavityLength / 2, cz = cavityWidth / 2, k = keyWidth / 2;
  return [[k, -z], [x, -z], [x, z], [-x, z], [-x, -z], [-k, -z], [-k, -cz], [-cx, -cz], [-cx, cz], [cx, cz], [cx, -cz], [k, -cz]];
}

export function housing(dims) {
  const {housingLength, housingWidth, housingHeight, cavityDepth, pitch, standoffHeight, standoffWidth, standoffDepth} = dims;
  const floor = housingHeight - cavityDepth, cols = columns(dims);
  const walls = mesh('mating-face', extrude(wallOutline(dims), [], floor, cavityDepth), role('housing'));
  const body = mesh('floor', box([housingLength, floor - standoffHeight, housingWidth], [0, (floor + standoffHeight) / 2, 0]), role('housing'));
  // A standoff at each column boundary and one beyond each end pin: cols + 1 of them, pitch apart.
  const standoffs = Array.from({length: cols + 1}, (_, i) => mesh('standoff' + (i + 1), box([standoffWidth, standoffHeight, standoffDepth], [(i - cols / 2) * pitch, standoffHeight / 2, 0]), role('housing')));
  return group('housing', [walls, body, group('standoffs', standoffs)]);
}

// The pins, square posts with swaged tips from the shroud floor, each tagged with its contact position.
export function buildCore(dims) {
  const {pinWidth, pinLength, housingHeight, cavityDepth} = dims, floor = housingHeight - cavityDepth;
  return group('contacts', contacts(dims).positions.map(p => mesh('pin' + p.position, squarePost(p.mm[0], p.mm[2], floor, floor + pinLength, pinWidth), pinMaterial, {featureType: 'contact', contactPosition: p.position})));
}

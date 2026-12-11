// RJ45 modular jack, single port, shielded, right angle, tab down (TE C-5406298; the jack cavity and its contacts from
// 47 CFR 68.500, which the drawing's note 2 says the cavity conforms to). Frame: origin at the envelope centre; +z out
// of the jack cavity (the front face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a viewer
// facing the cavity. The seating plane is y = -envelopeHeight / 2.
// Contacts: the 8 mating springs in the cavity, at springPitch along the top of the cavity, centred on it, position 1
// on the left looking into the cavity with the latch slot below (towards the board), as Figure 68.500(d)(3)(i) numbers
// them; each position is the middle of its spring. The contacts were the board terminals at the seating plane (the
// drawing dimensions those, not the mating side); the port moved them to the springs the plug mates with, keeping the
// count and the numbering, and the terminals are now untagged pins (role pin) at their places in the board layout:
// two rows, odd positions in the row nearer the pegs, even positions terminalStagger to the right and rowSpacing
// further back, centred between the two pegs.
// Surface roles: shell (the front shield with its side ground fingers, the shield round the body and the top ground
// fingers), housing (the plastic body with the cavity, its rear contact comb and its standoffs), pin (the board
// terminals where they leave the body), ledLens (the two LED lenses, with leds: 'two'), contact (the 8 springs).
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape('rj45') (c1afc65 build.js), every
// number from standard.json:
// - the jack opening (Figure 68.500(d)(2)(i)): the cavity cavityWidth x cavityHeight with the springs along its top,
//   its floor (datum B) cavityFloor above the board; below it the latch slot, latchSlotWidth across, reaching
//   latchSlotReach from the top of the cavity, and in its floor the notch, latchNotchWidth across, reaching
//   latchNotchReach; cavityDepth deep from the front;
// - the front shield (node mating-face), shieldThickness thick, bodyWidth across and faceHeight tall from the board,
//   cut by the opening (and the LED windows), with a ground finger on each side over fingerWidth round lowerFingerCentre
//   and upperFingerCentre, bent out from the side to the full width, envelopeWidth, from sideFingerSetback to
//   sideFingerLength behind the front;
// - the shield round the body: the top, the sides down to the board and the rear shield, shieldThickness thick, and
//   the two top ground fingers, topFingerWidth across with their centres topFingerSpacing apart, sloping up from
//   topFingerLength behind the front to the top of the envelope at the front;
// - the plastic body inside the shield, standoffHeight above the board, with the cavity, the rear comb (combDepth
//   down from the top of the cavity, combLength from its back, slotted combSlotWidth at each spring) and the
//   standoffs under it (the front one standoffLength long, the middle one from midStandoffFrom to midStandoffTo
//   behind the front);
// - each spring a strip springWidth wide and terminalThickness thick, from springFront behind the front at the top of
//   the cavity, sloping back springRun and down springDrop into the comb;
// - leds 'two' (lib:we-615008137421, a tab-up jack with LEDs, mirrored for this tab-down one): two windows in the
//   front shield, ledWidth x ledHeight, their centres ledSpacing apart and ledOffset below datum B, each holding a lens
//   flush with the front.
import {box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const front = d => d.envelopeDepth / 2;
const board = d => -d.envelopeHeight / 2;
// Datum B, the cavity floor, and the top of the cavity, where the springs are.
const floor = d => board(d) + d.cavityFloor;
const ceiling = d => floor(d) + d.cavityHeight;

export function contacts(d, {contacts: count}) {
  const pin1Mm = [-((count - 1) / 2) * d.springPitch, ceiling(d) - d.springDrop / 2, front(d) - d.springFront - d.springRun / 2];
  const segment = {firstPosition: 1, rows: 1, cols: count, numbering: 'row_major', pin1Mm, colStepMm: [d.springPitch, 0, 0], rowStepMm: [0, 0, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + i * d.springPitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, missing: [], segments: [segment]};
}

export const envelope = d => ({min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, -d.envelopeDepth / 2], max: [d.envelopeWidth / 2, d.envelopeHeight / 2, d.envelopeDepth / 2]});

// The housing front, the full width of the front shield, from the seating plane to the top of the housing front.
export const matingFace = d => ({
  min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, d.envelopeDepth / 2],
  max: [d.envelopeWidth / 2, d.faceHeight - d.envelopeHeight / 2, d.envelopeDepth / 2]
});

// The board terminals, where they meet the seating plane, as the board layout places them.
function terminals(d, count) {
  const x = d.lastTerminalFromPeg - d.pegSpacing / 2 - (count - 1) * d.terminalStagger, z = front(d) - d.pegFromFront - d.pegToFrontRow;
  return Array.from({length: count}, (_, i) => {
    const row = i % 2, col = (i - row) / 2;
    return [x + col * d.terminalPitch + row * d.terminalStagger, board(d), z - row * d.rowSpacing];
  });
}

// ---- Geometry helpers: front-view outlines are [x, y] point lists; side-view profiles are [z, y] ----
// A solid of an outline with holes from z0 to z1: extrude() rises along +y, so the outline is laid out as [x, -y]
// and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, holes, z0, z1) {
  const flip = o => o.map(([x, y]) => [x, -y]), geometry = extrude(flip(outline), holes.map(flip), z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
// A solid of a side-view profile from x0 to x1: laid out as [-y, z] and turned a quarter about z onto +x.
function slab(profile, x0, x1) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, x1 - x0);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}
const corners = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2)).toNonIndexed();
const rect = (x0, y0, x1, y1) => [[x1, y1], [x0, y1], [x0, y0], [x1, y0]];

// The jack opening, counter-clockwise from the top right corner of the cavity: the cavity, the latch slot under it
// and the notch in the slot's floor.
function opening(d) {
  const w = d.cavityWidth / 2, a = d.latchSlotWidth / 2, n = d.latchNotchWidth / 2, top = ceiling(d), b = floor(d);
  const slot = top - d.latchSlotReach, notch = top - d.latchNotchReach;
  return [[w, top], [-w, top], [-w, b], [-a, b], [-a, slot], [-n, slot], [-n, notch], [n, notch], [n, slot], [a, slot], [a, b], [w, b]];
}
// The LED windows, left and right, below datum B.
function windows(d) {
  const y = floor(d) - d.ledOffset;
  return [-1, 1].map(s => rect(s * d.ledSpacing / 2 - d.ledWidth / 2, y - d.ledHeight / 2, s * d.ledSpacing / 2 + d.ledWidth / 2, y + d.ledHeight / 2));
}

// The front shield (node mating-face), the shield round the body, the plastic body, the terminals and the lenses.
export function housing(d, {contacts: count, leds}) {
  const face = front(d), back = -face, t = d.shieldThickness, low = board(d), top = low + d.faceHeight, half = d.bodyWidth / 2, edge = d.envelopeWidth / 2;
  const hole = opening(d), lenses = leds === 'two' ? windows(d) : [];
  // The side ground fingers: a strip bent out from the side to the full width, over the finger's height.
  const finger = (s, centre) => {
    const plan = [[half, face - d.sideFingerSetback], [edge, face - d.sideFingerLength], [edge - t, face - d.sideFingerLength], [half - t, face - d.sideFingerSetback]];
    return extrude(plan.map(([x, z]) => [s * x, z]), [], low + centre - d.fingerWidth / 2, d.fingerWidth);
  };
  const frontShield = merge([prism(rect(-half, low, half, top), [hole, ...lenses], face - t, face), ...[-1, 1].flatMap(s => [finger(s, d.lowerFingerCentre), finger(s, d.upperFingerCentre)])]);
  const sides = [-1, 1].map(s => corners([s > 0 ? half - t : -half, low, back + t], [s > 0 ? half : t - half, top - t, face - t]));
  const topFinger = s => {
    const x = s * d.topFingerSpacing / 2, rise = d.envelopeHeight - d.faceHeight;
    return slab([[face - d.topFingerLength, top], [face - t, top + rise - t], [face - t, top + rise], [face - d.topFingerLength, top + t]], x - d.topFingerWidth / 2, x + d.topFingerWidth / 2);
  };
  const shield = merge([corners([-half, top - t, back], [half, top, face - t]), ...sides, corners([-half, low, back], [half, top - t, back + t]), topFinger(-1), topFinger(1)]);
  // The plastic body: the front part round the cavity, the back part behind it, the comb and the standoffs.
  const inner = half - t, base = low + d.standoffHeight, roof = top - t, cavity = face - d.cavityDepth, ceil = ceiling(d);
  const body = rect(-inner, base, inner, roof), springs = contacts(d, {contacts: count}).positions.map(p => p.mm[0]);
  const comb = rect(springs[0] - d.springPitch / 2, ceil - d.combDepth, springs[springs.length - 1] + d.springPitch / 2, ceil);
  const slots = springs.map(x => rect(x - d.combSlotWidth / 2, ceil - d.combDepth, x + d.combSlotWidth / 2, ceil));
  const plastic = merge([
    prism(body, [hole], cavity, face - t), prism(body, [], back + t, cavity),
    ...slots.slice(1).map((s, i) => corners([slots[i][0][0], ceil - d.combDepth, cavity], [s[1][0], ceil, cavity + d.combLength])),
    corners([comb[1][0], ceil - d.combDepth, cavity], [slots[0][1][0], ceil, cavity + d.combLength]),
    corners([slots[slots.length - 1][0][0], ceil - d.combDepth, cavity], [comb[0][0], ceil, cavity + d.combLength]),
    corners([-inner, low, face - t - d.standoffLength], [inner, base, face - t]),
    corners([-inner, low, face - d.midStandoffTo], [inner, base, face - d.midStandoffFrom])
  ]);
  const pins = terminals(d, count).map(([x, y, z]) => corners([x - d.terminalThickness / 2, y, z - d.terminalThickness / 2], [x + d.terminalThickness / 2, base, z + d.terminalThickness / 2]));
  return group('housing', [
    mesh('mating-face', frontShield, role('shell')),
    mesh('shield', shield, role('shell')),
    mesh('body', plastic, role('housing')),
    mesh('terminals', merge(pins), role('pin')),
    ...lenses.map((w, i) => mesh('led' + (i + 1), corners([w[1][0], w[2][1], face - 2 * t], [w[0][0], w[0][1], face]), role('ledLens')))
  ]);
}

// Each spring a strip sloping back and down from the top of the cavity, centred on its position and tagged with it.
export function buildCore(d, params) {
  const t = d.terminalThickness / 2, h = d.springDrop / 2, l = d.springRun / 2;
  return group('contacts', contacts(d, params).positions.map(({position, mm: [x, y, z]}) => {
    const profile = [[z - l, y - h - t], [z + l, y + h - t], [z + l, y + h + t], [z - l, y - h + t]];
    return mesh('contact' + position, slab(profile, x - d.springWidth / 2, x + d.springWidth / 2), role('contact'), {featureType: 'contact', contactPosition: position});
  }));
}

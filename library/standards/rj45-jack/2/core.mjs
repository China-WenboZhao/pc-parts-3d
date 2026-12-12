// RJ45 modular jack, single port, shielded, right angle, tab up, with EMI panel fingers and optional LEDs (Wurth WR-MJ
// 615008137421; the jack cavity and its contacts from 47 CFR 68.500). Motherboard rear jacks are tab up: the latch
// slot and the LEDs at the top, away from the board. Frame: origin at the envelope centre; +z out of the jack cavity
// (the front face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a viewer facing the cavity. The
// seating plane is y = -(shieldHeight + topFingerRise) / 2.
// Contacts: the 8 mating springs in the cavity, at springPitch along the bottom of the cavity (the contact side, towards
// the board), centred on it, position 1 on the right looking into the cavity with the latch slot above, as the Wurth
// front view numbers them (8 left, 1 right); each position is the middle of its spring. The board terminals (two rows,
// pegToRearRow and rowSpacing from the pegs, terminalStagger apart) and the LED pins (ledPinFromPeg behind the pegs)
// are under the body and not drawn; their footprint dimensions are kept for the board.
// Surface roles: shell (the front shield with its openings, the shield round the body, the top and side panel
// fingers), housing (the plastic body with the cavity and its rear contact comb), ledLens (with leds: 'two', the LED
// lenses: both with lensColours: 'one', the default, or the left one looking into the cavity with lensColours:
// 'two'), ledLensRight (the right lens, on the position 1 side, with leds: 'two' and lensColours: 'two', so a jack
// with a green and an amber LED can be drawn), contact (the 8 springs). lensColours was added in place, its default
// today's look, so a job model that omits it keeps both lenses ledLens and their finish.
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape('rj45') (c1afc65 build.js), every
// number from standard.json:
// - the jack opening (Figure 68.500(d)(2)(i), turned tab up): the cavity cavityWidth x cavityHeight with the springs
//   along its bottom, its contact side cavityFloor above the board; above it the latch slot, latchSlotWidth across,
//   reaching latchSlotReach from the contact side, and in its top the notch, latchNotchWidth across, reaching
//   latchNotchReach; cavityDepth deep from the front;
// - the front shield (node mating-face), shieldThickness thick, bodyWidth across and shieldHeight tall, cut by the
//   opening and, with leds 'two', the LED windows;
// - the shield round the body: the top, the sides down to the board and the rear, shieldThickness thick;
// - the two top panel fingers, topFingerWidth across with their centres topFingerSpacing apart, bent up from the
//   front edge of the top and rising topFingerRise to their free ends topFingerLength behind the front;
// - the side panel fingers, two each side, sideFingerWidth tall round lowerFingerCentre and upperFingerCentre, from
//   their roots on the side sideFingerLength behind the front out sideFingerReach to their free ends sideFingerSetback
//   behind the front;
// - the plastic body inside the shield, with the cavity and the rear comb (combDepth up from the contact side,
//   combLength from the back of the cavity, slotted combSlotWidth at each spring);
// - each spring a strip springWidth wide and terminalThickness thick, from springFront behind the front on the
//   contact side, sloping back springRun and up springRise into the comb;
// - leds 'two': two windows in the front shield, ledWidth x ledHeight, their centres ledSpacing apart and ledCentre
//   above the board, each holding a lens flush with the front: led1 on the left (ledLens) and led2 on the right
//   (ledLens, or ledLensRight with lensColours 'two').
import {box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const height = d => d.shieldHeight + d.topFingerRise;
const front = d => d.envelopeDepth / 2;
const board = d => -height(d) / 2;
const roofOf = d => board(d) + d.shieldHeight;
// The contact side of the cavity, where the springs are, and datum B above it.
const floor = d => board(d) + d.cavityFloor;
const ceiling = d => floor(d) + d.cavityHeight;

export function contacts(d, {contacts: count}) {
  const pin1Mm = [((count - 1) / 2) * d.springPitch, floor(d) + d.terminalThickness + d.springRise / 2, front(d) - d.springFront - d.springRun / 2];
  const segment = {firstPosition: 1, rows: 1, cols: count, numbering: 'row_major', pin1Mm, colStepMm: [-d.springPitch, 0, 0], rowStepMm: [0, 0, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] - i * d.springPitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, missing: [], segments: [segment]};
}

export const envelope = d => {
  const w = d.bodyWidth / 2 + d.sideFingerReach;
  return {min: [-w, -height(d) / 2, -d.envelopeDepth / 2], max: [w, height(d) / 2, d.envelopeDepth / 2]};
};

// The front shield, from the seating plane to the top of the shield.
export const matingFace = d => ({
  min: [-d.bodyWidth / 2, board(d), front(d)],
  max: [d.bodyWidth / 2, roofOf(d), front(d)]
});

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

// The jack opening, counter-clockwise from the bottom right corner of the cavity: the cavity, the latch slot above it
// and the notch in the slot's top.
function opening(d) {
  const w = d.cavityWidth / 2, a = d.latchSlotWidth / 2, n = d.latchNotchWidth / 2, b = floor(d), top = ceiling(d);
  const slot = b + d.latchSlotReach, notch = b + d.latchNotchReach;
  return [[w, b], [w, top], [a, top], [a, slot], [n, slot], [n, notch], [-n, notch], [-n, slot], [-a, slot], [-a, top], [-w, top], [-w, b]];
}
// The LED windows, left and right, either side of the latch slot, and their lenses' roles for each lensColours.
const LENS_ROLES = {one: ['ledLens', 'ledLens'], two: ['ledLens', 'ledLensRight']};
function windows(d) {
  const y = board(d) + d.ledCentre;
  return [-1, 1].map(s => rect(s * d.ledSpacing / 2 - d.ledWidth / 2, y - d.ledHeight / 2, s * d.ledSpacing / 2 + d.ledWidth / 2, y + d.ledHeight / 2));
}

// The front shield (node mating-face), the shield round the body with its panel fingers, the plastic body and the
// lenses.
export function housing(d, {contacts: count, leds, lensColours = 'one'}) {
  const face = front(d), back = -face, t = d.shieldThickness, low = board(d), top = roofOf(d), half = d.bodyWidth / 2, edge = half + d.sideFingerReach;
  const hole = opening(d), lenses = leds === 'two' ? windows(d) : [];
  const frontShield = prism(rect(-half, low, half, top), [hole, ...lenses], face - t, face);
  // The side panel fingers: a strip from its root on the side out to its free end near the front.
  const sideFinger = (s, centre) => {
    const plan = [[half, face - d.sideFingerLength], [edge, face - d.sideFingerSetback], [edge - t, face - d.sideFingerSetback], [half - t, face - d.sideFingerLength]];
    return extrude(plan.map(([x, z]) => [s * x, z]), [], low + centre - d.sideFingerWidth / 2, d.sideFingerWidth);
  };
  // The top panel fingers: bent up from the front edge of the top, rising to their free ends behind it.
  const topFinger = s => {
    const x = s * d.topFingerSpacing / 2;
    return slab([[face - d.topFingerLength, top + d.topFingerRise - t], [face - t, top - t], [face - t, top], [face - d.topFingerLength, top + d.topFingerRise]], x - d.topFingerWidth / 2, x + d.topFingerWidth / 2);
  };
  const sides = [-1, 1].map(s => corners([s > 0 ? half - t : -half, low, back + t], [s > 0 ? half : t - half, top - t, face - t]));
  const shield = merge([corners([-half, top - t, back], [half, top, face - t]), ...sides, corners([-half, low, back], [half, top - t, back + t])]);
  const fingers = merge([topFinger(-1), topFinger(1), ...[-1, 1].flatMap(s => [sideFinger(s, d.lowerFingerCentre), sideFinger(s, d.upperFingerCentre)])]);
  // The plastic body: the front part round the cavity, the back part behind it and the comb on the contact side.
  const inner = half - t, roof = top - t, cavity = face - d.cavityDepth, b = floor(d);
  const body = rect(-inner, low, inner, roof), springs = contacts(d, {contacts: count}).positions.map(p => p.mm[0]).sort((p, q) => p - q);
  const comb = rect(springs[0] - d.springPitch / 2, b, springs[springs.length - 1] + d.springPitch / 2, b + d.combDepth);
  const slots = springs.map(x => rect(x - d.combSlotWidth / 2, b, x + d.combSlotWidth / 2, b + d.combDepth));
  const plastic = merge([
    prism(body, [hole, ...lenses], cavity, face - t), prism(body, [], back + t, cavity),
    ...slots.slice(1).map((s, i) => corners([slots[i][0][0], b, cavity], [s[1][0], b + d.combDepth, cavity + d.combLength])),
    corners([comb[1][0], b, cavity], [slots[0][1][0], b + d.combDepth, cavity + d.combLength]),
    corners([slots[slots.length - 1][0][0], b, cavity], [comb[0][0], b + d.combDepth, cavity + d.combLength])
  ]);
  return group('housing', [
    mesh('mating-face', frontShield, role('shell')),
    mesh('shield', shield, role('shell')),
    mesh('panel-fingers', fingers, role('shell')),
    mesh('body', plastic, role('housing')),
    ...lenses.map((w, i) => mesh('led' + (i + 1), corners([w[1][0], w[2][1], face - d.cavityDepth], [w[0][0], w[0][1], face]), role(LENS_ROLES[lensColours][i])))
  ]);
}

// Each spring a strip sloping back and up from the contact side of the cavity, centred on its position and tagged
// with it.
export function buildCore(d, params) {
  const t = d.terminalThickness / 2, h = d.springRise / 2, l = d.springRun / 2;
  return group('contacts', contacts(d, params).positions.map(({position, mm: [x, y, z]}) => {
    const profile = [[z - l, y + h - t], [z + l, y - h - t], [z + l, y - h + t], [z - l, y + h + t]];
    return mesh('contact' + position, slab(profile, x - d.springWidth / 2, x + d.springWidth / 2), role('contact'), {featureType: 'contact', contactPosition: position});
  }));
}

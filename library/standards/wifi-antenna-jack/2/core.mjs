// Rear-panel Wi-Fi antenna jack, right angle, PCB through hole. kind 'rp-sma' (the default): an RP-SMA bulkhead jack,
// the threaded barrel with its hex flange and panel nut, and the reverse-polarity centre pin (the antenna's plug
// carries the socket); kind 'push-in': a push-in antenna port, a smooth barrel with a latch groove round the same bore
// and pin. The body, the axis height, the thread and the bore are Samtec's SMA-J-P-X-RA-TH1 (the SMA body is the same
// for both polarities); the bulkhead barrel, hex, nut, the reverse-polarity pin and the push-in port are estimates
// labelled unknown. Frame: origin at the envelope centre; +z out of the barrel (its front at z = (bodyDepth +
// barrelLength) / 2), +y up from the board, +x to the right of a viewer facing the barrel. The seating plane is y =
// -height / 2, the envelope's height being the higher of the body's top and the hex's corners.
// Contacts: one, the centre pin on the barrel's axis, its position the middle of the pin. The four 5.08-square board
// legs and the centre leg reach below the seating plane and are not drawn.
// Surface roles: shell (the body, the barrel, the hex flange and the nut), insert (the PTFE insulator in the bore),
// contact (the centre pin).
// The detailed shape, after the earlier hand-built model's rearPort('antenna') (c1afc65 build.js), every number from
// standard.json:
// - the body: bodyWidth across from bodyBottom to bodyTop above the board and bodyDepth long, on a neck neckWidth
//   across and the leg flange, the body's width and flangeHeight tall, on the board;
// - rp-sma: the barrel (node mating-face), barrelLength from the body to the front round the bore (boreDiameter), the
//   1/4-36 thread as crests threadDiameter across every threadPitch over roots threadMinor across, the hex flange
//   (hexAcrossFlats, hexThickness) at its root and the nut (hexAcrossFlats, nutThickness) panelGap in front of it;
// - push-in: the barrel (node mating-face), threadDiameter across and smooth, with a latch groove pushInGrooveWidth
//   wide and pushInGrooveDepth deep, its middle pushInGrooveFromFront behind the front;
// - the PTFE insulator filling the bore up to insulatorRecess behind the front;
// - the centre pin, pinDiameter across, from the insulator to pinTipRecess behind the front.
import {box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {circle, extrude} from '#shapes/profile.mjs';

// The hex has a corner on +x and -x and flats at the top and bottom.
const SIDES = 2 * (1 + 2);
const hexRadius = d => d.hexAcrossFlats / 2 / Math.cos(Math.PI / SIDES);
const hexed = kind => kind !== 'push-in';
const width = (d, kind) => Math.max(d.bodyWidth / 2, hexed(kind) ? hexRadius(d) : d.threadDiameter / 2);
const height = (d, kind) => Math.max(d.bodyTop, d.axisHeight + (hexed(kind) ? d.hexAcrossFlats : d.threadDiameter) / 2);
const length = d => d.bodyDepth + d.barrelLength;
const board = (d, kind) => -height(d, kind) / 2;
const axis = (d, kind) => board(d, kind) + d.axisHeight;
const front = d => length(d) / 2;

export function contacts(d, {kind} = {}) {
  const pin1Mm = [0, axis(d, kind), front(d) - (d.insulatorRecess + d.pinTipRecess) / 2];
  return {positions: [{position: 1, mm: pin1Mm}], populated: 1, missing: [], segments: [{firstPosition: 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm, colStepMm: [0, 0, 0], rowStepMm: [0, 0, 0]}]};
}

export const envelope = (d, {kind} = {}) => ({min: [-width(d, kind), -height(d, kind) / 2, -length(d) / 2], max: [width(d, kind), height(d, kind) / 2, length(d) / 2]});

// The front of the barrel.
export const matingFace = (d, {kind} = {}) => {
  const r = d.threadDiameter / 2, y = axis(d, kind), z = front(d);
  return {min: [-r, y - r, z], max: [r, y + r, z]};
};

// ---- Geometry helpers: front-view outlines are [x, y] point lists ----
// A solid of an outline with holes from z0 to z1: extrude() rises along +y, so the outline is laid out as [x, -y]
// and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, holes, z0, z1) {
  const flip = o => o.map(([x, y]) => [x, -y]), geometry = extrude(flip(outline), holes.map(flip), z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
const corners = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2)).toNonIndexed();

// The threaded barrel with its hex flange and nut, or the smooth push-in barrel with its groove.
function barrel(d, kind, root) {
  const y = axis(d, kind), tip = front(d), bore = circle(0, y, d.boreDiameter / 2), ring = r => circle(0, y, r);
  if (!hexed(kind)) {
    const r = d.threadDiameter / 2, g0 = tip - d.pushInGrooveFromFront - d.pushInGrooveWidth / 2, g1 = g0 + d.pushInGrooveWidth;
    return [merge([prism(ring(r), [bore], root, g0), prism(ring(r - d.pushInGrooveDepth), [bore], g0, g1), prism(ring(r), [bore], g1, tip)])];
  }
  const p = d.threadPitch, crests = Math.floor((d.barrelLength - d.hexThickness) / p);
  const thread = Array.from({length: crests}, (_, k) => prism(ring(d.threadDiameter / 2), [ring(d.threadMinor / 2)], tip - (k + 1) * p, tip - (k + 0.5) * p));
  const hex = circle(0, y, hexRadius(d), SIDES), nut = root + d.hexThickness + d.panelGap;
  return [
    merge([prism(ring(d.threadMinor / 2), [bore], root, tip), ...thread]),
    merge([prism(hex, [bore], root, root + d.hexThickness), prism(hex, [ring(d.threadDiameter / 2)], nut, nut + d.nutThickness)])
  ];
}

// The body on its neck and flange, the barrel (node mating-face) with its hex and nut, and the insulator.
export function housing(d, {kind} = {}) {
  const low = board(d, kind), back = -front(d), root = front(d) - d.barrelLength, w = d.bodyWidth / 2, n = d.neckWidth / 2;
  const body = merge([
    corners([-w, low + d.bodyBottom, back], [w, low + d.bodyTop, root]),
    corners([-n, low + d.flangeHeight, back], [n, low + d.bodyBottom, root]),
    corners([-w, low, back], [w, low + d.flangeHeight, root])
  ]);
  const [face, mount] = barrel(d, kind, root);
  return group('housing', [
    mesh('body', body, role('shell')),
    mesh('mating-face', face, role('shell')),
    ...(mount ? [mesh('mount', mount, role('shell'))] : []),
    mesh('insulator', prism(circle(0, axis(d, kind), d.boreDiameter / 2), [], root, front(d) - d.insulatorRecess), role('insert'))
  ]);
}

// The centre pin, from the insulator's face to its tip, tagged with its position.
export function buildCore(d, {kind} = {}) {
  const y = axis(d, kind), tip = front(d);
  return group('contacts', [mesh('contact1', prism(circle(0, y, d.pinDiameter / 2), [], tip - d.insulatorRecess, tip - d.pinTipRecess), role('contact'), {featureType: 'contact', contactPosition: 1})]);
}

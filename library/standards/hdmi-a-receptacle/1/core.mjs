// HDMI type A receptacle, right angle SMT (TE C-1747981, sheet 6, without flange). Frame: origin at the envelope
// centre; +z out of the opening (the mating face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a
// viewer facing the opening. The seating plane is y = -envelopeHeight / 2. The front view gives each contact's x
// (odd #1-#19 on the upper side of the tongue, even #2-#18 on the lower side, centred on the connector centreline,
// #1 on the right) and the height of the tongue centreline (contactHeight), not the tongue's thickness or how deep in
// the opening the contacts sit. The contacts were on the tongue centreline in the plane of the opening, where they
// would float in front of the recessed tongue; the port moved each onto its side of the tongue, contactProud / 2
// above the tongue face (the middle of a contact standing contactProud proud of it), contactDepth behind the face, with
// the tongue's thickness and recess and the contact depth scaled from the drawing's views (estimates, see
// standard.json). x, the count, the pitch and the numbering are unchanged.
// Surface roles: shell (the steel shell, its side legs and the lining of the opening), housing (the plastic base
// under the shell), insert (the tongue and the back wall of the cavity), contact (the 19 contacts).
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape('hdmi') (c1afc65 build.js), every
// number from standard.json:
// - the opening: the type A trapezoid, openingWidth across its top and openingHeight tall, centred on the tongue
//   centreline, its sides straight for openingSideHeight below the top and then sloping in to the openingBottomWidth
//   bottom edge, the narrow side towards the board;
// - the shell: the opening grown by the wall, (envelopeWidth - openingWidth) / 2, all round (the top of the shell then
//   lies at envelopeHeight, as the side view draws it); a solid ring round the insert behind the cavity, the walls and
//   the face round the cavity, the lining of the opening (node mating-face) from the back of the cavity to the face,
//   and the side legs, a wall thick, from the board up to where the shell's sides start to slope;
// - the plastic base from the board up to the bottom of the shell, as wide as the shell's bottom edge;
// - the insert: the back wall filling the opening at the back of the cavity, and the tongue, tongueWidth x
//   tongueThickness on the centreline, from the back of the cavity to tongueTipRecess behind the face;
// - each contact a flat strip contactWidth wide, contactProud thick, contactLength long, lying on its tongue face.
import {THREE, box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const XYZ = 1 + 2;
const centre = d => d.contactHeight - d.envelopeHeight / 2;
// The height of a contact's middle above (odd) or below (even) the tongue centreline.
const lift = d => d.tongueThickness / 2 + d.contactProud / 2;

export function contacts(d, {contacts: count}) {
  const x = ((count - 1) / 2) * d.contactPitch, y = centre(d), z = d.envelopeDepth / 2 - d.contactDepth, h = lift(d);
  // Column-major pairs: an odd contact on top, the even one after it below, half a pitch to the left.
  const pairs = {firstPosition: 1, rows: 2, cols: (count - 1) / 2, numbering: 'column_major', pin1Mm: [x, y + h, z], colStepMm: [-2 * d.contactPitch, 0, 0], rowStepMm: [-d.contactPitch, -2 * h, 0]};
  const last = {firstPosition: count, rows: 1, cols: 1, numbering: 'row_major', pin1Mm: [-x, y + h, z], colStepMm: [0, 0, 0], rowStepMm: [0, 0, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [x - i * d.contactPitch, y + (i % 2 ? -h : h), z]}));
  return {positions, populated: count, missing: [], segments: [pairs, last]};
}

export const envelope = d => ({min: [-d.envelopeWidth / 2, -d.envelopeHeight / 2, -d.envelopeDepth / 2], max: [d.envelopeWidth / 2, d.envelopeHeight / 2, d.envelopeDepth / 2]});

export const matingFace = d => ({
  min: [-d.openingWidth / 2, centre(d) - d.openingHeight / 2, d.envelopeDepth / 2],
  max: [d.openingWidth / 2, centre(d) + d.openingHeight / 2, d.envelopeDepth / 2]
});

// ---- Geometry helpers: front-view outlines are [x, y] point lists ----
const area = o => o.reduce((sum, [x, y], i) => sum + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y, 0);
const ccw = o => (area(o) > 0 ? o : [...o].reverse());
// A convex outline grown by t all round: each corner moved along the mitre of its two edges' outward normals.
function grow(outline, t) {
  const o = ccw(outline), normal = ([x0, y0], [x1, y1]) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    return [(y1 - y0) / length, (x0 - x1) / length];
  };
  return o.map((p, i) => {
    const a = normal(o[(i + o.length - 1) % o.length], p), b = normal(p, o[(i + 1) % o.length]), k = t / (1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + k * (a[0] + b[0]), p[1] + k * (a[1] + b[1])];
  });
}
function surface(positions) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, XYZ));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((positions.length / XYZ) * 2).fill(0), 2));
  geometry.computeVertexNormals();
  return geometry;
}
// The side walls of an outline from z0 to z1, facing out of it (out true) or into it.
function walls(outline, z0, z1, out) {
  const o = ccw(outline), points = [];
  o.forEach(([x, y], i) => {
    const [u, v] = o[(i + 1) % o.length], a = [x, y, z0], b = [u, v, z0], c = [u, v, z1], e = [x, y, z1];
    points.push(...(out ? [...a, ...b, ...c, ...a, ...c, ...e] : [...a, ...c, ...b, ...a, ...e, ...c]));
  });
  return surface(points);
}
// A flat face at z of an outline with holes, facing +z.
function plate(outline, holes, z) {
  const vector = ([x, y]) => new THREE.Vector2(x, y), shape = new THREE.Shape(outline.map(vector));
  shape.holes = holes.map(h => new THREE.Path(h.map(vector)));
  const geometry = new THREE.ShapeGeometry(shape).toNonIndexed();
  geometry.translate(0, 0, z);
  return geometry;
}
// A solid of an outline with holes from z0 to z1: extrude() rises along +y, so the outline is laid out as [x, -y]
// and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, holes, z0, z1) {
  const flip = o => o.map(([x, y]) => [x, -y]), geometry = extrude(flip(outline), holes.map(flip), z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
const corners = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));

// The type A opening, counter-clockwise from its top right corner.
function opening(d) {
  const top = centre(d) + d.openingHeight / 2, bottom = top - d.openingHeight, w = d.openingWidth / 2, b = d.openingBottomWidth / 2, side = top - d.openingSideHeight;
  return [[w, top], [-w, top], [-w, side], [-b, bottom], [b, bottom], [w, side]];
}

// The shell (its lining of the opening the node mating-face), its legs, the plastic base and the insert.
export function housing(d) {
  const face = d.envelopeDepth / 2, back = -face, cavity = face - d.cavityDepth, board = -d.envelopeHeight / 2;
  const wall = (d.envelopeWidth - d.openingWidth) / 2, inner = opening(d), outer = grow(inner, wall);
  const shell = merge([prism(outer, [inner], back, cavity), walls(outer, cavity, face, true), plate(outer, [inner], face)]);
  const slope = Math.min(...outer.filter(([x]) => x > d.envelopeWidth / 2 - wall).map(([, y]) => y)), foot = Math.min(...outer.map(([, y]) => y));
  const legs = [-1, 1].map(s => corners([s > 0 ? d.envelopeWidth / 2 - wall : -d.envelopeWidth / 2, board, back], [s > 0 ? d.envelopeWidth / 2 : wall - d.envelopeWidth / 2, slope, face]));
  const baseHalf = Math.max(...outer.filter(([, y]) => y === foot).map(([x]) => x));
  const y = centre(d), tongue = corners([-d.tongueWidth / 2, y - d.tongueThickness / 2, cavity], [d.tongueWidth / 2, y + d.tongueThickness / 2, face - d.tongueTipRecess]);
  return group('housing', [
    mesh('shell', merge([shell, ...legs.map(g => g.toNonIndexed())]), role('shell')),
    mesh('mating-face', walls(inner, cavity, face, false), role('shell')),
    mesh('base', corners([-baseHalf, board, back], [baseHalf, foot, face]), role('housing')),
    mesh('insert', merge([prism(inner, [], back, cavity), tongue.toNonIndexed()]), role('insert'))
  ]);
}

// Each contact a flat strip on its side of the tongue, centred on its position and tagged with it.
export const buildCore = (d, params) => group('contacts', contacts(d, params).positions.map(p => mesh('contact' + p.position, box([d.contactWidth, d.contactProud, d.contactLength], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position})));

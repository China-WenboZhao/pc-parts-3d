// DisplayPort receptacle, right angle (Molex SD-47272-001). Frame: origin at the envelope centre; +z out of the
// opening (the mating face, at z = envelopeDepth / 2), +y up from the board, +x to the right of a viewer facing the
// opening. The seating plane is y = -envelopeHeight / 2. Pin 1 is on the right as seen from the front; the pins run
// leftward at contactPitch. The front view draws them in two rows on the tongue: the odd pins on its upper face and
// the even pins on its lower face, inside the tongue's skirt, each row at twice the pitch and the even row half a
// pitch to the left of the odd one. The front view gives each contact's x and the height of the tongue centreline but
// not how deep in the opening the contacts sit. The contacts were in one row on the tongue centreline in the plane of
// the opening; the port moved each onto its face of the tongue, contactProud / 2 off the face, contactDepth behind
// the front, with the tongue's sizes and the contact depth scaled from the front view (estimates, see standard.json).
// x, the count, the pitch and the numbering are unchanged.
// Surface roles: shell (the steel shell, its flared front lip and the lining of the opening), housing (the plastic
// base under the shell), insert (the tongue and the back wall of the cavity), contact (the 20 contacts).
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape('dp') (c1afc65 build.js), every
// number from standard.json:
// - the opening: openingWidth x openingHeight on the tongue centreline, its lower left corner (looking into it)
//   chamfered chamferLeg on each leg, the key;
// - the shell: the opening grown by the wall, (shellWidth - openingWidth) / 2, all round (its top then lies 6.18 above
//   the seating plane, as the side view draws it); a solid ring round the insert behind the cavity, the walls round
//   the cavity, and the lining of the opening (node mating-face) from the back of the cavity to the front;
// - the front lip, the shell's front edge flared out: the opening grown by (envelopeWidth - openingWidth) / 2 all
//   round (the side view's 0.87 above and below the opening), flangeDepth deep at the front;
// - the plastic base from the board up to the bottom of the shell, as wide as the opening less a chamfer leg at each
//   side, from baseSetback behind the front to the back;
// - the insert: the back wall filling the opening at the back of the cavity, and the tongue, tongueWidth across,
//   tongueOffset to the pin 1 side of the centre line, from the back of the cavity to tongueTipRecess behind the
//   front: a plate tongueThickness thick on the centreline, with a skirt tongueArmWidth thick down each end to
//   tongueSkirt below the plate;
// - each contact a strip contactWidth wide, contactProud thick and contactLength long on its tongue face.
import {THREE, box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const XYZ = 1 + 2;
const centre = d => d.contactHeight - d.envelopeHeight / 2;
// The height of a contact's middle above (odd) or below (even) the tongue centreline.
const lift = d => d.tongueThickness / 2 + d.contactProud / 2;

export function contacts(d, {contacts: count}) {
  const x = d.contactOffset + (count / 2) * d.contactPitch, y = centre(d), z = d.envelopeDepth / 2 - d.contactDepth, h = lift(d);
  // Column-major pairs: an odd pin on the upper face, the even pin after it on the lower face, half a pitch left.
  const segment = {firstPosition: 1, rows: 2, cols: count / 2, numbering: 'column_major', pin1Mm: [x, y + h, z], colStepMm: [-2 * d.contactPitch, 0, 0], rowStepMm: [-d.contactPitch, -2 * h, 0]};
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [x - i * d.contactPitch, y + (i % 2 ? -h : h), z]}));
  return {positions, populated: count, missing: [], segments: [segment]};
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
// A flat face at z of an outline with holes, facing +z (front true) or -z.
function plate(outline, holes, z, front) {
  const vector = ([x, y]) => new THREE.Vector2(front ? x : -x, y);
  const shape = new THREE.Shape(outline.map(vector));
  shape.holes = holes.map(h => new THREE.Path(h.map(vector)));
  const geometry = new THREE.ShapeGeometry(shape).toNonIndexed();
  if (!front) geometry.rotateY(Math.PI);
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
const corners = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2)).toNonIndexed();

// The opening, counter-clockwise from its top right corner, its lower left corner chamfered.
function opening(d) {
  const y = centre(d), w = d.openingWidth / 2, h = d.openingHeight / 2, leg = d.chamferLeg;
  return [[w, y + h], [-w, y + h], [-w, y - h + leg], [leg - w, y - h], [w, y - h]];
}

// The tongue: the plate on the centreline and its skirt down each end.
function tongue(d, z0, z1) {
  const y = centre(d), top = y + d.tongueThickness / 2, under = y - d.tongueThickness / 2, left = d.tongueOffset - d.tongueWidth / 2, right = d.tongueOffset + d.tongueWidth / 2;
  return [
    corners([left, under, z0], [right, top, z1]),
    corners([left, under - d.tongueSkirt, z0], [left + d.tongueArmWidth, under, z1]),
    corners([right - d.tongueArmWidth, under - d.tongueSkirt, z0], [right, under, z1])
  ];
}

// The shell with its lip (its lining of the opening the node mating-face), the plastic base and the insert.
export function housing(d) {
  const face = d.envelopeDepth / 2, back = -face, cavity = face - d.cavityDepth, lipBack = face - d.flangeDepth, board = -d.envelopeHeight / 2;
  const inner = opening(d), outer = grow(inner, (d.shellWidth - d.openingWidth) / 2), lip = grow(inner, (d.envelopeWidth - d.openingWidth) / 2);
  const shell = merge([
    prism(outer, [inner], back, cavity), walls(outer, cavity, lipBack, true),
    plate(lip, [outer], lipBack, false), walls(lip, lipBack, face, true), plate(lip, [inner], face, true)
  ]);
  const foot = Math.min(...outer.map(([, y]) => y)), x0 = d.chamferLeg - d.openingWidth / 2;
  return group('housing', [
    mesh('shell', shell, role('shell')),
    mesh('mating-face', walls(inner, cavity, face, false), role('shell')),
    mesh('base', corners([x0, board, back], [-x0, foot, face - d.baseSetback]), role('housing')),
    mesh('insert', merge([prism(inner, [], back, cavity), ...tongue(d, cavity, face - d.tongueTipRecess)]), role('insert'))
  ]);
}

// Each contact a strip on its face of the tongue, centred on its position and tagged with it.
export const buildCore = (d, params) => group('contacts', contacts(d, params).positions.map(p => mesh('contact' + p.position, box([d.contactWidth, d.contactProud, d.contactLength], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position})));

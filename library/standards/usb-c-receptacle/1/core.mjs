// USB Type-C receptacle (USB Type-C Cable and Connector Specification Release 2.0, Figure 3-1, pp. 42-44; the shell's
// outside from GCT USB4085): the shell, its opening, the tongue and its 24 contacts, 12 on each side.
// Frame: origin at the envelope centre: the centre of the shell opening across it, which is also the tongue's centre
// (both are positioned to A B C), and mid-depth of the receptacle along it; +z out of the receptacle along the
// insertion axis, +x to the right looking into the opening, +y towards the A side of the tongue. The envelope is the
// outside of the shell, shellOuterWidth x shellOuterHeight, bodyDepth deep, from its back (z = -bodyDepth / 2) to the
// front of the shell (z = +bodyDepth / 2), where the opening is the mating face. Datum A, the back of the cavity, lies
// shellLength behind the front. The port moved the origin: it was at mid-depth of the cavity (datum A to the front),
// so contacts() and matingFace() moved back by (bodyDepth - shellLength) / 2 together, the contacts unchanged against
// the mating face.
// Contacts: positions 1-12 are A1-A12 on the +y face, left to right; positions 13-24 are B1-B12 on the -y face,
// right to left, so B1 lies under A12 and B12 under A1 (the front view's callouts). The rows sit on the contact
// surfaces, contactSpan apart, at the middle of the exposed signal contact, between the end of the tongue's root step
// (tongueRootLength from datum A) and the front end of the signal contacts (signalContactLength from datum A). The
// basic 1.75 places the third contact from datum C at the 0.5 pitch, so the row's first contact is
// contactOffset + 2 * contactPitch from the centre line and the row is symmetric about it.
// Surface roles: shell (the steel shell and the lining of the opening), insert (the tongue and the back wall of the
// cavity), contact (the 24 contacts).
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape() (c1afc65 build.js), every
// number from standard.json:
// - the shell: a stadium tube, the opening shellWidth x shellHeight inside and shellOuterWidth x shellOuterHeight
//   outside, its ends round; a solid ring round the insert behind datum A, the walls and the front edge round the
//   cavity, and the lining of the opening (node mating-face) from datum A to the front;
// - the insert: the back wall filling the opening at datum A, and the tongue, tongueWidth across and tongueLength from
//   datum A: its root tongueRootThickness thick, stepping down from tongueStepStart to tongueRootLength to the
//   tongueThickness contact section, whose tip corners are chamfered tongueTipChamferWidth x tongueTipChamferLength;
// - each contact a flat strip contactWidth wide on its contact surface, contactProud either side of it, over the
//   exposed signal length; the GND and VBUS contacts (A1, A4, A9, A12, B1, B4, B9, B12) longer by
//   powerContactExtension, drawn half at each end so that the strip stays centred on its position.
import {THREE, box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, roundedRect} from '#shapes/profile.mjs';

const XYZ = 1 + 2;
const rowEnd = ({contactOffset, contactPitch}) => contactOffset + 2 * contactPitch;
const perRow = dims => Math.round(2 * rowEnd(dims) / dims.contactPitch) + 1;
// Datum A, the back of the cavity, and the front of the shell along the insertion axis.
const datumA = d => d.bodyDepth / 2 - d.shellLength;

export function contacts(dims) {
  const {contactPitch, contactSpan, tongueRootLength, signalContactLength} = dims;
  const cols = perRow(dims), x = rowEnd(dims), y = contactSpan / 2, z = datumA(dims) + (tongueRootLength + signalContactLength) / 2;
  const row = (firstPosition, pin1Mm, step) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm, colStepMm: [step, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [row(1, [-x, y, z], contactPitch), row(cols + 1, [x, -y, z], -contactPitch)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * s.colStepMm[0], s.pin1Mm[1], s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = ({shellOuterWidth, shellOuterHeight, bodyDepth}) => ({min: [-shellOuterWidth / 2, -shellOuterHeight / 2, -bodyDepth / 2], max: [shellOuterWidth / 2, shellOuterHeight / 2, bodyDepth / 2]});

// The mating face: the shell opening at the front of the shell.
export const matingFace = ({shellWidth, shellHeight, bodyDepth}) => ({min: [-shellWidth / 2, -shellHeight / 2, bodyDepth / 2], max: [shellWidth / 2, shellHeight / 2, bodyDepth / 2]});

// ---- Geometry helpers: front-view outlines are [x, y] point lists; side-view profiles are [z, y] ----
const area = o => o.reduce((sum, [x, y], i) => sum + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y, 0);
const ccw = o => (area(o) > 0 ? o : [...o].reverse());
// A stadium: roundedRect() with the corner radius half the height, its repeated points at the round ends dropped.
const stadium = (w, h) => roundedRect(0, 0, w, h, h / 2).filter((p, i, o) => Math.hypot(p[0] - o[(i + 1) % o.length][0], p[1] - o[(i + 1) % o.length][1]) > 0);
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
// A solid of a side-view profile from x0 to x1: laid out as [-y, z] and turned a quarter about z onto +x.
function slab(profile, x0, x1) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, x1 - x0);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

// The tongue: the root with its step (a side-view slab) and the contact section with its chamfered tip corners (a plan
// outline [x, z] rising along +y).
function tongue(d) {
  const a = datumA(d), half = d.tongueWidth / 2, root = d.tongueRootThickness / 2, thin = d.tongueThickness / 2;
  const from = a + d.tongueRootLength, tip = a + d.tongueLength;
  const step = [[a, -root], [a + d.tongueStepStart, -root], [from, -thin], [from, thin], [a + d.tongueStepStart, root], [a, root]];
  const plan = [[-half, from], [half, from], [half, tip - d.tongueTipChamferLength], [half - d.tongueTipChamferWidth, tip], [d.tongueTipChamferWidth - half, tip], [-half, tip - d.tongueTipChamferLength]];
  return [slab(step, -half, half), extrude(plan, [], -thin, d.tongueThickness)];
}

// The shell (its lining of the opening the node mating-face) and the insert.
export function housing(d) {
  const a = datumA(d), front = d.bodyDepth / 2, back = -front;
  const opening = stadium(d.shellWidth, d.shellHeight), outer = stadium(d.shellOuterWidth, d.shellOuterHeight);
  const shell = merge([prism(outer, [opening], back, a), walls(outer, a, front, true), plate(outer, [opening], front, true)]);
  return group('housing', [
    mesh('shell', shell, role('shell')),
    mesh('mating-face', walls(opening, a, front, false), role('shell')),
    mesh('insert', merge([prism(opening, [], back, a), ...tongue(d)]), role('insert'))
  ]);
}

// Each contact a flat strip on its contact surface, tagged with its position; GND and VBUS longer at both ends.
// A row's GND and VBUS contacts are its 1st, 4th, 9th and 12th.
export function buildCore(d) {
  const signal = d.signalContactLength - d.tongueRootLength, perSide = perRow(d);
  const power = p => [0, 2 + 1, perSide - 2 - 2, perSide - 1].includes((p.position - 1) % perSide);
  return group('contacts', contacts(d).positions.map(p => {
    const length = signal + (power(p) ? d.powerContactExtension : 0);
    return mesh('contact' + p.position, box([d.contactWidth, 2 * d.contactProud, length], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position});
  }));
}

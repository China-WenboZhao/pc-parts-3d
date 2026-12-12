// USB Standard-A receptacle, one port (USB 2.0 Figure 6-7, PDF p. 123; Molex SD-48406-001): the shell, the opening,
// the contact tongue and the contacts, for 4 contacts (USB 2.0) or 9 (USB 3.x SuperSpeed).
// Frame: origin at the envelope centre: the centre of the opening across it, mid-depth of the receptacle body along
// it; +y away from the board (the tongue side), +z out of the receptacle face along the insertion axis, +x to the
// right looking into the opening. The envelope is the receptacle's outer extent: the face lip (flangeWidth across)
// and the body bodyDepth deep, from its back (z = -bodyDepth / 2) to the receptacle face (z = +bodyDepth / 2), where
// the opening is the mating face. The port moved the origin: it was at mid-depth of the cavity, so contacts() and
// matingFace() moved back by (bodyDepth - cavityDepth) / 2 together, the contacts unchanged against the mating face.
// The tongue fills y = 0 .. tongueThickness: its contact face lies on the opening's centre line (Figure 6-7 side
// view, Center Line of 5.12), so the tongue sits in the half away from the board, the interface's only asymmetry.
// Contacts: 1-4 on the tongue's contact face (y = 0) at the contact point, contactDepth from the back of the cavity,
// left to right at -outer, -inner, +inner, +outer offsets. 5-9 (9 contacts only) right to left, 5 at
// +superSpeedOuterSpan / 2 and a step of superSpeedInnerSpan / 2, so 7 sits on the centre line. SD-48406-001 does not
// dimension where 5-9 meet the plug: they were at the USB 2.0 contact point, where they would cross contacts 1 and 4,
// and the port moved them to flat pads on the tongue's root, superSpeedContactDepth from the back of the cavity, their
// faces contactThickness / 2 proud of the contact face (an estimate, see standard.json).
// Surface roles: shell (the steel shell, its face lip and the four retention springs), cavity (the cavity's walls,
// which line the opening, and its back wall: they read dark round the tongue), insert (the tongue, the part boards
// colour, and the insert's rear face at the back of the body), contact (contacts 1-9). Until the fix in place, the
// walls took the shell role and the back wall the insert role, so the opening read all in the tongue's colour; the
// fix is look-only, and a cavity needs no finish from the job.
// The detailed shape, after the earlier hand-built model's rearPort() and faceShape() (c1afc65 build.js), every
// number from standard.json:
// - the shell: the body behind the cavity as a solid ring round the insert, the walls round the cavity and the face
//   lip flangeDepth deep and flangeWidth across. SD-48406-001 is a double stack, so the single-port shell height is
//   the opening plus the side wall, (shellWidth - openingWidth) / 2, above and below; the lip stands
//   (flangeWidth - shellWidth) / 2 proud of it; the corner radius grows by each wall from the opening's R 0.64;
// - the cavity (node mating-face): its walls lining the opening from the back of the cavity to the face, and its back
//   wall closing the opening there;
// - the retention springs: two on the top wall and two on the bottom, latchSpringDepth into the opening (Figure 6-7
//   front view), at the contact point's depth as the side view draws the dimples, at a quarter of the opening width
//   either side of the centre line as the bottom view draws the V springs;
// - the insert: its rear face closing the opening at the back of the body, and the tongue, tongueWidth x
//   tongueThickness, tongueLength from the back of the cavity, with the tip chamfers of the side view and a slot
//   under each of contacts 1-4, springBow deep, from where the contact leaves the tongue to the tip;
// - contacts 1-4 as bowed springs contactWidth wide, springBow tall, centred on the contact face and the contact
//   point, so their upper half lies in the slot and the bow below; contacts 5-9 as flat pads.
import {THREE, box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, roundedRect} from '#shapes/profile.mjs';

const USB2 = 2 * 2;
const XYZ = 1 + 2;

// The depths along the insertion axis: the face, the back, the back of the cavity, the tongue tip, the USB 2.0
// contact point and the SuperSpeed pads.
function depths(d) {
  const face = d.bodyDepth / 2, cavity = face - d.cavityDepth;
  return {face, back: -face, cavity, tip: cavity + d.tongueLength, contact: cavity + d.contactDepth, superSpeed: cavity + d.superSpeedContactDepth};
}
// The single-port shell and lip sizes across the opening.
function sizes(d) {
  const wall = (d.shellWidth - d.openingWidth) / 2, lip = (d.flangeWidth - d.shellWidth) / 2;
  return {wall, lip, shellHeight: d.openingHeight + 2 * wall, flangeHeight: d.openingHeight + 2 * (wall + lip)};
}

export function contacts(dims, params) {
  const {outerContactOffset, innerContactOffset, superSpeedOuterSpan, superSpeedInnerSpan, contactThickness} = dims;
  const {contact, superSpeed} = depths(dims), count = params.contacts - USB2;
  const segment = (firstPosition, cols, x, stepX, y, z) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm: [x, y, z], colStepMm: [stepX, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [segment(1, 1, -outerContactOffset, 0, 0, contact), segment(2, 2, -innerContactOffset, 2 * innerContactOffset, 0, contact), segment(USB2, 1, outerContactOffset, 0, 0, contact)];
  if (count > 0) segments.push(segment(USB2 + 1, count, superSpeedOuterSpan / 2, -superSpeedInnerSpan / 2, -contactThickness / 2, superSpeed));
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * s.colStepMm[0], s.pin1Mm[1], s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => {
  const {flangeHeight} = sizes(d);
  return {min: [-d.flangeWidth / 2, -flangeHeight / 2, -d.bodyDepth / 2], max: [d.flangeWidth / 2, flangeHeight / 2, d.bodyDepth / 2]};
};

// The mating face: the opening in the receptacle face, datum A of Figure 6-7.
export const matingFace = d => ({min: [-d.openingWidth / 2, -d.openingHeight / 2, d.bodyDepth / 2], max: [d.openingWidth / 2, d.openingHeight / 2, d.bodyDepth / 2]});

// ---- Geometry helpers: front-view outlines are [x, y] point lists; side-view profiles are [z, y] ----
const area = o => o.reduce((sum, [x, y], i) => sum + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y, 0);
const ccw = o => (area(o) > 0 ? o : [...o].reverse());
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

// The tongue: one slab per stretch across it, slotted under contacts 1-4 from where the contact leaves the tongue to
// the tip, with the tip chamfers (the contact-side one only where there is no slot).
function tongue(d, z) {
  const half = d.tongueWidth / 2, slot = d.contactWidth / 2 + d.innerContactOffset, from = z.contact - d.springHalfLength;
  const centres = [-d.outerContactOffset, -d.innerContactOffset, d.innerContactOffset, d.outerContactOffset];
  const cuts = [-half, ...centres.flatMap(x => [x - slot / 2, x + slot / 2]), half];
  const top = [[z.tip, d.tongueThickness - d.tongueTopChamfer], [z.tip - d.tongueTopChamferRun, d.tongueThickness], [z.cavity, d.tongueThickness]];
  const plain = [[z.cavity, 0], [z.tip - d.tongueContactChamferRun, 0], [z.tip, d.tongueContactChamfer], ...top];
  const slotted = [[z.cavity, 0], [from, 0], [from, d.springBow], [z.tip, d.springBow], ...top];
  return cuts.slice(1).map((x1, i) => slab(i % 2 ? slotted : plain, cuts[i], x1));
}

// The four retention springs, each a wedge from its wall latchSpringDepth into the opening at the contact point.
function retentionSprings(d, z) {
  const reach = d.latchSpringLength / 2, wall = d.openingHeight / 2, x = d.openingWidth / (2 * 2);
  const wedge = sign => [[z.contact - reach, sign * wall], [z.contact, sign * (wall - d.latchSpringDepth)], [z.contact + reach, sign * wall]];
  return [-1, 1].flatMap(sign => [-x, x].map(cx => slab(wedge(sign), cx - d.latchSpringWidth / 2, cx + d.latchSpringWidth / 2)));
}

// The shell, the cavity (node mating-face: its walls and back wall), the retention springs and the insert. The shell
// ring behind the cavity holds the insert, whose rear face closes the opening at the back; only the cavity draws the
// back wall, so no insert face lies on it.
export function housing(d) {
  const z = depths(d), {wall, lip, shellHeight, flangeHeight} = sizes(d), lipBack = z.face - d.flangeDepth;
  const opening = roundedRect(0, 0, d.openingWidth, d.openingHeight, d.openingCornerRadius);
  const outer = roundedRect(0, 0, d.shellWidth, shellHeight, d.openingCornerRadius + wall);
  const flange = roundedRect(0, 0, d.flangeWidth, flangeHeight, d.openingCornerRadius + wall + lip);
  const shell = merge([prism(outer, [opening], z.back, z.cavity), walls(outer, z.cavity, lipBack, true), plate(flange, [outer], lipBack, false), walls(flange, lipBack, z.face, true), plate(flange, [opening], z.face, true)]);
  const insert = merge([plate(opening, [], z.back, false), ...tongue(d, z)]);
  return group('housing', [
    mesh('shell', shell, role('shell')),
    mesh('mating-face', merge([walls(opening, z.cavity, z.face, false), plate(opening, [], z.cavity, true)]), role('cavity')),
    mesh('retention-springs', merge(retentionSprings(d, z)), role('shell')),
    mesh('insert', insert, role('insert'))
  ]);
}

// Contacts 1-4 as bowed springs and 5-9 as flat pads, each centred on its contact position and tagged with it.
export function buildCore(d, params) {
  const half = d.springBow / 2, t = d.contactThickness, h = d.springHalfLength;
  const bow = zc => [[zc - h, half - t], [zc, -half], [zc + h, half - t], [zc + h, half], [zc, t - half], [zc - h, half]];
  const contact = p => {
    const [x, y, zc] = p.mm, geometry = p.position <= USB2
      ? slab(bow(zc), x - d.contactWidth / 2, x + d.contactWidth / 2)
      : box([d.superSpeedContactWidth, t, d.superSpeedContactLength], [x, y, zc]);
    return mesh('contact' + p.position, geometry, role('contact'), {featureType: 'contact', contactPosition: p.position});
  };
  return group('contacts', contacts(d, params).positions.map(contact));
}

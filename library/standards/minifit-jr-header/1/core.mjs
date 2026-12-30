// Mini-Fit Jr. vertical header (Molex SDA-44206-001): two rows at 4.20 mm, 8 or 24 circuits. Frame: origin at the
// centre of the housing's outer extent on the board's top surface, +y up out of the board (the insertion axis), +x
// along the housing length, +z across it towards the latch. The outer extent is the body with the latch
// latchProtrusion proud of its +z face and the circuit 1 rib ribRadius proud of its -x end, so the body's centre lies
// ribRadius / 2 along +x and latchProtrusion / 2 along -z from the origin (bodyX, bodyZ). Positions 1..cols are the
// row away from the latch (the drawing's rib marks circuit 1 at the corner of that row), along +x from pin 1 at -x;
// positions cols+1..2*cols are the latch-side row
// in the same direction, so cols+1 is beside 1 (row_major). Seen from the top with the latch at the top of the view,
// circuit 1 is at the bottom right, as the drawing's top view shows it; the ASUS manual draws ATX_PWR and CPU_12V_1
// the same way turned a quarter turn (latch on the right, pin 1 bottom left). The latch-side row is latchFaceToRow
// in from the latch-side face. The drawing gives no height for the contacts inside the cavities, so they are put
// at half the housing height, a stated convention.
// Surface roles: housing (the body with its cavity walls and lead-ins, and the circuit 1 rib), cavity (the floor of
// each cavity), latch (the latch ramp), pin (the square pins).
// The detailed shape, after the earlier hand-built model's power() (c1afc65 build.js), every number from
// standard.json (the cavity sizes, the pins and the latch's and rib's shapes are read off the drawing's views and
// labelled estimated there):
// - the body, housingLength x housingDepth with bodyCornerRadius corners, housingHeight tall, its top the mating
//   face; one cavity per position, cavityWidth square about the contact, with the 45 degree lead-in of the top view
//   (leadInWidth at the top face, so (leadInWidth - cavityWidth) / 2 deep). The polarized cavities have their two
//   corners on the side away from the latch (-z) chamfered by cavityChamferLeg, in the 24-circuit pattern the top
//   view draws (CAVITIES). The drawing shows no 8-circuit header, so the 8-circuit housing takes the 24-circuit
//   pattern's first four columns from the circuit 1 end, an estimate (contacts() keeps its keying unknown);
// - the floor of each cavity, where each pin stands: the pin's tip is pinTipBelowRim under the mating face and the
//   pin is centred on its contact (half the housing height), so the floor is as far below the contact as the tip is
//   above it;
// - the latch on the latch-side face (+z), latchWidth wide and centred on the length: a ramp from the mating face
//   out to its catch face latchLength below it, latchProtrusion proud of the face, as the top and end views draw it;
// - the rib that marks circuit 1, a half-round of ribRadius centred on the -x end face, ribToFace from the face away
//   from the latch (-z), the full height;
// - the envelope is that outer extent, centred on the origin;
// - each pin a square pinWidth post from the floor to its tip, with the swaged tip of profile.mjs squarePost(),
//   tagged as its contact. The tails below the board and the optional mounting pegs, whose end lugs stand outside the
//   body, are not drawn (44206-0002 and -0006 are the pegless parts).
import {THREE, cylinder, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, roundedRect, squarePost} from '#shapes/profile.mjs';

// The cavity polarization the top view draws, by circuit count: the drawing shows the 24-circuit header only, so
// the 8-circuit pattern is unknown.
const CAVITIES = {
  '24': 'cavity shapes by position, 1-12: S C C S S C C S S C C S; 13-24: C S S C C S S C C S S C (S square, C with its two corners on the side away from the latch chamfered)'
};
const span = (count, pitch) => (count - 1) * pitch;
// The body's centre in the frame: the origin is the centre of the outer extent, the latch and the rib included.
const bodyX = d => d.ribRadius / 2, bodyZ = d => -d.latchProtrusion / 2;
const bodyLength = (d, {cols}) => span(cols, d.pitch) + d.housingLengthOverSpan;
const latchRowZ = d => bodyZ(d) + d.housingDepth / 2 - d.latchFaceToRow;

export function contacts(d, {rows, cols}) {
  const pin1Mm = [bodyX(d) - span(cols, d.pitch) / 2, d.housingHeight / 2, latchRowZ(d) - span(rows, d.pitch)];
  const positions = Array.from({length: rows * cols}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + (i % cols) * d.pitch, pin1Mm[1], pin1Mm[2] + Math.floor(i / cols) * d.pitch]}));
  return {positions, populated: positions.length, rows, cols, missing: [], numbering: 'row_major', pitchMm: {row: d.pitch, col: d.pitch}, pin1Mm, keying: CAVITIES[String(rows * cols)] ?? 'unknown'};
}

// The outer extent: the body, the latch latchProtrusion proud of its +z face and the circuit 1 rib ribRadius proud of
// its -x end. The end lugs of the optional mounting pegs are not drawn (the pegless parts).
export const envelope = (d, params) => {
  const x = bodyLength(d, params) / 2, z = d.housingDepth / 2;
  return {min: [bodyX(d) - x - d.ribRadius, 0, bodyZ(d) - z], max: [bodyX(d) + x, d.housingHeight, bodyZ(d) + z + d.latchProtrusion]};
};

// The mating face: the top of the body, where the plug enters the cavities.
export const matingFace = (d, params) => {
  const x = bodyLength(d, params) / 2, z = d.housingDepth / 2;
  return {min: [bodyX(d) - x, d.housingHeight, bodyZ(d) - z], max: [bodyX(d) + x, d.housingHeight, bodyZ(d) + z]};
};

// The 24-circuit cavity pattern of the top view by row, from the circuit 1 end along +x: S square, C chamfered. The
// row away from the latch first. Fewer columns take the first ones (an estimate for 8 circuits).
const PATTERN = ['SCCSSCCSSCCS', 'CSSCCSSCCSSC'];
const chamferedAt = (row, col) => PATTERN[row][col] === 'C';

// A cavity outline about (x, z), w across, as [x, z] points from the +z, -x corner round by -z; a chamfered one has
// its two -z corners cut at 45 degrees by leg c. A bore and its lead-in list the same corners, so they pair up.
function outline(x, z, w, c, chamfered) {
  const h = w / 2;
  if (!chamfered) return [[x - h, z + h], [x - h, z - h], [x + h, z - h], [x + h, z + h]];
  return [[x - h, z + h], [x - h, z - h + c], [x - h + c, z - h], [x + h - c, z - h], [x + h, z - h + c], [x + h, z + h]];
}

// The cavities, each with its contact position, its bore (cavityWidth) and its lead-in at the top face (leadInWidth;
// moving a 45 degree chamfer out by s lengthens its leg by s (2 - sqrt 2)).
function cavities(d, params) {
  const s = (d.leadInWidth - d.cavityWidth) / 2;
  return contacts(d, params).positions.map(p => {
    const i = p.position - 1, chamfered = chamferedAt(Math.floor(i / params.cols), i % params.cols), [x, , z] = p.mm;
    return {p, centre: [x, z], bore: outline(x, z, d.cavityWidth, d.cavityChamferLeg, chamfered), leadIn: outline(x, z, d.leadInWidth, d.cavityChamferLeg + s * (2 - Math.SQRT2), chamfered)};
  });
}

// The pin's tip and the cavity floor: the pin is centred on its contact.
const tipY = d => d.housingHeight - d.pinTipBelowRim;
const floorY = (d, params) => 2 * contacts(d, params).pin1Mm[1] - tipY(d);

// The lead-in of one cavity: the band from its bore at y0 up to its lead-in outline at y1, each triangle wound to face
// the cavity's axis.
function leadInBand({bore, leadIn, centre}, y0, y1) {
  const at = ([x, z], y) => [x, y, z], positions = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const facingAxis = (a, b, c) => {
    const u = sub(b, a), v = sub(c, a), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    return n[0] * (centre[0] - a[0]) + n[2] * (centre[1] - a[2]) >= 0 ? [...a, ...b, ...c] : [...a, ...c, ...b];
  };
  bore.forEach((point, i) => {
    const j = (i + 1) % bore.length, a = at(point, y0), b = at(bore[j], y0), c = at(leadIn[j], y1), e = at(leadIn[i], y1);
    positions.push(...facingAxis(a, b, c), ...facingAxis(a, c, e));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 2 + 1));
  geometry.computeVertexNormals();
  return geometry;
}

// The latch ramp's side-view profile as [z, y] points: from the mating face at the latch-side face out to the catch
// face latchLength below it, latchProtrusion proud, and back to the face.
function latchRamp(d) {
  const face = bodyZ(d) + d.housingDepth / 2, top = d.housingHeight;
  const profile = [[face, top], [face + d.latchProtrusion, top - d.latchLength], [face, top - d.latchLength]];
  // extrude() rises along +y, so the profile is laid out as [-y, z] and turned a quarter about z, which takes the
  // extrusion onto +x and -x onto +y (as fan-header-4p@1 draws its wall).
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], bodyX(d) - d.latchWidth / 2, d.latchWidth);
  geometry.rotateZ(-Math.PI / 2);
  return mesh('latch', geometry, role('latch'));
}

// The circuit 1 rib: a half-round centred on the -x end face, ribRadius proud.
function rib(d, params) {
  const end = bodyX(d) - bodyLength(d, params) / 2;
  return mesh('circuit-1-rib', cylinder({radius: d.ribRadius, height: d.housingHeight, center: [end, d.housingHeight / 2, bodyZ(d) - d.housingDepth / 2 + d.ribToFace]}), role('housing'));
}

// The body (the node mating-face, its top the mating face) with its cavity walls, lead-ins and floors, the latch and
// the circuit 1 rib.
export function housing(d, params) {
  const body = roundedRect(bodyX(d), bodyZ(d), bodyLength(d, params), d.housingDepth, d.bodyCornerRadius);
  const list = cavities(d, params), rimDepth = (d.leadInWidth - d.cavityWidth) / 2, below = d.housingHeight - rimDepth;
  const walls = mesh('cavity-walls', extrude(body, list.map(c => c.bore), 0, below), role('housing'));
  const rim = mesh('rim', extrude(body, list.map(c => c.leadIn), below, rimDepth), role('housing'));
  const leadIns = mesh('lead-ins', merge(list.map(c => leadInBand(c, below, d.housingHeight))), role('housing'));
  const floors = mesh('cavity-floors', merge(list.map(c => extrude(c.bore, [], 0, floorY(d, params)))), role('cavity'));
  return group('housing', [group('mating-face', [walls, rim, leadIns, floors]), latchRamp(d), rib(d, params)]);
}

// The pins, square with swaged tips, from the cavity floor to pinTipBelowRim under the mating face, each tagged with
// its contact position.
export function buildCore(d, params) {
  const bottom = floorY(d, params), top = tipY(d);
  return group('contacts', contacts(d, params).positions.map(p => mesh('pin' + p.position, squarePost(p.mm[0], p.mm[2], bottom, top, d.pinWidth), role('pin'), {featureType: 'contact', contactPosition: p.position})));
}

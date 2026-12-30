// Serial ATA 7-circuit signal plug, right angle, with shroud (Molex SD-47080-001): seven blade contacts at 1.27 mm
// under an L-shaped tongue, the mating face perpendicular to the board. The long (first-mate) blades are circuits
// 1, 4 and 7 (bottom view, SECTION B-B), the short ones 2, 3, 5 and 6 (SECTION C-C). Every number comes from
// standard.json dimensions.
// Frame: inserted from the side, insertion axis +z, the mating face facing +z. +y up, away from the board; +x to the
// right as seen looking into the mating face with the board below (the front view). The L leg of the tongue is at
// -x, and circuit 1 at the +x end (sheet 2). The envelope is centred on the origin in x, y and z, so the board's top
// surface is at y = -housingHeight / 2.
// Surface roles: housing (the shroud, the rear block, the foot and the tongue), cavity (the solid behind the cavity,
// whose face is the cavity's back wall), contact (the blades), pin (the solder tails).
// The detailed shape, after the earlier hand-built model's sata() (c1afc65 build.js), every number from standard.json:
// - the shroud, housingHeight tall, from the mating face back to shroudLength: a top wall topWall thick with the two
//   latch windows of the top view (latchWindowWidth wide, latchWindowSpan over their outer edges, centred on
//   circuit 4, latchWindowLength long and ending at the cavity rear), the left wall from the body's left face to
//   cavityLeftToTongue beyond the tongue's L-leg end, the right wall from cavityRightToTongue beyond its other end,
//   with the rounded side pocket of the front view (sidePocketDepth into the wall, sidePocketHeight tall, centred on
//   the tongue's mid-height, drawn square), and the two corner steps under the top wall (cornerStepDepth deep, the
//   left one from the left wall to above the L-leg end, the right one from rightStepFromTongue beyond the tongue to
//   the right wall). The cavity, cavityDepth deep, is open at the bottom down to the board, as the bottom view
//   shows it; behind it the shroud is solid;
// - the foot along the left face at the board, footWidth wide and footHeight tall, the full depth (the front and
//   top views);
// - the rear block behind the shroud, its side profile from SECTION B-B: a step down to the top wall's underside
//   at shroudLength, a slope down to rearHeight at slopeEnd, flat to the rear face. Between the peg towers a slot for
//   the solder tails, open at the top and the back, runs from the rear face to combDepth, half a pitch beyond the
//   outer contacts (the top view); the comb wall in front of it follows the same slope;
// - the L-shaped tongue, the node mating-face, from the cavity rear to the mating face: the bar tongueWidth wide,
//   from its top down to the blades' back, and the leg legWidth wide down to the foot of the L;
// - each blade bladeWidth wide and bladeThickness thick, centred on the contact surface tongueTopToContact under the
//   tongue's top (contacts()), from the cavity rear to its tip (groundContactLength or signalContactLength from the
//   cavity rear). Its last bladeThickness, centred on the tip, is the mesh tagged as the contact, so the tagged
//   mesh's centre is the contact position. The tail runs back from the cavity rear at the blade's height, turns
//   down to the board half-way along the tail slot (SECTION B-B draws the bend about there) and runs on along the
//   board to the rear face, tailWidth wide.
import {box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude, rectangle} from '#shapes/profile.mjs';

const frame = ({housingWidth, housingHeight, housingDepth, tongueWidth, tongueToRightFace, tongueTopHeight, tongueHeight}) => {
  const right = housingWidth / 2 - tongueToRightFace, top = tongueTopHeight - housingHeight / 2;
  return {right, left: right - tongueWidth, centre: right - tongueWidth / 2, top, bottom: top - tongueHeight, front: housingDepth / 2};
};

export function contacts(dims) {
  const {pitch, contactSpan, contactToTongueCentre, tongueTopToContact, cavityDepth, groundContactLength, signalContactLength} = dims, f = frame(dims);
  const count = Math.round(contactSpan / pitch) + 1, circuit1X = f.centre - contactToTongueCentre + contactSpan, y = f.top - tongueTopToContact;
  // Every third circuit from circuit 1 is a long blade; each contact sits at its blade tip, so each is its own segment.
  const tip = position => f.front - cavityDepth + ((position - 1) % (2 + 1) === 0 ? groundContactLength : signalContactLength);
  const segments = Array.from({length: count}, (_, i) => ({firstPosition: i + 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm: [circuit1X - i * pitch, y, tip(i + 1)], colStepMm: [-pitch, 0, 0], rowStepMm: [0, 0, 0]}));
  const positions = segments.map(s => ({position: s.firstPosition, mm: [...s.pin1Mm]}));
  return {positions, populated: positions.length, missing: [], segments};
}

export function envelope({housingWidth, housingHeight, housingDepth}) {
  return {min: [-housingWidth / 2, -housingHeight / 2, -housingDepth / 2], max: [housingWidth / 2, housingHeight / 2, housingDepth / 2]};
}

// The front face of the L-shaped tongue: the full tongue width, from its top to the foot of the L leg.
export function matingFace(dims) {
  const f = frame(dims);
  return {min: [f.left, f.bottom, f.front], max: [f.right, f.top, f.front]};
}

// An axis-aligned box from corner lo to corner hi.
const span = (lo, hi) => box([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]);
// A front-view outline of [x, y] points extruded along +z from z0 to z1: extrude() rises along +y, so the outline is
// laid out as [x, -y] and turned a quarter about x, which takes the extrusion onto +z.
function alongZ(outline, z0, z1) {
  const geometry = extrude(outline.map(([x, y]) => [x, -y]), [], z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
// A side profile of [z, y] points extruded along +x from x0 to x1: laid out as [-y, z] and turned a quarter about z.
function alongX(profile, x0, x1) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, x1 - x0);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}
// One mesh of several pieces, each made non-indexed so that boxes and extrusions merge.
const solid = (name, pieces, surface) => mesh(name, merge(pieces.map(g => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.clearGroups();
  return flat;
})), role(surface));

// The places every part is drawn from.
function layout(d) {
  const f = frame(d), y0 = -d.housingHeight / 2, top = d.housingHeight / 2, rear = -d.housingDepth / 2, right = d.housingWidth / 2;
  const circuit1 = f.centre - d.contactToTongueCentre + d.contactSpan, contact = f.top - d.tongueTopToContact;
  return {
    f, y0, top, rear, right, circuit1, contact,
    bodyLeft: -d.housingWidth / 2 + d.footWidth,
    under: top - d.topWall,
    cavityRear: f.front - d.cavityDepth,
    shroudRear: f.front - d.shroudLength,
    cavityLeft: f.left - d.cavityLeftToTongue,
    cavityRight: f.right + d.cavityRightToTongue,
    tongueUnder: contact + d.bladeThickness / 2,
    combLeft: circuit1 - d.contactSpan - d.pitch / 2,
    combRight: circuit1 + d.pitch / 2,
    combFront: f.front - d.combDepth
  };
}

// The shroud: the top wall with its latch windows, the side walls with the side pocket, the corner steps and the
// solid back behind the cavity.
function shroud(d, p) {
  const {f, y0, top, right, bodyLeft, under, cavityRear, shroudRear, cavityLeft, cavityRight} = p;
  const middle = p.circuit1 - d.contactSpan / 2, windowOffset = (d.latchWindowSpan - d.latchWindowWidth) / 2, windowZ = cavityRear + d.latchWindowLength / 2;
  const windows = [-1, 1].map(side => rectangle(middle + side * windowOffset, windowZ, d.latchWindowWidth, d.latchWindowLength));
  const topWall = extrude(rectangle((bodyLeft + right) / 2, (shroudRear + f.front) / 2, right - bodyLeft, d.shroudLength), windows, under, d.topWall);
  const pocket = (f.top + f.bottom) / 2, pocketLow = pocket - d.sidePocketHeight / 2, pocketHigh = pocket + d.sidePocketHeight / 2, step = under - d.cornerStepDepth;
  const back = mesh('cavity-back', span([cavityLeft, y0, shroudRear], [cavityRight, under, cavityRear]), role('cavity'));
  return group('shroud', [back, solid('shroud-walls', [
    topWall,
    span([bodyLeft, y0, shroudRear], [cavityLeft, under, cavityRear]),
    span([cavityRight, y0, shroudRear], [right, under, cavityRear]),
    span([bodyLeft, y0, cavityRear], [cavityLeft, under, f.front]),
    span([cavityRight, y0, cavityRear], [right, pocketLow, f.front]),
    span([cavityRight + d.sidePocketDepth, pocketLow, cavityRear], [right, pocketHigh, f.front]),
    span([cavityRight, pocketHigh, cavityRear], [right, under, f.front]),
    span([cavityLeft, step, cavityRear], [f.left, under, f.front]),
    span([f.right + d.rightStepFromTongue, step, cavityRear], [cavityRight, under, f.front])
  ], 'housing')]);
}

// The rear block: the peg towers to the rear face and the comb wall in front of the tail slot, on the side profile
// of SECTION B-B; the foot along the left face.
function rearBlock(d, p) {
  const {f, y0, rear, right, bodyLeft, under, shroudRear, combLeft, combRight, combFront} = p;
  const low = y0 + d.rearHeight, slopeRear = f.front - d.slopeEnd;
  const combHeight = under + (low - under) * (d.combDepth - d.shroudLength) / (d.slopeEnd - d.shroudLength);
  const tower = [[shroudRear, y0], [shroudRear, under], [slopeRear, low], [rear, low], [rear, y0]];
  const comb = [[shroudRear, y0], [shroudRear, under], [combFront, combHeight], [combFront, y0]];
  return solid('rear-block', [
    alongX(tower, bodyLeft, combLeft),
    alongX(comb, combLeft, combRight),
    alongX(tower, combRight, right),
    span([-d.housingWidth / 2, y0, rear], [bodyLeft, y0 + d.footHeight, f.front])
  ], 'housing');
}

// The L-shaped tongue, the node mating-face: the bar down to the blades' back, the leg down to the foot of the L.
function tongue(d, p) {
  const {f, cavityRear, tongueUnder} = p, leg = f.left + d.legWidth;
  const outline = [[f.left, f.bottom], [leg, f.bottom], [leg, tongueUnder], [f.right, tongueUnder], [f.right, f.top], [f.left, f.top]];
  return mesh('mating-face', alongZ(outline, cavityRear, f.front), role('housing'));
}

// The shroud, the rear block and the tongue.
export function housing(d) {
  const p = layout(d);
  return group('housing', [shroud(d, p), rearBlock(d, p), tongue(d, p)]);
}

// Each blade under the tongue, its tip tagged as the contact, and its solder tail.
export function buildCore(d) {
  const p = layout(d), t = d.bladeThickness, bend = (p.combFront + p.rear) / 2;
  const parts = contacts(d).positions.flatMap(c => {
    const [x, y, tip] = c.mm, w = d.bladeWidth, tail = d.tailWidth / 2;
    return [
      mesh('blade' + c.position, span([x - w / 2, y - t / 2, p.cavityRear], [x + w / 2, y + t / 2, tip - t / 2]), role('contact')),
      mesh('contact' + c.position, box([w, t, t], [x, y, tip]), role('contact'), {featureType: 'contact', contactPosition: c.position}),
      solid('tail' + c.position, [
        span([x - tail, y - t / 2, bend - t / 2], [x + tail, y + t / 2, p.cavityRear]),
        span([x - tail, p.y0, bend - t / 2], [x + tail, y - t / 2, bend + t / 2]),
        span([x - tail, p.y0, p.rear], [x + tail, p.y0 + t, bend - t / 2])
      ], 'pin')
    ];
  });
  return group('contacts', parts);
}

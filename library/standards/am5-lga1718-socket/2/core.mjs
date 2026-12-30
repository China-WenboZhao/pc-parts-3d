// AMD Socket AM5 (LGA 1718): a zero insertion force land grid array socket for a 40 x 40 mm package, in its steel load
// frame with the hinged load plate and the wire lever (the Socket Actuation Mechanism). The 1718 spring contacts sit
// on the AM5 pin map's lattice (Socket AM5 pinmap.svg: 44 rows A to BD, 41 columns, one pitch both ways); the pin
// map gives no pitch in mm and no socket drawing could be fetched, so the pitch and every socket size are estimates
// labelled unknown in standard.json. Every number comes from standard.json dimensions.
// Frame: origin at the contact field's centre on the board's top surface; +y up out of the board, the way the
// package goes in (the insertion axis). The pin map seen from above (its Top View, the mirror of its default Bottom
// View): columns 1 to 41 from +x to -x, rows A to BD from -z to +z; the load plate hinges at -z and latches at +z.
// The envelope is centred in x and z on the load frame, from the board to the lever's handle in y.
// Positions: one row-major grid of 44 x 41 cells, position = row index (A 0, B 1 ... BD 43; I, O, Q, S, X, Z not
// used) x 41 + column. The cells without a land are missing positions, after the pin map: rows A and BD leave out
// columns 1, 2, 40 and 41, the centre column and the edge gap (edgeGapNear to edgeGapFar from the centre towards
// column 1); rows B and BC columns 1, 2, 40 and 41; from row C inwards the rows alternate, every column but the centre
// one (C, E ... AA) and columns 2 to 40 (D, F ... Y), mirrored about the middle of the field (AB and AC both 2 to 40).
// Surface roles: housing (the moulded body: its floor, the node mating-face, and its walls round the package cavity),
// contact (the spring contacts: the tagged tips and their arms), shell (the steel load frame with its rails and
// screws, the load plate, the lever).
// The detailed shape, after the earlier hand-built model's socket() (c1afc65 build.js: the body, the load plate with
// its opening, the seating field, the lever rod), every number from standard.json:
// - the body, bodySize square, with the package cavity (packageSize plus cavityClearance each side) down to its floor
//   (floorHeight) and its walls up to housingHeight;
// - each contact a spring arm rising along +z from the floor over armLength to its tip contactRise above the floor;
//   the tip, contactWidth across and contactThickness thick, is the tagged contact, and shows through the load
//   plate's opening;
// - the load frame round the body, frameWidth x frameDepth with rounded corners, frameThickness on the board, its
//   two side rails (railWidth) up to the load plate, and its four screws at the corners;
// - the closed load plate on the rails (plateBottom, plateThickness), plateWidth x plateDepth with the opening over
//   the field (openingWidth x openingDepth), two hinge lugs at its -z edge and the latch tongue at its +z edge;
// - the lever along the leverSide rail (column1: +x, column41: -x), cranked in over the plate at its pivot (-z) end
//   and its handle bent up past the plate's +z edge.
// The socket's solder balls, the backplate and the cooler's retention brackets are not part of this standard.
import {box, cylinder, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude, rectangle, roundedRect, rod} from '#shapes/profile.mjs';

function lattice(d) {
  const cols = Math.round(d.fieldColumnsSpan / d.pitch) + 1, rows = Math.round(d.fieldRowsSpan / d.pitch) + 1;
  return {cols, rows, centre: (cols + 1) / 2, near: Math.round(d.edgeGapNear / d.pitch), far: Math.round(d.edgeGapFar / d.pitch)};
}
// Whether the pin map has a land in row r (0 for A) and column c (1 to cols).
function land(g, r, c) {
  const m = Math.min(r, g.rows - 1 - r), corner = c <= 2 || c > g.cols - 2, fromCentre = g.centre - c;
  if (m === 0) return !(corner || c === g.centre || (fromCentre >= g.near && fromCentre <= g.far));
  if (m === 1) return !corner;
  return m % 2 ? c !== 1 && c !== g.cols : c !== g.centre;
}
const tipHeight = d => d.floorHeight + d.contactRise;

export function contacts(d) {
  const g = lattice(d), pin1Mm = [((g.cols - 1) * d.pitch) / 2, tipHeight(d), (-(g.rows - 1) * d.pitch) / 2];
  const segments = [{firstPosition: 1, rows: g.rows, cols: g.cols, numbering: 'row_major', pin1Mm, colStepMm: [-d.pitch, 0, 0], rowStepMm: [0, 0, d.pitch]}];
  const positions = [], missing = [];
  for (let r = 0; r < g.rows; r++) for (let c = 1; c <= g.cols; c++) {
    const position = r * g.cols + c;
    if (land(g, r, c)) positions.push({position, mm: [pin1Mm[0] - (c - 1) * d.pitch, pin1Mm[1], pin1Mm[2] + r * d.pitch]});
    else missing.push(position);
  }
  return {positions, populated: positions.length, missing, segments};
}

const leverTop = d => d.plateBottom + d.leverRadius + d.leverRise + d.leverRadius;
export function envelope(d) {
  return {min: [-d.frameWidth / 2, 0, -d.frameDepth / 2], max: [d.frameWidth / 2, Math.max(leverTop(d), d.plateBottom + d.plateThickness), d.frameDepth / 2]};
}

// The seat: the body's floor across the package cavity, where the package's substrate rests.
export function matingFace(d) {
  const half = d.packageSize / 2 + d.cavityClearance;
  return {min: [-half, d.floorHeight, -half], max: [half, d.floorHeight, half]};
}

// ---- The detailed shape ----

// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));
// A side-view profile [[z, y], ...] extruded along +x from x0, width wide: laid out as [-y, z] and turned a quarter
// about z, which takes the extrusion onto +x and -x onto +y.
function sidePrism(profile, x0, width) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, width);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

// The body with its floor (mating-face), the load frame with its rails and screws, the closed load plate, the lever.
export function housing(d, {leverSide = 'column1'} = {}) {
  const cavity = d.packageSize + 2 * d.cavityClearance, frameHole = d.bodySize + 2 * d.frameGap, side = leverSide === 'column1' ? 1 : -1;
  const floor = mesh('mating-face', extrude(rectangle(0, 0, cavity, cavity), [], 0, d.floorHeight), role('housing'));
  const body = mesh('body', extrude(rectangle(0, 0, d.bodySize, d.bodySize), [rectangle(0, 0, cavity, cavity)], 0, d.housingHeight), role('housing'));
  const railX = d.frameWidth / 2 - d.railWidth, plateZ = d.plateDepth / 2, plateTop = d.plateBottom + d.plateThickness;
  const frame = [extrude(roundedRect(0, 0, d.frameWidth, d.frameDepth, d.plateCorner), [rectangle(0, 0, frameHole, frameHole)], 0, d.frameThickness)];
  for (const k of [-1, 1]) {
    const [a, b] = k > 0 ? [railX, d.frameWidth / 2] : [-d.frameWidth / 2, -railX];
    frame.push(span([a, d.frameThickness, -plateZ], [b, d.plateBottom, plateZ]).toNonIndexed());
    for (const j of [-1, 1]) frame.push(cylinder({radius: d.screwRadius, height: d.screwHeight, center: [k * (d.frameWidth / 2 - d.screwInset), d.frameThickness + d.screwHeight / 2, j * (d.frameDepth / 2 - d.screwInset)]}).toNonIndexed());
  }
  const plate = [extrude(roundedRect(0, 0, d.plateWidth, d.plateDepth, d.plateCorner), [roundedRect(0, 0, d.openingWidth, d.openingDepth, d.openingCorner)], d.plateBottom, d.plateThickness)];
  plate.push(span([-d.tongueWidth / 2, d.plateBottom, plateZ - d.plateCorner], [d.tongueWidth / 2, plateTop, plateZ + d.tongueLength]).toNonIndexed());
  for (const k of [-1, 1]) {
    const x = (k * d.plateWidth) / (2 * 2);
    plate.push(span([x - d.hingeWidth / 2, d.frameThickness, -plateZ - d.hingeLength], [x + d.hingeWidth / 2, plateTop, -plateZ + d.plateCorner]).toNonIndexed());
  }
  const leverX = d.frameWidth / 2 - d.railWidth / 2, y = d.plateBottom + d.leverRadius;
  const lever = rod([[side * (leverX - d.leverCrank), y, -plateZ], [side * leverX, y, -plateZ], [side * leverX, y, plateZ], [side * leverX, y + d.leverRise, plateZ + d.leverRun]], d.leverRadius);
  return group('socket', [floor, body, mesh('load-frame', merge(frame), role('shell')), mesh('load-plate', merge(plate), role('shell')), mesh('lever', lever, role('shell'))]);
}

// Each contact's tip, tagged, and behind it (towards -z) its arm rising from the floor.
export function buildCore(d) {
  const t = d.contactThickness, w = d.contactWidth, tips = [], arms = [];
  for (const p of contacts(d).positions) {
    const [x, y, z] = p.mm;
    tips.push(mesh('contact' + p.position, box([w, t, w], p.mm), role('contact'), {featureType: 'contact', contactPosition: p.position}));
    arms.push(sidePrism([[z - d.armLength, d.floorHeight], [z - w / 2, y - t / 2], [z - w / 2, y + t / 2], [z - d.armLength, d.floorHeight + t]], x - w / 2, w));
  }
  return group('contacts', [...tips, mesh('springs', merge(arms), role('contact'))]);
}

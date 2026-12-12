// AMD Socket AM5 (LGA 1718), version 3: a zero insertion force land grid array socket for a 40 x 40 mm package, in
// its steel load frame with the hinged load plate and the wire lever (the Socket Actuation Mechanism). The 1718 spring
// contacts follow the AM5 pin map (Socket AM5 pinmap.svg: 44 rows A to BD, 41 columns). The map gives no pitch in mm
// and no socket drawing could be fetched, so the pitch and every socket size are estimates labelled unknown in
// standard.json. Every number comes from standard.json dimensions; the counts are params.
//
// The field, read from the pin map. Its rows alternate 40 sites (every column but the centre one, 21) and 39 sites
// (columns 2 to 40): a staggered field drawn on a square grid. The 40 sit half a pitch either side of the centre and
// the 39 on whole pitches, so alternate rows are offset by half a pitch (a hexagonal field, rowPitch apart); the
// grid cells the map leaves empty for that (the centre column on the offset rows, columns 1 and 41 on the others)
// are no sites at all. Rows AB and AC, the middle two, both hold 39: the two halves of 22 rows mirror each other,
// about a rib across the field between AB and AC (ribGap apart). The sites without a land, the missing positions,
// are the real gaps: rows A and BD leave out columns 16 to 19 (the key tabs) and the corner columns 1, 2, 40 and 41,
// rows B and BC columns 2 and 40.
//
// Frame: origin at the centre of the socket's footprint (the load frame with the lever outside it) on the board's
// top surface; +y up out of the board, the way the package goes in (the insertion axis). Seen from above, as in a
// board's top photo:
// - the lever's arm runs along the +x side, outside the load frame; its axle, with the cam over the load plate's
//   tongue, runs along the +z end, on the frame inside its edge, and its handle, hooked out and up, is at the -z end,
//   where the load plate hinges;
// - the pin map's rows run across the lever, along x: row A at the hinge end (-z), row BD at the cam end (+z), the
//   rib between AB and AC across the field and the load plate window's two notches at the rib's ends;
// - column 1 is on the side away from the lever (-x), column 41 on the lever side (+x);
// - pin 1, A1 (the corner site; its land is left out), is the hinge-end corner away from the lever (-x, -z), under
//   the load plate's triangle; the row A and BD key tabs sit towards column 1, left of the field's centre.
// That is the pin map as the SVG opens (class b0: column 1 on the left, row A at the top), unmirrored; version 2 took
// it for the bottom view and mirrored it. The pin map itself agrees: the memory channel lands (columns 23 to 40)
// face the lever side, where boards put the DIMM slots, and the DisplayPort and USB lands lie by row A. The top
// photos of two AM5 boards (their jobs' evidence) show the same: the triangle, the key tabs, the notches and the rib,
// and a staggered contact pattern whose rows run across the lever. So does the ASUS ROG STRIX B850-A manual (E27312
// p.38, step 3). Do not re-mirror it from the SVG's "Bottom View" label.
// The contact field is centred on the load frame. The lever's arm and handle stand out past the frame's +x edge, so
// the field sits off the origin towards -x (fieldCentre()); in z the frame's two ends bound the footprint, the axle
// and the handle inside them, so the field is on the origin's z. Hence the sizes that set how far the lever stands
// out (leverGap, leverRadius, hookOut, hookRun, hookRise) set the frame and move the contacts: a job may not
// override them. The frame's own sizes leave the field centred and may be overridden.
// Positions: the sites numbered in reading order, row A first (rows A to BD; I, O, Q, S, X, Z not used), each row
// from its lowest column: 40 sites in the offset rows (A, C ... AA, AD ... BD), 39 in the others (B, D ... AB, AC ...
// BC), 1738 in all. A1 is position 1 and BD41 position 1738; 1718 hold a land and 20 are missing. contacts() gives a
// segment for each run of sites: one a row, two for an offset row (columns 1 to 20 and 22 to 41).
// Surface roles: housing (the moulded body: its floor, the node mating-face; its walls round the package cavity, the
// rib and the two key tabs), contact (the spring contacts: the tagged tips and their arms), shell (the steel load
// frame with its rails, hinge seat, axle clips and lever retention tab, the four frame screws, the load plate with
// its triangle, the lever), cavity (the screws' Torx recesses and the hinge pockets under the load plate's hinge
// slots). The stamped steel parts' edges (frame, plate, triangle) are chamfered by edgeBevel and the screw heads by
// screwChamfer, so their outlines show from above.
// The detailed shape, every number from standard.json:
// - the body, bodySize square, with the package cavity (packageSize plus cavityClearance each side) down to its floor
//   (floorHeight) and its walls up to housingHeight; the rib across the field between rows AB and AC (ribWidth, up
//   to the contact tips); a key tab at the row A and BD edges over columns 16 to 19, up to housingHeight;
// - each contact a spring arm rising from the floor over armLength, away from the rib (along -z in rows A to AB, +z
//   in AC to BD), to its tip contactRise above the floor; the tip, contactWidth across and contactThickness thick,
//   is the tagged contact and shows through the load plate's window;
// - the load frame round the body, frameWidth x frameDepth with rounded corners, frameThickness on the board, its
//   two side rails (railWidth) up to the load plate, its hinge seat under the plate's hinge end, its two axle clips
//   (clipX either side of the cam, clipWidth across and in from the +z edge, round the axle) and the retention tab
//   over the lever arm (retentionInset from the -z end);
// - four Torx frame screws on the frame (screwSpanX x screwSpanZ apart), each head with its hexalobular recess
//   (torxLobes lobes across torxOuter and torxInner, torxDepth deep);
// - the closed load plate on the rails (plateBottom, plateThickness): its middle part plateWidth x plateDepth with
//   the window (openingWidth x openingDepth) and the window's two notches (notchLength, notchDepth) at the rib's
//   ends; its two ends (endWidth wide, endLength long) between the screws, which leaves a cut-out round each screw;
//   the hinge end's two slots (hingeSlotX either side, over the hinge pockets) and, at the cam end, the tongue under
//   the cam; the pin-1 triangle (markSize, markHeight) beside the window's A1 corner, its right-angle corner markInset
//   in from the window's -x edge and its lower point markGap past the window's -z edge;
// - the lever: the axle axleInset inside the frame's +z edge at leverHeight, on the frame and through its clips, from
//   the -x side to the +x corner, with the cam (camWidth, camRamp, camDepth) cranked in over the tongue; the arm
//   leverGap outside the frame's +x edge to hookStart from the -z end, and the handle hooked out (hookOut), up
//   (hookRise) and on (hookRun).
// The socket's solder balls, the backplate and the cooler's retention brackets are not part of this standard.
import {THREE, box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {extrude, rectangle, roundedRect, circle, rod} from '#shapes/profile.mjs';

// ---- The pin map ----

const lattice = p => ({rows: p.rows, cols: p.cols, centre: (p.cols + 1) / 2, half: p.rows / 2, keyFrom: p.keyColumnFirst, keyTo: p.keyColumnLast});
// How far row r is from the nearer edge row (A or BD): 0 for A and BD, 1 for B and BC.
const depthOf = (g, r) => Math.min(r, g.rows - 1 - r);
// The offset rows, which skip the centre column: A, C ... AA and AD ... BD.
const offsetRow = (g, r) => depthOf(g, r) % 2 === 0;
// Whether the pin map has a land in row r (0 for A) and column c (1 to cols).
function land(g, r, c) {
  const m = depthOf(g, r), corner = c <= 2 || c > g.cols - 2;
  if (m === 0) return !(corner || c === g.centre || (c >= g.keyFrom && c <= g.keyTo));
  if (m === 1) return !corner;
  return m % 2 ? c !== 1 && c !== g.cols : c !== g.centre;
}
// Row r's line in z about the field centre: each half's rows rowPitch apart, rows AB and AC ribGap apart.
const rowZ = (d, g, r) => (r < g.half ? -d.ribGap / 2 - (g.half - 1 - r) * d.rowPitch : d.ribGap / 2 + (r - g.half) * d.rowPitch);
// Column c's x in row r about the field centre: whole pitches from the centre column, or, on an offset row, which
// skips the centre column, half a pitch off them either side of it.
const columnX = (d, g, r, c) => (offsetRow(g, r) ? (c < g.centre ? c - g.centre + 0.5 : c - g.centre - 0.5) : c - g.centre) * d.pitch;
const tipHeight = d => d.floorHeight + d.contactRise;

// ---- The housing, about the field centre ----

// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2)).toNonIndexed();
// An [x, z] outline with holes extruded from base to base + height, as profile.mjs extrude() does, with its top and
// bottom edges chamfered inside the outline, size across and thickness high: a stamped part's rounded edge, which
// shows its outline from above.
function bevelled(outline, holes, base, height, size, thickness) {
  const path = (points, Type) => new Type(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const shape = path(outline, THREE.Shape);
  shape.holes = holes.map(hole => path(hole, THREE.Path));
  const geometry = new THREE.ExtrudeGeometry(shape, {depth: height - 2 * thickness, bevelEnabled: true, bevelThickness: thickness, bevelSize: size, bevelOffset: -size, bevelSegments: 1});
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, base + thickness, 0);
  return geometry;
}
// A Torx (hexalobular) outline round (x, z): torxLobes lobes from torxInner to torxOuter across, eight points a lobe.
function torx(d, p, x, z) {
  const count = p.torxLobes * 2 * 2 * 2, mid = (d.torxOuter + d.torxInner) / (2 * 2), swing = (d.torxOuter - d.torxInner) / (2 * 2);
  return Array.from({length: count}, (_, i) => {
    const t = (i * 2 * Math.PI) / count, r = mid + swing * Math.cos(p.torxLobes * t);
    return [x + r * Math.cos(t), z + r * Math.sin(t)];
  });
}
// The load plate's window: a rounded rectangle with a notch into each x side at the rib (z 0).
function windowOutline(d) {
  const points = roundedRect(0, 0, d.openingWidth, d.openingDepth, d.openingCorner), k = points.length / 2;
  const w = d.openingWidth / 2, l = d.notchLength / 2, n = d.notchDepth;
  // roundedRect runs +z edge, -x edge (towards -z), -z edge, then closes up the +x edge (towards +z).
  const left = [[-w, l], [-w + n, l - n], [-w + n, -l + n], [-w, -l]], right = [[w, -l], [w - n, -l + n], [w - n, l - n], [w, l]];
  return [...points.slice(0, k), ...left, ...points.slice(k), ...right];
}
// The load plate's outline: the middle part, plateWidth x plateDepth with rounded corners, and its two ends, endWidth
// wide and endLength long, between the screws: the tongue at +z and the hinge end at -z.
function plateOutline(d) {
  const points = roundedRect(0, 0, d.plateWidth, d.plateDepth, d.plateCorner), q = points.length / (2 * 2);
  const e = d.endWidth / 2, z = d.plateDepth / 2, l = d.endLength;
  // roundedRect's corners run +x+z, -x+z, -x-z, +x-z: the +z edge after the first, the -z edge after the third.
  const tongue = [[e, z], [e, z + l], [-e, z + l], [-e, z]], hinge = [[-e, -z], [-e, -z - l], [e, -z - l], [e, -z]];
  return [...points.slice(0, q), ...tongue, ...points.slice(q, q * 2 + q), ...hinge, ...points.slice(q * 2 + q)];
}

// Every mesh of the socket but the contacts, as [name, role, [geometries]], about the field centre on the board.
function assembly(d, p) {
  const g = lattice(p), cavity = d.packageSize + 2 * d.cavityClearance, frameHole = d.bodySize + 2 * d.frameGap;
  const plateTop = d.plateBottom + d.plateThickness, plateZ = d.plateDepth / 2, endZ = plateZ + d.endLength / 2;
  // The body: floor, walls, the rib between AB and AC, and the key tabs at rows A and BD over the key columns.
  const keyX = [(g.keyFrom - g.centre) * d.pitch, (g.keyTo + 1 - g.centre) * d.pitch];
  const body = [extrude(rectangle(0, 0, d.bodySize, d.bodySize), [rectangle(0, 0, cavity, cavity)], 0, d.housingHeight)];
  body.push(span([-cavity / 2, d.floorHeight, -d.ribWidth / 2], [cavity / 2, tipHeight(d), d.ribWidth / 2]));
  body.push(span([keyX[0], d.floorHeight, -cavity / 2], [keyX[1], d.housingHeight, rowZ(d, g, 0)]));
  body.push(span([keyX[0], d.floorHeight, rowZ(d, g, g.rows - 1)], [keyX[1], d.housingHeight, cavity / 2]));
  // The lever's path: the axle on the frame inside its +z edge with the cam over the tongue, the arm outside the +x
  // edge, the handle.
  const yl = d.leverHeight, xa = d.frameWidth / 2 + d.leverGap + d.leverRadius, za = d.frameDepth / 2 - d.axleInset;
  const yc = plateTop + d.leverRadius, zc = za - d.camDepth, cw = d.camWidth / 2, zh = -d.frameDepth / 2 + d.hookStart;
  const lever = rod([[-d.frameWidth / 2 + d.leverRadius, yl, za], [-cw - d.camRamp, yl, za], [-cw, yc, zc], [cw, yc, zc], [cw + d.camRamp, yl, za], [xa, yl, za], [xa, yl, zh], [xa + d.hookOut, yl + d.hookRise, zh - d.hookRun]], d.leverRadius);
  // The load frame: base, side rails, the axle clips (in from the +z edge, round the axle) and the retention tab over
  // the arm.
  const railX = d.frameWidth / 2 - d.railWidth, clipTop = yl + d.leverRadius + d.frameThickness, zr = -d.frameDepth / 2 + d.retentionInset;
  const frame = [bevelled(roundedRect(0, 0, d.frameWidth, d.frameDepth, d.plateCorner), [rectangle(0, 0, frameHole, frameHole)], 0, d.frameThickness, d.edgeBevel, d.edgeBevel)];
  for (const k of [-1, 1]) {
    const [a, b] = k > 0 ? [railX, d.frameWidth / 2] : [-d.frameWidth / 2, -railX];
    frame.push(span([a, d.frameThickness, -plateZ], [b, d.plateBottom, plateZ]));
    frame.push(span([k * d.clipX - d.clipWidth / 2, 0, d.frameDepth / 2 - d.clipWidth], [k * d.clipX + d.clipWidth / 2, clipTop, d.frameDepth / 2]));
  }
  frame.push(span([d.frameWidth / 2 - d.railWidth / 2, yl + d.leverRadius, zr - d.clipWidth / 2], [xa + d.leverRadius + d.frameThickness, clipTop, zr + d.clipWidth / 2]));
  // The four frame screws, each head chamfered round its top and round its Torx recess, the recess floor torxDepth down.
  const screws = [], recesses = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = (i * d.screwSpanX) / 2, z = (j * d.screwSpanZ) / 2;
    screws.push(bevelled(circle(x, z, d.screwRadius), [torx(d, p, x, z)], d.frameThickness, d.screwHeight, d.screwChamfer, d.screwChamfer));
    recesses.push(extrude(torx(d, p, x, z), [], d.frameThickness, d.screwHeight - d.torxDepth));
  }
  // The load plate, its edges rounded: the middle part with the window and its notches, the two ends with the hinge
  // end's two slots, and the embossed pin-1 triangle by the window's A1 corner.
  const slot = k => rectangle(k * d.hingeSlotX, -endZ, d.hingeSlotWidth, d.hingeSlotLength);
  const plate = [bevelled(plateOutline(d), [windowOutline(d), slot(-1), slot(1)], d.plateBottom, d.plateThickness, d.edgeBevel, d.edgeBevel)];
  const x0 = -d.openingWidth / 2 + d.markInset, z1 = -d.openingDepth / 2 - d.markGap, z0 = z1 - d.markSize;
  plate.push(bevelled([[x0, z0], [x0 + d.markSize, z0], [x0, z1]], [], plateTop, d.markHeight, d.edgeBevel, d.markHeight / 2 / 2));
  // The frame's hinge seat under the plate's hinge end, and in it the two dark pockets below the hinge slots.
  frame.push(extrude(rectangle(0, -endZ, d.endWidth, d.endLength), [slot(-1), slot(1)], d.frameThickness, d.plateBottom - d.frameThickness));
  for (const k of [-1, 1]) recesses.push(extrude(slot(k), [], d.frameThickness, d.plateBottom - d.frameThickness));
  return [
    ['mating-face', 'housing', [extrude(rectangle(0, 0, cavity, cavity), [], 0, d.floorHeight)]],
    ['body', 'housing', body],
    ['load-frame', 'shell', frame],
    ['screws', 'shell', screws],
    ['load-plate', 'shell', plate],
    ['lever', 'shell', [lever]],
    ['recesses', 'cavity', recesses]
  ];
}

// The bounding box of the socket about the field centre, {min, max}.
function extent(d, p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const [, , geometries] of assembly(d, p)) for (const geometry of geometries) {
    geometry.computeBoundingBox();
    const b = geometry.boundingBox;
    [b.min.x, b.min.y, b.min.z].forEach((v, k) => (min[k] = Math.min(min[k], v)));
    [b.max.x, b.max.y, b.max.z].forEach((v, k) => (max[k] = Math.max(max[k], v)));
  }
  return {min, max};
}
// Where the field centre sits in the connector frame: the footprint's centre moved to the origin.
export function fieldCentre(d, p) {
  const {min, max} = extent(d, p);
  return [-(min[0] + max[0]) / 2, 0, -(min[2] + max[2]) / 2];
}

// ---- The interface ----

// The land sites of row r, as runs of columns: an offset row's two halves either side of the centre column, else
// columns 2 to cols - 1.
const runs = (g, r) => (offsetRow(g, r) ? [[1, g.centre - 1], [g.centre + 1, g.cols]] : [[2, g.cols - 1]]);

// One segment per run of sites, the sites numbered on from 1 in reading order.
export function contacts(d, p) {
  const g = lattice(p), o = fieldCentre(d, p), y = tipHeight(d), positions = [], missing = [], segments = [];
  let position = 0;
  for (let r = 0; r < g.rows; r++) {
    const z = o[2] + rowZ(d, g, r), cell = c => [o[0] + columnX(d, g, r, c), y, z];
    for (const [a, b] of runs(g, r)) {
      segments.push({firstPosition: position + 1, rows: 1, cols: b - a + 1, numbering: 'row_major', pin1Mm: cell(a), colStepMm: [d.pitch, 0, 0], rowStepMm: [0, 0, d.rowPitch]});
      for (let c = a; c <= b; c++) {
        position++;
        if (land(g, r, c)) positions.push({position, mm: cell(c)});
        else missing.push(position);
      }
    }
  }
  return {positions, populated: positions.length, missing, segments};
}

export function envelope(d, p) {
  const {min, max} = extent(d, p), o = fieldCentre(d, p);
  return {min: [min[0] + o[0], min[1], min[2] + o[2]], max: [max[0] + o[0], max[1], max[2] + o[2]]};
}

// The seat: the body's floor across the package cavity, where the package's substrate rests.
export function matingFace(d, p) {
  const half = d.packageSize / 2 + d.cavityClearance, o = fieldCentre(d, p);
  return {min: [o[0] - half, d.floorHeight, o[2] - half], max: [o[0] + half, d.floorHeight, o[2] + half]};
}

// The body with its floor (mating-face), rib and key tabs, the load frame, the screws, the closed load plate, the
// lever and the recesses.
export function housing(d, p) {
  const parts = assembly(d, p), o = fieldCentre(d, p);
  return group('socket', parts.map(([name, surface, geometries]) => {
    const geometry = merge(geometries);
    geometry.translate(o[0], o[1], o[2]);
    return mesh(name, geometry, role(surface));
  }));
}

// ---- The contacts ----

// A side-view profile [[z, y], ...] extruded along +x from x0, width wide: laid out as [-y, z] and turned a quarter
// about z, which takes the extrusion onto +x and -x onto +y.
function sidePrism(profile, x0, width) {
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], x0, width);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

// Each contact's tip, tagged, and its arm rising from the floor on the side away from the rib.
export function buildCore(d, p) {
  const rib = fieldCentre(d, p)[2], t = d.contactThickness, w = d.contactWidth, tips = [], arms = [];
  for (const contact of contacts(d, p).positions) {
    const [x, y, z] = contact.mm, s = z < rib ? 1 : -1;
    tips.push(mesh('contact' + contact.position, box([w, t, w], contact.mm), role('contact'), {featureType: 'contact', contactPosition: contact.position}));
    arms.push(sidePrism([[z - s * d.armLength, d.floorHeight], [z - (s * w) / 2, y - t / 2], [z - (s * w) / 2, y + t / 2], [z - s * d.armLength, d.floorHeight + t]], x - w / 2, w));
  }
  return group('contacts', [...tips, mesh('springs', merge(arms), role('contact'))]);
}

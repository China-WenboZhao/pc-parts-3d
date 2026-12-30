// CR2032 coin cell holder, horizontal, board mounted: a moulded ring the cell drops into, held down by a plastic
// retaining lip on one side and a metal latch on the other. The latch is the positive contact, pressing on the cell's
// top (positive) face; a spring under the cell's centre is the negative contact. The holder is not identified and no
// maker drawing was found, so every holder size is an estimate round the CR2032 cell (20.0 across, 3.2 high) and is
// labelled unknown in standard.json; the job sets them from the photos.
// Frame: origin on the cell axis at the board's top surface; +y up out of the board, the way the cell goes in (the
// insertion axis); +x from the retaining lip (-x) to the latch (+x); z across. The envelope is the ring's outer
// diameter in x and z, from the board to the latch's release tab in y.
// Positions: 1 the latch's tip on the cell's top face (+), 2 the centre spring's dimple under the cell (-).
// Surface roles: housing (the moulded floor, ring and lip), shell (the fitted cell's can and the steel latch with its
// tip, metal surfaces), contact (the centre spring and its dimple).
// The detailed shape, after the earlier hand-built model's misc() battery (c1afc65 build.js: the ring wall, the
// plastic tab, the metal tab), every number from standard.json:
// - the floor, the ring's outer diameter, floorHeight high, with a slot for the centre spring: the node mating-face,
//   its top the seat the cell rests on;
// - the ring wall, wallThickness round the pocket (pocketDiameter), up to wallHeight, open at +x where the latch
//   stands in a latchSlotWidth opening;
// - the retaining lip at -x, lipWidth along the rim: the wall raised to lipThickness above the cell's top, reaching
//   lipOverhang in over the cell's edge;
// - with cell "fitted" (the default) the cell, cellDiameter across, on the floor; "empty" leaves the pocket open;
// - the latch, latchWidth wide and latchThickness thick: its leg up the wall opening from the board, bent over the
//   cell latchRise above its top face and down onto it latchReach in from its edge, where its tip (tipLength) is the
//   tagged contact 1; from the bend its release tab goes out and up tabRise over the ring;
// - the centre spring, springWidth wide, anchored in the floor's slot springLength from the axis, lying on the board
//   and rising to its dimple (dimpleLength) at the cell's bottom face on the axis, the tagged contact 2. With the cell
//   fitted it is hidden under the cell; the latch's tip shows from above either way.
// The latch's and spring's solder legs below the board top are not drawn.
import {box, mesh, group, role, merge} from '#shapes/geometry.mjs';
import {circle, rectangle, extrude} from '#shapes/profile.mjs';

function layout(d) {
  const cellR = d.cellDiameter / 2, pocketR = d.pocketDiameter / 2, outerR = pocketR + d.wallThickness;
  const cellTop = d.floorHeight + d.cellHeight, latchTop = cellTop + d.latchRise, lipTop = cellTop + d.lipThickness;
  // Round outlines in steps of about one wall thickness, a multiple of four so that a circle's bounds are its diameter.
  const n = 2 * 2 * Math.ceil((Math.PI * 2 * outerR) / d.wallThickness / (2 * 2));
  return {cellR, pocketR, outerR, cellTop, latchTop, lipTop, tipX: cellR - d.latchReach, top: Math.max(lipTop, latchTop + d.tabRise), n};
}

export function contacts(dims) {
  const l = layout(dims);
  const one = (firstPosition, pin1Mm) => ({firstPosition, rows: 1, cols: 1, numbering: 'row_major', pin1Mm, colStepMm: [0, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [one(1, [l.tipX, l.cellTop, 0]), one(2, [0, dims.floorHeight, 0])];
  return {positions: segments.map(s => ({position: s.firstPosition, mm: [...s.pin1Mm]})), populated: segments.length, missing: [], segments};
}

export function envelope(dims) {
  const l = layout(dims);
  return {min: [-l.outerR, 0, -l.outerR], max: [l.outerR, l.top, l.outerR]};
}

// The seat: the floor's top face, the plane the cell's bottom face rests on, across the holder.
export function matingFace(dims) {
  const l = layout(dims);
  return {min: [-l.outerR, dims.floorHeight, -l.outerR], max: [l.outerR, dims.floorHeight, l.outerR]};
}

// ---- The detailed shape ----

// A box from min to max corner.
const span = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2));
// A front-view outline [[x, y], ...] extruded along +z from z0, length long. extrude() rises along +y, so the outline
// is laid out as [x, -y] and turned a quarter about x, which takes the extrusion onto +z and -z onto +y.
function frontPrism(outline, z0, length) {
  const geometry = extrude(outline.map(([x, y]) => [x, -y]), [], z0, length);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
// A strip t thick along the segment a to b in the (x, y) plane, as an outline.
function strip([ax, ay], [bx, by], t) {
  const length = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / length) * (t / 2), ny = ((bx - ax) / length) * (t / 2);
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
}
// A plan-view arc [[x, z], ...] of radius r from angle a0 to a1 (from +x towards +z), in steps of about 2 pi / n.
function arc(r, a0, a1, n) {
  const k = Math.max(1, Math.ceil(((a1 - a0) * n) / (2 * Math.PI)));
  return Array.from({length: k + 1}, (_, i) => [r * Math.cos(a0 + ((a1 - a0) * i) / k), r * Math.sin(a0 + ((a1 - a0) * i) / k)]);
}
// A plan-view band between an inner and an outer arc, each [a0, a1].
const band = (rIn, inner, rOut, outer, n) => [...arc(rOut, outer[0], outer[1], n), ...arc(rIn, inner[0], inner[1], n).reverse()];

// The floor with the spring's slot (the node mating-face), the ring wall open at the latch, the retaining lip, and the
// cell when fitted.
export function housing(dims, {cell = 'fitted'} = {}) {
  const d = dims, l = layout(d), slotMin = -d.springLength - d.slotClearance, slotMax = d.dimpleLength / 2 + d.slotClearance;
  const slot = rectangle((slotMin + slotMax) / 2, 0, slotMax - slotMin, d.springWidth + 2 * d.slotClearance);
  const floor = mesh('mating-face', extrude(circle(0, 0, l.outerR, l.n), [slot], 0, d.floorHeight), role('housing'));
  const gap = d.latchSlotWidth / 2, outerGap = Math.asin(gap / l.outerR), innerGap = Math.asin(gap / l.pocketR);
  const wall = extrude(band(l.pocketR, [innerGap, 2 * Math.PI - innerGap], l.outerR, [outerGap, 2 * Math.PI - outerGap], l.n), [], d.floorHeight, d.wallHeight - d.floorHeight);
  const half = Math.asin(d.lipWidth / 2 / l.outerR), lip = [Math.PI - half, Math.PI + half];
  const raised = extrude(band(l.pocketR, lip, l.outerR, lip, l.n), [], d.wallHeight, l.lipTop - d.wallHeight);
  const overhang = extrude(band(l.cellR - d.lipOverhang, lip, l.pocketR, lip, l.n), [], l.cellTop, l.lipTop - l.cellTop);
  const parts = [floor, mesh('ring', merge([wall, raised, overhang]), role('housing'))];
  if (cell === 'fitted') parts.push(mesh('cell', extrude(circle(0, 0, l.cellR, l.n), [], d.floorHeight, d.cellHeight), role('shell')));
  return group('holder', parts);
}

// The latch with its tagged tip (contact 1) and the centre spring with its tagged dimple (contact 2).
export function buildCore(dims) {
  const d = dims, l = layout(d), t = d.latchThickness, w = d.latchWidth / 2, sw = d.springWidth / 2;
  const bend = [l.pocketR + t / 2, l.latchTop - t / 2];
  const latch = merge([
    span([l.pocketR, 0, -w], [l.pocketR + t, l.latchTop, w]).toNonIndexed(),
    frontPrism(strip(bend, [l.tipX + d.tipLength / 2, l.cellTop + t / 2], t), -w, 2 * w),
    frontPrism(strip(bend, [l.outerR - t, l.latchTop + d.tabRise - t / 2], t), -w, 2 * w)
  ]);
  const lying = [-d.springLength, t / 2], knee = [-d.springLength / 2, t / 2];
  const spring = merge([frontPrism(strip(lying, knee, t), -sw, 2 * sw), frontPrism(strip(knee, [-d.dimpleLength / 2, d.floorHeight], t), -sw, 2 * sw)]);
  return group('contacts', [
    mesh('contact1', box([d.tipLength, t, d.latchWidth], [l.tipX, l.cellTop, 0]), role('shell'), {featureType: 'contact', contactPosition: 1}),
    mesh('latch', latch, role('shell')),
    mesh('contact2', box([d.dimpleLength, t, d.springWidth], [0, d.floorHeight, 0]), role('contact'), {featureType: 'contact', contactPosition: 2}),
    mesh('centre-spring', spring, role('contact'))
  ]);
}

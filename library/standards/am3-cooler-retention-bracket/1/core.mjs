// AMD AM2/AM3/AM3+ cooler retention bracket: a contactless mount, one of the two plastic brackets either side of the
// CPU socket, each screwed down at two of the four heatsink holes (48 mm apart along it, per the secondary source
// Wikipedia), carrying in its middle the lug the heatsink's clip hooks under. No drawing was found, so its shape is
// estimated (standard.json, labelled unknown).
// Frame: origin at the bracket's centre on the board's top surface, +y up out of the board (the insertion axis: the
// heatsink and its clip come from the top), +x along the bracket between its screws, -z outward, away from the socket,
// where the lug is. The model is centred across z with its lug: the bar sits half the lug's stand-off towards +z.
// Surface roles: housing (the plastic bar, its raised middle and the lug; the raised middle is the node mating-face,
// its top the mating face), screw (the two screws' heads and shanks, metal).
// The detailed shape, after the earlier hand-built model's bracket() (c1afc65 build.js), every number from
// standard.json:
// - the bar, bracketLength x bracketDepth and barHeight tall, with a screw hole holeDiameter across at each end,
//   holeSpacing apart and holeOffset outward of its centre line;
// - the raised middle, towerWidth along the bar and towerHeight tall, the full depth of the bar;
// - the lug on the middle's outer face, lugWidth along it, its flat underside lugBottom above the board, lugProud out
//   and sloping back to the face over lugHeight;
// - in each hole a screw: its shank filling the hole and its head screwHeadDiameter across and screwHeadHeight tall
//   on the bar.
import {cylinder, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, circle, rectangle} from '#shapes/profile.mjs';

const barZ = d => d.lugProud / 2;
const holeZ = d => barZ(d) - d.holeOffset;

export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});

export const envelope = d => {
  const half = (d.bracketDepth + d.lugProud) / 2;
  return {min: [-d.bracketLength / 2, 0, -half], max: [d.bracketLength / 2, Math.max(d.towerHeight, d.barHeight + d.screwHeadHeight), half]};
};

// The top of the raised middle, over the lug.
export const matingFace = d => ({min: [-d.towerWidth / 2, d.towerHeight, barZ(d) - d.bracketDepth / 2], max: [d.towerWidth / 2, d.towerHeight, barZ(d) + d.bracketDepth / 2]});

// The lug's side-view outline as [z, y] points, extruded along +x over its width (see the fan header's wall: the
// profile laid out as [-y, z] and turned a quarter about z).
function lug(d) {
  const face = barZ(d) - d.bracketDepth / 2, out = face - d.lugProud, bottom = d.lugBottom;
  const profile = [[face, bottom], [out, bottom], [face, bottom + d.lugHeight]];
  const geometry = extrude(profile.map(([z, y]) => [-y, z]), [], -d.lugWidth / 2, d.lugWidth);
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

export function housing(d) {
  const h = role('housing'), z = barZ(d), xs = [-1, 1].map(s => (s * d.holeSpacing) / 2);
  const holes = xs.map(x => circle(x, holeZ(d), d.holeDiameter / 2));
  const bar = extrude(rectangle(0, z, d.bracketLength, d.bracketDepth), holes, 0, d.barHeight);
  const tower = extrude(rectangle(0, z, d.towerWidth, d.bracketDepth), [], 0, d.towerHeight);
  const screws = xs.flatMap(x => [
    cylinder({radius: d.holeDiameter / 2, height: d.barHeight, center: [x, d.barHeight / 2, holeZ(d)]}).toNonIndexed(),
    cylinder({radius: d.screwHeadDiameter / 2, height: d.screwHeadHeight, center: [x, d.barHeight + d.screwHeadHeight / 2, holeZ(d)]}).toNonIndexed()
  ]);
  return group('bracket', [
    mesh('bar', bar, h),
    mesh('mating-face', tower, h),
    mesh('lug', lug(d), h),
    mesh('screws', merge(screws), role('screw'))
  ]);
}

// AMD Socket AM3+ PGA ZIF socket with a lever, outline only: the secondary source Wikipedia gives 942 contacts, but no
// public drawing gives the socket or its contact map, so this connector models no contacts (standard.json
// outlineOnly) and its shape is estimated (standard.json, labelled unknown), all but the 40 mm processor seat and the
// 0.51 mm holes, which Wikipedia gives.
// Frame: +y up out of the board, y = 0 at the seating plane (the board's top surface); +x towards the cam box end,
// the lever along the +z side, pivoting in the cam box. The model is centred in the board plane with its cam box and
// lever, so the hole field's centre sits half the cam box towards -x and half the lever towards -z.
// Surface roles: housing (the base, the top plate and the cam box; the seat on the top plate is the node mating-face,
// its top the mating face), cavity (the top face of the base, seen down the holes), lever (the lever, metal).
// The detailed shape, after the earlier hand-built model's socket() (c1afc65 build.js), every number from
// standard.json:
// - the base, bodyLength x bodyDepth and baseHeight tall, its top dark;
// - the sliding top plate on it, plateThickness thick, round the seat: the seat seatWidth square on the body's centre,
//   with the hole field, the largest square grid at holePitch inside the seat, each hole holeDiameter square (a look:
//   the contact map and its missing positions are not drawn);
// - the cam box at the +x end, camBoxLength long, the body's depth and camBoxHeight tall;
// - the lever, a round bar leverRadius in radius at leverHeight, along the +z side from the cam box to the free end,
//   rising handleRise over its last handleLength.
import {box, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, rectangle, rod} from '#shapes/profile.mjs';

const centreX = d => -d.camBoxLength / 2;
const centreZ = d => -d.leverRadius;

export const envelope = d => {
  const x = (d.bodyLength + d.camBoxLength) / 2, z = d.bodyDepth / 2 + d.leverRadius;
  return {min: [-x, 0, -z], max: [x, Math.max(d.camBoxHeight, d.leverHeight + d.handleRise + d.leverRadius, d.baseHeight + d.plateThickness), z]};
};

// The processor's seat on the top plate.
export const matingFace = d => {
  const top = d.baseHeight + d.plateThickness, x = centreX(d), z = centreZ(d), half = d.seatWidth / 2;
  return {min: [x - half, top, z - half], max: [x + half, top, z + half]};
};

// The hole field: the largest square grid at the pitch inside the seat, centred on it.
function holes(d) {
  const n = Math.floor(d.seatWidth / d.holePitch), first = -((n - 1) * d.holePitch) / 2;
  return Array.from({length: n * n}, (_, i) => rectangle(centreX(d) + first + (i % n) * d.holePitch, centreZ(d) + first + Math.floor(i / n) * d.holePitch, d.holeDiameter, d.holeDiameter));
}

export function housing(d) {
  const h = role('housing'), x = centreX(d), z = centreZ(d), seat = rectangle(x, z, d.seatWidth, d.seatWidth);
  const base = mesh('base', box([d.bodyLength, d.baseHeight, d.bodyDepth], [x, d.baseHeight / 2, z]), [h, h, role('cavity'), h, h, h]);
  const plate = mesh('top-plate', extrude(rectangle(x, z, d.bodyLength, d.bodyDepth), [seat], d.baseHeight, d.plateThickness), h);
  const field = mesh('mating-face', extrude(seat, holes(d), d.baseHeight, d.plateThickness), h);
  const camX = x + (d.bodyLength + d.camBoxLength) / 2;
  const cam = mesh('cam-box', box([d.camBoxLength, d.camBoxHeight, d.bodyDepth], [camX, d.camBoxHeight / 2, z]), h);
  const leverZ = z + d.bodyDepth / 2 + d.leverRadius, free = x - d.bodyLength / 2 + d.leverRadius;
  const lever = mesh('lever', rod([[camX, d.leverHeight, leverZ], [free + d.handleLength, d.leverHeight, leverZ], [free, d.leverHeight + d.handleRise, leverZ]], d.leverRadius), role('lever'));
  return group('socket', [base, plate, field, cam, lever]);
}

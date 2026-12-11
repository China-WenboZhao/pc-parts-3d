// ATX mounting hole (ATX Specification 2.2, Figure 3): a contactless mount, the 0.156 in hole at the board's top
// surface. Frame: origin at the hole centre on the top surface, +y up out of the board. ATX 2.2 states no board
// thickness for a given board and no pad size, so with pad "none" (the default) the envelope is the hole opening, a
// flat disk in the board plane, and the job model draws the opening only.
// pad "plated": the plated pad round the hole, padDiameter across (the largest standoff face SSI EEB allows at a
// mounting location) and padThickness above the board; the envelope then holds the pad. The mating face is the hole
// opening either way.
// Surface roles: cavity (the hole opening, a dark disk at the board top: the node mating-face), shell (the plated pad,
// a metal surface). The barrel below the board top is inside the board and not drawn.
import {THREE, mesh, group, role} from '#shapes/geometry.mjs';
import {circle, extrude} from '#shapes/profile.mjs';

export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({holeDiameter, padDiameter, padThickness}, {pad = 'none'} = {}) => (pad === 'plated'
  ? {min: [-padDiameter / 2, 0, -padDiameter / 2], max: [padDiameter / 2, padThickness, padDiameter / 2]}
  : {min: [-holeDiameter / 2, 0, -holeDiameter / 2], max: [holeDiameter / 2, 0, holeDiameter / 2]});
export const matingFace = ({holeDiameter}) => ({min: [-holeDiameter / 2, 0, -holeDiameter / 2], max: [holeDiameter / 2, 0, holeDiameter / 2]});

// The hole opening, a flat disk facing up at the board top (circle() points as a shape in the XY plane, turned a
// quarter about x so it lies in the board plane), and with pad "plated" the plated ring round it.
export function housing({holeDiameter, padDiameter, padThickness}, {pad = 'none'} = {}) {
  const opening = new THREE.ShapeGeometry(new THREE.Shape(circle(0, 0, holeDiameter / 2).map(([x, z]) => new THREE.Vector2(x, -z))));
  opening.rotateX(-Math.PI / 2);
  const parts = [mesh('mating-face', opening, role('cavity'))];
  if (pad === 'plated') parts.push(mesh('pad', extrude(circle(0, 0, padDiameter / 2), [circle(0, 0, holeDiameter / 2)], 0, padThickness), role('shell')));
  return group('mounting-hole', parts);
}

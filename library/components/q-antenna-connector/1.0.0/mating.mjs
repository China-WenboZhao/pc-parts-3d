// q-antenna-connector 1.0.0: the antenna branch of the e48523c model/build.js rearPort() builder, ported line for
// line in registration pixels and scaled by PX. The 22.218 px face is Q_ANT_A's and Q_ANT_B's w in
// registration.json. Shape tier T1. The centre pin is drawn but not tagged as a contact: the contacts are not
// modelled.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, cylinder, group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, circle, extrude, hexMaterial} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const R = 22.218 / 2;
// Bounds in px after REAR_FACE: the inner barrel stands 8 px proud of the face and the recess disc ends 10 px
// behind it.
const OUTLINE_PX = {min: [-8, -R, -R], max: [10, R, R]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    keying: null, outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [
    [turn(extrude(circle(0, 0, R), [circle(0, 0, R * 0.82)], -9, 11)), nickel],
    [turn(extrude(circle(0, 0, R * 0.83), [circle(0, 0, R * 0.3)], -8, 10)), ivory],
    [turn(cylinder({radius: R * 0.83, height: 2, segments: 32, center: [0, -9, 0]})), recess],
    [turn(extrude(circle(0, 0, R * 0.5), [circle(0, 0, R * 0.26)], 1, 7)), nickel],
    [turn(cylinder({radius: R * 0.11, height: 5, segments: 32, center: [0, 3, 0]})), gold]
  ];
  return {object3d: bakeScale(group('q-antenna-connector', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

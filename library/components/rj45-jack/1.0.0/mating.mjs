// rj45-jack 1.0.0: the rj45 branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 41.791 x 28.037 px face is LAN's w and d in registration.json.
// Shape tier T1. Eight spring contacts, tilted 0.53 rad, under the latch opening, and the two LED windows.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const face = ([x, y, z]) => [-y, -z, x];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const linkLed = hexMaterial('Link LED', '#487250');
const activityLed = hexMaterial('Activity LED', '#967444');
const W = 41.791, D = 28.037;
// build.js: the 8P8C opening with its latch slot, in fractions of the face.
const OPENING = [[0, -0.28], [0.19, -0.28], [0.19, -0.16], [0.37, -0.16], [0.37, 0.41], [-0.37, 0.41], [-0.37, -0.16], [-0.19, -0.16], [-0.19, -0.28]].map(([x, z]) => [x * W, z * D]);
// Bounds in px after REAR_FACE: the shell runs 21 px back from the W x D face, and the LED windows stand 1.75 px
// proud of it.
const OUTLINE_PX = {min: [-1.75, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

const contactAt = j => [(j - 3.5) * 2.67, -11, 5];

export function expected() {
  const positions = [];
  for (let j = 0; j < 8; j++) positions.push({position: j + 1, mm: face(contactAt(j)).map(v => v * PX)});
  return {
    positions, populated: 8, missing: [], segments: [{firstPosition: 1, rows: 1, cols: 8, numbering: 'row_major', pin1Mm: positions[0].mm, colStepMm: [0, 0, 2.67 * PX], rowStepMm: [0, 0, 0]}],
    keying: 'latch slot', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, 1), [OPENING], -20, 20)), nickel],
    [turn(extrude(OPENING, [], -21, 1)), recess]
  ];
  for (const s of [-1, 1]) parts.push([turn(block(s * W * 0.37, 1, -D * 0.34, 5, 1.5, 3.3)), s < 0 ? linkLed : activityLed]);
  const pins = [];
  for (let j = 0; j < 8; j++) pins.push(mesh('pin' + (j + 1), turn(block(...contactAt(j), 1.05, 12, 0.8, [-0.53, 0, 0])), gold, {featureType: 'contact', contactPosition: j + 1}));
  const object3d = bakeScale(group('rj45-jack', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

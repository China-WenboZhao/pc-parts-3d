// usb-c-receptacle 1.0.0: the usbc branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 25.921 x 11.109 px face is USB10_C2's w and d in registration.json.
// Shape tier T1. Two rows of 12 contacts on the tongue: 1-12 on the +Y side, 13-24 on the -Y side.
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
const graphite = hexMaterial('Graphite nylon', '#27282c');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const W = 25.921, D = 11.109, COUNTS = [12, 12], SPAN = W * 0.69;
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Row r has COUNTS[r] contacts spread over SPAN; positions run along row 0, then row 1.
function contactsPx() {
  const out = [];
  let n = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < COUNTS[r]; i++) out.push({n: ++n, at: [(i / (COUNTS[r] - 1) - 0.5) * SPAN, -6, (r ? 1 : -1) * 1.01], size: [(SPAN / COUNTS[r]) * 0.48, 8, 0.22]});
  return out;
}

export function expected() {
  const positions = contactsPx().map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = COUNTS.map((cols, r) => ({firstPosition: r ? COUNTS[0] + 1 : 1, rows: 1, cols, numbering: 'row_major', pin1Mm: positions[r ? COUNTS[0] : 0].mm, colStepMm: [0, 0, (SPAN / (cols - 1)) * PX], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments, keying: null, outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = roundedRect(0, 0, W - 2.5, D - 2.5, (D - 2.5) * 0.49);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, D * 0.49), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, 0, W * 0.78, 12, 1.9)), graphite]
  ];
  const pins = contactsPx().map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), gold, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('usb-c-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

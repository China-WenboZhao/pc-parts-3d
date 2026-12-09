// usb-a-receptacle 1.0.0: the usba branch of the e48523c model/build.js rearPort() builder, ported line for line in
// registration pixels and scaled by PX. The 35.443 x 16.399 px face is the USB-A ports' w and d in
// registration.json. Shape tier T1. generation usb2 has the four contacts 1-4; usb5g and usb10g add the five
// contacts 5-9 behind them, and take build.js's blue and teal inserts.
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
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const INSERT = {usb2: hexMaterial('Graphite nylon', '#27282c'), usb5g: hexMaterial('Blue USB insert', '#285999'), usb10g: hexMaterial('Teal USB insert', '#18797d')};
const W = 35.443, D = 16.399, TONGUE_Z = -D * 0.22;
// Bounds in px after REAR_FACE: the shell runs 21 px back from the face, which is W x D.
const OUTLINE_PX = {min: [0, -D / 2, -W / 2], max: [21, D / 2, W / 2]};

// Contact centres in px, in the face frame: 1-4 on the front of the tongue, 5-9 deeper in.
function contactsPx(generation) {
  const out = [];
  for (let j = 0; j < 4; j++) out.push({n: j + 1, at: [(j - 1.5) * 4.5, -6, TONGUE_Z + 1.95], size: [1.5, 8, 0.32], material: tin});
  if (generation !== 'usb2') for (let j = 0; j < 5; j++) out.push({n: 5 + j, at: [(j - 2) * 4.1, -11, TONGUE_Z + 2.1], size: [1.05, 3.5, 0.52], material: gold});
  return out;
}

export function expected({generation}) {
  const positions = contactsPx(generation).map(c => ({position: c.n, mm: face(c.at).map(v => v * PX)}));
  const segments = [{firstPosition: 1, rows: 1, cols: 4, numbering: 'row_major', pin1Mm: positions[0].mm, colStepMm: [0, 0, 4.5 * PX], rowStepMm: [0, 0, 0]}];
  if (generation !== 'usb2') segments.push({firstPosition: 5, rows: 1, cols: 5, numbering: 'row_major', pin1Mm: positions[4].mm, colStepMm: [0, 0, 4.1 * PX], rowStepMm: [0, 0, 0]});
  return {positions, populated: positions.length, missing: [], segments, keying: 'off-centre tongue', outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}};
}

export function build({generation}) {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const hole = roundedRect(0, 0, W - 2.5, D - 2.5, 1.1);
  const parts = [
    [turn(extrude(roundedRect(0, 0, W, D, 1.1), [hole], -20, 20)), nickel],
    [turn(extrude(hole, [], -21, 1)), recess],
    [turn(block(0, -7, TONGUE_Z, W * 0.78, 12, 3.6)), INSERT[generation]]
  ];
  const pins = contactsPx(generation).map(c => mesh('pin' + c.n, turn(block(...c.at, ...c.size)), c.material, {featureType: 'contact', contactPosition: c.n}));
  const object3d = bakeScale(group('usb-a-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

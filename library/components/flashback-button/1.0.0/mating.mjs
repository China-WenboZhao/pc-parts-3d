// flashback-button 1.0.0: the button branch of the e48523c model/build.js rearPort() builder, ported line for line
// in registration pixels and scaled by PX. The 16.399 x 10.58 px face is BIOS_FLASHBACK's w and d in
// registration.json. Shape tier T1. A contactless mount: the role list has no control role.
// build.js authors a rear port with its face in the XZ plane and the outward normal +Y. REAR_FACE is the e48523c
// rear I/O basis, applied to every piece: face X runs along +Z, the outward normal along -X and face Z along -Y.
import {THREE, group} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));
const TOWARD_MINUS_X = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
const nickel = hexMaterial('Nickel plating', '#b7b7ba', 0.48, 0.37);
const graphite = hexMaterial('Graphite nylon', '#27282c');
const W = 16.399, D = 10.58;
// Bounds in px after REAR_FACE: the W x D bezel and the cap stand 6 px proud of the panel.
const OUTLINE_PX = {min: [-6, -D / 2, -W / 2], max: [0, D / 2, W / 2]};

export function expected() {
  return {
    positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null,
    outlineMm: {min: OUTLINE_PX.min.map(v => v * PX), max: OUTLINE_PX.max.map(v => v * PX)}
  };
}

export function build() {
  const turn = geometry => geometry.applyMatrix4(REAR_FACE);
  const parts = [[turn(extrude(roundedRect(0, 0, W, D, 1.1), [], 0, 3)), nickel], [turn(block(0, 4, 0, W * 0.63, 4, D * 0.63)), graphite]];
  return {object3d: bakeScale(group('flashback-button', bake(parts)), PX), contacts: [], frame: {positionMm: [0, 0, 0], quaternion: TOWARD_MINUS_X}, keepOut: []};
}

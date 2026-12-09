// sata-receptacle 1.0.0: the e48523c model/build.js sata() builder, ported line for line in registration pixels
// and scaled by PX. Shape tier T1. entry 'side' is build.js's sideEntry: the L_key frame is turned -90 degrees
// about X and lifted to (0, 12, 9), so the slot opens toward -Z.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const TOWARD_MINUS_Z = [0, 1, 0, 0];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const gold = hexMaterial('Contact alloy', '#b39868', 0.44, 0.36);
const SLOT = [[-15, -3], [14, -3], [14, 1], [11, 1], [11, 3], [-15, 3]];
const SIDE = new THREE.Matrix4().compose(new THREE.Vector3(0, 12, 9), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), new THREE.Vector3(1, 1, 1));
const OUTLINE = {vertical: {min: [-20, 0, -8], max: [20, 17, 8]}, side: {min: [-20, 4, -9], max: [20, 20, 9]}};

const inFrame = (entry, [x, y, z]) => (entry === 'side' ? new THREE.Vector3(x, y, z).applyMatrix4(SIDE).toArray() : [x, y, z]);

export function expected({entry}) {
  const positions = [];
  for (let i = 0; i < 7; i++) positions.push({position: i + 1, mm: inFrame(entry, [-11 + i * 3.4, 9, 0.12]).map(v => v * PX)});
  return {
    positions, populated: 7, rows: 1, cols: 7, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 3.4 * PX}, pin1Mm: positions[0].mm,
    keying: 'L-shaped slot', outlineMm: {min: OUTLINE[entry].min.map(v => v * PX), max: OUTLINE[entry].max.map(v => v * PX)}
  };
}

export function build({entry}) {
  const place = geometry => (entry === 'side' ? geometry.applyMatrix4(SIDE) : geometry);
  const parts = [
    [place(extrude(roundedRect(0, 0, 40, 16, 1.6), [SLOT], 0, entry === 'side' ? 18 : 17)), graphite],
    [place(block(0, 1, 0, 38, 2, 14)), recess],
    [place(block(0, 8, -0.9, 25, 10, 1.4)), graphite],
    [place(block(12, 8, 0, 1.5, 10, 3)), graphite]
  ];
  const pins = [];
  for (let i = 0; i < 7; i++) pins.push(mesh('pin' + (i + 1), place(block(-11 + i * 3.4, 9, 0.12, 1.3, 6, 0.5)), gold, {featureType: 'contact', contactPosition: i + 1}));
  const object3d = bakeScale(group('sata-receptacle', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: entry === 'side' ? TOWARD_MINUS_Z : TOP}, keepOut: []};
}

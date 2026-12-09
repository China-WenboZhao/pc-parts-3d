// pin-header 1.0.0: the e48523c model/build.js fan() and header() builders, ported line for line. The numbers are
// registration pixels (lib:e48523c-asus-build-js and lib:e48523c-asus-registration); bakeScale turns them into
// millimetres at PX. Shape tier T1: the geometry follows the registered ASUS photos, not a supplier drawing.
// style 'fan' is the 4-pin fan header with its friction ramp; 'open' and 'shrouded' are the plain pin headers.
// Housing sizes follow registration.json: open w = cols * pitch and d = rows * pitch; shrouded adds 8 and 7.
import {THREE, group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, roundedRect, squarePost} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const ivory = hexMaterial('Ivory nylon', '#eceae6');
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
// build.js fan(): the guide group's basis. Its outline lies in the YZ plane and its extrusion runs along +X.
const RAMP_BASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
const RAMP = [[-7.68, 6.5], [-7.68, 19.74], [-4.9, 19.74], [-2.52, 17.45], [-2.52, 16.4], [-5.45, 11.1], [-5.45, 6.5]];

// Every number in px. Positions are numbered column by column (build.js n = j * rows + k + 1), and rows run
// toward -Z from pin 1.
function shape({style, rows, cols, pitchPx, keyPosition}) {
  if (style === 'fan' && (rows !== 1 || cols !== 4 || pitchPx !== 6.68 || keyPosition !== 0)) throw Error('style fan is the 1 x 4 header at pitchPx 6.68 with keyPosition 0');
  if (keyPosition > rows * cols) throw Error('keyPosition ' + keyPosition + ' is outside the ' + rows + ' x ' + cols + ' grid');
  if (style === 'fan') return {pitch: 6.68, x0: -1.5 * 6.68, z0: 0.98, bottom: -8.9, top: 26.3, post: 1.71, outline: {min: [-13.42, -8.9, -7.68], max: [13.42, 26.3, 7.68]}};
  const shrouded = style === 'shrouded';
  const w = cols * pitchPx + (shrouded ? 8 : 0), d = rows * pitchPx + (shrouded ? 7 : 0), h = shrouded ? 18 : 17;
  return {pitch: pitchPx, w, d, x0: (-(cols - 1) / 2) * pitchPx, z0: ((rows - 1) / 2) * pitchPx, bottom: 3.9, top: h, post: shrouded ? 1.35 : 1.55, outline: {min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2]}};
}

const keyingOf = ({style, keyPosition}) => {
  if (style === 'fan') return 'friction ramp behind positions 1 to 3';
  if (style === 'shrouded') return 'shroud notch' + (keyPosition ? ', no pin at position ' + keyPosition : '');
  return keyPosition ? 'no pin at position ' + keyPosition : null;
};

export function expected(params) {
  const s = shape(params), {rows, cols, keyPosition} = params;
  const pin1Mm = [s.x0 * PX, ((s.bottom + s.top) / 2) * PX, s.z0 * PX];
  const segment = {firstPosition: 1, rows, cols, numbering: 'column_major', pin1Mm, colStepMm: [s.pitch * PX, 0, 0], rowStepMm: [0, 0, -s.pitch * PX]};
  const positions = [];
  for (let n = 1; n <= rows * cols; n++) {
    if (n === keyPosition) continue;
    const row = (n - 1) % rows, col = Math.floor((n - 1) / rows);
    positions.push({position: n, mm: [pin1Mm[0] + col * s.pitch * PX, pin1Mm[1], pin1Mm[2] - row * s.pitch * PX]});
  }
  return {
    positions, populated: positions.length, missing: keyPosition ? [keyPosition] : [], segments: [segment], keying: keyingOf(params),
    outlineMm: {min: s.outline.min.map(v => v * PX), max: s.outline.max.map(v => v * PX)}
  };
}

export function build(params) {
  const s = shape(params), {style, rows, cols, keyPosition} = params;
  const housing = params.housing === 'ivory' ? ivory : graphite;
  const parts = [], features = [];
  if (style === 'fan') {
    parts.push([extrude(roundedRect(0, 0, 26.84, 15.36, 0.65), [], 0, 6.58), housing]);
    // The asymmetric guide runs behind the first three positions; its end ribs guide a 3-pin plug.
    features.push(mesh('friction-ramp', extrude(RAMP, [], -9.9, 13.55).applyMatrix4(RAMP_BASIS), housing));
  } else {
    parts.push([extrude(roundedRect(0, 0, s.w, s.d, 1), [], 0, 4), housing]);
    if (style === 'shrouded') {
      const t = 1.8;
      parts.push([block(0, 10, -s.d / 2 + t / 2, s.w, 13, t), housing]);
      for (const x of [-1, 1]) {
        parts.push([block((x * (s.w - t)) / 2, 10, 0, t, 13, s.d), housing]);
        parts.push([block(x * (s.w / 4 + 2.8), 10, (s.d - t) / 2, s.w / 2 - 5.6, 13, t), housing]);
      }
    }
  }
  const pins = [];
  for (let j = 0; j < cols; j++) {
    for (let k = 0; k < rows; k++) {
      const n = j * rows + k + 1;
      if (n === keyPosition) continue;
      pins.push(mesh('pin' + n, squarePost(s.x0 + j * s.pitch, s.z0 - k * s.pitch, s.bottom, s.top, s.post), tin, {featureType: 'contact', contactPosition: n}));
    }
  }
  const object3d = bakeScale(group('pin-header', [...bake(parts), ...features, ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

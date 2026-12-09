// minifit-power-header 1.0.0: the e48523c model/build.js power() builder, ported line for line in registration
// pixels and scaled by PX. Shape tier T1. cols 2, 4 and 12 are CPU_12V_2, CPU_12V_1 and ATX_PWR; each has its own
// pattern of square (S) and chamfered (D) apertures traced from the top-view photo. The housing width follows
// registration.json: w = cols * 11.05 + 4, d = 25.
import {group, mesh} from '../../../kernel/geometry.mjs';
import {bake, bakeScale, block, extrude, hexMaterial, rectangle, roundedRect, squarePost} from '../../../kernel/profile.mjs';

const PX = 305 / 803;
const TOP = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
const graphite = hexMaterial('Graphite nylon', '#27282c');
const recess = hexMaterial('Recess interior', '#16171a');
const tin = hexMaterial('Contact tin', '#d4d1c6', 0.42, 0.31);
const PITCH = 11.05, S = 4.76, D = 25;
const APERTURES = {2: ['SD', 'DS'], 4: ['DSSD', 'SDDS'], 12: ['SDDSSDDSDSSD', 'DSSDDSSDSDDS']};

// Row r runs along +X at z = (r - 0.5) * PITCH; positions are numbered row by row (build.js r * cols + c + 1).
const cell = (cols, r, c) => [(c - (cols - 1) / 2) * PITCH, (r - 0.5) * PITCH];

export function expected({cols}) {
  const w = cols * PITCH + 4, positions = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const [x, z] = cell(cols, r, c);
    positions.push({position: r * cols + c + 1, mm: [x * PX, 12.5 * PX, z * PX]});
  }
  return {
    positions, populated: 2 * cols, rows: 2, cols, missing: [], numbering: 'row_major', pitchMm: {row: PITCH * PX, col: PITCH * PX}, pin1Mm: positions[0].mm,
    keying: 'square (S) and chamfered (D) apertures ' + APERTURES[cols].join(' / '),
    outlineMm: {min: [(-w / 2) * PX, 0, (-D / 2) * PX], max: [(w / 2) * PX, 32 * PX, (D / 2 + 2.8) * PX]}
  };
}

export function build({cols}) {
  const w = cols * PITCH + 4, holes = [], pins = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const [x, z] = cell(cols, r, c), n = r * cols + c + 1;
    const chamfered = [[-S, -S], [S, -S], [S, S * 0.42], [S * 0.42, S], [-S * 0.42, S], [-S, S * 0.42]].map(([a, b]) => [a + x, b + z]);
    holes.push(APERTURES[cols][r][c] === 'D' ? chamfered : rectangle(x, z, 2 * S, 2 * S));
    pins.push(mesh('pin' + n, squarePost(x, z, 4, 21, 1.75), tin, {featureType: 'contact', contactPosition: n}));
  }
  const parts = [
    [extrude(roundedRect(0, 0, w, D, 1.15), holes, 3, 29), graphite],
    [block(0, 2, 0, w, 4, D), recess],
    [block(0, 24, D / 2 + 1.2, Math.min(15, w * 0.55), 4, 3.2), graphite]
  ];
  const object3d = bakeScale(group('minifit-power-header', [...bake(parts), ...pins]), PX);
  return {object3d, contacts: pins.map(p => p.userData.contactPosition), frame: {positionMm: [0, 0, 0], quaternion: TOP}, keepOut: []};
}

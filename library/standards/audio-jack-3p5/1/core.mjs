// 3.5 mm audio jack, right angle SMT (Same Sky SJ-3523-SMT, the three-terminal model of SJ-352X-SMT). Frame: origin
// at the envelope centre; +z out of the bore (the front of the collar, at z = (bodyDepth + collarLength) / 2), +y up
// from the board, +x to the right of a viewer facing the bore. The seating plane is y = -bodyHeight / 2. The datasheet
// places the terminals on the board but not the spring contacts inside the bore, so the three contacts here are the
// terminals' solder tabs, each at the centre of its recommended pad: 1 sleeve and 2 tip on the right, 3 ring on the
// left. They follow no grid, so each is its own one-cell segment. The port lifted each from the seating plane to the
// middle of its tab's thickness (its terminal's t from the material table, 0.2 or 0.3), where the drawn tab's centre
// is; x, z, the count and the numbering are unchanged.
// Surface roles: housing (the outside of the body and its collar), cavity (the bore: its lining and its bottom, so
// seen straight on the bore reads as a dark hole), pin (each terminal's leg up the side of the body), contact (the
// three solder tabs). Until the fix in place, the bottom of the bore took the housing role and the body's own bore
// walls lay on the lining, so the bore read in the housing colour; the bore is now drawn by the cavity alone. The fix
// is look-only, and a cavity needs no finish from the job.
// The detailed shape, after the earlier hand-built model's rearPort() (c1afc65 build.js), every number from
// standard.json:
// - the body: housingWidth across, bodyHeight tall and bodyDepth deep, behind the collar, drawn as its outer faces;
// - the collar: a round boss collarDiameter across, collarLength long in front of the body, round the bore;
// - the bore: boreDiameter across, boreFromTop below the top, boreDepth deep from the front of the collar (the mating
//   plug's length), lined (node mating-face) to its round bottom, which closes it;
// - each terminal: a solder tab on the board, out from the side of the body to the terminalSpan, tabWidth (the tip's
//   tipTabWidth) along the body and its terminal's thickness thick, and a leg of the same width up the side of the body
//   to legHeight.
import {THREE, box, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {circle} from '#shapes/profile.mjs';

const XYZ = 1 + 2;
const front = d => (d.bodyDepth - d.collarLength) / 2;
// The terminals: [side, distance from the front of the body, thickness, tab width] for 1 sleeve, 2 tip, 3 ring.
const terminals = d => [[1, d.sleeveFromFront, d.sleeveThickness, d.tabWidth], [1, d.tipFromFront, d.tipThickness, d.tipTabWidth], [-1, d.ringFromFront, d.ringThickness, d.tabWidth]];

export function contacts(d, {contacts: count}) {
  const x = (d.padInner + d.padOuter) / 2, y = -d.bodyHeight / 2;
  const cells = terminals(d).map(([side, from, t]) => [side * x, y + t / 2, front(d) - from]).slice(0, count);
  const positions = cells.map((mm, i) => ({position: i + 1, mm}));
  const segments = cells.map((pin1Mm, i) => ({firstPosition: i + 1, rows: 1, cols: 1, numbering: 'row_major', pin1Mm, colStepMm: [0, 0, 0], rowStepMm: [0, 0, 0]}));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => {
  const depth = d.bodyDepth + d.collarLength;
  return {min: [-d.terminalSpan / 2, -d.bodyHeight / 2, -depth / 2], max: [d.terminalSpan / 2, d.bodyHeight / 2, depth / 2]};
};

// The bore at the front of the collar.
export const matingFace = d => {
  const z = (d.bodyDepth + d.collarLength) / 2, y = d.bodyHeight / 2 - d.boreFromTop, r = d.boreDiameter / 2;
  return {min: [-r, y - r, z], max: [r, y + r, z]};
};

// ---- Geometry helpers: front-view outlines are [x, y] point lists ----
const area = o => o.reduce((sum, [x, y], i) => sum + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y, 0);
const ccw = o => (area(o) > 0 ? o : [...o].reverse());
// The side walls of an outline from z0 to z1, facing into it, or out of it (out true).
function walls(outline, z0, z1, out) {
  const o = ccw(outline), points = [];
  o.forEach(([x, y], i) => {
    const [u, v] = o[(i + 1) % o.length], a = [x, y, z0], b = [u, v, z0], c = [u, v, z1], e = [x, y, z1];
    points.push(...(out ? [...a, ...b, ...c, ...a, ...c, ...e] : [...a, ...c, ...b, ...a, ...e, ...c]));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, XYZ));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((points.length / XYZ) * 2).fill(0), 2));
  geometry.computeVertexNormals();
  return geometry;
}
// A flat face at z of an outline with holes, facing +z (front true) or -z.
function plate(outline, holes, z, front) {
  const vector = ([x, y]) => new THREE.Vector2(front ? x : -x, y);
  const shape = new THREE.Shape(outline.map(vector));
  shape.holes = holes.map(hole => new THREE.Path(hole.map(vector)));
  const geometry = new THREE.ShapeGeometry(shape).toNonIndexed();
  if (!front) geometry.rotateY(Math.PI);
  geometry.translate(0, 0, z);
  return geometry;
}
const corners = (min, max) => box([0, 1, 2].map(k => max[k] - min[k]), [0, 1, 2].map(k => (min[k] + max[k]) / 2)).toNonIndexed();

// The body with its collar, drawn as their outer faces, the bore (node mating-face: its lining and its bottom) and
// the terminals' legs. Only the cavity draws the bore, so no housing face lies on its lining or its bottom.
export function housing(d) {
  const face = front(d), tip = face + d.collarLength, back = -tip, w = d.housingWidth / 2, h = d.bodyHeight / 2;
  const y = h - d.boreFromTop, bore = circle(0, y, d.boreDiameter / 2), collar = circle(0, y, d.collarDiameter / 2), bottom = tip - d.boreDepth;
  const body = [[w, h], [-w, h], [-w, -h], [w, -h]];
  const legs = terminals(d).map(([side, from, t, width]) => {
    const z = face - from, x0 = side > 0 ? w : -w - t;
    return corners([x0, t - h, z - width / 2], [x0 + t, d.legHeight - h, z + width / 2]);
  });
  const outside = [walls(body, back, face, true), plate(body, [], back, false), plate(body, [collar], face, true), walls(collar, face, tip, true), plate(collar, [bore], tip, true)];
  return group('housing', [
    mesh('body', merge(outside), role('housing')),
    mesh('mating-face', merge([walls(bore, bottom, tip, false), plate(bore, [], bottom, true)]), role('cavity')),
    mesh('legs', merge(legs), role('pin'))
  ]);
}

// Each solder tab out from the side of the body to the terminal span, centred on its position and tagged with it.
export function buildCore(d, params) {
  const span = d.terminalSpan / 2, widths = terminals(d).map(([, , t, width]) => [t, width]);
  return group('contacts', contacts(d, params).positions.map(({position, mm: [x, y, z]}) => {
    const [t, width] = widths[position - 1], length = 2 * (span - Math.abs(x));
    return mesh('contact' + position, box([length, t, width], [x, y, z]), role('contact'), {featureType: 'contact', contactPosition: position});
  }));
}

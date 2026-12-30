// 2.00 mm vertical pin header, one or two rows, open (Samtec TMM-1XX-XX-XX-X-XX-XXX rev AZ, -S or -D body, -01
// terminal). Frame: origin at the housing centre on the board's top surface, +y up out of the board (the insertion
// axis), +x along the housing length, +z across it. Pin 1 is at the -x end and the columns advance along +x; with two
// rows the odd positions (pin 1's row) lie at +z and the even positions at -z, numbered column by column (1 and 2
// share the first column), in one segment whose rows step towards -z, as pin-header-2p54@1 numbers its two-row
// headers. One row is a plain row along +x. Every number comes from standard.json dimensions.
// Surface roles: housing (the strip), pin (the posts).
// The detailed shape, after the earlier hand-built model's header() (c1afc65 build.js), as pin-header-2p54@1 draws
// its open strip: the body, housingHeight tall, with a notch in both long faces at every column boundary (FIG. 1 side
// and top views; breakNotchWidth and breakNotchDepth estimated) and, under each column, the recess the FIG. 1 side
// view draws (standoffRecessHeight and standoffRecessWidth, estimated), so the body stands on feet between the posts.
// The body above the recesses is the node mating-face. Each post is a square shaft with the swaged tip of profile.mjs
// squarePost(), from the body top to the tip, tagged as its contact; the tails below the body are not drawn.
import {role, mesh, group, merge} from '#shapes/geometry.mjs';
import {extrude, squarePost} from '#shapes/profile.mjs';

const postMaterial = role('pin');
const span = (count, pitch) => (count - 1) * pitch;
const housingLength = (d, params) => span(params.cols, d.pitch) + d.lengthOverSpan;
const housingDepth = (d, params) => (params.rows === 1 ? d.singleRowDepth : d.doubleRowDepth);
// missing: the empty positions, one (0 for none) or a list.
const emptyOf = ({missing}) => (Array.isArray(missing) ? [...missing].sort((a, b) => a - b) : missing ? [missing] : []);

// Contacts sit at the middle of the exposed post, postAboveHousing / 2 above the housing top.
const postY = d => d.housingHeight + d.postAboveHousing / 2;

export function contacts(d, params) {
  const {rows, cols} = params, empty = emptyOf(params);
  const y = postY(d);
  const pin1Mm = [-span(cols, d.pitch) / 2, y, span(rows, d.pitch) / 2];
  const positions = [];
  for (let position = 1; position <= rows * cols; position++) {
    if (empty.includes(position)) continue;
    const i = position - 1;
    positions.push({position, mm: [pin1Mm[0] + Math.floor(i / rows) * d.pitch, y, pin1Mm[2] - (i % rows) * d.pitch]});
  }
  const keying = empty.length ? (empty.length === 1 ? 'position ' : 'positions ') + empty.join(', ') + ' empty' : null;
  const common = {positions, populated: positions.length, missing: empty, ...(keying ? {keying} : {})};
  if (rows === 1) return {...common, rows, cols, numbering: 'row_major', pitchMm: {row: 0, col: d.pitch}, pin1Mm};
  return {...common, segments: [{firstPosition: 1, rows, cols, numbering: 'column_major', pin1Mm, colStepMm: [d.pitch, 0, 0], rowStepMm: [0, 0, -d.pitch]}]};
}

export function envelope(d, params) {
  const x = housingLength(d, params) / 2, z = housingDepth(d, params) / 2;
  return {min: [-x, 0, -z], max: [x, d.housingHeight + d.postAboveHousing, z]};
}

// The housing top, where the plug seats.
export function matingFace(d, params) {
  const x = housingLength(d, params) / 2, z = housingDepth(d, params) / 2;
  return {min: [-x, d.housingHeight, -z], max: [x, d.housingHeight, z]};
}

// The x of each column, pin 1's at -x, and of each boundary half-way between two columns.
const columnsX = (d, {cols}) => Array.from({length: cols}, (_, i) => -span(cols, d.pitch) / 2 + i * d.pitch);
const boundariesX = (d, params) => columnsX(d, params).slice(1).map(x => x - d.pitch / 2);

// The body's top-view outline from x0 to x1, [x, z] points, with a V notch in both long faces at each column
// boundary strictly inside (x0, x1).
function stripOutline(d, x0, x1, depth, boundaries) {
  const half = depth / 2, w = d.breakNotchWidth / 2, inside = boundaries.filter(b => b - w > x0 && b + w < x1);
  const front = [[x0, -half], ...inside.flatMap(b => [[b - w, -half], [b, d.breakNotchDepth - half], [b + w, -half]]), [x1, -half]];
  const back = [[x1, half], ...[...inside].reverse().flatMap(b => [[b + w, half], [b, half - d.breakNotchDepth], [b - w, half]]), [x0, half]];
  return [...front, ...back];
}

// The notched body above the standoff recesses (the node mating-face) and the feet between them.
export function housing(d, params) {
  const length = housingLength(d, params), depth = housingDepth(d, params), boundaries = boundariesX(d, params);
  const recess = d.standoffRecessHeight, w = d.standoffRecessWidth / 2, xs = columnsX(d, params);
  const body = extrude(stripOutline(d, -length / 2, length / 2, depth, boundaries), [], recess, d.housingHeight - recess);
  const edges = [-length / 2, ...xs.flatMap(x => [x - w, x + w]), length / 2];
  const feet = Array.from({length: xs.length + 1}, (_, i) => extrude(stripOutline(d, edges[2 * i], edges[2 * i + 1], depth, boundaries), [], 0, recess));
  return group('housing', [mesh('mating-face', body, role('housing')), mesh('standoff-feet', merge(feet), role('housing'))]);
}

// The exposed posts, square with swaged tips, each tagged with its contact position.
export function buildCore(d, params) {
  const top = d.housingHeight + d.postAboveHousing;
  return group('contacts', contacts(d, params).positions.map(p => mesh('post' + p.position, squarePost(p.mm[0], p.mm[2], d.housingHeight, top, d.postWidth), postMaterial, {featureType: 'contact', contactPosition: p.position})));
}

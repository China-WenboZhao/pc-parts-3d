// 2.54 mm vertical pin header: one row (TE C-146280) or two rows (TE C-146256), open, or two rows in a shrouded
// AMP-LATCH housing with a centre polarization slot (TE C-5103308). Frame: origin at the housing centre on the
// board's top surface, +y up out of the board (the insertion axis), +x along the housing length, +z across it.
// Pin 1 is at the -x end and the columns advance along +x. With two rows, the odd positions (pin 1's row) lie at
// +z and the even positions at -z, numbered column by column (1 and 2 share the first column). Seen from the top
// with the pin 1 row at the top of the view, pin 1 is at the top right, as TE C-5103308 draws it and the ASUS
// manual draws its headers; the single-grid form would number the mirror image, so two rows use one segment
// whose rows step towards -z. One row is a plain row along +x. The shroud's polarization slot is in the long wall
// on the pin 1 row side, at +z.
// Surface roles: housing (the strip or the shroud), pin (the posts).
// The detailed shape, after the earlier hand-built model's header() (c1afc65 build.js), every number from
// standard.json:
// - open (TE C-146256, C-146280): the breakaway strip, openHousingHeight tall, with a V notch in both long faces at
//   every column boundary (breakNotchWidth x breakNotchDepth, estimated from the C-146256 top view) and, under each
//   column, the standoff recess the front views draw (standoffRecessHeight, sourced; standoffRecessWidth, estimated),
//   so the strip stands on feet between the posts. The strip above the recesses is the node mating-face.
// - shrouded (TE C-5103308): the end walls shroudEndWall thick standing on the board (the end standoffs), the body
//   between them raised shroudStandoffHeight off the board, its cavity floor shroudPostLength below the rim, and the
//   long walls shroudSideWall thick (estimated) up to the rim. The +z wall has the centre polarization slot,
//   keySlotWidth wide; the -z wall has the double bar polarization slots, doubleBarSlotWidth wide and
//   doubleBarSlotInset from each end wall's inner face, the +x one omitted where the two would overlap (note 3: the
//   10-position assembly), or, with pin2Wall "plain", no slot (the plain far wall of a motherboard's short USB 2.0 or
//   COM box header, where TE's slot layout no longer fits). Both kinds of slot are cut from the rim down to the cavity
//   floor (the front view draws the double bar slots so; no view gives the centre slot's depth). The walls are the
//   node mating-face. A job gives a board's shorter or shallower shroud as dimensions overrides of
//   shroudLengthOverSpan and shroudDepth: the end walls and slots follow, and the contacts stay where they are.
// - each post a square shaft with the swaged tip of profile.mjs squarePost(), from the strip top (open) or the
//   cavity floor (shrouded) to the tip, tagged as its contact. The tails below the housing are not drawn.
import {box, role, mesh, group, merge} from '#shapes/geometry.mjs';
import {extrude, squarePost} from '#shapes/profile.mjs';

const postMaterial = role('pin');
const isShrouded = ({housing}) => housing === 'shrouded';
const span = (count, pitch) => (count - 1) * pitch;

// The housing: length along x, depth along z, the height of its top (where the plug seats, or the shroud's rim)
// and the top of the envelope (the post tips of an open header, the shroud's rim of a shrouded one).
const housingLength = (d, params) => span(params.cols, d.pitch) + (isShrouded(params) ? d.shroudLengthOverSpan : params.rows === 1 ? d.singleRowLengthOverSpan : d.doubleRowLengthOverSpan);
const housingDepth = (d, params) => (isShrouded(params) ? d.shroudDepth : params.rows === 1 ? d.singleRowDepth : d.doubleRowDepth);
const housingTop = (d, params) => (isShrouded(params) ? d.shroudHeight : d.openHousingHeight);
const envelopeTop = (d, params) => (isShrouded(params) ? d.shroudHeight : d.openHousingHeight + d.postAboveHousing);

// The exposed post: its length, its width and the height of its centre. An open header's post stands
// postAboveHousing above the housing. A shrouded header's post stands shroudPostLength above the cavity floor;
// the drawing gives neither the floor height nor the gap from the tips to the rim (it draws the tips just below
// the rim), so the tips are put at the rim, a stated convention.
const post = (d, params) => (isShrouded(params)
  ? {length: d.shroudPostLength, width: d.shroudPostWidth, y: d.shroudHeight - d.shroudPostLength / 2}
  : {length: d.postAboveHousing, width: d.openPostWidth, y: d.openHousingHeight + d.postAboveHousing / 2});

// missing: the empty positions, one (0 for none) or a list, such as the 20-8 panel header's eight.
const emptyOf = ({missing}) => (Array.isArray(missing) ? [...missing].sort((a, b) => a - b) : missing ? [missing] : []);
const keyingOf = params => {
  const empty = emptyOf(params), text = empty.length ? (empty.length === 1 ? 'position ' : 'positions ') + empty.join(', ') + ' empty' : '';
  if (isShrouded(params)) return 'centre polarization slot in the pin 1 row wall' + (text ? ', ' + text : '');
  return text || undefined;
};

export function contacts(d, params) {
  const {rows, cols} = params, empty = emptyOf(params);
  const y = post(d, params).y;
  const pin1Mm = [-span(cols, d.pitch) / 2, y, span(rows, d.pitch) / 2];
  const positions = [];
  for (let position = 1; position <= rows * cols; position++) {
    if (empty.includes(position)) continue;
    const i = position - 1;
    positions.push({position, mm: [pin1Mm[0] + Math.floor(i / rows) * d.pitch, y, pin1Mm[2] - (i % rows) * d.pitch]});
  }
  const keying = keyingOf(params);
  const common = {positions, populated: positions.length, missing: empty, ...(keying ? {keying} : {})};
  if (rows === 1) return {...common, rows, cols, numbering: 'row_major', pitchMm: {row: 0, col: d.pitch}, pin1Mm};
  return {...common, segments: [{firstPosition: 1, rows, cols, numbering: 'column_major', pin1Mm, colStepMm: [d.pitch, 0, 0], rowStepMm: [0, 0, -d.pitch]}]};
}

export function envelope(d, params) {
  const x = housingLength(d, params) / 2, z = housingDepth(d, params) / 2;
  return {min: [-x, 0, -z], max: [x, envelopeTop(d, params), z]};
}

// The housing top: an open header's plug seats on it; a shrouded header's plug enters at the shroud's rim.
export function matingFace(d, params) {
  const x = housingLength(d, params) / 2, z = housingDepth(d, params) / 2, y = housingTop(d, params);
  return {min: [-x, y, -z], max: [x, y, z]};
}

// The x of each column, pin 1's at -x, and of each boundary half-way between two columns.
const columnsX = (d, {cols}) => Array.from({length: cols}, (_, i) => -span(cols, d.pitch) / 2 + i * d.pitch);
const boundariesX = (d, params) => columnsX(d, params).slice(1).map(x => x - d.pitch / 2);

// The open strip's top-view outline from x0 to x1, [x, z] points, with a V notch in both long faces at each column
// boundary strictly inside (x0, x1).
function stripOutline(d, x0, x1, depth, boundaries) {
  const half = depth / 2, w = d.breakNotchWidth / 2, inside = boundaries.filter(b => b - w > x0 && b + w < x1);
  const front = [[x0, -half], ...inside.flatMap(b => [[b - w, -half], [b, d.breakNotchDepth - half], [b + w, -half]]), [x1, -half]];
  const back = [[x1, half], ...[...inside].reverse().flatMap(b => [[b + w, half], [b, half - d.breakNotchDepth], [b - w, half]]), [x0, half]];
  return [...front, ...back];
}

// The open strip: the notched strip above the standoff recesses (the node mating-face) and the feet between them.
function openHousing(d, params) {
  const length = housingLength(d, params), depth = housingDepth(d, params), boundaries = boundariesX(d, params);
  const recess = d.standoffRecessHeight, w = d.standoffRecessWidth / 2, xs = columnsX(d, params);
  const strip = extrude(stripOutline(d, -length / 2, length / 2, depth, boundaries), [], recess, d.openHousingHeight - recess);
  const edges = [-length / 2, ...xs.flatMap(x => [x - w, x + w]), length / 2];
  const feet = Array.from({length: xs.length + 1}, (_, i) => extrude(stripOutline(d, edges[2 * i], edges[2 * i + 1], depth, boundaries), [], 0, recess));
  return group('housing', [mesh('mating-face', strip, role('housing')), mesh('standoff-feet', merge(feet), role('housing'))]);
}

// The intervals of [from, to] left after cutting the gaps [[a, b], ...] out of it.
function segments(from, to, gaps) {
  const result = [];
  let at = from;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > at) result.push([at, a]);
    at = Math.max(at, b);
  }
  if (to > at) result.push([at, to]);
  return result;
}

// The shroud: end walls on the board, the raised body with the cavity floor, and the slotted long walls.
function shroudedHousing(d, params) {
  const length = housingLength(d, params), depth = housingDepth(d, params), rim = d.shroudHeight, floor = rim - d.shroudPostLength;
  const inner = length / 2 - d.shroudEndWall, wallZ = depth / 2 - d.shroudSideWall / 2;
  const key = [[-d.keySlotWidth / 2, d.keySlotWidth / 2]];
  const minusEnd = [d.doubleBarSlotInset - inner, d.doubleBarSlotInset + d.doubleBarSlotWidth - inner];
  const plusEnd = [inner - d.doubleBarSlotInset - d.doubleBarSlotWidth, inner - d.doubleBarSlotInset];
  const bars = params.pin2Wall === 'plain' ? [] : plusEnd[0] > minusEnd[1] ? [minusEnd, plusEnd] : [minusEnd];
  const wall = (z, gaps) => segments(-inner, inner, gaps).map(([a, b]) => box([b - a, rim - floor, d.shroudSideWall], [(a + b) / 2, (rim + floor) / 2, z]));
  const ends = [-1, 1].map(s => box([d.shroudEndWall, rim, depth], [s * (length / 2 - d.shroudEndWall / 2), rim / 2, 0]));
  const walls = merge([...ends, ...wall(wallZ, key), ...wall(-wallZ, bars)]);
  const body = box([2 * inner, floor - d.shroudStandoffHeight, depth], [0, (floor + d.shroudStandoffHeight) / 2, 0]);
  return group('housing', [mesh('mating-face', walls, role('housing')), mesh('cavity-floor', body, role('housing'))]);
}

export function housing(d, params) {
  return isShrouded(params) ? shroudedHousing(d, params) : openHousing(d, params);
}

// The exposed posts, square with swaged tips, each tagged with its contact position.
export function buildCore(d, params) {
  const {length, width, y} = post(d, params), bottom = y - length / 2, top = y + length / 2;
  return group('contacts', contacts(d, params).positions.map(p => mesh('post' + p.position, squarePost(p.mm[0], p.mm[2], bottom, top, width), postMaterial, {featureType: 'contact', contactPosition: p.position})));
}

// 2.54 mm vertical pin header: one row (TE C-146280) or two rows (TE C-146256), open, or two rows in a shrouded
// AMP-LATCH housing with a centre polarization slot (TE C-5103308). Frame: origin at the housing centre on the
// board's top surface, +y up out of the board (the insertion axis), +x along the housing length, +z across it.
// Pin 1 is at the -x end and the columns advance along +x. With two rows, the odd positions (pin 1's row) lie at
// +z and the even positions at -z, numbered column by column (1 and 2 share the first column). Seen from the top
// with the pin 1 row at the top of the view, pin 1 is at the top right, as TE C-5103308 draws it and the ASUS
// manual draws its headers; the single-grid form would number the mirror image, so two rows use one segment
// whose rows step towards -z. One row is a plain row along +x. The shroud's polarization slot is in the long wall
// on the pin 1 row side, at +z.
import {box, material, mesh, group} from '#shapes/geometry.mjs';

const postMaterial = material('pin-header-post', [1, 0.5, 0], 1, 0.5);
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

const keyingOf = params => {
  const empty = params.missing ? 'position ' + params.missing + ' empty' : '';
  if (isShrouded(params)) return 'centre polarization slot in the pin 1 row wall' + (empty ? ', ' + empty : '');
  return empty || undefined;
};

export function contacts(d, params) {
  const {rows, cols, missing} = params;
  const y = post(d, params).y;
  const pin1Mm = [-span(cols, d.pitch) / 2, y, span(rows, d.pitch) / 2];
  const positions = [];
  for (let position = 1; position <= rows * cols; position++) {
    if (position === missing) continue;
    const i = position - 1;
    positions.push({position, mm: [pin1Mm[0] + Math.floor(i / rows) * d.pitch, y, pin1Mm[2] - (i % rows) * d.pitch]});
  }
  const keying = keyingOf(params);
  const common = {positions, populated: positions.length, missing: missing ? [missing] : [], ...(keying ? {keying} : {})};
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

// The shroud's centre polarization slot, seen from the top: the middle of the slot at the rim of the pin 1 row
// wall. The missing_contact landmarks of the empty positions are added from contacts().
export const landmarks = (d, params) => (isShrouded(params) ? [{id: 'key', kind: 'key', view: 'top', localMm: [0, d.shroudHeight, d.shroudDepth / 2]}] : []);

// The exposed posts as square boxes, each tagged with its contact position.
export function buildCore(d, params) {
  const {length, width} = post(d, params);
  return group('contacts', contacts(d, params).positions.map(p => mesh('post' + p.position, box([width, length, width], p.mm), postMaterial, {featureType: 'contact', contactPosition: p.position})));
}

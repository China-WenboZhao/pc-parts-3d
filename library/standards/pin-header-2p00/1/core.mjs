// 2.00 mm vertical pin header, two rows, open (Samtec TMM-1XX-XX-XX-X-XX-XXX rev AZ, -D body, -01 terminal). Frame:
// origin at the housing centre on the board's top surface, +y up out of the board (the insertion axis), +x along
// the housing length, +z across it. Pin 1 is at the -x end and the columns advance along +x; the odd positions
// (pin 1's row) lie at +z and the even positions at -z, numbered column by column (1 and 2 share the first column),
// in one segment whose rows step towards -z, as pin-header-2p54@1 numbers its two-row headers. Every number comes
// from standard.json dimensions; see standard.md.
import {box, material, mesh, group} from '#shapes/geometry.mjs';

const postMaterial = material('pin-header-post', [1, 0.5, 0], 1, 0.5);
const span = (count, pitch) => (count - 1) * pitch;
const housingLength = (d, params) => span(params.cols, d.pitch) + d.lengthOverSpan;

// Contacts sit at the middle of the exposed post, postAboveHousing / 2 above the housing top.
const postY = d => d.housingHeight + d.postAboveHousing / 2;

export function contacts(d, params) {
  const {rows, cols, missing} = params;
  const y = postY(d);
  const pin1Mm = [-span(cols, d.pitch) / 2, y, span(rows, d.pitch) / 2];
  const positions = [];
  for (let position = 1; position <= rows * cols; position++) {
    if (position === missing) continue;
    const i = position - 1;
    positions.push({position, mm: [pin1Mm[0] + Math.floor(i / rows) * d.pitch, y, pin1Mm[2] - (i % rows) * d.pitch]});
  }
  return {
    positions, populated: positions.length, missing: missing ? [missing] : [], ...(missing ? {keying: 'position ' + missing + ' empty'} : {}),
    segments: [{firstPosition: 1, rows, cols, numbering: 'column_major', pin1Mm, colStepMm: [d.pitch, 0, 0], rowStepMm: [0, 0, -d.pitch]}]
  };
}

export function envelope(d, params) {
  const x = housingLength(d, params) / 2, z = d.doubleRowDepth / 2;
  return {min: [-x, 0, -z], max: [x, d.housingHeight + d.postAboveHousing, z]};
}

// The housing top, where the plug seats.
export function matingFace(d, params) {
  const x = housingLength(d, params) / 2, z = d.doubleRowDepth / 2;
  return {min: [-x, d.housingHeight, -z], max: [x, d.housingHeight, z]};
}

// An open header has no key; the missing_contact landmark of the empty position is added from contacts().
export const landmarks = () => [];

// The housing strip, the node mating-face, with the posts above it, each tagged with its contact position.
export function housing(d, params) {
  const length = housingLength(d, params);
  return group('housing', [mesh('mating-face', box([length, d.housingHeight, d.doubleRowDepth], [0, d.housingHeight / 2, 0]), material('pin-header-housing', [0, 0, 0], 0, 0.5))]);
}

export function buildCore(d, params) {
  return group('contacts', contacts(d, params).positions.map(p => mesh('post' + p.position, box([d.postWidth, d.postAboveHousing, d.postWidth], p.mm), postMaterial, {featureType: 'contact', contactPosition: p.position})));
}

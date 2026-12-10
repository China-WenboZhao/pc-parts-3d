// 4-pin fan header with a friction-lock wall (Molex SD-47053-001, 47053-1000). Frame: origin at the housing centre
// on the board's top surface, +y up out of the board (the insertion axis), +x along the row, +z from the open side
// towards the wall. Pin 1 is at -x and the positions advance along +x: seen from the open side (the drawing's front
// view, wall behind the posts), circuit 1 is on the right, and seen from the top with the wall at the top of the
// view, pin 1 is on the right. The row sits frontFaceToRow behind the open-side face. The friction-lock wall stands
// at the back (+z); the front view draws it behind circuits 1 to 3 only, centred on circuit 2, its length not
// dimensioned.
import {box, material, mesh, group} from '#shapes/geometry.mjs';

const postMaterial = material('fan-header-post', [1, 0.5, 0], 1, 0.5);
const count = 2 * 2;
// The housing height: the whole pin less its tail below the housing and its post above it (47053-1000).
const housingHeight = d => d.pinLength - d.tailLength - d.postAboveHousing;
const rowZ = d => d.frontFaceToRow - d.housingDepth / 2;
const pin1X = d => -(count - 1) * d.pitch / 2;

export function contacts(d) {
  const pin1Mm = [pin1X(d), housingHeight(d) + d.postAboveHousing / 2, rowZ(d)];
  const positions = Array.from({length: count}, (_, i) => ({position: i + 1, mm: [pin1Mm[0] + i * d.pitch, pin1Mm[1], pin1Mm[2]]}));
  return {positions, populated: count, rows: 1, cols: count, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: d.pitch}, pin1Mm};
}

// From the board to the post tips; the friction-lock wall (wallHeight) stays below the tips.
export const envelope = d => ({min: [-d.housingLength / 2, 0, -d.housingDepth / 2], max: [d.housingLength / 2, d.pinLength - d.tailLength, d.housingDepth / 2]});

// The housing top, where the plug seats.
export const matingFace = d => ({min: [-d.housingLength / 2, housingHeight(d), -d.housingDepth / 2], max: [d.housingLength / 2, housingHeight(d), d.housingDepth / 2]});

// The friction-lock wall, seen from the top: over circuit 2, halfway up the wall above the housing, and halfway
// between the ramp tip (rampGap from the post's wall-side face) and the back of the housing.
export const landmarks = d => [{
  id: 'polarizing_wall', kind: 'polarizing_wall', view: 'top',
  localMm: [pin1X(d) + d.pitch, (housingHeight(d) + d.wallHeight) / 2, (rowZ(d) + d.postWidth / 2 + d.rampGap + d.housingDepth / 2) / 2]
}];

// The posts above the housing as square boxes, each tagged with its contact position.
export const buildCore = d => group('contacts', contacts(d).positions.map(p => mesh('post' + p.position, box([d.postWidth, d.postAboveHousing, d.postWidth], p.mm), postMaterial, {featureType: 'contact', contactPosition: p.position})));

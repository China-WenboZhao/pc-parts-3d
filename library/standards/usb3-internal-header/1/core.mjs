import {box, material, mesh, group} from '#shapes/geometry.mjs';
// USB 3.0 internal connector board header (Intel USB 3.0 Internal Connector and Cable Specification Rev 1.0, Figure
// 2-1 p. 8 and Figure 3-1 pp. 17-18): two rows of ten 2.00 mm positions, 19 pins with position 20 removed, in a
// shroud keyed by a slot in the wall on the pin 1-10 side. Frame: origin at the housing centre on the board's top
// surface, +y up out of the board. Columns run along +x, rows along +z. Row 0, at -z next to the key wall, holds pins
// 1-10 from left to right; row 1 holds pins 11-19 from right to left, so pin 11 sits beside pin 10 and the removed
// position 20 beside pin 1: the zigzag numbering of Figure 2-1. Contacts sit at the middle of the exposed pin, which
// rises pinLength from the shroud floor; the floor lies cavityDepth below the mating face (Section D-D).
const pinMaterial = material('usb3-header-pin', [1, 0.5, 0], 1, 0.5);
const ROWS = 2;
const columns = ({pinSpan, pitch}) => Math.round(pinSpan / pitch) + 1;

export function contacts(dims) {
  const {pitch, housingHeight, cavityDepth, pinLength} = dims, cols = columns(dims), total = ROWS * cols;
  const pin1Mm = [-(cols - 1) * pitch / 2, housingHeight - cavityDepth + pinLength / 2, -pitch / 2];
  const positions = [];
  // Position 20, the last of the zigzag, is removed.
  for (let i = 0; i < total - 1; i++) {
    const row = Math.floor(i / cols), k = i % cols, col = row % 2 === 0 ? k : cols - 1 - k;
    positions.push({position: i + 1, mm: [pin1Mm[0] + col * pitch, pin1Mm[1], pin1Mm[2] + row * pitch]});
  }
  return {positions, populated: positions.length, rows: ROWS, cols, missing: [total], numbering: 'zigzag', pitchMm: {row: pitch, col: pitch}, pin1Mm};
}

export const envelope = ({housingLength, housingWidth, housingHeight}) => ({min: [-housingLength / 2, 0, -housingWidth / 2], max: [housingLength / 2, housingHeight, housingWidth / 2]});

// The mating face is the top of the shroud, the whole housing outline at its full height.
export const matingFace = ({housingLength, housingWidth, housingHeight}) => ({min: [-housingLength / 2, housingHeight, -housingWidth / 2], max: [housingLength / 2, housingHeight, housingWidth / 2]});

// The key slot: on the centre line, at the top of the -z wall (pin 1-10 side), half way through that wall.
export const landmarks = ({housingHeight, housingWidth, cavityWidth}) => [{id: 'key', kind: 'key', localMm: [0, housingHeight, -(housingWidth + cavityWidth) / (2 * 2)], view: 'top'}];

export function buildCore(dims) {
  const {pinWidth, pinLength} = dims;
  return group('contacts', contacts(dims).positions.map(p => mesh('pin' + p.position, box([pinWidth, pinLength, pinWidth], p.mm), pinMaterial, {featureType: 'contact', contactPosition: p.position})));
}

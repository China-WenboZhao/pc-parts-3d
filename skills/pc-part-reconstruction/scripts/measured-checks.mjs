// Measured checks (design spec section 7): computed from exported GLB bytes and declared inputs, with no reviewer.
import {IDENTITY, distance, fromTRS, multiply, quatFromAxisAngle, quatMultiply, transformPoint} from './transform.mjs';

export const DEFAULT_TOLERANCE_MM = 0.01;

// Row and column of a contact position under the declared numbering. Pin 1 is always row 0, column 0.
export function gridIndex(expected, position) {
  const i = position - 1;
  if (expected.numbering === 'row_major') return {row: Math.floor(i / expected.cols), col: i % expected.cols};
  if (expected.numbering === 'column_major') return {row: i % expected.rows, col: Math.floor(i / expected.rows)};
  if (expected.numbering === 'zigzag') {
    const row = Math.floor(i / expected.cols), k = i % expected.cols;
    return {row, col: row % 2 === 0 ? k : expected.cols - 1 - k};
  }
  throw Error('Unknown numbering ' + expected.numbering);
}

// Grid cell centre in the component frame: columns advance along +X, rows along +Z, from pin 1.
export function gridCell(expected, position) {
  const {row, col} = gridIndex(expected, position);
  return [expected.pin1Mm[0] + col * expected.pitchMm.col, expected.pin1Mm[1], expected.pin1Mm[2] + row * expected.pitchMm.row];
}

// The contact layout as segments numbered continuously: segment k holds positions firstPosition ..
// firstPosition + rows * cols - 1. Inside a segment, columns advance by colStepMm and rows by rowStepMm from the
// segment's pin1Mm, in the segment's numbering. A key gap or a notch starts a new segment; a second side or a
// half-pitch stagger is a step with more than one non-zero axis. The single-grid form {rows, cols, numbering,
// pitchMm, pin1Mm} is one segment with columns along +X and rows along +Z; an empty grid has no segments.
export function contactSegments(expected) {
  if (Array.isArray(expected.segments)) return expected.segments;
  if (!expected.rows || !expected.cols) return [];
  return [{
    firstPosition: 1, rows: expected.rows, cols: expected.cols, numbering: expected.numbering, pin1Mm: expected.pin1Mm,
    colStepMm: [expected.pitchMm.col, 0, 0], rowStepMm: [0, 0, expected.pitchMm.row]
  }];
}

// Positions in the layout, populated or missing.
export const contactTotal = expected => contactSegments(expected).reduce((total, s) => total + s.rows * s.cols, 0);

// The segment that holds a position, and the position's number inside that segment (from 1).
function locate(expected, position) {
  for (const segment of contactSegments(expected)) {
    const local = position - segment.firstPosition + 1;
    if (local >= 1 && local <= segment.rows * segment.cols) return {segment, local};
  }
  return null;
}

// Cell centre of a position in the component frame, or null when no segment holds the position.
export function contactCell(expected, position) {
  const found = locate(expected, position);
  if (!found) return null;
  const {segment, local} = found;
  const {row, col} = gridIndex(segment, local);
  return [0, 1, 2].map(axis => segment.pin1Mm[axis] + col * segment.colStepMm[axis] + row * segment.rowStepMm[axis]);
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
};

// Pitch measured from centres of grid-adjacent contacts within one segment.
function measuredPitch(byPosition, segment) {
  const cells = new Map();
  for (const [position, centre] of byPosition) {
    const local = position - segment.firstPosition + 1;
    if (local < 1 || local > segment.rows * segment.cols) continue;
    const {row, col} = gridIndex(segment, local);
    cells.set(row + ',' + col, centre);
  }
  const along = (dr, dc) => {
    const gaps = [];
    for (const [key, centre] of cells) {
      const [row, col] = key.split(',').map(Number);
      const next = cells.get(row + dr + ',' + (col + dc));
      if (next) gaps.push(distance(centre, next));
    }
    return median(gaps);
  };
  return {row: along(1, 0), col: along(0, 1)};
}

// centres: [{position, center: [x,y,z] mm}] in the frame named by expectedToFrame (identity: component frame).
// Checks count, numbering, each contact against its cell, pin 1, uniqueness and the pitch of every segment.
export function measureContactGrid({centres, expected, toleranceMm, expectedToFrame = IDENTITY}) {
  const issues = [];
  const populated = new Set(expected.positions.map(p => p.position));
  if (centres.length !== expected.populated) issues.push('Measured ' + centres.length + ' contacts, expected ' + expected.populated);
  const byPosition = new Map();
  for (const c of centres) {
    if (!Number.isInteger(c.position) || !populated.has(c.position)) {
      issues.push('Contact position ' + c.position + ' is not a populated position');
      continue;
    }
    if (byPosition.has(c.position)) {
      issues.push('Duplicate contact position ' + c.position);
      continue;
    }
    if (!c.center) {
      issues.push('Contact ' + c.position + ' has no vertices');
      continue;
    }
    const cell = contactCell(expected, c.position);
    if (!cell) {
      issues.push('Contact position ' + c.position + ' is outside every layout segment');
      continue;
    }
    byPosition.set(c.position, c.center);
    const error = distance(c.center, transformPoint(expectedToFrame, cell));
    if (error > toleranceMm) issues.push('Contact ' + c.position + ' is ' + error.toFixed(4) + ' mm from its grid cell (tolerance ' + toleranceMm + ' mm)');
  }
  for (const position of populated) if (!byPosition.has(position)) issues.push('No contact for populated position ' + position);
  const placed = [...byPosition.entries()];
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    if (distance(placed[i][1], placed[j][1]) <= toleranceMm) issues.push('Contacts ' + placed[i][0] + ' and ' + placed[j][0] + ' occupy the same place');
  }
  if (populated.has(1) && byPosition.has(1) && distance(byPosition.get(1), transformPoint(expectedToFrame, contactCell(expected, 1))) > toleranceMm) {
    issues.push('Pin 1 is not at its expected location');
  }
  const segmented = Array.isArray(expected.segments);
  const segments = contactSegments(expected).map((segment, index) => {
    const pitchMm = measuredPitch(byPosition, segment);
    const declared = {row: Math.hypot(...segment.rowStepMm), col: Math.hypot(...segment.colStepMm)};
    for (const axis of ['row', 'col']) {
      if (pitchMm[axis] !== null && Math.abs(pitchMm[axis] - declared[axis]) > toleranceMm) {
        const what = segmented ? 'Segment ' + (index + 1) + ' measured ' : 'Measured ';
        issues.push(what + axis + ' pitch ' + pitchMm[axis].toFixed(4) + ' mm, expected ' + Number(declared[axis].toFixed(4)) + ' mm');
      }
    }
    return {firstPosition: segment.firstPosition, pitchMm};
  });
  return {status: issues.length ? 'fail' : 'pass', issues, count: centres.length, pitchMm: segments[0]?.pitchMm ?? {row: null, col: null}, segments};
}

// Bounds of the exported vertices against the declared outline.
export function measureOutline({points, expected, toleranceMm}) {
  if (!points.length) return {status: 'fail', issues: ['No vertices to measure']};
  // Loops, not Math.min(...points): dense components exceed the engine's argument limit.
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], p[axis]);
      max[axis] = Math.max(max[axis], p[axis]);
    }
  }
  const issues = [];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(min[axis] - expected.outlineMm.min[axis]) > toleranceMm || Math.abs(max[axis] - expected.outlineMm.max[axis]) > toleranceMm) {
      issues.push('Outline axis ' + 'xyz'[axis] + ' is ' + min[axis].toFixed(4) + '..' + max[axis].toFixed(4) + ' mm, expected ' + expected.outlineMm.min[axis] + '..' + expected.outlineMm.max[axis] + ' mm');
    }
  }
  return {status: issues.length ? 'fail' : 'pass', issues};
}

// Rotation tolerance for frame checks: the largest allowed difference between unit axis vectors
// (about 0.0006 degrees), above the float32 rounding of GLB transforms.
export const AXIS_TOLERANCE = 1e-5;

// Placement of an instance in the board frame (mm). Top-side parts turn about +Y; bottom-side parts are
// flipped 180 degrees about +X first. Generators place parts the same way, with their own code.
export function placementMatrix(placement) {
  let rotation = quatFromAxisAngle([0, 1, 0], placement.rotationDeg);
  if (placement.side === 'bottom') rotation = quatMultiply(rotation, quatFromAxisAngle([1, 0, 0], 180));
  return fromTRS(placement.positionMm, rotation);
}

// Expected board-frame transform of an interface node: the placement, then the component's mating frame.
export function interfaceFrameMatrix(placement, frame) {
  return multiply(placementMatrix(placement), fromTRS(frame.positionMm, frame.quaternion));
}

// Compare two rigid transforms in mm: origins within toleranceMm, rotation axes within AXIS_TOLERANCE.
export function compareFrames(actual, expected, toleranceMm, label) {
  const issues = [];
  const offset = distance([actual[12], actual[13], actual[14]], [expected[12], expected[13], expected[14]]);
  if (offset > toleranceMm) issues.push(label + ' is ' + offset.toFixed(4) + ' mm from its expected position (tolerance ' + toleranceMm + ' mm)');
  for (let column = 0; column < 3; column++) {
    const axis = m => [m[column * 4], m[column * 4 + 1], m[column * 4 + 2]];
    if (distance(axis(actual), axis(expected)) > AXIS_TOLERANCE) {
      issues.push(label + ' is rotated away from its expected orientation');
      break;
    }
  }
  return issues;
}

// Rebuild check. rebuilt and current map output names to sha256 (current null when the file is missing);
// manifestOutputs is build-manifest.json "outputs", or null when there is no readable manifest.
// tampered is true when an output on disk no longer matches the manifest part_build wrote with it.
export function rebuildIssues({rebuilt, current, manifestOutputs}) {
  const issues = [];
  let tampered = false;
  for (const [name, digest] of Object.entries(rebuilt)) {
    if (!current[name]) {
      issues.push(name + ' is missing; run part_build');
      continue;
    }
    if (name !== 'build-manifest.json' && manifestOutputs && manifestOutputs[name] !== current[name]) {
      tampered = true;
      issues.push(name + ' does not match its hash in build-manifest.json; it was changed outside part_build');
    }
    if (current[name] !== digest) issues.push('Regenerating ' + name + ' gives different bytes than the current file; run part_build');
  }
  return {issues, tampered};
}

// Contact layouts of a standard's interface layout (a job model's expected()): the cells, counts and numbering shared by the generated contract
// (contract.mjs) and the measured checks (skills/.../measured-checks.mjs). Pure, with no imports, so the measured
// checks stay free of three.js.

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

// Cell centre of a position in the standard frame, or null when no segment holds the position.
export function contactCell(expected, position) {
  const found = locate(expected, position);
  if (!found) return null;
  const {segment, local} = found;
  const {row, col} = gridIndex(segment, local);
  return [0, 1, 2].map(axis => segment.pin1Mm[axis] + col * segment.colStepMm[axis] + row * segment.rowStepMm[axis]);
}

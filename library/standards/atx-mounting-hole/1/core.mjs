// ATX mounting hole (ATX Specification 2.2, Figure 3): a contactless mount, the 0.156 in hole at the board's top
// surface. Frame: origin at the hole centre on the top surface, +y up out of the board. The hole is a flat disk in
// the board plane: ATX 2.2 states no board thickness for a given board and no pad size, so the envelope has no
// height and the job model draws the hole opening only; the plated pad around it is board appearance.
export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({holeDiameter}) => ({min: [-holeDiameter / 2, 0, -holeDiameter / 2], max: [holeDiameter / 2, 0, holeDiameter / 2]});
export const matingFace = ({holeDiameter}) => ({min: [-holeDiameter / 2, 0, -holeDiameter / 2], max: [holeDiameter / 2, 0, holeDiameter / 2]});

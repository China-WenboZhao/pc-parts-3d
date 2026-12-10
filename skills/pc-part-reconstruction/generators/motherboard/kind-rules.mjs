// Motherboard kind rules, run by the measured gate. Form-factor numbers come only from
// a cited standard in library/sources, never from memory. part_build's measured gate runs every rule that applies
// to a part against model.glb (build-job.mjs measureKindRules).
//
// The ATX rule, from lib:atx-specification-2-2, ATX Specification Version 2.2 (Intel, 2003-2004):
//   - 3.1 Board Size, p. 9: "12" wide by 9.6" deep (305mm x 244mm)"; Figure 3, p. 12: 12.000 and 9.600 in.
//   - 3.2 Mounting Hole Placement, Table 2 and Figure 2, pp. 9-10: ATX boards use holes A, C, F, G, H, J, K, L and
//     M. B is "no longer used" for ATX designs, so it is not a rule location.
//   - Figure 3, p. 12, dimensions the holes in inches from datum hole A, which is 0.400 in from the rear edge and
//     0.650 in from the edge beyond the expansion slots. Its u runs from datum A toward the rear I/O end and its v
//     from the rear edge toward the front.
// In the motherboard frame the rear edge is the board body's minimum x and the slot-end edge its maximum z; the rear
// I/O end is at the minimum z. A location (u, v) is at x = rear + 25.4 (0.400 + v), z = slotEnd - 25.4 (0.650 + u).
// The hole diameter (Figure 3: 10X Ø .156) is not checked.
export const INCH_MM = 25.4;
export const ATX = {
  source: 'lib:atx-specification-2-2',
  // width and depth are the part.json outlineMm extents along x and z. The spec's own words are "12" wide by 9.6" deep".
  boardIn: {width: 9.6, depth: 12},
  datumIn: {fromRearEdge: 0.4, fromSlotEdge: 0.65},
  holesIn: {A: [0, 0], C: [4.9, 0], F: [11.1, 0.9], G: [0, 6.1], H: [4.9, 6.1], J: [11.1, 6.1], K: [0, 8.95], L: [4.9, 8.95], M: [11.1, 8.95]}
};
// 3.1 states 12 x 9.6 in as 305 x 244 mm, so a board built to either statement passes: 0.2 mm apart at most.
export const OUTLINE_TOLERANCE_MM = 0.25;
// A form-factor position is the standard's number, so a hole must sit on it, to the frames tolerance.
export const HOLE_TOLERANCE_MM = 0.01;

// Board-frame [x, z] centre, in mm, of every ATX hole location, from the board's rear and slot-end edges.
export function atxHoleCentres({rearEdgeMm, slotEdgeMm}) {
  return Object.fromEntries(Object.entries(ATX.holesIn).map(([letter, [u, v]]) => [letter, [
    rearEdgeMm + INCH_MM * (ATX.datumIn.fromRearEdge + v),
    slotEdgeMm - INCH_MM * (ATX.datumIn.fromSlotEdge + u)
  ]]));
}

// The ATX hole location nearest a board-frame point [x, z] in mm: {letter, centre, offsetMm}. centres is the
// atxHoleCentres() result; on a tie the earlier letter wins.
export function nearestAtxHole(centres, point) {
  const away = centre => Math.hypot(centre[0] - point[0], centre[1] - point[1]);
  const [letter, centre] = Object.entries(centres).reduce((a, b) => (away(b[1]) < away(a[1]) ? b : a));
  return {letter, centre, offsetMm: away(centre)};
}

// The ATX rule. outline: the measured board body bounds {min, max} in mm. claims: [{id, centreMm: [x, z] | null}],
// the instances whose position evidence cites the ATX specification, measured at their interface nodes.
// Returns {issues, verified: [instance IDs], holes: {letter: instance ID}}. A claim is verified when the outline
// passes and the claim is the first to sit on its ATX location.
export function measureAtx({outline, claims}) {
  const issues = [];
  const measured = {width: outline.max[0] - outline.min[0], depth: outline.max[2] - outline.min[2]};
  for (const [name, axis] of [['width', 'x'], ['depth', 'z']]) {
    const expected = Math.round(INCH_MM * ATX.boardIn[name] * 1e6) / 1e6;
    if (Math.abs(measured[name] - expected) > OUTLINE_TOLERANCE_MM) {
      issues.push('ATX board ' + name + ' (' + axis + ') is ' + measured[name].toFixed(4) + ' mm, expected ' + expected + ' mm (tolerance ' + OUTLINE_TOLERANCE_MM + ' mm)');
    }
  }
  const outlinePassed = !issues.length;
  const centres = atxHoleCentres({rearEdgeMm: outline.min[0], slotEdgeMm: outline.max[2]});
  const holes = {}, verified = [];
  for (const claim of claims) {
    if (!claim.centreMm) {
      issues.push(claim.id + ' has no interface node to measure');
      continue;
    }
    const {letter, offsetMm: offset} = nearestAtxHole(centres, claim.centreMm);
    if (offset > HOLE_TOLERANCE_MM) issues.push(claim.id + ' is ' + offset.toFixed(4) + ' mm from ATX hole ' + letter + ' (tolerance ' + HOLE_TOLERANCE_MM + ' mm)');
    else if (holes[letter]) issues.push(claim.id + ' and ' + holes[letter] + ' both sit on ATX hole ' + letter);
    else {
      holes[letter] = claim.id;
      if (outlinePassed) verified.push(claim.id);
    }
  }
  return {issues, verified, holes};
}

// scope says which parts a rule covers, for the issue when a part outside it cites the rule's standard.
export const kindRules = [
  {id: 'atx', source: ATX.source, scope: 'boards with identity.formFactor "ATX"', applies: part => part?.identity?.formFactor === 'ATX', measure: measureAtx}
];

// The rear I/O aperture of an ATX board, from lib:atx-specification-2-2:
//   - 3.3.5 I/O Connector Placement, p. 13: the chassis opening is 6.25 in by 1.75 in (158.75 x 44.45 mm), and it
//     extends 0.150 in (3.81 mm) below the top of a typical 0.062 in board.
//   - Figure 4, I/O Shield Zone, p. 14: I/O Aperture 6.250 +0.008 by 1.750 +0.008; its edge nearer the expansion
//     slots is 5.196 +0.010 in from DATUM 0,0, hole A, toward the rear I/O end, the datum being (0.650) from the board
//     edge beyond the slots; its bottom edge is (0.150) below the top surface of the board, a reference dimension that
//     assumes a 0.062 in board (note 4), as 0.088 +0.010 below its bottom surface.
// Its corners are the rear-photo check points. The rear plane is (z, -y), y = 0 on the board's top surface, so the
// unknown board thickness is not needed: the bottom edge is at -y = +3.81 mm and the top edge 1.600 in (40.64 mm)
// above the top surface, at -y = -40.64 mm. Along z the aperture runs from slotEnd - 25.4 (0.650 + 5.196) toward the
// rear I/O end, 6.250 in, so it reaches 0.096 in past the board's rear I/O end edge.
ATX.ioApertureIn = {width: 6.25, height: 1.75, edgeFromDatum: 5.196, bottomBelowTop: 0.15};
const APERTURE_LOCATOR = '3.3.5 I/O Connector Placement, p. 13, and Figure 4, I/O Shield Zone, p. 14: aperture 6.250 x 1.750 in, 5.196 in from DATUM 0,0 (hole A, 0.650 in from the edge beyond the slots), bottom edge (0.150) in below the top surface';

// The four I/O aperture corners on the rear plane, [z, -y] in mm, from the board's slot-end edge (its maximum z).
export function atxApertureCorners({slotEdgeMm}) {
  const a = ATX.ioApertureIn, near = slotEdgeMm - INCH_MM * (ATX.datumIn.fromSlotEdge + a.edgeFromDatum), far = near - INCH_MM * a.width;
  const bottom = INCH_MM * a.bottomBelowTop, top = bottom - INCH_MM * a.height;
  const r = v => Math.round(v * 1e4) / 1e4;
  return {'slot-end bottom': [r(near), r(bottom)], 'rear-end bottom': [r(far), r(bottom)], 'rear-end top': [r(far), r(top)], 'slot-end top': [r(near), r(top)]};
}

// The check points a blind observer marks before any model exists, which photo_register cross-checks each
// registration with: on a top photo the board's mounting holes, and on a rear photo of an ATX board the four corners
// of the I/O aperture, where the I/O shield or cover that fills it meets its edge. [{subject, view, what, count,
// bound}]: count is how many the observer accounts for on one photo, each marked or recorded hidden.
// An ATX board has one hole at each ATX hole location; another board one per mount of its inventory, mounts, the
// number of part.json instances whose job model implements a mount standard, which part_next counts. count is null
// when neither gives a number; bound says where it comes from. A view with no set here, such as the rear of a board
// that is not ATX, is registered without the blind cross-check, and what is measured through it is capped one tier
// lower. A count is not a position: the observer is told how many, never where. role_brief, part_next, photo_observe
// and photo_register read these; they change no output.
export function checkPoints(part, {mounts = 0} = {}) {
  const atx = kindRules[0].applies(part);
  const count = atx ? Object.keys(ATX.holesIn).length : mounts > 0 ? mounts : null;
  return [
    {subject: 'mounting-hole', view: 'top', what: 'the centre of a plated mounting hole of the board', count, bound: atx ? 'one per ATX hole location' : count ? 'one per mount in the part inventory' : null},
    ...(atx ? [{subject: 'io-aperture-corner', view: 'rear', what: 'a corner of the rear I/O opening: a corner of the I/O shield or cover that fills the rectangular opening around the rear connectors', count: 4, bound: 'the four corners of the ATX rear I/O aperture'}] : [])
  ];
}

// Where the kind rule's standard puts each check point, for the author's photo_register checkPoints:
// [{subject, view, points: [{name, boardMm, sourceId, locator}]}], board (x, z) on the top and rear (z, -y). Only the
// author reads these; the observer is never given a position. Only an ATX board has them.
export function checkPointPositions(part) {
  if (!kindRules[0].applies(part)) return [];
  const width = part?.body?.outlineMm?.width, depth = part?.body?.outlineMm?.depth;
  if (!Number.isFinite(width) || !Number.isFinite(depth)) return [];
  const holes = atxHoleCentres({rearEdgeMm: 0, slotEdgeMm: depth});
  const corners = atxApertureCorners({slotEdgeMm: depth});
  return [
    {subject: 'mounting-hole', view: 'top', points: Object.entries(holes).map(([letter, boardMm]) => ({name: 'hole ' + letter, boardMm: boardMm.map(v => Math.round(v * 1e4) / 1e4), sourceId: ATX.source, locator: '3.2 Mounting Hole Placement, Table 2, and Figure 3, p. 12: hole ' + letter + ' from datum hole A, 0.400 in from the rear edge and 0.650 in from the edge beyond the slots'}))},
    {subject: 'io-aperture-corner', view: 'rear', points: Object.entries(corners).map(([name, boardMm]) => ({name: 'aperture ' + name, boardMm, sourceId: ATX.source, locator: APERTURE_LOCATOR}))}
  ];
}

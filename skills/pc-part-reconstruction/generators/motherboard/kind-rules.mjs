// Motherboard kind rules (design spec §5 "Kind rules" and §7 "Measured checks"). Form-factor numbers come only from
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

// The check points a blind observer marks on a top photo before any model exists, which photo_register cross-checks
// each registration with: the board's mounting holes. [{subject, view, what, count, bound}]: count is how many the
// observer accounts for on one photo, each marked or recorded hidden. An ATX board has one at each ATX hole location;
// another board one per mount of its inventory, mounts, the number of part.json instances whose job model
// implements a mount standard, which part_next counts. count is null when neither gives a number; bound says where
// it comes from. A count is not a position: the observer is told how many, never where. role_brief, part_next and
// photo_observe read these; they change no output.
export function checkPoints(part, {mounts = 0} = {}) {
  const atx = kindRules[0].applies(part);
  const count = atx ? Object.keys(ATX.holesIn).length : mounts > 0 ? mounts : null;
  return [{subject: 'mounting-hole', view: 'top', what: 'the centre of a plated mounting hole of the board', count, bound: atx ? 'one per ATX hole location' : count ? 'one per mount in the part inventory' : null}];
}

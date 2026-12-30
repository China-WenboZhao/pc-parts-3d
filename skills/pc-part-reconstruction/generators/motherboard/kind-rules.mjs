// Motherboard kind rules. Form-factor numbers come only from a cited standard in library/sources, never from
// memory. part_build's kind-rules check runs every rule that applies to a part against model.glb (build.mjs).
//
// Each form factor's standard dimensions its mounting holes in inches from a datum hole, x toward the rear I/O end
// and y from the rear edge toward the front, the datum a stated distance from the rear edge and from the edge beyond
// the expansion slots (the left edge of the drawings):
//   - ATX, lib:atx-specification-2-2, ATX Specification Version 2.2 (Intel, 2003-2004): 3.1 Board Size, p. 9, "12"
//     wide by 9.6" deep (305mm x 244mm)"; 3.2, Table 2 and Figure 2, pp. 9-10, holes A, C, F, G, H, J, K, L and M;
//     Figure 3, p. 12, from datum hole A, 0.400 in from the rear edge and 0.650 in from the edge beyond the slots.
//   - micro-ATX, lib:microatx-specification-1-2, microATX Motherboard Interface Specification 1.2 (Intel): Table 3,
//     p. 9, at most 9.6 x 9.6 in (244 x 244 mm); Figure 2, p. 10, holes B, C, F, H, J, L, M, R and S; Figure 3,
//     p. 12, "Datum B 0,0", hole B 1.350 in from the left edge and 0.400 in from the rear edge.
//   - Mini-ITX, lib:mini-itx-addendum-2-0, Mini-ITX Addendum 2.0 to microATX 1.2 (Intel, 2010): Table 2, p. 9, at
//     most 170 x 170 mm; Table 3 and Figure 3, p. 10, holes C, F, H and J, "DATUM C 0,0", hole C 0.25 in [6.35] from
//     the left edge and 0.40 in [10.16] from the rear edge.
//   - E-ATX, lib:ssi-eeb-2011-1-0-1, SSI EEB 2011 1.0.1: 2.1, p. 9, "ATX form factor 'stretched' to 305mm x 330mm
//     [12" X 13"], a size sometimes known as 'extended ATX'"; Figure 2, p. 10, Available Baseboard Mounting
//     Locations, from hole A, 16.51 [.650] from the left edge and 10.16 [.400] from the rear edge; the primed holes
//     and X, Y, Y', Z are alternates and extra locations.
// A board shares its rear edge and rear I/O end with the chassis (the I/O shield), and a smaller board than the
// maximum is cut on the slot side or the front, so a location is placed from those two edges: in the motherboard
// frame the rear edge is the board body's minimum x and the rear I/O end its minimum z, and (x, y) is at
// X = rear + 25.4 (datumFromRear + y), Z = ioEnd + (fullWidth - 25.4 (datumFromLeft + x)), fullWidth the standard's
// width along the rear edge. Locations that fall off the board are skipped. Hole diameters are not checked.
export const INCH_MM = 25.4;
const inch = v => v * INCH_MM;
export const ATX = {
  source: 'lib:atx-specification-2-2',
  // width and depth are the part.json outlineMm extents along x and z. The spec's own words are "12" wide by 9.6" deep".
  boardIn: {width: 9.6, depth: 12},
  datumIn: {fromRearEdge: 0.4, fromSlotEdge: 0.65},
  holesIn: {A: [0, 0], C: [4.9, 0], F: [11.1, 0.9], G: [0, 6.1], H: [4.9, 6.1], J: [11.1, 6.1], K: [0, 8.95], L: [4.9, 8.95], M: [11.1, 8.95]}
};
const EEB_HOLES = {
  ...ATX.holesIn, "F'": [11.1, 0], "H'": [3.1, 7], "J'": [11.1, 7.15], "K'": [0, 9.85], "L'": [4.9, 9.85], "M'": [11.1, 9.85], X: [-0.2, 12.3], "Y'": [3.1, 12.3], Y: [4.9, 12.3], Z: [11.1, 12.3]
};

// The form factors with a rule: the board's maximum extents along x and z (a board may be smaller: the 9 in deep ATX
// boards), its datum, its holes (x, y) in inches from the datum, and where the rear I/O aperture's edge nearer the
// slots lies from the datum (none where the standard does not place it). A form factor not listed here, or
// "unknown", has no rule: its holes are placed from sources like any part, and nothing fails.
export const FORM_FACTORS = {
  ATX: {
    name: 'ATX', sources: [ATX.source], maxMm: {width: inch(9.6), depth: inch(12)}, fullWidthMm: inch(12), datumIn: {fromRear: 0.4, fromLeft: 0.65}, holesIn: ATX.holesIn, apertureFromDatumIn: 5.196,
    locator: letter => '3.2 Mounting Hole Placement, Table 2, and Figure 3, p. 12: hole ' + letter + ' from datum hole A, 0.400 in from the rear edge and 0.650 in from the edge beyond the slots'
  },
  'micro-ATX': {
    name: 'micro-ATX', sources: ['lib:microatx-specification-1-2'], maxMm: {width: inch(9.6), depth: inch(9.6)}, fullWidthMm: inch(9.6), datumIn: {fromRear: 0.4, fromLeft: 1.35},
    holesIn: {B: [0, 0], C: [1.8, 0], F: [8, 0.9], R: [-0.8, 6.1], S: [0, 6.1], H: [1.8, 6.1], J: [8, 6.1], L: [1.8, 8.95], M: [8, 8.95]}, apertureFromDatumIn: 2.096,
    apertureLocator: '2.3.4 Back Panel I/O, p. 13, and Figure 4, Chassis I/O Aperture Requirements: 6.25 x 1.75 in, its bottom 0.150 in below the top of a 0.062 in board; Figure 3, p. 12: the 6.250 in rear I/O window 2.096 in from Datum B',
    locator: letter => 'Figure 2, p. 10, and Figure 3, p. 12: hole ' + letter + ' from Datum B 0,0, hole B, 0.400 in from the rear edge and 1.350 in from the left edge'
  },
  'Mini-ITX': {
    name: 'Mini-ITX', sources: ['lib:mini-itx-addendum-2-0'], maxMm: {width: 170, depth: 170}, fullWidthMm: 170, datumIn: {fromRear: 0.4, fromLeft: 0.25},
    holesIn: {C: [0, 0], F: [6.2, 0.9], H: [0, 6.1], J: [6.2, 6.1]}, apertureFromDatumIn: 0.3,
    apertureLocator: 'Table 1, p. 5: "Standard microATX 1.2 or later I/O panel" (6.25 x 1.75 in, its bottom 0.150 in below the board top); Figure 3, p. 10: the 6.25 in I/O area 0.30 in from DATUM C',
    locator: letter => 'Table 3 and Figure 3, p. 10: hole ' + letter + ' from DATUM C 0,0, hole C, 0.40 in [10.16] from the rear edge and 0.25 in [6.35] from the left edge'
  },
  'E-ATX': {
    name: 'E-ATX', sources: ['lib:ssi-eeb-2011-1-0-1'], maxMm: {width: 330.2, depth: 304.8}, fullWidthMm: 304.8, datumIn: {fromRear: 0.4, fromLeft: 0.65}, holesIn: EEB_HOLES,
    locator: letter => 'Figure 2, p. 10, Available Baseboard Mounting Locations: hole ' + letter + ' from hole A, 16.51 [.650] from the left edge and 10.16 [.400] from the rear edge'
  }
};
// part.json identity.formFactor, matched without case or punctuation: ATX, micro-ATX (microATX, mATX), Mini-ITX,
// E-ATX; anything else is unknown.
const ALIASES = {atx: 'ATX', microatx: 'micro-ATX', matx: 'micro-ATX', uatx: 'micro-ATX', miniitx: 'Mini-ITX', eatx: 'E-ATX'};
export const formFactorName = part => ALIASES[String(part?.identity?.formFactor ?? '').toLowerCase().replace(/[^a-z]/g, '')] ?? null;
export const formFactorOf = part => FORM_FACTORS[formFactorName(part)] ?? null;

// The outline tolerance: 3.1 states 12 x 9.6 in as 305 x 244 mm, so a board built to either statement passes.
export const OUTLINE_TOLERANCE_MM = 0.25;
// A form-factor position is the standard's number, so a hole must sit on it, to the frames tolerance.
export const HOLE_TOLERANCE_MM = 0.01;

// Board-frame [x, z] centre, in mm, of every hole location of a form factor (default ATX) that lies on a board of the
// given extents, from its rear edge and rear I/O end.
export function holeCentres({rearEdgeMm = 0, ioEndMm = 0, widthMm = Infinity, depthMm = Infinity, formFactor = FORM_FACTORS.ATX} = {}) {
  const centres = {}, d = formFactor.datumIn;
  for (const [letter, [u, v]] of Object.entries(formFactor.holesIn)) {
    const x = inch(d.fromRear + v), z = formFactor.fullWidthMm - inch(d.fromLeft + u);
    if (x >= 0 && z >= 0 && x <= widthMm && z <= depthMm) centres[letter] = [rearEdgeMm + x, ioEndMm + z];
  }
  return centres;
}

// The hole location nearest a board-frame point [x, z] in mm: {letter, centre, offsetMm}; on a tie the earlier letter.
export function nearestHole(centres, point) {
  const away = centre => Math.hypot(centre[0] - point[0], centre[1] - point[1]);
  const [letter, centre] = Object.entries(centres).reduce((a, b) => (away(b[1]) < away(a[1]) ? b : a));
  return {letter, centre, offsetMm: away(centre)};
}

// The form-factor rule. outline: the measured board body bounds {min, max} in mm, at most the form factor's size.
// claims: [{id, centreMm: [x, z] | null}], the instances whose position cites the rule's sources, measured at their
// interface nodes, each on its own hole location of the board.
export function measureFormFactor({part, outline, claims}) {
  const ff = formFactorOf(part), issues = [];
  const measured = {width: outline.max[0] - outline.min[0], depth: outline.max[2] - outline.min[2]};
  for (const [name, axis] of [['width', 'x'], ['depth', 'z']]) {
    const most = Math.round(ff.maxMm[name] * 1e6) / 1e6;
    if (measured[name] > most + OUTLINE_TOLERANCE_MM) issues.push(ff.name + ' board ' + name + ' (' + axis + ') is ' + measured[name].toFixed(4) + ' mm, more than the ' + most + ' mm the form factor allows (tolerance ' + OUTLINE_TOLERANCE_MM + ' mm)');
  }
  const centres = holeCentres({rearEdgeMm: outline.min[0], ioEndMm: outline.min[2], widthMm: measured.width, depthMm: measured.depth, formFactor: ff}), holes = {};
  for (const claim of claims) {
    if (!claim.centreMm) issues.push(claim.id + ' has no interface node to measure');
    else if (!Object.keys(centres).length) issues.push(claim.id + ' cites the ' + ff.name + ' holes, but none lies on the board');
    else {
      const {letter, offsetMm} = nearestHole(centres, claim.centreMm);
      if (offsetMm > HOLE_TOLERANCE_MM) issues.push(claim.id + ' is ' + offsetMm.toFixed(4) + ' mm from ' + ff.name + ' hole ' + letter + ' (tolerance ' + HOLE_TOLERANCE_MM + ' mm)');
      else if (holes[letter]) issues.push(claim.id + ' and ' + holes[letter] + ' both sit on ' + ff.name + ' hole ' + letter);
      else holes[letter] = claim.id;
    }
  }
  return {issues, holes};
}

// The slot-pitch rule, from lib:atx-specification-2-2 Figure 3, p. 12: ".800 TYP BETWEEN CONNECTORS", and 3.3.1
// Expansion Slots, p. 11: "The slot spacing must remain constant." Expansion slots of one family (PCIe, conventional
// PCI) sit on the 0.800 in (20.32 mm) pitch across their length: each gap between neighbours is a whole number of
// pitches. The tolerance is a placement tolerance, about a photo pixel or two, not the standard's.
export const SLOT_PITCH_MM = 0.8 * INCH_MM, SLOT_PITCH_TOLERANCE_MM = 1;
export const isExpansionSlot = i => i.matingRole === 'edge_card_receptacle' && /pci/i.test(i.family ?? '');
// instances: [{id, family, matingRole, centreMm: [x, z], footprint: [[x, z] x 4]}].
export function measureSlotPitch({instances}) {
  const issues = [], families = new Map();
  for (const i of instances.filter(isExpansionSlot)) families.set(i.family, [...(families.get(i.family) ?? []), i]);
  for (const [family, slots] of families) {
    if (slots.length < 2 || slots.some(s => !s.centreMm || !s.footprint)) continue;
    // Across the slots: perpendicular to the first slot's longer footprint edge, in the board plane.
    const [a, b, c] = slots[0].footprint, edges = [[b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]], long = Math.hypot(...edges[0]) >= Math.hypot(...edges[1]) ? edges[0] : edges[1];
    const n = [-long[1] / Math.hypot(...long), long[0] / Math.hypot(...long)], across = s => s.centreMm[0] * n[0] + s.centreMm[1] * n[1];
    const sorted = [...slots].sort((p, q) => across(p) - across(q));
    for (let k = 1; k < sorted.length; k++) {
      const gap = across(sorted[k]) - across(sorted[k - 1]), pitches = Math.max(1, Math.round(gap / SLOT_PITCH_MM)), off = gap - pitches * SLOT_PITCH_MM;
      if (Math.abs(off) > SLOT_PITCH_TOLERANCE_MM) issues.push(sorted[k - 1].id + ' and ' + sorted[k].id + ' (' + family + ') are ' + gap.toFixed(2) + ' mm apart across the slots, ' + off.toFixed(2) + ' mm off ' + pitches + ' x the 20.32 mm slot pitch (tolerance ' + SLOT_PITCH_TOLERANCE_MM + ' mm)');
    }
  }
  return {issues};
}

// Each rule: its id, the sources whose positions it checks (placesPositions: an instance at a position citing them is
// drawn), the ones it uses for a part (sourcesFor; else all), what it covers, when it applies, and measure().
// part_build passes measure {part, outline, claims, instances}.
export const kindRules = [
  {
    id: 'form-factor', sources: [...new Set(Object.values(FORM_FACTORS).flatMap(f => f.sources))], sourcesFor: part => formFactorOf(part)?.sources ?? [], placesPositions: true,
    scope: 'boards whose identity.formFactor has a rule (' + Object.keys(FORM_FACTORS).join(', ') + ')', applies: part => formFactorOf(part) !== null, measure: measureFormFactor
  },
  {id: 'slot-pitch', sources: [ATX.source], scope: 'every motherboard', applies: () => true, measure: measureSlotPitch}
];

// The rear I/O aperture of an ATX board, from lib:atx-specification-2-2:
//   - 3.3.5 I/O Connector Placement, p. 13: the chassis opening is 6.25 in by 1.75 in (158.75 x 44.45 mm), and it
//     extends 0.150 in (3.81 mm) below the top of a typical 0.062 in board.
//   - Figure 4, I/O Shield Zone, p. 14: I/O Aperture 6.250 +0.008 by 1.750 +0.008; its edge nearer the expansion
//     slots is 5.196 +0.010 in from DATUM 0,0, hole A, toward the rear I/O end, the datum being (0.650) from the board
//     edge beyond the slots; its bottom edge is (0.150) below the top surface of the board, a reference dimension that
//     assumes a 0.062 in board (note 4), as 0.088 +0.010 below its bottom surface.
// microATX 1.2 states the same opening (3.3.4 and Figure 4, Chassis I/O Aperture Requirements) with its slot-side
// edge 2.096 in from datum B (Figure 3, p. 12), and the Mini-ITX addendum 0.30 in from datum C (Figure 3, p. 10),
// both the same place as ATX's; SSI EEB does not dimension it, so an E-ATX board has no rear points.
// Its corners are the rear-photo registration points. On a photo they are the inner corners of the I/O shield's
// flat panel, the plate that fills the aperture, where it bends into the flange; never the flange's outer edge,
// which lies outside the aperture (about 69 px away on a 4000 px photo). The rear plane is (z, -y), y = 0 on the
// board's top surface, so the unknown board thickness is not needed: the bottom edge is at -y = +3.81 mm and the top
// edge 1.600 in (40.64 mm) above the top surface, at -y = -40.64 mm. Along z the aperture runs from
// ioEnd + 25.4 (12.000 - 0.650 - 5.196) toward the rear I/O end, 6.250 in, so it reaches 0.096 in past the board's
// rear I/O end edge.
ATX.ioApertureIn = {width: 6.25, height: 1.75, edgeFromDatum: 5.196, bottomBelowTop: 0.15};
const APERTURE_LOCATOR = '3.3.5 I/O Connector Placement, p. 13, and Figure 4, I/O Shield Zone, p. 14: aperture 6.250 x 1.750 in, 5.196 in from DATUM 0,0 (hole A, 0.650 in from the edge beyond the slots), bottom edge (0.150) in below the top surface';

// The four I/O aperture corners on the rear plane, [z, -y] in mm, from the board's rear I/O end (its minimum z).
export function apertureCorners({ioEndMm = 0, formFactor = FORM_FACTORS.ATX} = {}) {
  const a = ATX.ioApertureIn, near = ioEndMm + formFactor.fullWidthMm - inch(formFactor.datumIn.fromLeft + formFactor.apertureFromDatumIn), far = near - INCH_MM * a.width;
  const bottom = INCH_MM * a.bottomBelowTop, top = bottom - INCH_MM * a.height;
  const r = v => Math.round(v * 1e4) / 1e4;
  return {'slot-end bottom': [r(near), r(bottom)], 'rear-end bottom': [r(far), r(bottom)], 'rear-end top': [r(far), r(top)], 'slot-end top': [r(near), r(top)]};
}

// The registration points the form factor's standard places, for photo_register: [{target, what, points: [{name,
// boardMm, sourceId, locator}]}], board (x, z) on the top and rear (z, -y). On a top photo the centres of the hole
// locations on the board, on a rear photo the four I/O aperture corners, read at the shield panel's inner corners.
// A board without a form-factor rule has none; part_status lists them.
export function registrationPoints(part) {
  const ff = formFactorOf(part), {width, depth} = part?.body?.outlineMm ?? {};
  if (!ff || !Number.isFinite(width) || !Number.isFinite(depth)) return [];
  const holes = holeCentres({widthMm: width, depthMm: depth, formFactor: ff}), sets = [];
  sets.push({target: 'top', what: 'the centre of each plated ' + ff.name + ' mounting hole', points: Object.entries(holes).map(([letter, boardMm]) => ({name: 'hole ' + letter, boardMm: boardMm.map(v => Math.round(v * 1e4) / 1e4), sourceId: ff.sources[0], locator: ff.locator(letter)}))});
  if (ff.apertureFromDatumIn !== undefined) sets.push({target: 'rear', what: 'the inner corners of the I/O shield\'s flat panel, where it bends into the flange (not the flange\'s outer edge)', points: Object.entries(apertureCorners({formFactor: ff})).map(([name, boardMm]) => ({name: 'aperture ' + name, boardMm, sourceId: ff.sources[0], locator: ff.apertureLocator ?? APERTURE_LOCATOR}))});
  return sets;
}

// The mating rule: which way an interface must face after its rotation. Rear I/O, an instance placed on a rear
// photo, faces out of the rear edge (-x; the rear edge is x = 0); a part inserted from the top faces up, away from
// its side of the board; a part inserted from the side (right-angle SATA, M.2) faces sideways, along the board.
// normal: the interface's outward mating normal in the board frame. Returns null or the issue.
export function facingIssue({rear, insertionAxis, side, normal}) {
  const [x, y] = normal, up = side === 'bottom' ? -1 : 1;
  if (rear) return -x < 1 - 1e-6 ? 'it is placed on the rear I/O photo, so it faces out of the rear edge (-x), but it faces [' + normal.map(v => Math.round(v * 1000) / 1000).join(', ') + ']' + (Math.abs(insertionAxis[1]) === 1 ? '; its connector is inserted from the top, not a rear I/O connector' : '') : null;
  if (Math.abs(insertionAxis[1]) === 1) return y * up < 1 - 1e-6 ? 'its connector is inserted from the top, so it faces up from its side of the board, but it faces [' + normal.map(v => Math.round(v * 1000) / 1000).join(', ') + ']' : null;
  return Math.abs(y) > 1e-6 ? 'its connector is inserted from the side, so it faces along the board, but it faces [' + normal.map(v => Math.round(v * 1000) / 1000).join(', ') + ']' : null;
}

// Optical S/PDIF out (TOSLINK, JIS F05) rear port, right angle: the optical transmitter module's receptacle, which
// mates by light and has no contacts. No drawing of the module was found, so every size is an estimate
// (standard.json, labelled unknown). Frame: origin at the envelope centre; +z out of the opening (the face, at
// z = housingDepth / 2), +y up from the board, +x to the right of a viewer facing the opening. The seating plane is
// y = -housingHeight / 2.
// Surface roles: housing (the moulded body; its front part round the cavity is the node mating-face, its front face
// the mating face), cavity (the cavity floor and the ferrule bore's floor, where the light comes out), shutter (the
// dust flap, params.shutter flap).
// The detailed shape, after the library's ps2-minidin6-receptacle@1 (a prism of a front-view outline), every number
// from standard.json:
// - the opening, openingWidth x openingHeight, its two top corners chamfered openingChamfer across, its centre
//   openingRaise above the face's centre, cavityDepth deep: the front part of the body round it (mating-face);
// - behind the cavity floor the round ferrule bore, boreDiameter across and boreDepth deep, on the opening's centre;
//   the floor and the bore's bottom dark;
// - the rest of the body back to housingDepth;
// - with params.shutter flap, the dust flap closing the opening shutterRecess behind the face, shutterThickness thick.
// The board pegs and leads below the seating plane are inside the board and not drawn.
import {mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, circle, rectangle} from '#shapes/profile.mjs';

const face = d => d.housingDepth / 2;

export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});

export const envelope = d => ({min: [-d.housingWidth / 2, -d.housingHeight / 2, -face(d)], max: [d.housingWidth / 2, d.housingHeight / 2, face(d)]});

// The module's face, round the opening.
export const matingFace = d => ({min: [-d.housingWidth / 2, -d.housingHeight / 2, face(d)], max: [d.housingWidth / 2, d.housingHeight / 2, face(d)]});

// A solid of a front-view outline [x, y] with holes, from z0 to z1: extrude() rises along +y, so the outline is laid
// out as [x, -y] and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, holes, z0, z1) {
  const flip = o => o.map(([x, y]) => [x, -y]), geometry = extrude(flip(outline), holes.map(flip), z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

// The opening seen from the front, counter-clockwise from its bottom right corner.
function opening(d) {
  const w = d.openingWidth / 2, c = d.openingChamfer, bottom = d.openingRaise - d.openingHeight / 2, top = bottom + d.openingHeight;
  return [[w, bottom], [w, top - c], [w - c, top], [c - w, top], [-w, top - c], [-w, bottom]];
}

export function housing(d, {shutter = 'none'} = {}) {
  const f = face(d), floor = f - d.cavityDepth, boreBottom = floor - d.boreDepth, plugBack = boreBottom - d.boreDepth / 2;
  const outline = rectangle(0, 0, d.housingWidth, d.housingHeight), bore = circle(0, d.openingRaise, d.boreDiameter / 2), h = role('housing');
  // The cavity floor is the front cap of bore-wall (its caps dark, its back cap hidden against body-rear); the bore's
  // bottom is the front of a dark plug in the bore behind it.
  const parts = [
    mesh('mating-face', prism(outline, [opening(d)], floor, f), h),
    mesh('bore-wall', prism(outline, [bore], plugBack, floor), [role('cavity'), h]),
    mesh('bore-bottom', prism(bore, [], plugBack, boreBottom), role('cavity')),
    mesh('body-rear', prism(outline, [], -f, plugBack), h)
  ];
  if (shutter === 'flap') parts.push(mesh('shutter', prism(opening(d), [], f - d.shutterRecess - d.shutterThickness, f - d.shutterRecess), role('shutter')));
  return group('housing', parts);
}

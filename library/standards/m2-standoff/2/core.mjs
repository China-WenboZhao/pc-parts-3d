// M.2 module screw standoff (Wurth WA-SMSI 9774025243R as the family drawing): a contactless mount, a round spacer
// soldered to the board, the module resting on its top face and an M2 screw driven into its bore from above.
// Frame: origin at the spacer axis on the board's top surface, +y up out of the board (the insertion axis: the module
// and screw come from the top), x and z across. Round and symmetric about its axis: no key.
// Surface roles: shell (the tin-plated steel spacer and its solder ring, metal surfaces), cavity (the bore below its
// open top part).
// The detailed shape, after the earlier hand-built model's misc() standoff (c1afc65 build.js), every number from
// standard.json: the spacer, postDiameter across and postHeight tall, with the M2 bore (threadDiameter) open from the
// top face down boreFill and dark below; the reflowed solder ring on the padDiameter pad round its foot, solderHeight
// high. The spigot below the shoulder sits in the board's hole and is not drawn. The node mating-face is the spacer,
// its top face the face the module rests on.
import {mesh, group, role} from '#shapes/geometry.mjs';
import {circle, extrude} from '#shapes/profile.mjs';

export const contacts = () => ({positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null});
export const envelope = ({padDiameter, postHeight}) => ({min: [-padDiameter / 2, 0, -padDiameter / 2], max: [padDiameter / 2, postHeight, padDiameter / 2]});
export const matingFace = ({postDiameter, postHeight}) => ({min: [-postDiameter / 2, postHeight, -postDiameter / 2], max: [postDiameter / 2, postHeight, postDiameter / 2]});

export function housing({postDiameter, postHeight, threadDiameter, padDiameter, solderHeight, boreFill}) {
  const bore = circle(0, 0, threadDiameter / 2);
  return group('standoff', [
    mesh('mating-face', extrude(circle(0, 0, postDiameter / 2), [bore], 0, postHeight), role('shell')),
    mesh('bore', extrude(bore, [], 0, postHeight - boreFill), role('cavity')),
    mesh('solder', extrude(circle(0, 0, padDiameter / 2), [circle(0, 0, postDiameter / 2)], 0, solderHeight), role('shell'))
  ]);
}

import {box, role, mesh, group} from '#shapes/geometry.mjs';
// Surface roles: contact (the tongue's contacts).
// USB Type-C receptacle interface (USB Type-C Cable and Connector Specification Release 2.0, Figure 3-1, pp. 42-44):
// the shell opening, the tongue and its 24 contacts, 12 on each side. Frame: origin at the centre of the shell
// opening, which is also the tongue's centre (both are positioned to A B C), +z out of the receptacle along the
// insertion axis, +x to the right looking into the opening, +y towards the A side of the tongue. The envelope is
// the inside of the shell, from datum A at the back of the cavity (z = -shellLength / 2) to the front of the shell
// (z = +shellLength / 2), the mating face.
// Contacts: positions 1-12 are A1-A12 on the +y face, left to right; positions 13-24 are B1-B12 on the -y face,
// right to left, so B1 lies under A12 and B12 under A1 (the front view's callouts). The rows sit on the contact
// surfaces, contactSpan apart, at the middle of the exposed signal contact, between the end of the tongue's root step
// (tongueRootLength from datum A) and the front end of the signal contacts (signalContactLength from datum A). The
// basic 1.75 places the third contact from datum C at the 0.5 pitch, so the row's first contact is
// contactOffset + 2 * contactPitch from the centre line and the row is symmetric about it.
const contactMaterial = role('contact');

const rowEnd = ({contactOffset, contactPitch}) => contactOffset + 2 * contactPitch;
const perRow = dims => Math.round(2 * rowEnd(dims) / dims.contactPitch) + 1;

export function contacts(dims) {
  const {contactPitch, contactSpan, shellLength, tongueRootLength, signalContactLength} = dims;
  const cols = perRow(dims), x = rowEnd(dims), y = contactSpan / 2, z = (tongueRootLength + signalContactLength - shellLength) / 2;
  const row = (firstPosition, pin1Mm, step) => ({firstPosition, rows: 1, cols, numbering: 'row_major', pin1Mm, colStepMm: [step, 0, 0], rowStepMm: [0, 0, 0]});
  const segments = [row(1, [-x, y, z], contactPitch), row(cols + 1, [x, -y, z], -contactPitch)];
  const positions = segments.flatMap(s => Array.from({length: s.cols}, (_, c) => ({position: s.firstPosition + c, mm: [s.pin1Mm[0] + c * s.colStepMm[0], s.pin1Mm[1], s.pin1Mm[2]]})));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = ({shellWidth, shellHeight, shellLength}) => ({min: [-shellWidth / 2, -shellHeight / 2, -shellLength / 2], max: [shellWidth / 2, shellHeight / 2, shellLength / 2]});

// The mating face: the shell opening at the front of the shell.
export const matingFace = ({shellWidth, shellHeight, shellLength}) => ({min: [-shellWidth / 2, -shellHeight / 2, shellLength / 2], max: [shellWidth / 2, shellHeight / 2, shellLength / 2]});

// Each contact drawn as its exposed signal length, contactWidth wide and deep, centred on its position.
export function buildCore(dims) {
  const {contactWidth, tongueRootLength, signalContactLength} = dims, length = signalContactLength - tongueRootLength;
  return group('contacts', contacts(dims).positions.map(p => mesh('contact' + p.position, box([contactWidth, contactWidth, length], p.mm), contactMaterial, {featureType: 'contact', contactPosition: p.position})));
}

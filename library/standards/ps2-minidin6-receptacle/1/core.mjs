// PS/2 port, 6-pin mini-DIN female receptacle, right angle, shielded, one port (TE Connectivity C-5749266). Frame:
// origin at the envelope centre; +z out of the port (the shield front, datum B, at z = housingDepth / 2), +y up from
// the board, +x to the right of a viewer looking into the port. The seating plane (datum C) is y = -housingHeight / 2,
// and the port centre is portHeight above it. Detail D gives the six contact cavities from the port centre: 1 and 2 at
// the bottom, 3 and 4 just below the centre, 5 and 6 above it, odd on the right; each contact is drawn in its cavity,
// contactRecess behind the insert face (an estimate, see standard.json).
// Surface roles: shell (the steel shield: its front plate with the round opening, the node mating-face, its top, sides
// and back), housing (the plastic body inside the shield and its round cavity), insert (the plastic insert in the
// cavity with its six contact cavities and key hole), cavity (the cavity floor and the bottoms of the insert's
// cavities), contact (the six socket contacts).
// The detailed shape, after the library's hdmi-a-receptacle@1 (its prism of a front-view outline), every number from
// standard.json:
// - the shield, shieldThickness thick: the front plate housingWidth x housingHeight with the round opening
//   shellOpening across on the port centre (the node mating-face), the top, the two sides down to the board and the
//   back;
// - the plastic body filling the shield, the round cavity shellOpening across from the front plate back to
//   cavityDepth behind the face, where the 9.00 plug shell enters; its floor dark;
// - the insert on the port centre, from the cavity floor to insertRecess behind the face: a circle insertDiameter
//   across, narrowed to insertSkirtWidth below insertSkirtStep under the centre, with the notch notchWidth x
//   notchDepth in its top; through its face the six contact cavities, cavityDiameter across, and the rectangular key
//   hole keyWidth wide from the centre up keyHeight, down to the back of the contacts;
// - each contact a round socket contactDiameter across and contactLength long, its mouth contactRecess behind the
//   insert face.
// The board-lock legs and solder tails below the seating plane are inside the board and not drawn.
import {box, cylinder, merge, mesh, group, role} from '#shapes/geometry.mjs';
import {extrude, circle, rectangle} from '#shapes/profile.mjs';

const face = d => d.housingDepth / 2;
const insertFace = d => face(d) - d.insertRecess;
const portY = d => d.portHeight - d.housingHeight / 2;
const contactBack = d => insertFace(d) - d.contactRecess - d.contactLength;

// The cavities looking in, as [x, y]: pairs from the bottom, the odd one of each pair on the right.
function cavities(d) {
  const y = portY(d), rows = [[d.bottomPinsSpan, -d.bottomPinsBelow], [d.middlePinsSpan, -d.middlePinsBelow], [d.topPinsSpan, d.topPinsAbove]];
  return rows.flatMap(([span, dy]) => [[span / 2, y + dy], [-span / 2, y + dy]]);
}

export function contacts(d) {
  const z = contactBack(d) + d.contactLength / 2;
  const positions = cavities(d).map(([x, y], i) => ({position: i + 1, mm: [x, y, z]}));
  const segments = positions.filter((_, i) => i % 2 === 0).map((p, k) => ({
    firstPosition: p.position, rows: 1, cols: 2, numbering: 'row_major', pin1Mm: p.mm,
    colStepMm: [positions[2 * k + 1].mm[0] - p.mm[0], 0, 0], rowStepMm: [0, 0, 0]
  }));
  return {positions, populated: positions.length, missing: [], segments};
}

export const envelope = d => ({min: [-d.housingWidth / 2, -d.housingHeight / 2, -face(d)], max: [d.housingWidth / 2, d.housingHeight / 2, face(d)]});

// The shield's front plate, the whole front of the receptacle.
export const matingFace = d => ({min: [-d.housingWidth / 2, -d.housingHeight / 2, face(d)], max: [d.housingWidth / 2, d.housingHeight / 2, face(d)]});

// A solid of a front-view outline [x, y] with holes, from z0 to z1: extrude() rises along +y, so the outline is laid
// out as [x, -y] and turned a quarter about x, which takes the extrusion onto +z.
function prism(outline, holes, z0, z1) {
  const flip = o => o.map(([x, y]) => [x, -y]), geometry = extrude(flip(outline), holes.map(flip), z0, z1 - z0);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

// Points on a circle of radius r about (0, y) from angle a0 to a1, both included.
function arc(r, y, a0, a1) {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (Math.PI / (2 * 2 * 2 * 2))));
  return Array.from({length: n + 1}, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [r * Math.cos(a), y + r * Math.sin(a)];
  });
}

// The insert seen from the front, counter-clockwise from the bottom left of its narrow lower part.
function insertOutline(d) {
  const r = d.insertDiameter / 2, y = portY(d), n = d.notchWidth / 2, w = d.insertSkirtWidth / 2, stepY = y - d.insertSkirtStep;
  const notch = Math.acos(n / r), step = -Math.asin(d.insertSkirtStep / r), skirt = -Math.acos(w / r), notchY = y + r - d.notchDepth;
  return [
    ...arc(r, y, Math.PI - skirt, 2 * Math.PI + skirt), [w, stepY],
    ...arc(r, y, step, notch), [n, notchY], [-n, notchY],
    ...arc(r, y, Math.PI - notch, Math.PI - step), [-w, stepY]
  ];
}

// The shield (its front plate the node mating-face), the plastic body with its cavity, and the insert.
export function housing(d) {
  const w = d.housingWidth / 2, h = d.housingHeight / 2, t = d.shieldThickness, f = face(d), y = portY(d), floor = f - d.cavityDepth;
  const opening = circle(0, y, d.shellOpening / 2);
  const front = prism(rectangle(0, 0, d.housingWidth, d.housingHeight), [opening], f - t, f);
  const top = box([d.housingWidth, t, d.housingDepth - t], [0, h - t / 2, -t / 2]);
  const sides = [-1, 1].map(s => box([t, d.housingHeight - t, d.housingDepth - t], [s * (w - t / 2), -t / 2, -t / 2]));
  const back = box([d.housingWidth - 2 * t, d.housingHeight - t, t], [0, -t / 2, t / 2 - f]);
  const inner = rectangle(0, -t / 2, d.housingWidth - 2 * t, d.housingHeight - t);
  const bodyFront = prism(inner, [opening], floor, f - t), bodyBack = prism(inner, [], t - f, floor);
  const outline = insertOutline(d), keyHole = rectangle(0, y + d.keyHeight / 2, d.keyWidth, d.keyHeight);
  const holes = [...cavities(d).map(([x, cy]) => circle(x, cy, d.cavityDiameter / 2)), keyHole];
  return group('housing', [
    mesh('mating-face', front, role('shell')),
    mesh('shield', merge([top, ...sides, back]), role('shell')),
    mesh('body', bodyFront, role('housing')),
    mesh('body-rear', bodyBack, [role('cavity'), role('housing')]),
    mesh('insert', prism(outline, holes, contactBack(d), insertFace(d)), role('insert')),
    mesh('insert-rear', prism(outline, [], floor, contactBack(d)), [role('cavity'), role('insert')])
  ]);
}

// Each contact a round socket in its cavity, tagged with its position.
export const buildCore = d => group('contacts', contacts(d).positions.map(p => mesh('contact' + p.position, cylinder({radius: d.contactDiameter / 2, height: d.contactLength, axis: 'z', center: p.mm}), role('contact'), {featureType: 'contact', contactPosition: p.position})));

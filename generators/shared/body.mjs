// Board bodies and board-level features in the board frame: millimetres, the top surface at y = 0, +Y the board normal.
import {THREE, mesh, group} from '../../library/kernel/geometry.mjs';
import {rectangle, roundedRect, circle, extrude, bake} from '../../library/kernel/profile.mjs';
import {interpolationError} from './appearance.mjs';

// The e48523c rear I/O basis: local X runs along board +Z, local Y points out of the board (-X) and local Z points
// down (-Y). An outline in rear-plane (z, -y) coordinates, extruded along local Y, becomes a plate in that plane.
const REAR_FACE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0));

// One extruded mesh whose top cap may carry a photo. extrude() puts both caps in group 0, the bottom cap first, and
// the side walls in group 1. With photo = {material, uv, viewId, image}, the top cap takes photo.material and the
// bottom cap and sides keep sideMaterial. Every UV must be finite. When the image size is known, the UVs a triangle
// interpolates must stay within 1 px of the registration; a perspective registration would render incorrectly.
function photoTop(name, geometry, sideMaterial, photo) {
  if (!photo) return mesh(name, geometry, sideMaterial);
  for (const value of geometry.attributes.uv.array) {
    if (!Number.isFinite(value)) throw Error('Appearance view ' + photo.viewId + ' gives a non-finite UV on ' + name + '; check its registration and image size');
  }
  const [caps, sides] = geometry.groups, half = caps.count / 2;
  if (photo.image) {
    const err = interpolationError(geometry.attributes.position.array, geometry.attributes.uv.array, geometry.index?.array ?? null, caps.start + half, half, photo.uv, photo.image);
    if (err > 1) throw Error('Appearance view ' + photo.viewId + ' needs perspective: its texture would be off by ' + err.toFixed(1) + ' px inside faces (limit 1 px); register a rectified or orthographic photo');
  }
  geometry.clearGroups();
  geometry.addGroup(caps.start, half, 1);
  geometry.addGroup(caps.start + half, half, 0);
  geometry.addGroup(sides.start, sides.count, 1);
  return mesh(name, geometry, [photo.material, sideMaterial]);
}

// The board outline, with optional rounded corners and drilled holes, extruded from y = -thickness to y = 0 as one
// mesh named 'body'. holes: [{centerMm: [x, z], diameterMm}], each a 32-sided circle as in e48523c build.js circ().
// With top = {material, uv, viewId, image}, the top face carries the photo.
export function boardBody({width, depth, thickness, cornerRadius = 0, holes = [], sideMaterial, top = null}) {
  const outline = cornerRadius > 0 ? roundedRect(width / 2, depth / 2, width, depth, cornerRadius) : rectangle(width / 2, depth / 2, width, depth);
  const drilled = holes.map(({centerMm: [x, z], diameterMm}) => circle(x, z, diameterMm / 2));
  return photoTop('body', extrude(outline, drilled, -thickness, thickness, top?.uv ?? null), sideMaterial, top);
}

// Board features: heatsinks, capacitors, packages and the rear I/O stack. Each is its outline extruded from baseMm
// to baseMm + heightMm as mesh 'feature:<id>', with sideMaterials[material] on its sides and the photo on its top
// cap when one is given. A finned feature follows e48523c build.js: mesh 'feature:<id>' is only the top capMm, and
// mesh 'feature:<id>:fins' holds a core (the outline scaled about its vertex average by coreScale, coreHeightMm
// tall) and full-outline fins thicknessMm thick at every pitchMm above the base, below the cap.
export function featureGroup(features, sideMaterials, photo = null) {
  const nodes = [];
  for (const feature of features) {
    const side = sideMaterials[feature.material], outline = feature.outlineMm, name = 'feature:' + feature.id;
    if (!feature.fins) {
      nodes.push(photoTop(name, extrude(outline, [], feature.baseMm, feature.heightMm, photo?.uv ?? null), side, photo));
      continue;
    }
    const {pitchMm, thicknessMm, capMm, coreScale: [sx, sz], coreHeightMm} = feature.fins;
    const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
    const cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
    const core = outline.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz]);
    const pieces = [[extrude(core, [], feature.baseMm, coreHeightMm), side]];
    for (let k = 1; k * pitchMm < feature.heightMm - capMm - 1e-9; k++) pieces.push([extrude(outline, [], feature.baseMm + k * pitchMm, thicknessMm), side]);
    const [fins] = bake(pieces);
    fins.name = name + ':fins';
    nodes.push(fins, photoTop(name, extrude(outline, [], feature.baseMm + feature.heightMm - capMm, capMm, photo?.uv ?? null), side, photo));
  }
  return group('features', nodes);
}

// The rear I/O shield: a plate whose outline and apertures are rear-plane (z, -y) points, from board x = faceXMm
// (its outer face) to faceXMm + thicknessMm. With a rear photo, the outer face carries it. The UV checks run on the
// plate before it is turned into the rear plane, while its vertices still hold (z, -y) in x and z.
export function rearShield(shield, sideMaterial, photo = null) {
  const geometry = extrude(shield.outlineMm, shield.apertures.map(a => a.outlineMm), -shield.thicknessMm, shield.thicknessMm, photo?.uv ?? null);
  const node = photoTop('rear-shield', geometry, sideMaterial, photo);
  geometry.applyMatrix4(REAR_FACE);
  geometry.translate(shield.faceXMm, 0, 0);
  return node;
}

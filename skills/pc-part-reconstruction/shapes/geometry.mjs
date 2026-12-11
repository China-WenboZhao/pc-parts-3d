// Shapes for standards' core.mjs, job models' model.mjs and the generators: thin wrappers over three.js 0.180.0
// (r180), the npm package pinned in package-lock.json. Standards and job models import it as '#shapes/geometry.mjs'
// (package.json imports). Authoring units are millimetres in a right-handed, Y-up frame. Export converts to metres.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export {THREE};

// Linear-space base colour [r, g, b] in 0..1, plus metalness and roughness.
export function material(name, baseColor, metalness = 0, roughness = 0.8) {
  const result = new THREE.MeshStandardMaterial({metalness, roughness});
  result.name = name;
  result.color.setRGB(baseColor[0], baseColor[1], baseColor[2]);
  return result;
}

// The surface roles a connector's meshes name. A role says what a surface is, never how it looks: the job's
// component.json gives each role its colour and finish (generators/shared/finishes.mjs). A connector may name its
// own role too (a camelCase word), documented in its core.mjs.
export const ROLES = ['pin', 'contact', 'housing', 'shell', 'insert', 'latch', 'cavity', 'body'];
const roles = new Map();
// The placeholder material of a role, named 'role:<name>': neutral grey until part_build gives it the job's finish.
// Library core.mjs files use role() and never material(): a connector has no colours or finishes.
export function role(name) {
  if (!/^[a-z][A-Za-z0-9]*$/.test(String(name))) throw Error('A surface role is a camelCase word such as ' + ROLES.join(', ') + ': ' + name);
  if (!roles.has(name)) {
    const placeholder = new THREE.MeshStandardMaterial({metalness: 0, roughness: 1});
    placeholder.name = 'role:' + name;
    placeholder.color.setRGB(0.5, 0.5, 0.5);
    placeholder.userData.role = name;
    roles.set(name, placeholder);
  }
  return roles.get(name);
}
export const roleOf = meshMaterial => meshMaterial?.userData?.role ?? null;

// Axis-aligned box of size [x, y, z] centred on center.
export function box(size, center = [0, 0, 0]) {
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  geometry.translate(center[0], center[1], center[2]);
  return geometry;
}

// Cylinder (or n-sided prism) along axis 'x', 'y' or 'z', centred on center.
export function cylinder({radius, height, segments = 24, axis = 'y', center = [0, 0, 0]}) {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  geometry.translate(center[0], center[1], center[2]);
  return geometry;
}

// Merge several geometries into one primitive. All inputs must share the same attributes.
export function merge(geometries) {
  const merged = mergeGeometries(geometries, false);
  if (!merged) throw Error('Geometries could not be merged; they must share the same attributes');
  return merged;
}

// A named mesh node. userData becomes glTF node extras.
export function mesh(name, geometry, meshMaterial, userData = {}) {
  const node = new THREE.Mesh(geometry, meshMaterial);
  node.name = name;
  Object.assign(node.userData, userData);
  return node;
}

// A named group node at an optional position (mm).
export function group(name, children = [], position = [0, 0, 0]) {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(position[0], position[1], position[2]);
  for (const child of children) node.add(child);
  return node;
}

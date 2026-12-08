// Geometry kernel for component mating.mjs files: thin wrappers over three.js r180 (vendored).
// Authoring units are millimetres in a right-handed, Y-up frame. Export converts to metres.
// Once any component is released, this file is frozen: release.json records its hash and a change makes
// those components unusable. Put new helpers in a new kernel file instead.
import * as THREE from '../../vendor/three/build/three.module.js';
import {mergeGeometries} from '../../vendor/three/examples/jsm/utils/BufferGeometryUtils.js';

export {THREE};

// Linear-space base colour [r, g, b] in 0..1, plus metalness and roughness.
export function material(name, baseColor, metalness = 0, roughness = 0.8) {
  const result = new THREE.MeshStandardMaterial({metalness, roughness});
  result.name = name;
  result.color.setRGB(baseColor[0], baseColor[1], baseColor[2]);
  return result;
}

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

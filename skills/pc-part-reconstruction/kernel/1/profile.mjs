// Outline and extrusion helpers for component mating.mjs files and generators, ported from the e48523c
// model/build.js builders. Every helper is unit-agnostic: e48523c ports author in registration pixels and call
// bakeScale(object, PX) once, so the numbers in a component match build.js line for line.
// Outlines are [x, z] point lists in the XZ plane; extrusions rise along +Y from `base`.
// Components import it as '#kernel/1/profile.mjs'. Once any component is released, kernel/1 is frozen: release.json
// records the hash of every kernel/1 file. Put new or changed helpers in a new kernel version, kernel/2/.
import {THREE, material} from './geometry.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// build.js rect: an axis-aligned rectangle of size w x d centred on (x, z).
export function rectangle(x, z, w, d) {
  return [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
}

// build.js circ: a regular n-gon of radius r centred on (x, z), starting on +X.
export function circle(x, z, r, n = 32) {
  return Array.from({length: n}, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), z + r * Math.sin((i * 2 * Math.PI) / n)]);
}

// build.js round: a w x d rectangle centred on (x, z) with corner radius r, 8 points per corner.
export function roundedRect(x, z, w, d, r) {
  const points = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 90], [-w / 2 + r, -d / 2 + r, 180], [w / 2 - r, -d / 2 + r, 270]];
  for (const [cx, cz, start] of corners) {
    for (let i = 0; i <= 7; i++) {
      const t = ((start + (i * 90) / 7) * Math.PI) / 180;
      points.push([x + cx + r * Math.cos(t), z + cz + r * Math.sin(t)]);
    }
  }
  return points;
}

// Twice the signed area of an outline in the (x, z) plane. build.js orients the outline and its holes by it before
// extruding; ExtrudeGeometry would normalise them too, so either winding gives the same solid.
const winding = outline => outline.reduce((sum, [x, z], i) => {
  const [nx, nz] = outline[(i + 1) % outline.length];
  return sum + x * nz - nx * z;
}, 0);
const toPath = (outline, Type) => new Type(outline.map(([x, z]) => new THREE.Vector2(x, -z)));

// build.js solid: extrude an outline with optional holes from y = base to y = base + height.
// Either winding is accepted. Group 0 holds the two caps and group 1 the side walls, so a mesh may use
// [capMaterial, sideMaterial]. uv(x, z) -> [u, v], when given, sets the UV of every vertex from its outline point.
export function extrude(outline, holes, base, height, uv = null) {
  const shape = toPath(winding(outline) > 0 ? outline : [...outline].reverse(), THREE.Shape);
  shape.holes = holes.map(hole => toPath(winding(hole) < 0 ? hole : [...hole].reverse(), THREE.Path));
  const geometry = new THREE.ExtrudeGeometry(shape, {depth: height, bevelEnabled: false, curveSegments: 12});
  if (uv) {
    const position = geometry.attributes.position, uvs = geometry.attributes.uv;
    for (let i = 0; i < position.count; i++) {
      const [u, v] = uv(position.getX(i), -position.getY(i));
      uvs.setXY(i, u, v);
    }
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, base, 0);
  return geometry;
}

// build.js ring: a rounded-rectangle wall of thickness t around (x, z), from base to base + height.
export function roundedRing(x, z, w, d, r, t, base, height) {
  return extrude(roundedRect(x, z, w, d, r), [roundedRect(x, z, w - 2 * t, d - 2 * t, Math.max(0.2, r - t))], base, height);
}

// build.js box, with the rotation build.js set afterwards: a w x h x d box centred on (x, y, z), turned about its
// own centre by the Euler angles [rx, ry, rz] (radians, XYZ order).
export function block(x, y, z, w, h, d, rotation = [0, 0, 0]) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2])));
  geometry.translate(x, y, z);
  return geometry;
}

// build.js squarePost: a square contact post at (x, z) from y = bottom to y = top, with a straight shaft and a
// swaged tip that narrows to 0.49 of the width over the top 0.8 widths. Its bounds centre is (x, (bottom + top) / 2, z).
export function squarePost(x, z, bottom, top, width) {
  const k = width / 2, vertices = [], indices = [];
  for (const [y, s] of [[bottom, 1], [top - width * 0.8, 1], [top, 0.49]]) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vertices.push(sx * k * s, y, sz * k * s);
  }
  for (let row = 0; row < 2; row++) {
    for (let j = 0; j < 4; j++) {
      const a = row * 4 + j, b = row * 4 + ((j + 1) % 4);
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  indices.push(8, 11, 9, 9, 11, 10, 0, 1, 2, 0, 2, 3);
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  indexed.setIndex(indices);
  const geometry = indexed.toNonIndexed();
  geometry.computeVertexNormals();
  geometry.translate(x, 0, z);
  return geometry;
}

// build.js rod: a 10-sided round bar of radius r through the points [x, y, z], one cylinder per segment.
export function rod(points, r) {
  const pieces = [];
  for (let i = 1; i < points.length; i++) {
    const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]);
    const direction = b.clone().sub(a);
    const piece = new THREE.CylinderGeometry(r, r, direction.length(), 10);
    piece.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    piece.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    pieces.push(piece.toNonIndexed());
  }
  return mergeGeometries(pieces, false);
}

// build.js mat: a material from an sRGB hex colour, converted to the linear base colour the kernel stores.
export function hexMaterial(name, hex, metalness = 0, roughness = 0.62) {
  const color = new THREE.Color(hex);
  return material(name, [color.r, color.g, color.b], metalness, roughness);
}

// build.js bakeStatic: merge [geometry, material] pairs into one mesh per material, in first-seen order. The meshes
// are named after their material. Contacts and named features stay separate meshes; do not pass them here.
export function bake(entries) {
  const buckets = new Map();
  for (const [geometry, meshMaterial] of entries) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    flat.clearGroups();
    if (!flat.attributes.normal) flat.computeVertexNormals();
    if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    if (!buckets.has(meshMaterial)) buckets.set(meshMaterial, []);
    buckets.get(meshMaterial).push(flat);
  }
  return [...buckets].map(([meshMaterial, geometries]) => {
    const merged = mergeGeometries(geometries, false);
    if (!merged) throw Error('Geometries for ' + meshMaterial.name + ' could not be merged');
    const node = new THREE.Mesh(merged, meshMaterial);
    node.name = meshMaterial.name;
    return node;
  });
}

// Scale an object built in other units (e48523c registration pixels) into millimetres: every mesh geometry and the
// position of every node below object are multiplied by factor, so node scales stay 1 and the export stays rigid.
// The root's own position places object in its parent, in the parent's units, so it is left as it is. Returns object.
export function bakeScale(object, factor) {
  object.traverse(node => {
    if (node !== object) node.position.multiplyScalar(factor);
    if (node.isMesh) node.geometry = node.geometry.clone().scale(factor, factor, factor);
  });
  return object;
}

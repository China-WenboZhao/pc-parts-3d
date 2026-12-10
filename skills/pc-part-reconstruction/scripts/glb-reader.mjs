// Reads geometry back from GLB bytes for measured checks and review renders. Independent of three.js:
// positions come from the BIN chunk itself, never from the declared accessor min/max.
import {IDENTITY, fromTRS, multiply, transformPoint} from './transform.mjs';

const componentTypes = {
  5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
  5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4]
};
const componentCounts = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

export function readGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
    throw Error('Invalid GLB header or size');
  }
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || jsonLength % 4 || 20 + jsonLength > bytes.length) throw Error('Invalid GLB JSON chunk');
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  let bin = Buffer.alloc(0);
  const binStart = 20 + jsonLength;
  if (binStart + 8 <= bytes.length) {
    const binLength = bytes.readUInt32LE(binStart);
    if (bytes.readUInt32LE(binStart + 4) !== 0x004e4942 || binStart + 8 + binLength > bytes.length) throw Error('Invalid GLB BIN chunk');
    bin = bytes.subarray(binStart + 8, binStart + 8 + binLength);
  }
  return {gltf, bin};
}

// Decode one accessor into an array of tuples (or numbers for SCALAR), honouring byteStride.
export function readAccessor(gltf, bin, index) {
  const accessor = gltf.accessors?.[index];
  if (!accessor) throw Error('Missing accessor ' + index);
  const view = gltf.bufferViews?.[accessor.bufferView];
  if (!view) throw Error('Accessor ' + index + ' has no bufferView');
  const [ArrayType, size] = componentTypes[accessor.componentType] ?? [];
  const count = componentCounts[accessor.type];
  if (!ArrayType || !count) throw Error('Unsupported accessor type in accessor ' + index);
  const stride = view.byteStride ?? size * count;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  if (start + stride * (accessor.count - 1) + size * count > bin.length) throw Error('Accessor ' + index + ' reads past the BIN chunk');
  const data = new DataView(bin.buffer, bin.byteOffset, bin.length);
  const read = {
    5120: o => data.getInt8(o), 5121: o => data.getUint8(o), 5122: o => data.getInt16(o, true),
    5123: o => data.getUint16(o, true), 5125: o => data.getUint32(o, true), 5126: o => data.getFloat32(o, true)
  }[accessor.componentType];
  const values = [];
  for (let i = 0; i < accessor.count; i++) {
    const tuple = [];
    for (let c = 0; c < count; c++) tuple.push(read(start + i * stride + c * size));
    values.push(count === 1 ? tuple[0] : tuple);
  }
  return values;
}

// Geometry view of a GLB: nodes with world matrices in metres, and per-node vertices and triangles.
export function readGeometry(bytes) {
  const {gltf, bin} = readGlb(bytes);
  const gltfNodes = gltf.nodes ?? [];
  const nodes = gltfNodes.map((node, index) => ({
    index, name: node.name ?? null, extras: node.extras ?? {}, mesh: Number.isInteger(node.mesh) ? node.mesh : null,
    children: node.children ?? [], parent: null, world: null
  }));
  for (const node of nodes) for (const child of node.children) nodes[child].parent = node.index;
  const local = node => (gltfNodes[node.index].matrix ?? fromTRS(gltfNodes[node.index].translation, gltfNodes[node.index].rotation, gltfNodes[node.index].scale));
  const world = node => {
    if (!node.world) node.world = node.parent === null ? multiply(IDENTITY, local(node)) : multiply(world(nodes[node.parent]), local(node));
    return node.world;
  };
  nodes.forEach(world);
  const byName = new Map();
  for (const node of nodes) if (node.name !== null && !byName.has(node.name)) byName.set(node.name, node);

  const primitivesOf = node => (node.mesh === null ? [] : gltf.meshes?.[node.mesh]?.primitives ?? []);
  const vertices = node => primitivesOf(node).flatMap(p => readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v)));
  const triangles = node => primitivesOf(node).flatMap(p => {
    const points = readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v));
    const indices = p.indices === undefined ? points.map((_, i) => i) : readAccessor(gltf, bin, p.indices);
    const factor = gltf.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    const color = [factor[0], factor[1], factor[2]];
    const result = [];
    for (let i = 0; i + 2 < indices.length; i += 3) result.push({vertices: [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]], color, node: node.index});
    return result;
  });
  const subtree = root => {
    const found = [];
    const walk = index => {
      found.push(nodes[index]);
      for (const child of nodes[index].children) walk(child);
    };
    walk(root.index);
    return found;
  };
  return {gltf, nodes, byName, vertices, triangles, subtree};
}

// Axis-aligned bounds of a point list.
export function bounds(points) {
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], p[a]);
    max[a] = Math.max(max[a], p[a]);
  }
  return {min, max, center: [0, 1, 2].map(a => (min[a] + max[a]) / 2)};
}

// World-space centre (metres) of every contact-tagged mesh, from its vertices in the BIN chunk.
export function contactCentres(geometry, interfaceId = null) {
  return geometry.nodes
    .filter(n => n.extras.featureType === 'contact' && (interfaceId === null || n.extras.interfaceId === interfaceId))
    .map(n => ({node: n.index, name: n.name, interfaceId: n.extras.interfaceId ?? null, position: n.extras.contactPosition, center: bounds(geometry.vertices(n))?.center ?? null}));
}

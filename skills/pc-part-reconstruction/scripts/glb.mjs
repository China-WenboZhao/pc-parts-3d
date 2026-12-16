// Reading model.glb without three.js: the GLB container, node transforms, vertices and triangles, and the checks
// that measure a built model against what it claims (the contact grid, the interface frames). Also the Khronos glTF
// Validator, loaded on first use. Column-major 4 x 4 matrices, as glTF stores them.
import {createRequire} from 'node:module';
import {hash} from './files.mjs';
import {gridIndex, contactSegments, contactCell} from '../generators/shared/layout.mjs';

export const IDENTITY = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const DEFAULT_TOLERANCE_MM = 0.01;
const AXIS_TOLERANCE = 1e-5;
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function quatFromAxisAngle(axis, degrees) {
  const half = (degrees * Math.PI) / 360, s = Math.sin(half) / Math.hypot(...axis);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
}
export const quatMultiply = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
export function fromTRS(t = [0, 0, 0], [x, y, z, w] = [0, 0, 0, 1], [sx, sy, sz] = [1, 1, 1]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1
  ];
}
export function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
}
export function invertRigid(m) {
  const col = i => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]], [c0, c1, c2] = [col(0), col(1), col(2)], t = [m[12], m[13], m[14]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return [c0[0], c1[0], c2[0], 0, c0[1], c1[1], c2[1], 0, c0[2], c1[2], c2[2], 0, -dot(c0, t), -dot(c1, t), -dot(c2, t), 1];
}
export const transformPoint = (m, p) => [0, 1, 2].map(k => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
export const transformDirection = (m, v) => [0, 1, 2].map(k => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2]);
export const scaleMatrix = (m, factor) => m.map((value, index) => (index >= 12 && index <= 14 ? value * factor : value));

// An instance placement {positionMm, rotationDeg about +Y, side top|bottom} as a matrix in mm.
export function placementMatrix(placement) {
  if (placement.quaternion) return fromTRS(placement.positionMm, placement.quaternion);
  let rotation = quatFromAxisAngle([0, 1, 0], placement.rotationDeg);
  if (placement.side === 'bottom') rotation = quatMultiply(rotation, quatFromAxisAngle([1, 0, 0], 180));
  return fromTRS(placement.positionMm, rotation);
}
export const interfaceFrameMatrix = (placement, frame) => multiply(placementMatrix(placement), fromTRS(frame.positionMm, frame.quaternion));

// ---- The GLB container ----

const COMPONENT_TYPES = {5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4]};
const COMPONENT_COUNTS = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};

export function readGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw Error('Invalid GLB header or size');
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || jsonLength % 4 || 20 + jsonLength > bytes.length) throw Error('Invalid GLB JSON chunk');
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  let bin = Buffer.alloc(0);
  const start = 20 + jsonLength;
  if (start + 8 <= bytes.length) {
    const length = bytes.readUInt32LE(start);
    if (bytes.readUInt32LE(start + 4) !== 0x004e4942 || start + 8 + length > bytes.length) throw Error('Invalid GLB BIN chunk');
    bin = bytes.subarray(start + 8, start + 8 + length);
  }
  return {gltf, bin};
}

export function readAccessor(gltf, bin, index) {
  const accessor = gltf.accessors?.[index];
  if (!accessor) throw Error('Missing accessor ' + index);
  const view = gltf.bufferViews?.[accessor.bufferView];
  if (!view) throw Error('Accessor ' + index + ' has no bufferView');
  const [, size] = COMPONENT_TYPES[accessor.componentType] ?? [];
  const count = COMPONENT_COUNTS[accessor.type];
  if (!size || !count) throw Error('Unsupported accessor type in accessor ' + index);
  const stride = view.byteStride ?? size * count, start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  if (start + stride * (accessor.count - 1) + size * count > bin.length) throw Error('Accessor ' + index + ' reads past the BIN chunk');
  const data = new DataView(bin.buffer, bin.byteOffset, bin.length);
  const read = {5120: o => data.getInt8(o), 5121: o => data.getUint8(o), 5122: o => data.getInt16(o, true), 5123: o => data.getUint16(o, true), 5125: o => data.getUint32(o, true), 5126: o => data.getFloat32(o, true)}[accessor.componentType];
  const values = [];
  for (let i = 0; i < accessor.count; i++) {
    const tuple = [];
    for (let c = 0; c < count; c++) tuple.push(read(start + i * stride + c * size));
    values.push(count === 1 ? tuple[0] : tuple);
  }
  return values;
}

// The node tree with world matrices (metres), and vertices, triangles and subtrees on demand.
export function readGeometry(bytes) {
  const {gltf, bin} = readGlb(bytes), source = gltf.nodes ?? [];
  const nodes = source.map((node, index) => ({index, name: node.name ?? null, extras: node.extras ?? {}, mesh: Number.isInteger(node.mesh) ? node.mesh : null, children: node.children ?? [], parent: null, world: null}));
  for (const node of nodes) for (const child of node.children) nodes[child].parent = node.index;
  const local = node => source[node.index].matrix ?? fromTRS(source[node.index].translation, source[node.index].rotation, source[node.index].scale);
  const world = node => (node.world ??= node.parent === null ? multiply(IDENTITY, local(node)) : multiply(world(nodes[node.parent]), local(node)));
  nodes.forEach(world);
  const byName = new Map();
  for (const node of nodes) if (node.name !== null && !byName.has(node.name)) byName.set(node.name, node);
  const primitives = node => (node.mesh === null ? [] : gltf.meshes?.[node.mesh]?.primitives ?? []);
  const vertices = node => primitives(node).flatMap(p => readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v)));
  // Each triangle carries its material: linear base colour, metalness, roughness, name, and the image and UVs of a
  // base-colour texture when it has one.
  const materialOf = index => {
    const m = gltf.materials?.[index], pbr = m?.pbrMetallicRoughness ?? {}, texture = pbr.baseColorTexture ? gltf.textures?.[pbr.baseColorTexture.index]?.source ?? null : null;
    return {name: m?.name ?? null, color: (pbr.baseColorFactor ?? [1, 1, 1, 1]).slice(0, 3), metalness: pbr.metallicFactor ?? 1, roughness: pbr.roughnessFactor ?? 1, ...(m?.alphaMode === 'BLEND' && {opacity: pbr.baseColorFactor?.[3] ?? 1}), image: texture, unlit: Boolean(m?.extensions?.KHR_materials_unlit)};
  };
  const triangles = node => primitives(node).flatMap(p => {
    const points = readAccessor(gltf, bin, p.attributes.POSITION).map(v => transformPoint(node.world, v));
    const indices = p.indices === undefined ? points.map((_, i) => i) : readAccessor(gltf, bin, p.indices);
    const material = materialOf(p.material), uv = material.image !== null && p.attributes.TEXCOORD_0 !== undefined ? readAccessor(gltf, bin, p.attributes.TEXCOORD_0) : null;
    const out = [];
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const corner = [indices[i], indices[i + 1], indices[i + 2]];
      out.push({vertices: corner.map(k => points[k]), color: material.color, material, ...(uv ? {uvs: corner.map(k => uv[k])} : {}), node: node.index});
    }
    return out;
  });
  const imageBytes = index => {
    const view = gltf.bufferViews?.[gltf.images?.[index]?.bufferView];
    return view ? bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength) : null;
  };
  const materialNames = node => [...new Set(primitives(node).map(p => gltf.materials?.[p.material]?.name).filter(Boolean))];
  const subtree = root => {
    const found = [];
    const walk = index => {
      found.push(nodes[index]);
      nodes[index].children.forEach(walk);
    };
    walk(root.index);
    return found;
  };
  return {gltf, nodes, byName, vertices, triangles, subtree, imageBytes, materialNames};
}

export function bounds(points) {
  if (!points.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], p[a]);
    max[a] = Math.max(max[a], p[a]);
  }
  return {min, max, center: [0, 1, 2].map(a => (min[a] + max[a]) / 2)};
}

// The centre of every contact-tagged node, optionally of one interface, in metres.
export const contactCentres = (geometry, interfaceId = null) => geometry.nodes
  .filter(n => n.extras.featureType === 'contact' && (interfaceId === null || n.extras.interfaceId === interfaceId))
  .map(n => ({node: n.index, name: n.name, interfaceId: n.extras.interfaceId ?? null, position: n.extras.contactPosition, center: bounds(geometry.vertices(n))?.center ?? null}));

// ---- Measured checks ----

const median = values => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : null);
function measuredPitch(byPosition, segment) {
  const cells = new Map();
  for (const [position, centre] of byPosition) {
    const local = position - segment.firstPosition + 1;
    if (local < 1 || local > segment.rows * segment.cols) continue;
    const {row, col} = gridIndex(segment, local);
    cells.set(row + ',' + col, centre);
  }
  const along = (dr, dc) => median([...cells].flatMap(([key, centre]) => {
    const [row, col] = key.split(',').map(Number), next = cells.get(row + dr + ',' + (col + dc));
    return next ? [distance(centre, next)] : [];
  }));
  return {row: along(1, 0), col: along(0, 1)};
}

// Measured contact centres (mm) against the expected layout: count, positions, cells, pin 1 and pitch.
export function measureContactGrid({centres, expected, toleranceMm, expectedToFrame = IDENTITY}) {
  const issues = [], populated = new Set(expected.positions.map(p => p.position)), byPosition = new Map();
  if (centres.length !== expected.populated) issues.push('measured ' + centres.length + ' contacts, expected ' + expected.populated);
  for (const c of centres) {
    const cell = Number.isInteger(c.position) && populated.has(c.position) ? contactCell(expected, c.position) : null;
    if (!cell) issues.push('contact position ' + c.position + ' is not a populated position');
    else if (byPosition.has(c.position)) issues.push('duplicate contact position ' + c.position);
    else if (!c.center) issues.push('contact ' + c.position + ' has no vertices');
    else {
      byPosition.set(c.position, c.center);
      const error = distance(c.center, transformPoint(expectedToFrame, cell));
      if (error > toleranceMm) issues.push('contact ' + c.position + ' is ' + error.toFixed(4) + ' mm from its grid cell (tolerance ' + toleranceMm + ' mm)');
    }
  }
  for (const position of populated) if (!byPosition.has(position)) issues.push('no contact for populated position ' + position);
  const placed = [...byPosition];
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (distance(placed[i][1], placed[j][1]) <= toleranceMm) issues.push('contacts ' + placed[i][0] + ' and ' + placed[j][0] + ' occupy the same place');
  contactSegments(expected).forEach((segment, index) => {
    const pitch = measuredPitch(byPosition, segment), declared = {row: Math.hypot(...segment.rowStepMm), col: Math.hypot(...segment.colStepMm)};
    for (const axis of ['row', 'col']) if (pitch[axis] !== null && Math.abs(pitch[axis] - declared[axis]) > toleranceMm) issues.push((Array.isArray(expected.segments) ? 'segment ' + (index + 1) + ' ' : '') + 'measured ' + axis + ' pitch ' + pitch[axis].toFixed(4) + ' mm, expected ' + Number(declared[axis].toFixed(4)) + ' mm');
  });
  return {status: issues.length ? 'fail' : 'pass', issues};
}

export function compareFrames(actual, expected, toleranceMm, label) {
  const issues = [], offset = distance(actual.slice(12, 15), expected.slice(12, 15));
  if (offset > toleranceMm) issues.push(label + ' is ' + offset.toFixed(4) + ' mm from its expected position (tolerance ' + toleranceMm + ' mm)');
  for (let c = 0; c < 3; c++) if (distance(actual.slice(c * 4, c * 4 + 3), expected.slice(c * 4, c * 4 + 3)) > AXIS_TOLERANCE) {
    issues.push(label + ' is rotated away from its expected orientation');
    break;
  }
  return issues;
}

// ---- The Khronos glTF Validator ----

let validator = null;
// {errors, warnings, validatorVersion, messages} for GLB bytes; the package loads on first use.
export async function validateGlb(bytes) {
  validator ??= createRequire(import.meta.url)('gltf-validator');
  const report = await validator.validateBytes(new Uint8Array(bytes), {uri: 'model.glb', maxIssues: 0});
  const messages = (report.issues?.messages ?? []).filter(m => m.severity < 2).slice(0, 5).map(m => m.code + (m.pointer ? ' at ' + m.pointer : ''));
  return {tool: 'Khronos glTF Validator', validatorVersion: report.validatorVersion, modelSha256: hash(bytes), errors: report.issues.numErrors, warnings: report.issues.numWarnings, messages};
}

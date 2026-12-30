// Exports a three.js object authored in millimetres as a GLB in metres, with GLTFExporter running in Node.
// The 0.001 scale is baked into vertex positions and node translations, so every node transform stays rigid
// (rotation + translation, unit scale) and interface node world transforms are directly comparable to
// asset.json frames. Measured checks read the exported bytes with scripts/glb.mjs, not with three.js.
import './three-node.mjs';
import {createHash} from 'node:crypto';
import {THREE} from '#shapes/geometry.mjs';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

const MM_TO_M = 0.001;

// GLTFExporter reuses a mesh when both its geometry and materials are shared objects.
// Procedural parts often build the same geometry independently. Compare the full static
// vertex streams (including UVs and normals), indices and primitive grouping before sharing.
function staticGeometryKey(node) {
  const geometry = node.geometry;
  if (node.constructor !== THREE.Mesh || geometry.isInstancedBufferGeometry || Object.keys(geometry.userData).length ||
      Object.keys(geometry.morphAttributes).length || node.morphTargetInfluences?.length) return null;
  const hash = createHash('sha256');
  hash.update(JSON.stringify([Array.isArray(node.material), geometry.groups, geometry.drawRange, geometry.name]));
  const attributes = Object.keys(geometry.attributes).sort().map(name => [name, geometry.attributes[name]]);
  if (geometry.index) attributes.push([null, geometry.index]);
  for (const [name, attribute] of attributes) {
    // Interleaved/special attributes may carry extra layout or per-instance state.
    if (!attribute.isBufferAttribute || attribute.isInstancedBufferAttribute || !ArrayBuffer.isView(attribute.array)) return null;
    const array = attribute.array;
    hash.update(JSON.stringify([name, attribute.constructor.name, array.constructor.name, attribute.itemSize,
      attribute.normalized, array.byteLength]));
    hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  }
  return hash.digest('hex');
}

// Deep copy in metres. Geometry is cloned before scaling, so the caller's object is not changed.
export function toMetres(object) {
  const copy = object.clone(true);
  const geometries = new Map();
  copy.traverse(node => {
    const scale = node.scale;
    if (Math.abs(scale.x - 1) > 1e-12 || Math.abs(scale.y - 1) > 1e-12 || Math.abs(scale.z - 1) > 1e-12) {
      throw Error('Node ' + (node.name || '(unnamed)') + ' has a non-unit scale; author sizes in geometry, not node scale');
    }
    node.position.multiplyScalar(MM_TO_M);
    if (node.isMesh) {
      const key = staticGeometryKey(node);
      let geometry = geometries.get(key);
      if (!geometry) {
        geometry = node.geometry.clone().scale(MM_TO_M, MM_TO_M, MM_TO_M);
        if (key !== null) geometries.set(key, geometry);
      }
      node.geometry = geometry;
    }
  });
  copy.updateMatrixWorld(true);
  return copy;
}

export async function exportGlb(object) {
  const arrayBuffer = await new GLTFExporter().parseAsync(toMetres(object), {binary: true, trs: true, onlyVisible: false});
  return Buffer.from(arrayBuffer);
}

export {THREE};

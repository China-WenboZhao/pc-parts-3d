// Exports a three.js object authored in millimetres as a GLB in metres, with GLTFExporter running in Node.
// The 0.001 scale is baked into vertex positions and node translations, so every node transform stays rigid
// (rotation + translation, unit scale) and interface node world transforms are directly comparable to
// asset.json frames. Measured checks read the exported bytes with glb-reader.mjs, not with three.js.
import './three-node.mjs';
import {THREE} from '../../library/kernel/geometry.mjs';
import {GLTFExporter} from '../../vendor/three/examples/jsm/exporters/GLTFExporter.js';

const MM_TO_M = 0.001;

// Deep copy in metres. Geometry is cloned before scaling, so the caller's object is not changed.
export function toMetres(object) {
  const copy = object.clone(true);
  copy.traverse(node => {
    const scale = node.scale;
    if (Math.abs(scale.x - 1) > 1e-12 || Math.abs(scale.y - 1) > 1e-12 || Math.abs(scale.z - 1) > 1e-12) {
      throw Error('Node ' + (node.name || '(unnamed)') + ' has a non-unit scale; author sizes in geometry, not node scale');
    }
    node.position.multiplyScalar(MM_TO_M);
    if (node.isMesh) node.geometry = node.geometry.clone().scale(MM_TO_M, MM_TO_M, MM_TO_M);
  });
  copy.updateMatrixWorld(true);
  return copy;
}

export async function exportGlb(object) {
  const arrayBuffer = await new GLTFExporter().parseAsync(toMetres(object), {binary: true, trs: true, onlyVisible: false});
  return Buffer.from(arrayBuffer);
}

export {THREE};

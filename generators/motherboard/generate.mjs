// Minimal motherboard generator: a rectangular PCB body plus placed component instances. No appearance yet.
// Pure: same inputs give the same bytes. part_build resolves components and source receipts beforehand.
import {box, material, mesh, group} from '../../library/kernel/geometry.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {validatePart} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

export const generator = {id: 'motherboard', version: '0.1.0'};

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);

// input: {part, partSha256, sources: job receipts, components: Map ref -> resolved component}
// Returns the five output files as bytes, keyed by job-relative name.
export async function generate({part, partSha256, sources, components}) {
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error('part.json is invalid: ' + issues.join('; '));
  const {width, depth} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const body = mesh('body', box([width, thickness, depth], [width / 2, -thickness / 2, depth / 2]), solderMask);
  const {layer, instances} = assembleInstances({part, components});
  const files = {
    'model.glb': await exportGlb(group(assetId(part), [body, layer])),
    'asset.json': jsonBytes(assetJson({part, sources, instances})),
    'inventory.json': jsonBytes(inventoryJson(part)),
    'model.json': jsonBytes(modelJson({generator}))
  };
  files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));
  return files;
}

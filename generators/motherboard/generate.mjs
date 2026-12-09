// Motherboard generator: a rectangular PCB body plus placed component instances. A registered 'top' photo view
// textures the board top through UVs, and its bytes are embedded in the GLB unchanged.
// Pure: same inputs give the same bytes. part_build resolves components, source receipts and image bytes beforehand.
import {material, group} from '../../library/kernel/geometry.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {embedImages} from '../shared/glb-images.mjs';
import {viewUv} from '../shared/appearance.mjs';
import {boardBody} from '../shared/body.mjs';
import {validatePart} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

export const generator = {id: 'motherboard', version: '0.2.0'};

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);
// The photo supplies the colour, so the base colour is white; roughness follows e48523c build.js mapped().
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);

// input: {part, partSha256, sources: job receipts, components: Map ref -> resolved component,
//         images: Map receipt ID -> {bytes, mimeType, width, height} for every appearance view source}
// Returns the five output files as bytes, keyed by job-relative name.
export async function generate({part, partSha256, sources, components, images = new Map()}) {
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error('part.json is invalid: ' + issues.join('; '));
  const {width, depth} = part.body.outlineMm;
  const thickness = part.body.thicknessMm.value;
  const view = (part.appearance?.views ?? []).find(v => v.target === 'top');
  const image = view ? images.get(view.source) : null;
  if (view && !image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
  const body = boardBody({width, depth, thickness, sideMaterial: solderMask, top: view ? {material: topPhoto, uv: viewUv(view.registration, image), viewId: view.id, image} : null});
  const {layer, instances} = assembleInstances({part, components});
  const glb = await exportGlb(group(assetId(part), [body, layer]));
  const files = {
    'model.glb': view ? embedImages(glb, [{material: topPhoto.name, mimeType: image.mimeType, bytes: image.bytes}]) : glb,
    'asset.json': jsonBytes(assetJson({part, sources, instances})),
    'inventory.json': jsonBytes(inventoryJson(part)),
    'model.json': jsonBytes(modelJson({generator}))
  };
  files['build-manifest.json'] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files}));
  return files;
}

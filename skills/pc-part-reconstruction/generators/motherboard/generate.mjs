// Motherboard generator: the PCB body (outline, corners and drilled holes), raised board features, the rear I/O
// shield and the placed instances of the job models. A registered 'top' photo textures the board top, the feature
// tops and the tops of photoTop instances, a registered 'rear' photo textures the shield's outer face, and the photo bytes are embedded in the GLB
// unchanged. Pure: same inputs give the same bytes. part_build resolves the job models, the sources and the image
// bytes beforehand.
import {material, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
import {exportGlb} from '../shared/glb-export.mjs';
import {embedImages} from '../shared/glb-images.mjs';
import {viewUv} from '../shared/appearance.mjs';
import {boardBody, featureGroup, rearShield} from '../shared/body.mjs';
import {validatePart, FEATURE_MATERIALS} from '../shared/part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from '../shared/assemble.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from '../shared/contract.mjs';

// 0.4.0: the outputs moved to the fixed job layout (output/, and model.json names output/model.glb).
export const generator = {id: 'motherboard', version: '0.4.0'};
// The motherboard kind rules, which part_build runs against model.glb: the ATX outline and holes, the registration
// points the ATX standard places, and the mating rule. They change no output.
export {kindRules, registrationPoints, facingIssue} from './kind-rules.mjs';

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);
// The photos supply the colour, so photo materials are white; metalness and roughness follow e48523c build.js
// mapped(): the board top, the feature tops and the rear shield markings.
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);
const featurePhoto = material('feature-top-photo', [1, 1, 1], 0.09, 0.69);
const rearPhoto = material('rear-shield-photo', [1, 1, 1], 0.12, 0.69);
// The tops of photoTop instances: the img2threejs plastic.matte prior (generators/shared/finishes.mjs).
const partTopPhoto = material('part-top-photo', [1, 1, 1], 0, 0.68);
// Feature side materials by part.json name, in the e48523c build.js colours. The shield sides are nickel.
// Every FEATURE_MATERIALS entry must appear here; generate.mjs checks this at module load.
export const SIDE_MATERIALS = {
  aluminum: hexMaterial('machined-aluminum', '#c7c8ca', 0.43, 0.39),
  can: hexMaterial('capacitor-sleeve', '#999fa4', 0.4, 0.39),
  epoxy: hexMaterial('package-encapsulant', '#414248'),
  nickel: hexMaterial('nickel-plating', '#b7b7ba', 0.48, 0.37)
};

// Guard: every validated material must have a side material defined here.
for (const m of FEATURE_MATERIALS) if (!(m in SIDE_MATERIALS)) throw Error('generate.mjs: no side material for FEATURE_MATERIALS entry "' + m + '"; add it to SIDE_MATERIALS');

// input: {part, partSha256, sources: the job.json sources, components: Map variant -> resolved job model (build.mjs),
//         images: Map source ID -> {bytes, mimeType, width, height} for every appearance view source,
//         registrations: [{id, sha256}] of the registrations the views cite,
//         layout: the job layout, LAYOUT of skills/pc-part-reconstruction/scripts/paths.mjs}
// Returns the five output files as bytes, keyed by their job-relative paths in layout.
export async function generate({part, partSha256, sources, components, images = new Map(), registrations = [], layout}) {
  if (!layout?.glb) throw Error('generate needs the job layout (paths.mjs LAYOUT) to name its outputs');
  const issues = validatePart(part, {kind: 'motherboard', sources, components});
  if (issues.length) throw Error(layout.part + ' is invalid: ' + issues.join('; '));
  const photo = (target, photoMaterial) => {
    const view = (part.appearance?.views ?? []).find(v => v.target === target);
    if (!view) return null;
    const image = images.get(view.source);
    if (!image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
    return {material: photoMaterial, uv: viewUv(view.registration, image), viewId: view.id, image};
  };
  const top = photo('top', topPhoto), rear = photo('rear', rearPhoto);
  const {width, depth, cornerRadiusMm = 0} = part.body.outlineMm;
  const placed = new Map(part.instances.map(i => [i.id, i.placement.positionMm]));
  const holes = (part.body.holes?.instances ?? []).map(id => ({centerMm: [placed.get(id)[0], placed.get(id)[2]], diameterMm: part.body.holes.diameterMm}));
  // body.color, read from a photo, replaces the default green solder mask (a white, black or brown board).
  const board = part.body.color ? hexMaterial('pcb-solder-mask', part.body.color.hex, 0, 0.6) : solderMask;
  const nodes = [boardBody({width, depth, thickness: part.body.thicknessMm.value, cornerRadius: cornerRadiusMm, holes, sideMaterial: board, top})];
  const features = part.body.features ?? [];
  if (features.length) nodes.push(featureGroup(features, SIDE_MATERIALS, top && {...top, material: featurePhoto}));
  if (part.body.rearShield) nodes.push(rearShield(part.body.rearShield, SIDE_MATERIALS.nickel, rear));
  const {layer, instances, photoTopUsed} = assembleInstances({part, components, top: top && {...top, material: partTopPhoto}});
  const glb = await exportGlb(group(assetId(part), [...nodes, layer]));
  const textures = [];
  const texture = (photoMaterial, image) => textures.push({material: photoMaterial.name, mimeType: image.mimeType, bytes: image.bytes});
  if (top) texture(topPhoto, top.image);
  if (top && features.length) texture(featurePhoto, top.image);
  if (photoTopUsed) texture(partTopPhoto, top.image);
  if (rear) texture(rearPhoto, rear.image);
  const files = {
    [layout.glb]: textures.length ? embedImages(glb, textures) : glb,
    [layout.asset]: jsonBytes(assetJson({part, sources, instances})),
    [layout.inventory]: jsonBytes(inventoryJson(part)),
    [layout.model]: jsonBytes(modelJson({generator, layout, appearance: nodes.map(node => node.name)}))
  };
  files[layout.manifest] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files, registrations, layout}));
  return files;
}

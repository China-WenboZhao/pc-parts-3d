// The shared part generator: a part built on a printed circuit board (a motherboard, a graphics card) or, with
// body.pcb false, one with none (a fan or a CPU package on its own outline). It draws the PCB body (outline,
// corners and drilled holes), raised board features, the rear plate (a motherboard's I/O shield, a card's bracket),
// the placed instances of the job models and the look parts. A registered 'top' photo textures the board top, the
// feature tops and the tops of photoTop instances and looks, a registered 'rear' photo the plate's outer face, a bottom
// or edge photo the faces of photoTop parts toward it, and the photo bytes are embedded in the GLB unchanged. Pure:
// same inputs give the same bytes. part_build resolves the job models, the sources and the image bytes beforehand.
import {material, group} from '#shapes/geometry.mjs';
import {createHash} from 'node:crypto';
import {accessoryGroups} from './accessories.mjs';
import {accessoryFile} from '../../scripts/paths.mjs';
import {hexMaterial} from '#shapes/profile.mjs';
import {exportGlb} from './glb-export.mjs';
import {embedImages} from './glb-images.mjs';
import {viewUv, onPlane, TARGETS, SIDE_TARGETS} from './appearance.mjs';
import {boardBody, featureGroup, rearShield} from './body.mjs';
import {validatePart, FEATURE_MATERIALS} from './part.mjs';
import {assembleInstances, buildManifest, jsonBytes} from './assemble.mjs';
import {assembleLooks} from './looks.mjs';
import {assetId, assetJson, inventoryJson, modelJson} from './contract.mjs';

const solderMask = material('pcb-solder-mask', [0.05, 0.22, 0.12], 0, 0.6);
// The photos supply the colour, so photo materials are white; metalness and roughness follow e48523c build.js
// mapped(): the board top, the feature tops and the rear plate markings.
const topPhoto = material('board-top-photo', [1, 1, 1], 0, 0.69);
const featurePhoto = material('feature-top-photo', [1, 1, 1], 0.09, 0.69);
const rearPhoto = material('rear-shield-photo', [1, 1, 1], 0.12, 0.69);
// The tops of photoTop instances: the img2threejs plastic.matte prior (generators/shared/finishes.mjs).
const partTopPhoto = material('part-top-photo', [1, 1, 1], 0, 0.68);
// The faces of photoTop instances toward the bottom or an edge, one material per photo, with the same prior.
const sidePhotos = Object.fromEntries(SIDE_TARGETS.map(t => [t, material('part-' + TARGETS[t].slug + '-photo', [1, 1, 1], 0, 0.68)]));
// Feature side materials by part.json name, in the e48523c build.js colours. The plate sides are nickel.
export const SIDE_MATERIALS = {
  aluminum: hexMaterial('machined-aluminum', '#c7c8ca', 0.43, 0.39),
  can: hexMaterial('capacitor-sleeve', '#999fa4', 0.4, 0.39),
  epoxy: hexMaterial('package-encapsulant', '#414248'),
  nickel: hexMaterial('nickel-plating', '#b7b7ba', 0.48, 0.37)
};
// Guard: every validated material must have a side material defined here.
for (const m of FEATURE_MATERIALS) if (!(m in SIDE_MATERIALS)) throw Error('board-generator.mjs: no side material for FEATURE_MATERIALS entry "' + m + '"; add it to SIDE_MATERIALS');

// generate(input) for parts of one kind, by the generator {id, version}.
// input: {part, partSha256, sources: the job.json sources, components: Map variant -> resolved job model (build.mjs),
//         images: Map source ID -> {bytes, mimeType, width, height} for every appearance view source,
//         registrations: [{id, sha256}] of the registrations the views cite,
//         libraries: the library source entries ({id: 'lib:<id>', ...}) the part cites,
//         layout: the job layout, LAYOUT of skills/pc-part-reconstruction/scripts/paths.mjs}
// It returns the five output files as bytes, keyed by their job-relative paths in layout.
export const boardGenerator = ({kind, generator, assetFields}) => async function generate({part, partSha256, sources, components, images = new Map(), registrations = [], libraries = [], layout}) {
  if (!layout?.glb) throw Error('generate needs the job layout (paths.mjs LAYOUT) to name its outputs');
  const issues = validatePart(part, {kind, sources, components});
  if (issues.length) throw Error(layout.part + ' is invalid: ' + issues.join('; '));
  const photo = (target, photoMaterial) => {
    const view = (part.appearance?.views ?? []).find(v => v.target === target);
    if (!view) return null;
    const image = images.get(view.source);
    if (!image) throw Error('Appearance view ' + view.id + ' needs the image bytes of source ' + view.source);
    return {material: photoMaterial, uv: viewUv(view.registration, image), viewId: view.id, image};
  };
  const top = photo('top', topPhoto), rear = photo('rear', rearPhoto);
  const {width, depth, cornerRadiusMm = 0, points = null} = part.body.outlineMm;
  const placed = new Map(part.instances.map(i => [i.id, i.placement.positionMm]));
  const holes = (part.body.holes?.instances ?? []).map(id => ({centerMm: [placed.get(id)[0], placed.get(id)[2]], diameterMm: part.body.holes.diameterMm}));
  // body.color, read from a photo, replaces the default green solder mask (a white, black or brown board).
  const board = part.body.color ? hexMaterial('pcb-solder-mask', part.body.color.hex, 0, 0.6) : solderMask;
  // body.pcb false (for example, a fan): no board is drawn; the outline is the part's footprint.
  const pcb = part.body.pcb !== false;
  const boardTop = part.body.photoTop === false ? null : top;
  const nodes = pcb ? [boardBody({width, depth, thickness: part.body.thicknessMm.value, cornerRadius: cornerRadiusMm, points, holes, sideMaterial: board, top: boardTop})] : [];
  const features = part.body.features ?? [];
  if (features.length) nodes.push(featureGroup(features, SIDE_MATERIALS, boardTop && {...boardTop, material: featurePhoto}));
  if (part.body.rearShield) nodes.push(rearShield(part.body.rearShield, SIDE_MATERIALS.nickel, rear));
  // A pierced motherboard housing can carry its own rear artwork and keep its plated or plastic finish.
  // Only a mesh naming the rear target opts in. A loose I/O shield has independent ownership.
  const rearFinishes = new Map();
  function rearMaterialFor(base) {
    if (!rearFinishes.has(base)) {
      const face = base.clone();
      face.name = 'part-rear-photo-' + (rearFinishes.size + 1) + ' ' + base.name;
      face.color.setRGB(1, 1, 1);
      rearFinishes.set(base, face);
    }
    return rearFinishes.get(base);
  }
  // The top, bottom and edge photos retain their existing order.
  const outward = target => TARGETS[target].direction.map(v => -v);
  const partPhotos = [top && {...top, material: partTopPhoto, target: 'top'}, ...SIDE_TARGETS.map(t => {
    const view = photo(t, sidePhotos[t]);
    return view && {...view, target: t};
  }), kind === 'motherboard' && rear && {...rear, target: 'rear', explicitTarget: true, materialFor: rearMaterialFor}]
    .filter(Boolean).map(p => ({...p, outward: outward(p.target), plane: point => onPlane(p.target, point)}));
  const {layer, details, instances, photosUsed} = assembleInstances({part, components, photos: partPhotos});
  if (details.children.length) nodes.push(details);
  // The look parts, after the instances, with the same photos: a part without looks has no 'looks' layer.
  const looks = part.looks?.length ? assembleLooks(part.looks, partPhotos) : null;
  for (const k of looks?.photosUsed ?? []) photosUsed.add(k);
  const scene = group(assetId(part), [...nodes, layer, ...(looks ? [looks.layer] : [])]);
  const textures = [];
  const texture = (photoMaterial, image) => textures.push({material: photoMaterial.name, mimeType: image.mimeType, bytes: image.bytes});
  if (boardTop && pcb) texture(topPhoto, boardTop.image);
  if (boardTop && features.length) texture(featurePhoto, boardTop.image);
  for (const k of [...photosUsed].sort((a, b) => a - b)) {
    const view = partPhotos[k];
    if (!view.materialFor) texture(view.material, view.image);
  }
  for (const finish of rearFinishes.values()) texture(finish, rear.image);
  if (rear && part.body.rearShield) texture(rearPhoto, rear.image);
  const groups = accessoryGroups(part), files = {}, accessories = [];
  const exportObject = async object => {
    const glb = await exportGlb(object);
    return textures.length ? embedImages(glb, textures, {onlyUsed: !!groups.length}) : glb;
  };
  // All placement layers are at the identity. Reparent each complete member (including its mating
  // frame) once, preserving authored coordinates and exporting only its used meshes and materials.
  for (const entry of groups) {
    const object = group(entry.id), members = new Set(entry.members);
    for (const source of [layer, details, ...(looks ? [looks.layer] : [])]) {
      const children = source.children.filter(node => members.has(node.name.slice(node.name.indexOf(':') + 1)));
      if (children.length) object.add(group(source.name, children));
    }
    const glb = accessoryFile(entry.id), bytes = await exportObject(object);
    files[glb] = bytes;
    accessories.push({...entry, glb, sha256: createHash('sha256').update(bytes).digest('hex')});
  }
  Object.assign(files, {
    [layout.glb]: await exportObject(scene),
    [layout.asset]: jsonBytes({...assetJson({part, sources, instances, libraries}), ...assetFields?.({part}), ...(accessories.length && {accessories})}),
    [layout.inventory]: jsonBytes(inventoryJson(part)),
    [layout.model]: jsonBytes(modelJson({generator, layout, appearance: nodes.map(node => node.name), envelope: part.body.envelopeMm, instances: part.instances}))
  });
  files[layout.manifest] = jsonBytes(buildManifest({generator, partSha256, part, sources, components, files, registrations, layout}));
  return files;
};

// Places component instances on a part, tags their contacts and records the build manifest.
// Board frame: millimetres, +Y is the board normal on the top side, the top surface is y = 0.
import {THREE, group} from '#shapes/geometry.mjs';
import {createHash} from 'node:crypto';
import {citedSourceIds} from './part.mjs';
import {variantKey} from './variants.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Top-side parts turn about +Y. Bottom-side parts are first flipped 180 degrees about +X, so their +Y faces down.
export function placementQuaternion(placement) {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(placement.rotationDeg));
  if (placement.side === 'bottom') turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
  return turn;
}

// Prefix every node name with the instance ID and tag contact meshes with interfaceId, and with the connector's
// gender where the model gives none: part_build's contacts check compares every tag with standard.json.
// Later repeats of the same prefixed name get a '#n' suffix to prevent duplicate node names in the GLB.
function tagInstance(object, id, gender) {
  const seen = new Map();
  object.traverse(node => {
    const base = id + '/' + (node.name || node.type.toLowerCase());
    const count = seen.get(base) ?? 0;
    node.name = count === 0 ? base : base + '#' + count;
    seen.set(base, count + 1);
    if (node.userData?.featureType === 'contact') Object.assign(node.userData, {interfaceId: id, gender: node.userData.gender ?? gender});
  });
}

// Build every instance. Each becomes a group 'instance:<id>' at its placement, holding its job model's geometry,
// built with the instance's params, and an empty node 'interface:<id>' at the standard's mating frame. Returns the
// 'interfaces' layer node and, per instance, what the contract needs: the expected layout and the world mating frame
// in mm.
export function assembleInstances({part, components}) {
  const layer = group('interfaces');
  const instances = [];
  for (const instance of part.instances) {
    const resolved = components.get(variantKey(instance));
    const built = resolved.mating.build();
    const expected = resolved.mating.expected();
    tagInstance(built.object3d, instance.id, resolved.component.gender);
    const placed = new THREE.Group();
    placed.name = 'instance:' + instance.id;
    placed.position.fromArray(instance.placement.positionMm);
    placed.quaternion.copy(placementQuaternion(instance.placement));
    const frame = new THREE.Object3D();
    frame.name = 'interface:' + instance.id;
    frame.position.fromArray(built.frame.positionMm);
    frame.quaternion.fromArray(built.frame.quaternion);
    frame.userData = {featureType: 'interface', interfaceId: instance.id, component: instance.component, matingRole: resolved.component.matingRole};
    placed.add(built.object3d, frame);
    layer.add(placed);
    layer.updateMatrixWorld(true);
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    frame.matrixWorld.decompose(position, quaternion, scale);
    const outwardNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
    instances.push({instance, resolved, expected, worldFrame: {positionMm: position.toArray(), quaternion: quaternion.toArray(), outwardNormal: outwardNormal.toArray()}});
  }
  return {layer, instances};
}

export const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

// build-manifest.json: generator, part hash, job models with the standards they implement, cited source hashes and
// every output hash. layout: the job layout (paths.mjs LAYOUT); files are keyed by its job-relative paths. A job model
// is listed once, whatever params its instances give: its files and its standard are the same for each.
export function buildManifest({generator, partSha256, part, sources, components, files, registrations = [], layout}) {
  const cited = citedSourceIds(part);
  return {
    schemaVersion: '1.0',
    generator,
    part: {file: layout.part, sha256: partSha256},
    components: [...new Set(part.instances.map(i => i.component))].sort().map(name => {
      const c = components.get(variantKey(part.instances.find(i => i.component === name)));
      return {name, implements: c.component.implements, origin: c.origin, componentSha256: c.componentSha256, modelSha256: c.modelSha256, connectorFiles: c.connectorFiles};
    }),
    sources: sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, sha256: s.sha256})),
    // Only a build whose views cite photo_register files has this key, so earlier manifests keep their bytes.
    ...(registrations.length ? {registrations} : {}),
    threeRevision: THREE.REVISION,
    outputs: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]))
  };
}

// Places component instances on a part, tags their contacts and records the build manifest.
// Board frame: millimetres, +Y is the board normal on the top side, the top surface is y = 0.
import {THREE, group} from '../../library/kernel/geometry.mjs';
import {createHash} from 'node:crypto';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Top-side parts turn about +Y. Bottom-side parts are first flipped 180 degrees about +X, so their +Y faces down.
export function placementQuaternion(placement) {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(placement.rotationDeg));
  if (placement.side === 'bottom') turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
  return turn;
}

// Prefix every node name with the instance ID and tag contact meshes with interfaceId.
// Later repeats of the same prefixed name get a '#n' suffix to prevent duplicate node names in the GLB.
function tagInstance(object, id) {
  const seen = new Map();
  object.traverse(node => {
    const base = id + '/' + (node.name || node.type.toLowerCase());
    const count = seen.get(base) ?? 0;
    node.name = count === 0 ? base : base + '#' + count;
    seen.set(base, count + 1);
    if (node.userData?.featureType === 'contact') node.userData.interfaceId = id;
  });
}

// Build every instance. Each becomes a group 'instance:<id>' at its placement, holding the component geometry
// and an empty node 'interface:<id>' at the component's mating frame. Returns the 'interfaces' layer node
// and, per instance, what the contract needs: expected grid, built frame and the world mating frame in mm.
export function assembleInstances({part, components}) {
  const layer = group('interfaces');
  const instances = [];
  for (const instance of part.instances) {
    const resolved = components.get(instance.component);
    const params = instance.params ?? {};
    const built = resolved.mating.build(structuredClone(params));
    const expected = resolved.mating.expected(structuredClone(params));
    tagInstance(built.object3d, instance.id);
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
    instances.push({instance, resolved, params, built, expected, worldFrame: {positionMm: position.toArray(), quaternion: quaternion.toArray(), outwardNormal: outwardNormal.toArray()}});
  }
  return {layer, instances};
}

export const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

// build-manifest.json: generator, part hash, pinned components, cited source hashes and every output hash.
export function buildManifest({generator, partSha256, part, sources, components, files}) {
  const cited = new Set();
  const collect = value => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(child)) child.forEach(id => cited.add(id));
      else collect(child);
    }
  };
  collect(part);
  for (const view of part.appearance?.views ?? []) cited.add(view.source);
  return {
    schemaVersion: '1.0',
    generator,
    part: {file: 'part.json', sha256: partSha256},
    components: [...new Set(part.instances.map(i => i.component))].sort().map(ref => {
      const c = components.get(ref);
      return {ref, componentSha256: c.componentSha256, matingSha256: c.matingSha256, releaseSha256: c.releaseSha256};
    }),
    sources: sources.filter(s => cited.has(s.id)).map(s => ({id: s.id, sha256: s.sha256})),
    threeRevision: THREE.REVISION,
    outputs: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, sha256(bytes)]))
  };
}

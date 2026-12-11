// Places component instances on a part, tags their contacts and records the build manifest.
// Board frame: millimetres, +Y is the board normal on the top side, the top surface is y = 0.
import {THREE, group, roleOf} from '#shapes/geometry.mjs';
import {createHash} from 'node:crypto';
import {citedSourceIds} from './part.mjs';
import {variantKey} from './variants.mjs';
import {applyFinishes} from './finishes.mjs';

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

// The photo on a part's top: every face the top photo sees (world normal y > 0.7, with nothing of the part above it)
// of its meshes other than pins and contacts takes top.material, its UVs the board-top registration at each vertex's
// (x, z), after img2threejs bake_projected_texture.py (front projection; what the photo cannot see keeps its finish).
// Pins and contacts keep their metal. Returns whether any face took the photo.
const KEEP_METAL = new Set(['pin', 'contact']);
const worldCorners = node => {
  const position = (node.geometry.index ? node.geometry.toNonIndexed() : node.geometry).attributes.position;
  return Array.from({length: position.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld));
};
function projectTop(object, top) {
  let used = false;
  const meshes = [];
  object.traverse(node => node.isMesh && meshes.push(node));
  const occluders = meshes.flatMap(node => {
    const v = worldCorners(node);
    return Array.from({length: v.length / 3}, (_, t) => v.slice(3 * t, 3 * t + 3));
  });
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), upward = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3();
  const covered = centre => {
    ray.set(centre, upward);
    return occluders.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) && hit.y - centre.y > 1e-3);
  };
  for (const node of meshes) {
    if (node.userData?.featureType === 'contact' || Array.isArray(node.material) || KEEP_METAL.has(roleOf(node.material))) continue;
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone(), corners = worldCorners(node), count = corners.length / 3;
    const up = [];
    for (let t = 0; t < count; t++) {
      const [a, b, c] = corners.slice(3 * t, 3 * t + 3);
      normal.subVectors(c, b).cross(a.clone().sub(b)).normalize();
      up.push(normal.y > 0.7 && !covered(a.clone().add(b).add(c).divideScalar(3)));
    }
    if (!up.some(Boolean)) continue;
    // The upward faces first, in group 0 with the photo, then the rest in group 1 with the finish.
    const order = [...up.keys()].sort((p, q) => up[q] - up[p] || p - q), faces = up.filter(Boolean).length, attributes = {};
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      const size = attribute.itemSize, values = new Float32Array(attribute.count * size);
      order.forEach((t, k) => values.set(attribute.array.subarray(3 * t * size, 3 * (t + 1) * size), 3 * k * size));
      attributes[name] = new THREE.BufferAttribute(values, size);
    }
    const uv = new Float32Array(corners.length * 2), world = new THREE.Vector3();
    for (let i = 0; i < corners.length; i++) {
      world.fromBufferAttribute(attributes.position, i).applyMatrix4(node.matrixWorld);
      uv.set(top.uv(world.x, world.z), 2 * i);
    }
    attributes.uv = new THREE.BufferAttribute(uv, 2);
    const projected = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) projected.setAttribute(name, attribute);
    projected.addGroup(0, 3 * faces, 0);
    if (faces < count) projected.addGroup(3 * faces, 3 * (count - faces), 1);
    node.geometry = projected;
    node.material = [top.material, node.material];
    used = true;
  }
  return used;
}

// Build every instance. Each becomes a group 'instance:<id>' at its placement, holding its job model's geometry,
// built with the instance's params and given its finishes, and an empty node 'interface:<id>' at the standard's mating
// frame. With top = {material, uv}, an instance with photoTop takes the photo on its upward faces. Returns the
// 'interfaces' layer node, whether the top photo was used and, per instance, what the contract needs: the expected
// layout and the world mating frame in mm.
export function assembleInstances({part, components, top = null}) {
  const layer = group('interfaces');
  const instances = [];
  let photoTopUsed = false;
  for (const instance of part.instances) {
    const resolved = components.get(variantKey(instance));
    const built = resolved.mating.build();
    const expected = resolved.mating.expected();
    applyFinishes(built.object3d, resolved.finishes, instance.sampled);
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
    if (top && instance.photoTop) photoTopUsed = projectTop(built.object3d, top) || photoTopUsed;
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    frame.matrixWorld.decompose(position, quaternion, scale);
    const outwardNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
    instances.push({instance, resolved, expected, worldFrame: {positionMm: position.toArray(), quaternion: quaternion.toArray(), outwardNormal: outwardNormal.toArray()}});
  }
  return {layer, instances, photoTopUsed};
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

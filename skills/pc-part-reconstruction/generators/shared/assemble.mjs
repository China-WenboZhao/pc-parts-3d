// Places component instances on a part, tags their contacts and records the build manifest.
// Board frame: millimetres, +Y is the board normal on the top side, the top surface is y = 0.
import {THREE, group, roleOf} from '#shapes/geometry.mjs';
import {createHash} from 'node:crypto';
import {citedSourceIds} from './part.mjs';
import {variantKey} from './variants.mjs';
import {contactTotal} from './layout.mjs';
import {applyFinishes} from './finishes.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Top-side parts turn about +Y. Bottom-side parts are first flipped 180 degrees about +X, so their +Y faces down.
export function placementQuaternion(placement) {
  if (placement.quaternion) return new THREE.Quaternion().fromArray(placement.quaternion);
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(placement.rotationDeg));
  if (placement.side === 'bottom') turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI));
  return turn;
}

// Prefix every node name with the instance ID and tag contact meshes with interfaceId, and with the connector's
// gender where the model gives none: part_build's contacts check compares every tag with standard.json.
// Later repeats of the same prefixed name get a '#n' suffix to prevent duplicate node names in the GLB.
function tagInstance(object, id, gender, inferredContacts) {
  const seen = new Map();
  object.traverse(node => {
    const base = id + '/' + (node.name || node.type.toLowerCase());
    const count = seen.get(base) ?? 0;
    node.name = count === 0 ? base : base + '#' + count;
    seen.set(base, count + 1);
    if (node.userData?.featureType === 'contact') {
      Object.assign(node.userData, {interfaceId: id, gender: node.userData.gender ?? gender});
      if (inferredContacts) node.userData.evidenceStatus = 'estimated';
    }
  });
}

// The photos on a part: each face of its meshes other than pins and contacts takes the first photo that sees it (its
// world normal within 45 degrees of the photo's outward direction, with nothing of the part in front of it along that
// direction): the top photo on its upward faces, an edge photo on the faces toward that edge. Its UVs are the photo's
// registration at each vertex's plane coordinates, after img2threejs bake_projected_texture.py (front projection; what
// no photo sees keeps its finish, with the first photo's UVs). Pins and contacts keep their metal. photos:
// [{material, uv, outward: [x, y, z], plane: point -> [a, b]}], the top first. A mesh keepFinish(mesh) names keeps its
// finish too. Moving blades keep their material. A mesh can nominate the registered targets that show its
// own surface via userData.photoTargets, e.g. ['bottom'] on a rear label or [] on an unmarked strut.
const KEEP_METAL = new Set(['pin', 'contact']);
const worldCorners = node => {
  const position = (node.geometry.index ? node.geometry.toNonIndexed() : node.geometry).attributes.position;
  return Array.from({length: position.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld));
};
export function projectPhotos(object, photos, keepFinish = () => false) {
  const used = new Set();
  const meshes = [];
  object.traverse(node => node.isMesh && meshes.push(node));
  const occluders = meshes.flatMap(node => {
    const v = worldCorners(node);
    return Array.from({length: v.length / 3}, (_, t) => v.slice(3 * t, 3 * t + 3));
  });
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), normal = new THREE.Vector3(), outwards = photos.map(p => new THREE.Vector3(...p.outward));
  const covered = (centre, outward) => {
    ray.set(centre, outward);
    return occluders.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) && hit.clone().sub(centre).dot(outward) > 1e-3);
  };
  for (const node of meshes) {
    const {featureType, photoTargets} = node.userData;
    if (featureType === 'contact' || featureType === 'fanBlade' || photoTargets?.length === 0 || Array.isArray(node.material) || KEEP_METAL.has(roleOf(node.material)) || keepFinish(node)) continue;
    const allowed = photos.map(p => (photoTargets?.includes(p.target) ?? !p.explicitTarget) &&
      (p.target !== 'rear' || roleOf(node.material) !== 'cavity'));
    if (!allowed.includes(true)) continue;
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone(), corners = worldCorners(node), count = corners.length / 3;
    // Each face's photo: its index in photos, or photos.length where none sees it.
    const seen = [];
    for (let t = 0; t < count; t++) {
      const [a, b, c] = corners.slice(3 * t, 3 * t + 3);
      normal.subVectors(c, b).cross(a.clone().sub(b)).normalize();
      const centre = a.clone().add(b).add(c).divideScalar(3), k = outwards.findIndex((outward, i) => allowed[i] && normal.dot(outward) > 0.7 && !covered(centre, outward));
      seen.push(k < 0 ? photos.length : k);
    }
    if (seen.every(k => k === photos.length)) continue;
    // The faces each photo sees, in photo order, each run in a group with its photo, then the rest with the finish.
    const order = [...seen.keys()].sort((p, q) => seen[p] - seen[q] || p - q), attributes = {};
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      const size = attribute.itemSize, values = new Float32Array(attribute.count * size);
      order.forEach((t, k) => values.set(attribute.array.subarray(3 * t * size, 3 * (t + 1) * size), 3 * k * size));
      attributes[name] = new THREE.BufferAttribute(values, size);
    }
    const uv = new Float32Array(corners.length * 2), world = new THREE.Vector3();
    for (let i = 0; i < corners.length; i++) {
      const photo = photos[seen[order[Math.floor(i / 3)]]] ?? photos[0];
      world.fromBufferAttribute(attributes.position, i).applyMatrix4(node.matrixWorld);
      uv.set(photo.uv(...photo.plane(world.toArray())), 2 * i);
    }
    attributes.uv = new THREE.BufferAttribute(uv, 2);
    const projected = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) projected.setAttribute(name, attribute);
    const materials = [];
    let start = 0;
    for (let k = 0; k <= photos.length; k++) {
      const faces = seen.filter(s => s === k).length;
      if (!faces) continue;
      projected.addGroup(3 * start, 3 * faces, materials.length);
      const photo = photos[k];
      materials.push(photo?.materialFor?.(node.material) ?? photo?.material ?? node.material);
      if (k < photos.length) used.add(k);
      start += faces;
    }
    node.geometry = projected;
    node.material = materials;
  }
  return used;
}

// Build every instance. Each becomes a group 'instance:<id>' at its placement, holding its job model's geometry,
// built with the instance's params and given its finishes, and an empty node 'interface:<id>' at the standard's mating
// frame. With photos (projectPhotos: the top photo first, then the edge photos), an instance with photoTop takes each
// on the faces it sees. Returns the 'interfaces' layer node, the indices of the photos used and, per instance, what the
// contract needs: the expected layout and the world mating frame in mm.
export function assembleInstances({part, components, photos = []}) {
  const layer = group('interfaces'), details = group('visual-details');
  const instances = [], photosUsed = new Set();
  for (const instance of part.instances) {
    const resolved = components.get(variantKey(instance));
    const built = resolved.mating.build();
    const expected = resolved.mating.expected();
    applyFinishes(built.object3d, resolved.finishes, instance.sampled);
    tagInstance(built.object3d, instance.id, resolved.component.gender, instance.inferredContacts);
    const placed = new THREE.Group();
    placed.name = 'instance:' + instance.id;
    placed.position.fromArray(instance.placement.positionMm);
    placed.quaternion.copy(placementQuaternion(instance.placement));
    placed.add(built.object3d);
    const parent = instance.lookOnly ? details : layer;
    parent.add(placed);
    placed.updateWorldMatrix(true, true);
    if (photos.length && instance.photoTop) for (const k of projectPhotos(built.object3d, photos)) photosUsed.add(k);
    if (instance.lookOnly) continue;
    const frame = new THREE.Object3D();
    frame.name = 'interface:' + instance.id;
    frame.position.fromArray(built.frame.positionMm);
    frame.quaternion.fromArray(built.frame.quaternion);
    frame.userData = {featureType: 'interface', interfaceId: instance.id, component: instance.component, matingRole: resolved.component.matingRole};
    if (instance.inferredContacts) Object.assign(frame.userData, {
      connectorFamily: resolved.component.family, contactGender: resolved.component.gender, nominalPositions: contactTotal(expected), populatedContacts: null,
      contactEvidence: {status: 'estimated', sourceIds: instance.inferredContacts.sources, locator: instance.inferredContacts.locator}
    });
    placed.add(frame);
    frame.updateWorldMatrix(true, false);
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    frame.matrixWorld.decompose(position, quaternion, scale);
    const outwardNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).normalize();
    instances.push({instance, resolved, expected, worldFrame: {positionMm: position.toArray(), quaternion: quaternion.toArray(), outwardNormal: outwardNormal.toArray()}});
  }
  return {layer, details, instances, photosUsed};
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

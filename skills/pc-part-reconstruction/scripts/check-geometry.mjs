// Shape helper (shapes/), GLB export, GLB reader and renderer tests. All geometry here is synthetic.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import jpeg from 'jpeg-js';
import path from 'node:path';
import {repoRoot, imageInfo, hash} from './files.mjs';
import {THREE, material, box, cylinder, merge, mesh, group} from '#shapes/geometry.mjs';
import {rectangle, circle, roundedRect, extrude, roundedRing, block, squarePost, rod, hexMaterial, bake} from '#shapes/profile.mjs';
import {pitchedBlade} from '#shapes/blade.mjs';
import {exportGlb} from '../generators/shared/glb-export.mjs';
import {embedImages, publicModel, withoutPhotoTextures} from '../generators/shared/glb-images.mjs';
import {IDENTITY, quatFromAxisAngle, quatMultiply, fromTRS, multiply, invertRigid, transformPoint, transformDirection, scaleMatrix, distance, readGlb, readAccessor, readGeometry, validateGlb, bounds, contactCentres} from './glb.mjs';
import {modelImages} from './texture-color.mjs';
import {gpuReviewPhoto} from '../generators/gpu/review.mjs';
import {physicalSize} from './physical-size.mjs';
import {encodePng, renderTriangles, partViews, zlibDeflate, neutralToneMap} from './render.mjs';
import {FINISHES} from '../generators/shared/finishes.mjs';
import {deflateSync} from 'node:zlib';
import {decodePng as decodePhoto, gridStep, gridLines, griddedCrop, LABEL_MARGIN, fitHomography, mmPerPx, quadInterpolationError, heldOutResiduals} from './photo.mjs';
import {homography, projectPoint} from '../generators/shared/appearance.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const near = (actual, expected, tolerance = 1e-6) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) <= tolerance, 'expected ' + expected + ' but got ' + actual));
};
const gold = material('synthetic-gold', [0.8, 0.6, 0.2], 1, 0.3);
const black = material('synthetic-black', [0.05, 0.05, 0.05]);

await test('A traced blade retains its stations, closes at the tip and refines both sweep directions', () => {
  const polar = (r, deg, h) => [r * Math.cos(deg * Math.PI / 180), h, r * Math.sin(deg * Math.PI / 180)];
  const stations = [
    {leading: polar(10, 168, 1), trailing: polar(10, 184, 0)},
    {leading: polar(25, 177, 2), trailing: polar(25, 201, 0)},
    {leading: polar(39, 188, 2.5), trailing: polar(39, 200, 1), corner: true},
    {leading: polar(40, 194, 1.7), trailing: polar(40, 194, 1.7)}
  ];
  const options = {thickness: 0.7, camber: 0.8, subdivisions: 2};
  const legacy = pitchedBlade(stations.slice(0, 3), options);
  assert.equal(legacy.index.count / 3, 32);
  assert.equal(legacy.attributes.position.count, 50);
  assert.throws(() => pitchedBlade(stations, {...options, edgeToleranceMm: 0}), /positive and finite/);
  assert.throws(() => pitchedBlade(stations.toReversed(), {...options, edgeToleranceMm: 0.1}), /increasing radius/);
  const mirror = ([x, y, z]) => [x, y, -z];
  for (const outline of [stations, stations.map(s => ({...s, leading: mirror(s.leading), trailing: mirror(s.trailing)}))]) {
    const coarse = pitchedBlade(outline, {...options, edgeToleranceMm: 0.5});
    const blade = pitchedBlade(outline, {...options, edgeToleranceMm: 0.04});
    assert.ok(blade.index.count > coarse.index.count);
    const {position, normal} = blade.attributes;
    const vertices = Array.from({length: position.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
    for (const {leading, trailing} of outline) for (const p of [leading, trailing]) {
      assert.ok(vertices.some(v => v.distanceTo(new THREE.Vector3(...p)) < 1e-5));
    }
    for (let i = 0; i < normal.count; i++) near([new THREE.Vector3().fromBufferAttribute(normal, i).length()], [1]);
    // Every physical edge, including the separately shaded rim, belongs to two triangles.
    const welded = vertices.map(v => v.toArray().map(x => Math.round(x * 1e5)).join(','));
    const incidence = new Map();
    let volume = 0;
    for (let i = 0; i < blade.index.count; i += 3) {
      const ids = Array.from(blade.index.array.subarray(i, i + 3));
      const [a, b, c] = ids.map(id => vertices[id]);
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-14, 'finite-area face at tip');
      volume += a.dot(b.clone().cross(c)) / 6;
      for (let k = 0; k < 3; k++) {
        const edge = [welded[ids[k]], welded[ids[(k + 1) % 3]]].sort().join('/');
        incidence.set(edge, (incidence.get(edge) ?? 0) + 1);
      }
    }
    assert.ok(volume > 0, 'outward winding');
    assert.deepEqual([...new Set(incidence.values())], [2]);
  }
});

// A SYNTHETIC 1x2 header: a housing and two tagged pins, nested under an offset group.
function syntheticHeader() {
  const pins = [0, 2.54].map((x, index) => mesh('pin' + (index + 1), box([0.64, 6, 0.64], [x, 3, 0]), gold, {featureType: 'contact', interfaceId: 'J1', contactPosition: index + 1}));
  const housing = mesh('housing', box([5.08, 2.5, 2.54], [1.27, 1.25, 0]), black);
  const header = group('interface:J1', [housing, ...pins], [10, 1.6, 20]);
  header.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  return group('board', [header]);
}

await test('a separate GPU photo camera projects unused features at the correct depth and rejects reused texture evidence', () => {
  const width = 1080, height = 720, offset = 32;
  const original = new THREE.PerspectiveCamera(36, width / height, 0.01, 3000);
  original.position.set(-180, 255, 380);
  original.lookAt(97, 12, 55);
  original.updateMatrixWorld();
  const pixel = (camera, point) => {
    const p = new THREE.Vector3(...point).project(camera);
    return [(p.x + 1) * width / 2, (1 - p.y) * height / 2];
  };
  const corners = [[0, 0], [194, 0], [194, 95], [0, 95]];
  const points = corners.map(([x, z]) => ({boardMm: [x, z], imagePx: pixel(original, [x, offset, z])}));
  const registrations = {angle: {target: 'top', points, image: {width, height}, homography: fitHomography(corners, points.map(p => p.imagePx))}};
  const photo = (id, parent) => ({id, sha256: 'hash-' + id, kind: 'manufacturer_photo', derivedFrom: {id: parent}});
  const sources = [{id: 'archive', kind: 'manufacturer_gallery_archive'}, photo('front', 'archive'), photo('frontDetail', 'front'), photo('angle', 'archive')];
  const appearance = {views: [{source: 'frontDetail'}], reviewPhoto: {source: 'angle', planeOffsetMm: offset, locator: 'SYNTHETIC cooler face'}};
  const fitted = gpuReviewPhoto(appearance, sources, registrations);
  assert.equal(fitted.status, 'estimated');
  assert.ok(fitted.fitRmsPx < 0.001);
  const camera = new THREE.PerspectiveCamera(fitted.camera.fov, width / height, 0.01, 3000);
  camera.position.fromArray(fitted.camera.position);
  camera.up.fromArray(fitted.camera.up);
  camera.lookAt(...fitted.camera.target);
  camera.updateMatrixWorld();
  for (const point of [[0, -4, 117], [156, 8, 0]]) near(pixel(camera, point), pixel(original, point), 0.001);
  appearance.reviewPhoto.source = 'front';
  assert.match(gpuReviewPhoto(appearance, sources, registrations).reason, /supplies a surface texture/);
  appearance.reviewPhoto.source = 'angle';
  registrations.angle.sourceSha256 = 'earlier-photo-bytes';
  assert.match(gpuReviewPhoto(appearance, sources, registrations).reason, /different photo revision/);
  registrations.angle.sourceSha256 = 'hash-angle';
  registrations.angle.homography = [2, 0, 5, 0, 2, 8, 0, 0, 1];
  assert.equal(gpuReviewPhoto(appearance, sources, registrations).status, 'unassessable');
  assert.equal(gpuReviewPhoto({}, sources, {}).status, 'unassessable');
});

await test('three.js 0.180.0 from npm and its addons load through the package, pinned exactly by package.json and its lockfile', async () => {
  assert.equal(THREE.REVISION, '180');
  for (const addon of ['exporters/GLTFExporter.js', 'loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'controls/OrbitControls.js', 'environments/RoomEnvironment.js']) {
    await import('three/addons/' + addon);
  }
  const read = async file => JSON.parse(await readFile(path.join(repoRoot, file), 'utf8'));
  const manifest = await read('package.json'), lock = await read('package-lock.json'), installed = await read('node_modules/three/package.json');
  assert.equal(manifest.dependencies.three, '0.180.0');
  assert.equal(lock.packages['node_modules/jpeg-js'].version, manifest.dependencies['jpeg-js']);
  assert.equal(manifest.type, 'module');
  assert.deepEqual(manifest.imports, {'#shapes/*': './skills/pc-part-reconstruction/shapes/*'});
  assert.equal(lock.packages['node_modules/three'].version, '0.180.0');
  assert.match(lock.packages['node_modules/three'].integrity, /^sha512-/);
  assert.equal(installed.version, '0.180.0');
  // The shape helpers, the exporter and the addons share one three.js instance: the one shapes/geometry.mjs uses.
  assert.equal((await import('three')).Object3D, THREE.Object3D);
  assert.equal((await import('#shapes/geometry.mjs')).THREE, (await import('../generators/shared/glb-export.mjs')).THREE);
});

await test('Shape helpers build boxes, axis cylinders, merged geometry and named nodes', async () => {
  const b = box([2, 4, 6], [1, 2, 3]);
  b.computeBoundingBox();
  near(b.boundingBox.min.toArray(), [0, 0, 0]);
  near(b.boundingBox.max.toArray(), [2, 4, 6]);
  const c = cylinder({radius: 1, height: 10, segments: 8, axis: 'x'});
  c.computeBoundingBox();
  near([c.boundingBox.min.x, c.boundingBox.max.x], [-5, 5]);
  const merged = merge([box([1, 1, 1]), box([1, 1, 1], [3, 0, 0])]);
  assert.equal(merged.attributes.position.count, 48);
  // three.js logs its own failure with console.error before merge throws; keep the expected failure out of the output.
  const report = console.error;
  console.error = () => {};
  try {
    assert.throws(() => merge([box([1, 1, 1]), box([1, 1, 1]).deleteAttribute('uv')]), /could not be merged/);
  } finally {
    console.error = report;
  }
  const node = mesh('pin1', b, gold, {featureType: 'contact'});
  assert.equal(node.name, 'pin1');
  assert.equal(node.userData.featureType, 'contact');
  assert.equal(gold.name, 'synthetic-gold');
  near(group('g', [node], [1, 2, 3]).position.toArray(), [1, 2, 3]);
});

await test('Exported GLBs are in metres and keep names, extras and materials', async () => {
  const bytes = await exportGlb(syntheticHeader());
  const {gltf} = readGlb(bytes);
  const header = gltf.nodes.find(n => n.name === 'interface:J1');
  near(header.translation, [0.01, 0.0016, 0.02]);
  near(header.rotation, [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  assert.equal(header.scale, undefined);
  const pin = gltf.nodes.find(n => n.name === 'pin2');
  assert.deepEqual(pin.extras, {featureType: 'contact', interfaceId: 'J1', contactPosition: 2});
  const accessor = gltf.accessors[gltf.meshes[pin.mesh].primitives[0].attributes.POSITION];
  near(accessor.min, [0.00222, 0, -0.00032]);
  near(accessor.max, [0.00286, 0.006, 0.00032]);
  const goldMaterial = gltf.materials.find(m => m.name === 'synthetic-gold');
  near(goldMaterial.pbrMetallicRoughness.baseColorFactor, [0.8, 0.6, 0.2, 1]);
  assert.equal(goldMaterial.pbrMetallicRoughness.metallicFactor, 1);
});

await test('Exporting the same model twice gives identical bytes and leaves the model in millimetres', async () => {
  const model = syntheticHeader();
  const first = await exportGlb(model);
  assert.deepEqual(await exportGlb(model), first);
  assert.deepEqual(await exportGlb(syntheticHeader()), first);
  near(model.children[0].position.toArray(), [10, 1.6, 20]);
});

await test('Identical static parts share a mesh and retain independent transforms, identities and surface variants', async () => {
  const shape = () => box([2, 4, 6]);
  const first = mesh('blade-one', shape(), gold, {bladeNumber: 1});
  const second = mesh('blade-two', shape(), gold, {bladeNumber: 2});
  second.position.x = 10;
  second.rotation.y = Math.PI / 2;
  const uv = shape(), normal = shape(), indices = shape(), marked = shape();
  uv.attributes.uv.setX(0, 0.25);
  normal.attributes.normal.setXYZ(0, 0, 1, 0);
  indices.index.setX(0, indices.index.getX(1));
  marked.userData.finishSource = 'engraved face';
  const models = [first, second, mesh('different-uv', uv, gold), mesh('different-normal', normal, gold),
    mesh('different-index', indices, gold), mesh('marked', marked, gold), mesh('different-finish', shape(), black)];
  const {gltf} = readGlb(await exportGlb(group('assembly', models)));
  const nodes = models.map(m => gltf.nodes.find(n => n.name === m.name));
  assert.equal(nodes[0].mesh, nodes[1].mesh);
  assert.equal(new Set(nodes.map(n => n.mesh)).size, models.length - 1);
  assert.deepEqual(nodes.slice(0, 2).map(n => n.extras.bladeNumber), [1, 2]);
  near(nodes[1].translation, [0.01, 0, 0]);
  near(nodes[1].rotation, [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
  const finish = n => gltf.meshes[n.mesh].primitives[0].material;
  assert.notEqual(finish(nodes[0]), finish(nodes.at(-1)));
});

await test('Node scale is refused so every exported transform stays rigid', async () => {
  const model = syntheticHeader();
  model.children[0].scale.set(2, 2, 2);
  await assert.rejects(exportGlb(model), /non-unit scale/);
});

await test('Public copies remove the embedded PNG bytes and retain geometry, node extras and material factors', async () => {
  const original = await exportGlb(group('board', [mesh('surface', box([2, 1, 3]), gold, {part: 'board'})]));
  const png = encodePng(1, 1, Buffer.from([32, 90, 140]));
  const textured = embedImages(original, [{material: gold.name, mimeType: 'image/png', bytes: png}]);
  assert.ok(textured.includes(png));
  const published = withoutPhotoTextures(textured);
  assert.ok(!published.includes(png));
  assert.deepEqual(readGlb(published), readGlb(original));
  assert.equal(withoutPhotoTextures(original), original);
  // Two parts share a photo projection but have different authored surface finishes.
  const sharedPhoto = rewriteJson(textured, g => {
    const photo = g.materials[0];
    photo.name = 'part-top-photo';
    g.materials.push({name: 'dark solder mask'}, {name: 'brushed aluminum'});
    const face = g.meshes[0].primitives[0];
    g.meshes = [1, 2].map(material => ({primitives: [{...face, material}, {...face, material: 0}]}));
  });
  const {gltf} = readGlb(withoutPhotoTextures(sharedPhoto));
  assert.deepEqual(gltf.meshes.map(m => m.primitives.map(p => p.material)), [[1, 1], [2, 2]]);
});

await test('A mixed-source GLB keeps the approved JPEG on both materials and removes the other image bytes', async () => {
  const names = ['part-top-photo', 'part-bottom-photo', 'part-side-photo'];
  const nodes = names.map(name => mesh(name, box([2, 1, 3]), material(name, [1, 1, 1])));
  const png = encodePng(1, 1, Buffer.from([30, 60, 90]));
  const approved = Buffer.from(jpeg.encode({width: 1, height: 1, data: Buffer.from([255, 30, 0, 255])}, 100).data);
  const local = embedImages(await exportGlb(group('panels', nodes)), [
    {material: names[0], mimeType: 'image/png', bytes: png},
    ...names.slice(1).map(name => ({material: name, mimeType: 'image/jpeg', bytes: approved}))
  ]);
  const published = publicModel(local, new Set([hash(approved)]));
  const geometry = readGeometry(published);
  assert.equal(geometry.gltf.images.length, 1);
  assert.deepEqual(geometry.imageBytes(0), approved);
  assert.ok(!published.includes(png));
  for (const [i, name] of names.entries()) {
    const triangle = geometry.triangles(geometry.byName.get(name))[0];
    assert.equal(triangle.material.image, i === 0 ? null : 0);
  }
  assert.ok(modelImages(geometry).get(0).rgb[0] > 240);
  assert.equal((await validateGlb(published)).errors, 0);
});

await test('Fully photographed faces sharing a texture retain the color of their own UV region, including white', async () => {
  const photo = material('part-top-photo', [1, 1, 1]), width = 48, height = 16;
  const nodes = ['red', 'blue', 'white'].map((name, i) => {
    const geometry = box([2, 1, 3]), uv = geometry.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) uv.setXY(j, (i + 0.2 + 0.6 * uv.getX(j)) / 3, 0.2 + 0.6 * uv.getY(j));
    return mesh(name, geometry, photo);
  });
  const original = await exportGlb(group('panels', nodes)), rgb = Buffer.alloc(width * height * 3), rgba = Buffer.alloc(width * height * 4, 255);
  const colors = [[255, 0, 0], [0, 0, 255], [255, 255, 255]];
  for (let p = 0; p < width * height; p++) {
    const color = colors[Math.floor((p % width) / 16)];
    rgb.set(color, 3 * p);
    rgba.set(color, 4 * p);
  }
  for (const [mimeType, bytes] of [['image/png', encodePng(width, height, rgb)], ['image/jpeg', jpeg.encode({width, height, data: rgba}, 100).data]]) {
    const projected = embedImages(original, [{material: photo.name, mimeType, bytes}]);
    const result = withoutPhotoTextures(projected), {gltf} = readGlb(result);
    assert.ok(!result.includes(bytes));
    for (const [i, node] of nodes.entries()) {
      const face = gltf.meshes[gltf.nodes.find(n => n.name === node.name).mesh].primitives[0];
      const finish = gltf.materials[face.material];
      near(finish.pbrMetallicRoughness.baseColorFactor, [...colors[i].map(x => x / 255), 1], 0.03);
      assert.ok(finish.extras.colorSource.includes('registered photo'));
    }
  }
});

// Rebuild a GLB with an edited JSON chunk and the original BIN chunk.
function rewriteJson(bytes, edit) {
  const {gltf, bin} = readGlb(bytes);
  edit(gltf);
  const text = Buffer.from(JSON.stringify(gltf));
  const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunkHeader = (length, type) => {
    const out = Buffer.alloc(8);
    out.writeUInt32LE(length, 0);
    out.writeUInt32LE(type, 4);
    return out;
  };
  return Buffer.concat([header, chunkHeader(jsonChunk.length, 0x4e4f534a), jsonChunk, chunkHeader(binChunk.length, 0x004e4942), binChunk]);
}

await test('Rigid transforms compose, invert and rotate consistently', async () => {
  const q = quatFromAxisAngle([0, 1, 0], 90);
  near(transformDirection(fromTRS([0, 0, 0], q), [1, 0, 0]), [0, 0, -1]);
  near(quatMultiply(q, q), quatFromAxisAngle([0, 1, 0], 180));
  const m = fromTRS([1, 2, 3], quatMultiply(q, quatFromAxisAngle([1, 0, 0], 30)));
  near(multiply(invertRigid(m), m), IDENTITY);
  near(transformPoint(m, [0, 0, 0]), [1, 2, 3]);
  // 30 degrees about +X turns +Z to [0, -1/2, sqrt(3)/2]; 90 degrees about +Y then turns that to [sqrt(3)/2, -1/2, 0].
  near(transformDirection(m, [0, 0, 1]), [Math.sqrt(3) / 2, -0.5, 0]);
  near(scaleMatrix(fromTRS([1000, 0, 0]), 0.001), fromTRS([1, 0, 0]));
  assert.equal(distance([0, 0, 0], [3, 4, 0]), 5);
});

await test('World matrices read back from the GLB match three.js', async () => {
  const model = syntheticHeader();
  const geometry = readGeometry(await exportGlb(model));
  model.updateMatrixWorld(true);
  const expected = model.getObjectByName('pin2').matrixWorld.clone();
  expected.elements[12] *= 0.001;
  expected.elements[13] *= 0.001;
  expected.elements[14] *= 0.001;
  near(geometry.byName.get('pin2').world, expected.elements, 1e-9);
  assert.equal(geometry.nodes[geometry.byName.get('pin2').parent].name, 'interface:J1');
  assert.deepEqual(geometry.subtree(geometry.byName.get('interface:J1')).map(n => n.name), ['interface:J1', 'housing', 'pin1', 'pin2']);
});

await test('Contact centres come from the BIN data, not the declared accessor bounds', async () => {
  const bytes = await exportGlb(syntheticHeader());
  const honest = contactCentres(readGeometry(bytes), 'J1');
  assert.deepEqual(honest.map(c => c.position), [1, 2]);
  // Pin 2 sits 2.54 mm from pin 1 along local +X; the header is turned 90 degrees about +Y, so that is world -Z.
  near(honest[0].center, [0.01, 0.0046, 0.02]);
  near(honest[1].center, [0.01, 0.0046, 0.02 - 0.00254]);
  const lying = rewriteJson(bytes, gltf => {
    for (const accessor of gltf.accessors) if (accessor.min) {
      accessor.min = [0, 0, 0];
      accessor.max = [1, 1, 1];
    }
  });
  assert.deepEqual(contactCentres(readGeometry(lying), 'J1'), honest);
  assert.equal(contactCentres(readGeometry(bytes), 'J2').length, 0);
});

await test('Interleaved buffer views are read with their byteStride', async () => {
  const bin = Buffer.alloc(2 * 24);
  [[1, 2, 3, 0, 0, 1], [4, 5, 6, 0, 1, 0]].forEach((values, vertex) => values.forEach((v, i) => bin.writeFloatLE(v, vertex * 24 + i * 4)));
  const gltf = {
    bufferViews: [{buffer: 0, byteOffset: 0, byteLength: 48, byteStride: 24}],
    accessors: [{bufferView: 0, byteOffset: 0, componentType: 5126, count: 2, type: 'VEC3'}, {bufferView: 0, byteOffset: 12, componentType: 5126, count: 2, type: 'VEC3'}]
  };
  assert.deepEqual(readAccessor(gltf, bin, 0), [[1, 2, 3], [4, 5, 6]]);
  assert.deepEqual(readAccessor(gltf, bin, 1), [[0, 0, 1], [0, 1, 0]]);
  gltf.accessors[0].count = 3;
  assert.throws(() => readAccessor(gltf, bin, 0), /past the BIN chunk/);
});

await test('Truncated or malformed GLBs are refused', async () => {
  const bytes = await exportGlb(syntheticHeader());
  assert.throws(() => readGlb(bytes.subarray(0, bytes.length - 4)), /Invalid GLB header or size/);
  const badJson = Buffer.from(bytes);
  badJson.writeUInt32LE(0x12345678, 16);
  assert.throws(() => readGlb(badJson), /Invalid GLB JSON chunk/);
  assert.equal(bounds([]), null);
  assert.deepEqual(bounds([[0, 0, 0], [2, 4, 6]]), {min: [0, 0, 0], max: [2, 4, 6], center: [1, 2, 3]});
});

// Decode the 8-bit RGB, filter-0 PNGs that encodePng writes.
function decodePng(png) {
  const {width, height} = imageInfo(png);
  const idat = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString('latin1', offset + 4, offset + 8) === 'IDAT') idat.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixel = (x, y) => {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    return [raw[at], raw[at + 1], raw[at + 2]];
  };
  return {width, height, pixel};
}
const square = (z, size, color) => [
  {vertices: [[-size, -size, z], [size, -size, z], [size, size, z]], color},
  {vertices: [[-size, -size, z], [size, size, z], [-size, size, z]], color}
];
const front = {projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], orthographicScale: 2};

await test('PNG output is a real image of the viewport size with the given pixels', async () => {
  const rgb = Buffer.alloc(3 * 2 * 3);
  rgb[0] = 255;
  rgb[17] = 200;
  const png = encodePng(3, 2, rgb);
  assert.deepEqual(imageInfo(png), {format: 'png', width: 3, height: 2});
  const image = decodePng(png);
  assert.deepEqual(image.pixel(0, 0), [255, 0, 0]);
  assert.deepEqual(image.pixel(2, 1), [0, 0, 200]);
});

await test('PNG bytes do not depend on the zlib a Node build links: a fixed image has one golden sha256, and the stream inflates back', async () => {
  // The same pixels gave other bytes through node:zlib on Node 22 (zlib 1.3.1) and a Homebrew Node 26 (zlib 1.2.12);
  // render.mjs compresses with its own deterministic deflate, so a fresh clone on any Node regenerates the same files.
  const w = 64, h = 48, rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    rgb[i] = x < 32 ? 240 : (x * 7) & 255;
    rgb[i + 1] = y < 24 ? 16 : (x * y) & 255;
    rgb[i + 2] = (x + y) % 5 ? 128 : 0;
  }
  const png = encodePng(w, h, rgb);
  assert.equal(hash(png), '7deccf10740fd643e038fee12b41a4e9a1ccd62ba1179097ff53a5b0f7e6d272');
  assert.deepEqual(decodePhoto(png), {width: w, height: h, rgb});
  const source = await readFile(new URL('./render.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /from 'node:zlib'/);
  for (const data of [Buffer.alloc(0), Buffer.from([7]), Buffer.alloc(70000, 9), Buffer.from(Array.from({length: 5000}, (_, k) => (k * k) % 251))]) assert.deepEqual(inflateSync(zlibDeflate(data, 7)), data);
});

await test('The z-buffer keeps the nearest surface whatever the draw order', async () => {
  const red = [1, 0, 0], blue = [0, 0, 1];
  for (const camera of [front, {projection: 'perspective', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 30}]) {
    for (const triangles of [[...square(1, 1, red), ...square(0, 1.5, blue)], [...square(0, 1.5, blue), ...square(1, 1, red)]]) {
      const image = renderTriangles({triangles, camera, viewport: [64, 64], shading: 'unlit'});
      const [r, g, b] = decodePng(image.png).pixel(32, 32);
      assert.ok(r > 0 && g === 0 && b === 0, camera.projection + ' centre should be red, got ' + [r, g, b]);
    }
  }
});

await test('Renders are deterministic, sized to the viewport, and perspective shrinks distant objects', async () => {
  const triangles = square(0, 1, [0.2, 0.8, 0.2]);
  const first = renderTriangles({triangles, camera: front, viewport: [80, 40]});
  assert.deepEqual(renderTriangles({triangles, camera: front, viewport: [80, 40]}).png, first.png);
  assert.deepEqual(imageInfo(first.png), {format: 'png', width: 80, height: 40});
  const near = renderTriangles({triangles, camera: {projection: 'perspective', position: [0, 0, 5], target: [0, 0, 0], up: [0, 1, 0], fov: 40}, viewport: [64, 64]});
  const far = renderTriangles({triangles, camera: {projection: 'perspective', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 40}, viewport: [64, 64]});
  assert.ok(far.foreground.pixels < near.foreground.pixels / 3);
  assert.throws(() => renderTriangles({triangles, camera: {...front, up: [0, 0, 1]}, viewport: [8, 8]}), /parallel/);
  assert.throws(() => renderTriangles({triangles, camera: front, viewport: [0, 8]}), /positive integers/);
  assert.equal(renderTriangles({triangles: [], camera: front, viewport: [8, 8]}).foreground, null);
  // A material colour is linear: a photo grey #808080 (linear 0.2159) drawn unlit renders back as #808080, not darker.
  const grey = hexMaterial('grey', '#808080').color.toArray(), centre = image => [...image.rgb.subarray((4 * 8 + 4) * 3, (4 * 8 + 4) * 3 + 3)];
  assert.deepEqual(centre(renderTriangles({triangles: square(0, 1, grey), camera: front, viewport: [8, 8], shading: 'unlit'})), [128, 128, 128]);
});

// SYNTHETIC squares of half-size 1 through the origin facing normal, and cameras on them: from above as the front view,
// from behind the rear edge as rear_io, in perspective, and at the close-ups' grazing angle (elevation 8 degrees). The
// perspective camera sees each triangle a few degrees off its normal, so a glossy face there may differ by a few levels.
const facing = (normal, color, material, uvs = false) => {
  const unit = v => v.map(x => x / Math.hypot(...v)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = unit(normal), e1 = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(n, e1), at = ([s, t]) => [0, 1, 2].map(k => s * e1[k] + t * e2[k]);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return [[0, 1, 2], [0, 2, 3]].map(index => ({vertices: index.map(i => at(corners[i])), color, material, ...(uvs ? {uvs: index.map(i => [(corners[i][0] + 1) / 2, (1 - corners[i][1]) / 2])} : {})}));
};
const grazingDirection = [Math.sin(Math.PI / 4) * Math.cos(Math.PI / 22.5), Math.sin(Math.PI / 22.5), Math.cos(Math.PI / 4) * Math.cos(Math.PI / 22.5)];
const studioCameras = {
  top: {camera: {projection: 'orthographic', position: [0, 10, 0], target: [0, 0, 0], up: [0, 0, -1], orthographicScale: 2}, normal: [0, 1, 0]},
  rear: {camera: {projection: 'orthographic', position: [-10, 0, 0], target: [0, 0, 0], up: [0, 1, 0], orthographicScale: 2}, normal: [-1, 0, 0]},
  perspective: {camera: {projection: 'perspective', position: [3, 4, 6], target: [0, 0, 0], up: [0, 1, 0], fov: 30}, normal: [3, 4, 6]},
  grazing: {camera: {projection: 'orthographic', position: grazingDirection.map(v => v * 10), target: [0, 0, 0], up: [0, 1, 0], orthographicScale: 2}, normal: grazingDirection}
};
const bytesOf = hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16));
const centrePixel = (triangles, camera, images) => [...renderTriangles({triangles, camera, viewport: [8, 8], images}).rgb.subarray((4 * 8 + 4) * 3, (4 * 8 + 4) * 3 + 3)];
const within = (actual, expected, camera, label) => {
  const tolerance = camera === 'perspective' ? 4 : 2;
  assert.ok(actual.every((v, k) => Math.abs(v - expected[k]) <= tolerance), label + ' ' + camera + ': expected ' + expected + ', got ' + actual);
};

await test('A face toward the camera renders its photo texture: the photo colour, not a washed-out one, in every view', async () => {
  // The M5A97's HS_VRM and HS_SB blues, which rendered #68b8d1 and #53b1cf under the old studio, on the photo
  // materials' finishes (generate.mjs: topPhoto, featurePhoto, rearPhoto).
  for (const hex of ['#41abd9', '#28a6d9']) {
    const images = new Map([[0, {width: 1, height: 1, rgb: Buffer.from(bytesOf(hex))}]]);
    for (const [metalness, roughness] of [[0, 0.69], [0.09, 0.69], [0.12, 0.69]]) {
      for (const [name, {camera, normal}] of Object.entries(studioCameras)) {
        within(centrePixel(facing(normal, [1, 1, 1], {metalness, roughness, image: 0}, true), camera, images), bytesOf(hex), name, hex + ' metalness ' + metalness);
      }
    }
  }
});

await test('A face toward the camera renders its sampled finish over the background; faces that turn away shade by it', async () => {
  // The M5A97's audio shell #84756f rendered #58514d in nickel and #4e413c in tin under the old studio.
  for (const hex of ['#84756f', '#47484c', '#c8c9cc', '#111215']) {
    const color = hexMaterial('sampled', hex).color.toArray();
    for (const [finish, values] of Object.entries(FINISHES)) {
      const opacity = values.opacity ?? 1;
      const expected = bytesOf(hex).map(v => Math.round(v * opacity + 255 * (1 - opacity)));
      for (const [name, {camera, normal}] of Object.entries(studioCameras)) within(centrePixel(facing(normal, color, values), camera), expected, name, hex + ' ' + finish);
    }
  }
  // Turned 60 degrees from the view, no face renders brighter than head-on, and one turned down, away from the studio's
  // upper-left gradient, shades darker in matte plastic and in tin, so shape still reads.
  const top = studioCameras.top.camera, shell = hexMaterial('sampled', '#84756f').color.toArray();
  for (const finish of ['matte-plastic', 'tin']) {
    const [up, down] = [[0, 0.5, -0.866], [0, 0.5, 0.866]].map(normal => centrePixel(facing(normal, shell, FINISHES[finish]), top)[0]);
    assert.ok(up <= 0x84 + 2 && down < 0x84 - 10, finish + ' turned up ' + up + ', down ' + down);
  }
  // A preset's own base colour still reads: gold head-on is bright and warm.
  const gold = centrePixel(facing([0, 1, 0], FINISHES.gold.f0, FINISHES.gold), top);
  assert.ok(gold[0] > gold[2] + 40 && gold[0] > 150, 'gold ' + gold);
  // Khronos PBR Neutral: colours below its start pass unchanged, highlights compress to at most 1.
  assert.deepEqual(neutralToneMap([0, 0.2, 0.7]), [0, 0.2, 0.7]);
  assert.ok(neutralToneMap([100, 100, 100]).every(v => v > 0.99 && v <= 1));
});

await test('A dark metal stays dark at every angle: its edge reflection rises to its base colour, not to white', async () => {
  // The B650E's black x16 slot contacts in gold (#111215) showed a #dadada line on their spring arms, the faces
  // tilted toward the top view's up ([0, 0.36, -0.93]), under the old studio's rim light.
  const dark = hexMaterial('dark', '#111215').color.toArray(), metals = Object.entries(FINISHES).filter(([, values]) => values.metalness > 0);
  const brightest = (triangles, camera) => Math.max(...renderTriangles({triangles, camera, viewport: [32, 32], background: [0, 0, 0]}).rgb);
  const normals = [[0, 0.36, -0.93], [0, 0.22, -0.98], [0, 0.1, -0.995]];
  for (let elevation = -75; elevation <= 90; elevation += 15) for (let azimuth = 0; azimuth < 360; azimuth += 30) {
    const e = (elevation * Math.PI) / 180, a = (azimuth * Math.PI) / 180;
    normals.push([Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]);
  }
  for (const [finish, values] of metals) for (const name of ['top', 'perspective', 'grazing']) for (const normal of normals) {
    const value = brightest(facing(normal, dark, values), studioCameras[name].camera);
    assert.ok(value < 32, finish + ' #111215 facing ' + normal.map(v => v.toFixed(2)) + ' from ' + name + ': brightest channel ' + value);
  }
});

await test('Rigid dimensions use exported vertices, separate a flexible lead and measure rotated source axes', async () => {
  const radiator = group('instance:RAD', [mesh('shell', box([100, 10, 30]), black)]);
  const cable = group('instance:WIRE', [mesh('lead', box([5, 4, 222]), black)]);
  const geometry = readGeometry(await exportGlb(group('assembly', [radiator, cable])));
  const body = {envelopeMm: {min: [0, 0, 0], max: [100, 10, 30], label: 'drawn', sources: ['manual'], locator: 'Housing drawing'}};
  const fact = {id: 'radiator', value: [30, 101, 10], sourceIds: ['manual'], status: 'documented', locator: 'Dimensioned housing',
    modelMeasurement: {members: ['RAD'], axes: ['z', 'x', 'y']}};
  const measure = (facts, toleranceMm) => physicalSize({geometry, body, instances: [{id: 'WIRE', cable: 'Fixed lead outside dimensions'}], facts, toleranceMm});
  const exact = measure([fact], 1.5);
  assert.deepEqual(exact.issues, []);
  assert.deepEqual(exact.measurements.map(row => row.measuredMm), [[100, 10, 30], [30, 100, 10]]);
  assert.match(measure([fact], 0.1).issues.join(' '), /radiator on x: mesh measures 100 mm, source gives 101 mm/);
  assert.match(measure([{...fact, modelMeasurement: {members: ['MISSING'], axes: ['z','x','y']}}], 1.5).issues.join(' '), /missing measured member MISSING/);
  assert.equal(measure([{...fact, status: 'estimated'}], 1.5).measurements.length, 1);
});

await test('A textured face samples its image through its UVs; a photo-mapped camera draws through a registration', async () => {
  // SYNTHETIC: a 2 x 1 image, red on the left and blue on the right, on a square whose UVs span it.
  const image = {width: 2, height: 1, rgb: Buffer.from([255, 0, 0, 0, 0, 255])}, images = new Map([[0, image]]);
  const triangles = square(0, 1, [1, 1, 1]).map(t => ({...t, material: {metalness: 0, roughness: 1, image: 0}, uvs: t.vertices.map(([x, y]) => [(x + 1) / 2, (1 - y) / 2])}));
  const drawn = renderTriangles({triangles, camera: front, viewport: [8, 8], images, shading: 'unlit'}), at = (x, y) => [...drawn.rgb.subarray((y * 8 + x) * 3, (y * 8 + x) * 3 + 3)];
  assert.deepEqual([at(2, 4), at(5, 4)], [[255, 0, 0], [0, 0, 255]]);
  // A mapped camera puts each point where map() says: here x and y in px, nearer the larger third value.
  const mapped = renderTriangles({triangles: square(0, 1, [1, 0, 0]), camera: {projection: 'mapped', direction: [0, 0, -1], up: [0, 1, 0], map: ([x, y, z]) => [(x + 1) * 2, (1 - y) * 2, z]}, viewport: [8, 8], shading: 'unlit'});
  assert.deepEqual(mapped.foreground && [mapped.foreground.minX, mapped.foreground.maxX], [0, 3]);
});

await test('A geometry pass outlines where the depth steps, so a part on the board shows on an orthographic top or edge', async () => {
  // SYNTHETIC: a small square 1 nearer than a large one, both facing the camera; in one grey the step does not show.
  const grey = [0.6, 0.6, 0.6], triangles = [...square(0, 1.5, grey), ...square(1, 0.5, grey)];
  const camera = {projection: 'mapped', direction: [0, 0, -1], up: [0, 1, 0], map: ([x, y, z]) => [(x + 2) * 8, (2 - y) * 8, z]};
  const plain = renderTriangles({triangles, camera, viewport: [32, 32], uniformColor: grey}), outlined = renderTriangles({triangles, camera, viewport: [32, 32], uniformColor: grey, edges: 0.5});
  const at = (image, x, y) => image.rgb[(y * 32 + x) * 3];
  // The small square spans px 12-19 and the large 4-27. Plain, the small one's edge is the board's grey.
  assert.equal(at(plain, 12, 16), at(plain, 8, 16));
  // Outlined, the nearer surface's border darkens: the small square's edge and the silhouette; the rest is unchanged.
  assert.ok(at(outlined, 12, 16) < at(plain, 12, 16) - 40, 'step edge ' + at(outlined, 12, 16));
  assert.ok(at(outlined, 4, 16) < at(plain, 4, 16) - 40, 'silhouette ' + at(outlined, 4, 16));
  assert.deepEqual([at(outlined, 8, 16), at(outlined, 16, 16), at(outlined, 11, 16)], [at(plain, 8, 16), at(plain, 16, 16), at(plain, 11, 16)]);
});

await test('Whole-part views render a beauty and a colourless geometry_only pass of each view', async () => {
  const geometry = readGeometry(await exportGlb(syntheticHeader()));
  const triangles = geometry.subtree(geometry.byName.get('interface:J1')).flatMap(n => geometry.triangles(n));
  const views = partViews({triangles, views: ['front', 'rear_io'], viewport: [128, 96]});
  assert.deepEqual(views.map(v => v.view + '-' + v.mode), ['front-beauty', 'front-geometry_only', 'rear_io-beauty', 'rear_io-geometry_only']);
  for (const view of views) assert.deepEqual(imageInfo(view.png), {format: 'png', width: 128, height: 96});
  const recoloured = partViews({triangles: triangles.map(t => ({...t, color: [1, 0, 0]})), views: ['front'], viewport: [128, 96]});
  assert.notDeepEqual(recoloured[0].png, views[0].png);
  assert.deepEqual(recoloured[1].png, views[1].png);
  assert.throws(() => partViews({triangles: [], views: ['front']}), /Nothing to render/);
  assert.throws(() => partViews({triangles, views: ['top']}), /Unknown whole-part view top/);
});

await test('Whole-part views handle dense geometry without argument-spread limits', () => {
  // SYNTHETIC: 50,000 tiny triangles (150,000 points), more than a spread call can pass as arguments.
  const triangles = Array.from({length: 50000}, (_, i) => ({
    vertices: [[i * 0.001, 0, 0], [i * 0.001 + 0.0005, 0, 0], [i * 0.001, 0, 0.0005]],
    color: [0.5, 0.5, 0.5]
  }));
  assert.equal(partViews({triangles, views: ['front'], viewport: [32, 32]}).length, 2);
});

// Axis-aligned bounds of a geometry's vertices, read from its position attribute.
const boundsOf = geometry => {
  const position = geometry.attributes.position, points = [];
  for (let i = 0; i < position.count; i++) points.push([position.getX(i), position.getY(i), position.getZ(i)]);
  return bounds(points);
};
const vertexCount = geometry => (geometry.index ? geometry.index.count : geometry.attributes.position.count);

await test('Profile outlines lie in the XZ plane and extrude up +Y in either winding, with holes, cap and side groups and outline UVs', async () => {
  near(rectangle(1, 2, 4, 6).flat(), [-1, -1, 3, -1, 3, 5, -1, 5]);
  const round32 = circle(0, 0, 2);
  assert.equal(round32.length, 32);
  near(round32[0], [2, 0]);
  near(round32[8], [0, 2]);
  const rounded = roundedRect(5, 5, 10, 6, 1);
  assert.equal(rounded.length, 32);
  near(boundsOf(extrude(rounded, [], 0, 1)).min, [0, 0, 2]);
  near(boundsOf(extrude(rounded, [], 0, 1)).max, [10, 1, 8]);
  // An asymmetric outline keeps the sign of z, and either winding gives the same solid with outward caps.
  const triangle = [[0, 0], [3, 0], [0, 4]];
  for (const outline of [triangle, [...triangle].reverse()]) {
    const solid = extrude(outline, [], 1, 2);
    near(boundsOf(solid).min, [0, 1, 0]);
    near(boundsOf(solid).max, [3, 3, 4]);
    assert.deepEqual(solid.groups.map(g => g.materialIndex), [0, 1]);
    const {position, normal} = solid.attributes;
    for (let i = 0; i < solid.groups[0].count; i++) near([normal.getX(i), normal.getY(i), normal.getZ(i)], [0, position.getY(i) > 2 ? 1 : -1, 0]);
  }
  // A hole leaves no cap triangle inside it.
  const plate = extrude(rectangle(0, 0, 10, 10), [circle(0, 0, 2, 16)], 0, 1), position = plate.attributes.position;
  for (let i = 0; i < plate.groups[0].count; i += 3) {
    const x = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3, z = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3;
    assert.ok(Math.hypot(x, z) > 1.9, 'cap triangle inside the hole at ' + [x, z]);
  }
  const wall = roundedRing(0, 0, 10, 8, 2, 1, 0, 3);
  near(boundsOf(wall).min, [-5, 0, -4]);
  near(boundsOf(wall).max, [5, 3, 4]);
  // uv(x, z) receives each vertex's outline point.
  const mapped = extrude(triangle, [], 0, 1, (x, z) => [x / 10, z / 10]);
  for (let i = 0; i < mapped.attributes.position.count; i++) near([mapped.attributes.uv.getX(i), mapped.attributes.uv.getY(i)], [mapped.attributes.position.getX(i) / 10, mapped.attributes.position.getZ(i) / 10]);
});

await test('Square posts, turned blocks and rods keep the bounds centres that contact measurement reads', async () => {
  const post = squarePost(2, -1, 3.9, 10, 1.5);
  assert.equal(post.index, null);
  assert.equal(post.attributes.position.count, 60);
  near(boundsOf(post).min, [1.25, 3.9, -1.75]);
  near(boundsOf(post).max, [2.75, 10, -0.25]);
  near(boundsOf(post).center, [2, 6.95, -1]);
  for (let i = 0; i < 60; i++) if (Math.abs(post.attributes.position.getY(i) - 10) < 1e-9) assert.ok(Math.abs(post.attributes.position.getX(i) - 2) <= 0.75 * 0.49 + 1e-6);
  const turned = block(1, 2, 3, 4, 1, 2, [0, Math.PI / 2, 0]);
  near(boundsOf(turned).min, [0, 1.5, 1]);
  near(boundsOf(turned).max, [2, 2.5, 5]);
  near(boundsOf(block(0, 3, 0, 1, 6, 0.5, [0, 0, 0.16])).center, [0, 3, 0]);
  const bar = rod([[0, 0, 0], [10, 0, 0], [10, 0, 5]], 0.5);
  assert.equal(bar.index, null);
  near([boundsOf(bar).min[0], boundsOf(bar).max[2]], [0, 5]);
  const toSegment = (p, a, b) => {
    const d = b.map((v, i) => v - a[i]), t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / d.reduce((s, v) => s + v * v, 0)));
    const e = p.map((v, i) => v - (a[i] + t * d[i]));
    return Math.hypot(e[0], e[1], e[2]);
  };
  for (let i = 0; i < bar.attributes.position.count; i++) {
    const p = [bar.attributes.position.getX(i), bar.attributes.position.getY(i), bar.attributes.position.getZ(i)];
    assert.ok(Math.min(toSegment(p, [0, 0, 0], [10, 0, 0]), toSegment(p, [10, 0, 0], [10, 0, 5])) <= 0.5 + 1e-6);
  }
});

await test('hexMaterial converts sRGB hex, and bake merges one mesh per material', async () => {
  const nylon = hexMaterial('SYNTHETIC nylon', '#27282c'), tin = hexMaterial('SYNTHETIC tin', '#d4d1c6', 0.42, 0.31);
  near(nylon.color.toArray(), new THREE.Color('#27282c').toArray());
  assert.ok(nylon.color.r < 0.03, 'sRGB 0x27 is about 0.02 in linear space');
  assert.deepEqual([nylon.name, nylon.metalness, nylon.roughness, tin.metalness, tin.roughness], ['SYNTHETIC nylon', 0, 0.62, 0.42, 0.31]);
  const entries = [[block(0, 0, 0, 1, 1, 1), nylon], [extrude(rectangle(0, 0, 2, 2), [], 0, 1), tin], [squarePost(0, 0, 0, 2, 0.5), nylon], [cylinder({radius: 1, height: 1}), tin]];
  const baked = bake(entries);
  assert.deepEqual(baked.map(m => m.name), ['SYNTHETIC nylon', 'SYNTHETIC tin']);
  assert.deepEqual(baked.map(m => m.geometry.attributes.position.count), [vertexCount(entries[0][0]) + vertexCount(entries[2][0]), vertexCount(entries[1][0]) + vertexCount(entries[3][0])]);
  for (const m of baked) {
    assert.equal(m.geometry.index, null);
    assert.equal(m.geometry.groups.length, 0);
    assert.ok(m.geometry.attributes.uv && m.geometry.attributes.normal);
  }
});

// A SYNTHETIC PNG written byte by byte: one filter byte per row, then the row's samples.
function pngOf(width, height, color, rows, {depth = 8, interlace = 0, palette = null} = {}) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'latin1');
    data.copy(out, 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = depth;
  header[9] = color;
  header[12] = interlace;
  const raw = Buffer.concat(rows.map(([filter, ...samples]) => Buffer.from([filter, ...samples])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

await test('decodePng reads 8-bit grey, RGB, RGBA and palette PNGs with every row filter, and refuses JPEG, 16-bit and interlaced files', async () => {
  const rgb = Buffer.from([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
  assert.deepEqual(decodePhoto(encodePng(2, 2, rgb)), {width: 2, height: 2, rgb});
  // Grey rows with the Sub and Up filters: 5, 9 then 5 + 2, 9 + 3.
  assert.deepEqual([...decodePhoto(pngOf(2, 2, 0, [[1, 5, 4], [2, 2, 3]])).rgb], [5, 5, 5, 9, 9, 9, 7, 7, 7, 12, 12, 12]);
  // RGBA composites over white: alpha 0 is white, and black at alpha 128 is a mid grey.
  const rgba = decodePhoto(pngOf(2, 2, 6, [[0, 200, 0, 0, 255, 0, 0, 0, 0], [0, 0, 0, 0, 128, 255, 255, 255, 255]]));
  assert.deepEqual([...rgba.rgb], [200, 0, 0, 255, 255, 255, 127, 127, 127, 255, 255, 255]);
  // The Average and Paeth filters on a grey second row under 10, 20.
  const average = decodePhoto(pngOf(2, 2, 0, [[0, 10, 20], [3, 4, 6]]));
  assert.deepEqual([average.rgb[6], average.rgb[9]], [9, 20]);
  const paeth = decodePhoto(pngOf(2, 2, 0, [[0, 10, 20], [4, 1, 1]]));
  assert.deepEqual([paeth.rgb[6], paeth.rgb[9]], [11, 21]);
  assert.deepEqual([...decodePhoto(pngOf(2, 1, 3, [[0, 1, 0]], {palette: [0, 0, 0, 9, 8, 7]})).rgb], [9, 8, 7, 0, 0, 0]);
  assert.throws(() => decodePhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0])), /photo_crop reads PNG photos only/);
  assert.throws(() => decodePhoto(pngOf(1, 1, 0, [[0, 0, 0]], {depth: 16})), /8-bit, non-interlaced PNG photos only/);
  assert.throws(() => decodePhoto(pngOf(1, 1, 0, [[0, 0]], {interlace: 1})), /8-bit, non-interlaced PNG photos only/);
});

await test('A gridded crop shows 8 to 30 grid lines every 5, 10, 20 or 50 px, with its rulers in full-image pixels', async () => {
  assert.deepEqual(gridLines(1003, 1030, 10), [1010, 1020]);
  assert.deepEqual([[0, 0, 140, 60], [654, 881, 794, 1021], [0, 0, 400, 100], [0, 0, 1500, 10]].map(gridStep), [5, 5, 20, 50]);
  assert.throws(() => gridStep([0, 0, 30, 30]), /too small for a gridded crop: 30 px shows fewer than 8 lines every 5 px/);
  assert.throws(() => gridStep([0, 0, 1600, 10]), /too large for a gridded crop/);
  // SYNTHETIC photo: a 60 x 40 grey field with one black pixel at (25, 15).
  const width = 60, height = 40, pixels = Buffer.alloc(width * height * 3, 200);
  pixels.fill(0, (15 * width + 25) * 3, (15 * width + 25) * 3 + 3);
  const photo = {width, height, rgb: pixels};
  const crop = griddedCrop(photo, [10, 5, 55, 40], 5, 11);
  assert.deepEqual([crop.width, crop.height], [LABEL_MARGIN.left + 45 * 11, LABEL_MARGIN.top + 35 * 11]);
  const at = ([x, y]) => [...crop.rgb.subarray((y * crop.width + x) * 3, (y * crop.width + x) * 3 + 3)];
  // The black pixel's enlarged block starts at its full-image corner, and a grid line marks the edge of pixel 25.
  const [cx, cy] = crop.toCrop([25, 15]);
  assert.deepEqual([cx, cy], [LABEL_MARGIN.left + 165, LABEL_MARGIN.top + 110]);
  assert.deepEqual(at([cx, cy + 3]), [255, 0, 255]);
  assert.deepEqual(at([cx + 5, cy + 5]), [0, 0, 0]);
  assert.deepEqual(at([cx - 5, cy + 5]), [200, 200, 200]);
  // The label of column 25 is drawn in black in the top margin, centred on its line: as much ink either side.
  const inkIn = (from, to, y0, y1) => {
    let ink = 0;
    for (let y = y0; y < y1; y++) for (let x = from; x < to; x++) if (at([x, y])[0] === 0) ink++;
    return ink;
  };
  const [leftInk, rightInk] = [inkIn(cx - 16, cx, 0, LABEL_MARGIN.top), inkIn(cx + 1, cx + 17, 0, LABEL_MARGIN.top)];
  assert.ok(leftInk > 10 && rightInk > 10 && Math.abs(leftInk - rightInk) <= 8, 'the top ruler labels column 25 centred on its line: ' + leftInk + ' / ' + rightInk);
  // Row 15's label sits in the left margin, centred on its line.
  const [above, below] = [inkIn(0, LABEL_MARGIN.left, cy - 8, cy), inkIn(0, LABEL_MARGIN.left, cy + 1, cy + 9)];
  assert.ok(above > 4 && below > 4, 'the left ruler labels row 15 centred on its line: ' + above + ' / ' + below);
  const again = griddedCrop(photo, [10, 5, 55, 40], 5, 11);
  assert.equal(hash(encodePng(again.width, again.height, again.rgb)), hash(encodePng(crop.width, crop.height, crop.rgb)));
});

await test('fitHomography fits four or more point pairs, mmPerPx reads the scale, and the held-out residuals check a registration', async () => {
  // SYNTHETIC: a 2 px per mm board with a slight perspective, and six points it maps exactly.
  const truth = homography([[0, 0], [100, 0], [100, 80], [0, 80]], [[10, 20], [212, 18], [214, 182], [8, 180]]);
  const board = [[0, 0], [100, 0], [100, 80], [0, 80], [30, 40], [70, 10]], image = board.map(p => projectPoint(truth, p));
  assert.deepEqual(fitHomography(board.slice(0, 4), image.slice(0, 4)), homography(board.slice(0, 4), image.slice(0, 4)));
  const fitted = fitHomography(board, image);
  for (const p of [[50, 50], [5, 75], [95, 5]]) assert.ok(Math.hypot(...projectPoint(fitted, p).map((v, k) => v - projectPoint(truth, p)[k])) < 1e-6, 'six exact pairs give the same homography');
  assert.throws(() => fitHomography(board.slice(0, 3), image.slice(0, 3)), /registration needs at least four point pairs/);
  // A pure scale of 2 px per mm is 0.5 mm per px, and interpolates exactly.
  const affine = homography([[0, 0], [100, 0], [100, 80], [0, 80]], [[10, 20], [210, 20], [210, 180], [10, 180]]);
  assert.ok(Math.abs(mmPerPx(affine, [50, 40]) - 0.5) < 1e-9);
  assert.ok(quadInterpolationError(affine, [[0, 0], [100, 0], [100, 80], [0, 80]]) < 1e-9);
  assert.ok(quadInterpolationError(truth, [[0, 0], [100, 0], [100, 80], [0, 80]]) > 0.1, 'perspective shows as interpolation error');
  // Leave-one-out: each of five or more points, predicted by the fit of the others. Exact points give 0 px.
  const named = (list, prefix) => list.map((boardMm, i) => ({name: prefix + (i + 1), boardMm, imagePx: projectPoint(affine, boardMm)}));
  const five = named([[0, 0], [100, 0], [100, 80], [0, 80], [30, 50]], 'P');
  // The board centre lies on both diagonals: left out, a corner leaves three points on a line.
  const centred = heldOutResiduals(named([[0, 0], [100, 0], [100, 80], [0, 80], [50, 40]], 'P'), [], 2);
  assert.deepEqual([centred.status, centred.reason], ['not_assessable', 'without P1, P2, P3, P4 three of the other points lie on a line: add points off the board diagonals']);
  const exact = heldOutResiduals(five, [], 2);
  assert.deepEqual([exact.method, exact.status, exact.maxPx, exact.residuals.length], ['leave-one-out', 'pass', 0, 5]);
  // The centre point read 3 px off: left out, it misses the fit of the four corners by 3 px.
  const off = five.map(p => (p.name === 'P5' ? {...p, imagePx: [p.imagePx[0] + 3, p.imagePx[1]]} : p));
  const failed = heldOutResiduals(off, [], 2);
  assert.deepEqual([failed.status, failed.residuals.find(r => r.name === 'P5').px >= 2.9], ['fail', true]);
  // Left out, a corner is extrapolated through the bad point, so its residual shows the error too.
  assert.ok(failed.maxPx >= failed.residuals.find(r => r.name === 'P5').px, JSON.stringify(failed.residuals));
  // Four points fix the homography exactly and leave nothing to check.
  assert.deepEqual([heldOutResiduals(five.slice(0, 4), [], 2).status, heldOutResiduals(five.slice(0, 4), [], 2).method], ['not_assessable', null]);
  // Explicit check points: two or more, measured against the fit of all the points.
  const checks = named([[20, 20], [80, 60]], 'C');
  assert.deepEqual([heldOutResiduals(five.slice(0, 4), checks, 2).method, heldOutResiduals(five.slice(0, 4), checks, 2).status], ['check points', 'pass']);
  assert.equal(heldOutResiduals(five.slice(0, 4), [{...checks[0], imagePx: [checks[0].imagePx[0], checks[0].imagePx[1] + 2.5]}, checks[1]], 2).status, 'fail');
  assert.equal(heldOutResiduals(five.slice(0, 4), checks.slice(0, 1), 2).status, 'not_assessable', 'one check point is not enough');
});

console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');

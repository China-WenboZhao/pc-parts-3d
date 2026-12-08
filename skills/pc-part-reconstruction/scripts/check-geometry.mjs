// Geometry kernel, GLB export, GLB reader and renderer tests. All geometry here is synthetic.
import assert from 'node:assert/strict';
import {access} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import path from 'node:path';
import {repoRoot} from './roots.mjs';
import {parseGlb, contactEvidence} from './model-evidence.mjs';
import {THREE, material, box, cylinder, merge, mesh, group} from '../../../library/kernel/geometry.mjs';
import {exportGlb} from '../../../generators/shared/glb-export.mjs';
import {IDENTITY, quatFromAxisAngle, quatMultiply, rotateVector, fromTRS, multiply, invertRigid, transformPoint, transformDirection, scaleMatrix, distance} from './transform.mjs';
import {readGlb, readAccessor, readGeometry, bounds, contactCentres} from './glb-reader.mjs';
import {encodePng, renderTriangles, interfaceViews} from './render.mjs';
import {imageInfo} from './image-info.mjs';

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

// A SYNTHETIC 1x2 header: a housing and two tagged pins, nested under an offset group.
function syntheticHeader() {
  const pins = [0, 2.54].map((x, index) => mesh('pin' + (index + 1), box([0.64, 6, 0.64], [x, 3, 0]), gold, {featureType: 'contact', interfaceId: 'J1', contactPosition: index + 1}));
  const housing = mesh('housing', box([5.08, 2.5, 2.54], [1.27, 1.25, 0]), black);
  const header = group('interface:J1', [housing, ...pins], [10, 1.6, 20]);
  header.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  return group('board', [header]);
}

await test('Vendored three.js r180 and its addons load without npm', async () => {
  assert.equal(THREE.REVISION, '180');
  for (const addon of ['exporters/GLTFExporter.js', 'loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'controls/OrbitControls.js', 'environments/RoomEnvironment.js']) {
    await import('../../../vendor/three/examples/jsm/' + addon);
  }
  await assert.rejects(access(path.join(repoRoot, 'node_modules')), /ENOENT/);
});

await test('Kernel helpers build boxes, axis cylinders, merged geometry and named nodes', async () => {
  const b = box([2, 4, 6], [1, 2, 3]);
  b.computeBoundingBox();
  near(b.boundingBox.min.toArray(), [0, 0, 0]);
  near(b.boundingBox.max.toArray(), [2, 4, 6]);
  const c = cylinder({radius: 1, height: 10, segments: 8, axis: 'x'});
  c.computeBoundingBox();
  near([c.boundingBox.min.x, c.boundingBox.max.x], [-5, 5]);
  const merged = merge([box([1, 1, 1]), box([1, 1, 1], [3, 0, 0])]);
  assert.equal(merged.attributes.position.count, 48);
  assert.throws(() => merge([box([1, 1, 1]), box([1, 1, 1]).deleteAttribute('uv')]), /could not be merged/);
  const node = mesh('pin1', b, gold, {featureType: 'contact'});
  assert.equal(node.name, 'pin1');
  assert.equal(node.userData.featureType, 'contact');
  assert.equal(gold.name, 'synthetic-gold');
  near(group('g', [node], [1, 2, 3]).position.toArray(), [1, 2, 3]);
});

await test('Exported GLBs are in metres and keep names, extras and materials', async () => {
  const bytes = await exportGlb(syntheticHeader());
  const gltf = parseGlb(bytes);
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
  const evidence = contactEvidence(gltf, {id: 'J1', contacts: {positions: {value: 2}, populated: {value: 2, status: 'verified'}}});
  assert.equal(evidence.annotationCoverage, 'pass');
});

await test('Exporting the same model twice gives identical bytes and leaves the model in millimetres', async () => {
  const model = syntheticHeader();
  const first = await exportGlb(model);
  assert.deepEqual(await exportGlb(model), first);
  assert.deepEqual(await exportGlb(syntheticHeader()), first);
  near(model.children[0].position.toArray(), [10, 1.6, 20]);
});

await test('Node scale is refused so every exported transform stays rigid', async () => {
  const model = syntheticHeader();
  model.children[0].scale.set(2, 2, 2);
  await assert.rejects(exportGlb(model), /non-unit scale/);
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
  near(rotateVector(q, [1, 0, 0]), [0, 0, -1]);
  near(quatMultiply(q, q), quatFromAxisAngle([0, 1, 0], 180));
  const m = fromTRS([1, 2, 3], quatMultiply(q, quatFromAxisAngle([1, 0, 0], 30)));
  near(multiply(invertRigid(m), m), IDENTITY);
  near(transformPoint(m, [0, 0, 0]), [1, 2, 3]);
  near(transformDirection(m, [0, 0, 1]), rotateVector(quatMultiply(q, quatFromAxisAngle([1, 0, 0], 30)), [0, 0, 1]));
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

await test('The z-buffer keeps the nearest surface whatever the draw order', async () => {
  const red = [1, 0, 0], blue = [0, 0, 1];
  for (const camera of [front, {projection: 'perspective', position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 30}]) {
    for (const triangles of [[...square(1, 1, red), ...square(0, 1.5, blue)], [...square(0, 1.5, blue), ...square(1, 1, red)]]) {
      const image = renderTriangles({triangles, camera, viewport: [64, 64]});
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
});

await test('Interface views render the mating face, an oblique view and a colourless geometry view', async () => {
  const geometry = readGeometry(await exportGlb(syntheticHeader()));
  const triangles = geometry.subtree(geometry.byName.get('interface:J1')).flatMap(n => geometry.triangles(n));
  const views = interfaceViews({triangles, normal: [0, 1, 0], viewport: [128, 96]});
  assert.deepEqual(views.map(v => v.mode), ['mating_face', 'oblique', 'geometry_only']);
  for (const view of views) {
    assert.deepEqual(imageInfo(view.png), {format: 'png', width: 128, height: 96});
    assert.deepEqual(view.viewport, [128, 96]);
    assert.ok(view.interfacePixels >= 40, view.mode + ' interface spans only ' + view.interfacePixels + ' pixels');
  }
  const recoloured = interfaceViews({triangles: triangles.map(t => ({...t, color: [1, 0, 0]})), normal: [0, 1, 0], viewport: [128, 96]});
  assert.notDeepEqual(recoloured[0].png, views[0].png);
  assert.deepEqual(recoloured[2].png, views[2].png);
  assert.throws(() => interfaceViews({triangles: [], normal: [0, 1, 0]}), /Nothing to render/);
});

await test('Interface views handle dense geometry without argument-spread limits', () => {
  // SYNTHETIC: 50,000 tiny triangles (150,000 points), more than a spread call can pass as arguments.
  const triangles = Array.from({length: 50000}, (_, i) => ({
    vertices: [[i * 0.001, 0, 0], [i * 0.001 + 0.0005, 0, 0], [i * 0.001, 0, 0.0005]],
    color: [0.5, 0.5, 0.5]
  }));
  const views = interfaceViews({triangles, normal: [0, 1, 0], viewport: [32, 32]});
  assert.equal(Object.keys(views).length, 3);
});

console.log(passed + ' geometry, export, reader and renderer tests passed; all geometry is synthetic.');

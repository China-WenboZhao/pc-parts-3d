// Inject photo bytes into an exported GLB without three.js. GLTFExporter writes the UVs; this adds the
// images, one sampler and the textures, and points each named material's baseColorTexture at its image.
// The bytes are embedded unchanged (no decoding or re-encoding), and the same inputs give the same output bytes.
import {createHash} from 'node:crypto';
import {surfaceColorSampler} from '../../scripts/texture-color.mjs';

const GLB_MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const MIME_TYPES = ['image/png', 'image/jpeg'];
// Linear filtering with mipmaps, clamped at the edges, so a photo never repeats across the board.
const SAMPLER = {magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071};

const pad = (bytes, fill) => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, fill)]);

function splitGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== GLB_MAGIC || bytes.readUInt32LE(4) !== 2) throw Error('Not a glTF 2.0 binary');
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== JSON_CHUNK) throw Error('The first GLB chunk must be JSON');
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  let bin = Buffer.alloc(0);
  const binStart = 20 + jsonLength;
  if (binStart + 8 <= bytes.length) {
    if (bytes.readUInt32LE(binStart + 4) !== BIN_CHUNK) throw Error('The second GLB chunk must be BIN');
    bin = bytes.subarray(binStart + 8, binStart + 8 + bytes.readUInt32LE(binStart));
  }
  return {gltf, bin};
}

function joinGlb(gltf, bin) {
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20), data = pad(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + data.length, 8);
  const chunk = (length, type) => {
    const out = Buffer.alloc(8);
    out.writeUInt32LE(length, 0);
    out.writeUInt32LE(type, 4);
    return out;
  };
  return Buffer.concat([header, chunk(json.length, JSON_CHUNK), json, chunk(data.length, BIN_CHUNK), data]);
}

// Rebuild the image block written by embedImages using only bytes identified by public source receipts.
export function publicModel(bytes, redistributableHashes = new Set()) {
  const {gltf, bin} = splitGlb(bytes);
  if (gltf.buffers?.length !== 1 || gltf.buffers[0].uri) throw Error('Expected a self-contained model');
  if (!gltf.images?.length) return bytes;
  const views = gltf.bufferViews;
  const imageViews = new Set(gltf.images.map(image => image.bufferView));
  const first = Math.min(...imageViews);
  if (!Number.isInteger(first) || first < 1 || views.length - first !== imageViews.size ||
      !views.slice(first).every((v, i) => imageViews.has(first + i) && v.buffer === 0)) {
    throw Error('Expected embedded photo buffer views at the end of the model');
  }
  const end = views[first].byteOffset;
  if (!Number.isInteger(end) || end > bin.length || views.slice(0, first).some(v => (v.byteOffset ?? 0) + v.byteLength > end)) {
    throw Error('Geometry and photo storage overlap');
  }
  const bufferViews = views.slice(0, first), chunks = [bin.subarray(0, end)];
  const images = [], imageIndices = new Map();
  let length = end;
  for (const [index, image] of gltf.images.entries()) {
    const view = views[image.bufferView];
    if (image.uri || !MIME_TYPES.includes(image.mimeType) || view.byteOffset < end ||
        !Number.isSafeInteger(view.byteLength) || view.byteLength <= 0 || view.byteOffset + view.byteLength > bin.length) {
      throw Error('Invalid embedded image');
    }
    const data = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    if (!redistributableHashes.has(createHash('sha256').update(data).digest('hex'))) continue;
    const bufferView = bufferViews.push({...view, byteOffset: length}) - 1;
    imageIndices.set(index, images.push({...image, bufferView}) - 1);
    const chunk = pad(data, 0);
    chunks.push(chunk);
    length += chunk.length;
  }
  const textures = [], textureIndices = new Map();
  for (const [index, texture] of gltf.textures.entries()) {
    if (imageIndices.has(texture.source)) {
      textureIndices.set(index, textures.push({...texture, source: imageIndices.get(texture.source)}) - 1);
    }
  }
  // Projection splits a single-material mesh into photographed and unphotographed faces.
  // The photo materials use white to multiply the texture. Recover the authored finish
  // per mesh, as different physical parts can share the same projection material.
  const materials = gltf.materials ?? [];
  const projected = new Set(materials.flatMap((m, i) =>
    m.pbrMetallicRoughness?.baseColorTexture && !textureIndices.has(m.pbrMetallicRoughness.baseColorTexture.index) &&
    /^(board-top|rear-shield|feature-top|part-[\w-]+)-photo\b/.test(m.name) ? [i] : []));
  const finishes = new Map(materials.flatMap((m, i) => m.name && !m.pbrMetallicRoughness?.baseColorTexture ? [[m.name, i]] : []));
  const sampleColor = surfaceColorSampler(gltf, bin);
  const sampledMaterials = new Map();
  for (const {primitives} of gltf.meshes ?? []) {
    const original = new Set(primitives.map(p => p.material).filter(i => materials[i] && !materials[i].pbrMetallicRoughness?.baseColorTexture));
    for (const primitive of primitives) {
      if (!projected.has(primitive.material)) continue;
      const name = materials[primitive.material].name;
      const named = finishes.get(name.slice(name.indexOf(' ') + 1));
      if (named !== undefined) primitive.material = named;
      else if (original.size === 1) primitive.material = original.values().next().value;
      else {
        const source = materials[primitive.material], pbr = source.pbrMetallicRoughness;
        const color = sampleColor(primitive, pbr.baseColorTexture);
        const key = [primitive.material, ...color].join(',');
        if (!sampledMaterials.has(key)) {
          const factor = pbr.baseColorFactor ?? [1, 1, 1, 1];
          const baseColorFactor = [...color.map((value, i) => value * factor[i]), factor[3]];
          const material = {...source, pbrMetallicRoughness: {...pbr, baseColorFactor},
            extras: {...source.extras, colorSource: 'Dominant color of this surface in its registered photo'}};
          sampledMaterials.set(key, materials.push(material) - 1);
        }
        primitive.material = sampledMaterials.get(key);
      }
    }
  }
  for (const material of gltf.materials ?? []) {
    const pbr = material.pbrMetallicRoughness, texture = pbr?.baseColorTexture;
    if (texture) delete pbr.baseColorTexture;
    if (/"[^"]*Texture"\s*:/.test(JSON.stringify(material))) throw Error('Unexpected texture usage in ' + material.name);
    if (texture && textureIndices.has(texture.index)) pbr.baseColorTexture = {...texture, index: textureIndices.get(texture.index)};
  }
  if (images.length) {
    gltf.images = images;
    gltf.textures = textures;
  } else {
    delete gltf.images;
    delete gltf.textures;
    delete gltf.samplers;
  }
  gltf.bufferViews = bufferViews;
  gltf.buffers[0].byteLength = length;
  return joinGlb(gltf, Buffer.concat(chunks, length));
}

export function withoutPhotoTextures(bytes) {
  return publicModel(bytes);
}

// textures: [{material, mimeType, bytes}], one entry per material name. Materials that share identical image bytes
// share one image and one texture. Throws for an unknown, repeated or already textured material, for a material
// that no primitive uses or whose primitives have no TEXCOORD_0, and for anything but PNG or JPEG bytes.
export function embedImages(glbBytes, textures, {onlyUsed = false} = {}) {
  const {gltf, bin} = splitGlb(glbBytes);
  const materials = gltf.materials ?? [];
  if (onlyUsed) {
    textures = textures.filter(t => materials.some(m => m.name === t.material));
    if (!textures.length) return glbBytes;
  }
  const seen = new Set(), byBytes = new Map();
  let data = pad(bin, 0);
  gltf.images = gltf.images ?? [];
  gltf.textures = gltf.textures ?? [];
  gltf.samplers = gltf.samplers ?? [];
  gltf.bufferViews = gltf.bufferViews ?? [];
  let sampler = null;
  for (const {material: name, mimeType, bytes} of textures) {
    if (seen.has(name)) throw Error('Material ' + name + ' is listed twice');
    seen.add(name);
    if (!MIME_TYPES.includes(mimeType)) throw Error('Material ' + name + ': only image/png and image/jpeg can be embedded');
    const png = bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47, jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (mimeType === 'image/png' ? !png : !jpeg) throw Error('Material ' + name + ': the bytes are not ' + mimeType);
    const matches = materials.map((m, i) => (m.name === name ? i : -1)).filter(i => i >= 0);
    if (matches.length !== 1) throw Error('The GLB must have exactly one material named ' + name + ', not ' + matches.length);
    const target = materials[matches[0]];
    if (target.pbrMetallicRoughness?.baseColorTexture) throw Error('Material ' + name + ' already has a base colour texture');
    const primitives = (gltf.meshes ?? []).flatMap(m => m.primitives).filter(p => p.material === matches[0]);
    if (!primitives.length) throw Error('No mesh primitive uses material ' + name);
    if (primitives.some(p => p.attributes.TEXCOORD_0 === undefined)) throw Error('Every primitive with material ' + name + ' needs TEXCOORD_0');
    const key = createHash('sha256').update(bytes).digest('hex');
    if (!byBytes.has(key)) {
      if (sampler === null) sampler = gltf.samplers.push({...SAMPLER}) - 1;
      const bufferView = gltf.bufferViews.push({buffer: 0, byteOffset: data.length, byteLength: bytes.length}) - 1;
      data = pad(Buffer.concat([data, bytes]), 0);
      const image = gltf.images.push({bufferView, mimeType}) - 1;
      byBytes.set(key, gltf.textures.push({sampler, source: image}) - 1);
    }
    target.pbrMetallicRoughness = {...(target.pbrMetallicRoughness ?? {}), baseColorTexture: {index: byBytes.get(key)}};
  }
  for (const key of ['images', 'textures', 'samplers']) if (!gltf[key].length) delete gltf[key];
  if (!gltf.buffers?.length) gltf.buffers = [{byteLength: 0}];
  gltf.buffers[0].byteLength = data.length;
  return joinGlb(gltf, data);
}

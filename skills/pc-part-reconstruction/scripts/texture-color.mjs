// Decode an embedded photo for rendering or for sampling a projected face's plain finish.
import jpeg from 'jpeg-js';
import {decodePng, colorClusters} from './photo.mjs';
import {readAccessor} from './glb.mjs';

const linear = byte => byte <= 10 ? byte / (255 * 12.92) : ((byte / 255 + 0.055) / 1.055) ** 2.4;

function decodeTexture(bytes, mimeType) {
  if (mimeType === 'image/jpeg') {
    const {width, height, data} = jpeg.decode(bytes, {useTArray: true, formatAsRGBA: false});
    return {width, height, rgb: data};
  }
  return decodePng(bytes);
}

export function modelImages(geometry) {
  const images = new Map();
  for (const [index, image] of (geometry.gltf.images ?? []).entries()) {
    try {
      images.set(index, decodeTexture(geometry.imageBytes(index), image.mimeType));
    } catch {
      // The software renderer uses the material color for an unsupported image encoding.
    }
  }
  return images;
}

export function surfaceColorSampler(gltf, bin) {
  const images = new Map();
  function imageFor(texture) {
    const index = gltf.textures[texture.index].source, image = gltf.images[index];
    if (!images.has(index)) {
      const {byteOffset = 0, byteLength} = gltf.bufferViews[image.bufferView];
      const bytes = bin.subarray(byteOffset, byteOffset + byteLength);
      images.set(index, decodeTexture(bytes, image.mimeType));
    }
    return images.get(index);
  }

  return (primitive, texture) => {
    const {width, height, rgb} = imageFor(texture);
    const accessor = primitive.attributes['TEXCOORD_' + (texture.texCoord ?? 0)];
    const coords = readAccessor(gltf, bin, accessor);
    const {componentType, normalized} = gltf.accessors[accessor];
    const divisor = normalized ? ({5121: 255, 5123: 65535})[componentType] : 1;
    const indices = primitive.indices === undefined ? coords.map((_, i) => i) : readAccessor(gltf, bin, primitive.indices);
    const triangles = [];
    let total = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = coords[indices[i]], b = coords[indices[i + 1]], c = coords[indices[i + 2]];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      if (area > 0) triangles.push({a, b, c, end: total += area});
    }
    const pixel = (u, v) => {
      const x = Math.max(0, Math.min(width - 1, Math.floor(u * width / divisor)));
      const y = Math.max(0, Math.min(height - 1, Math.floor(v * height / divisor)));
      return [...rgb.subarray(3 * (y * width + x), 3 * (y * width + x) + 3)];
    };
    // Fixed, area-weighted samples inside triangles avoid white backgrounds outside an
    // irregular panel, as well as bias from small details with many triangles.
    const samples = [], count = 128;
    if (total === 0) {
      for (let i = 0; i < count; i++) samples.push(pixel(...coords[indices[Math.floor(i * indices.length / count)]]));
    } else {
      let t = 0;
      for (let i = 0; i < count; i++) {
        const target = (i + 0.5) * total / count;
        while (triangles[t].end < target) t++;
        const {a, b, c} = triangles[t];
        const r = Math.sqrt(((i + 0.5) * Math.SQRT2) % 1), s = ((i + 0.5) * Math.sqrt(3)) % 1;
        const uv = [0, 1].map(k => (1 - r) * a[k] + r * ((1 - s) * b[k] + s * c[k]));
        samples.push(pixel(...uv));
      }
    }
    return colorClusters(samples, 3)[0].rgb.map(byte => linear(Math.round(byte)));
  };
}

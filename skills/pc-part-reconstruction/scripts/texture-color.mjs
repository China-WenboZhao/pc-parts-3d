// Decode an embedded photo for the software renderer.
import jpeg from 'jpeg-js';
import {decodePng} from './photo.mjs';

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

// Deterministic software renderer for job review captures and standard renders: orthographic or perspective camera,
// z-buffered triangles, flat Lambert shading from the material base colour, PNG output.
// Bytes are identical for identical input on every Node build: the PNG data is compressed by zlibDeflate below, not
// by node:zlib, whose output changes with the zlib library a Node build links (1.3.1 in Node 22, the system 1.2.12 in
// a Homebrew Node 26 give different bytes for the same pixels). Recreated crops and renders depend on it.

// The close-up modes of an interface, the modes of a whole-part view, and the whole-part views of a part kind.
export const CLOSEUP_MODES = ['mating_face', 'oblique', 'geometry_only'];
export const VIEW_MODES = ['beauty', 'geometry_only'];
export const PART_VIEWS = ['front', 'side', 'rear_io'];
export const wholePartViews = kind => (kind === 'motherboard' ? [...PART_VIEWS] : ['front', 'side']);

// A zlib stream (RFC 1950) of one fixed-Huffman deflate block (RFC 1951), by a greedy LZ77 whose candidates are the
// previous pixel (distance 3), the pixel above (distance stride, when given) and the last place the next three bytes
// occurred. The same algorithm on the same bytes gives the same stream everywhere; flat renders compress well.
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const MAX_MATCH = 258, MAX_DISTANCE = 32768, HASH_BITS = 15;
const codeIndex = (bases, value) => {
  let i = bases.length - 1;
  while (bases[i] > value) i--;
  return i;
};

export function zlibDeflate(data, stride = 0) {
  const out = [0x78, 0x01];
  let bits = 0, count = 0;
  const put = (value, n) => {
    bits |= value << count;
    count += n;
    while (count >= 8) {
      out.push(bits & 0xff);
      bits >>>= 8;
      count -= 8;
    }
  };
  // A Huffman code goes most significant bit first.
  const code = (value, n) => {
    let reversed = 0;
    for (let k = 0; k < n; k++) reversed |= ((value >> k) & 1) << (n - 1 - k);
    put(reversed, n);
  };
  const literal = symbol => {
    if (symbol < 144) code(0x30 + symbol, 8);
    else if (symbol < 256) code(0x190 + symbol - 144, 9);
    else if (symbol < 280) code(symbol - 256, 7);
    else code(0xc0 + symbol - 280, 8);
  };
  put(1, 1);
  put(1, 2);
  const head = new Int32Array(1 << HASH_BITS).fill(-1);
  const hashAt = i => ((data[i] << 10) ^ (data[i + 1] << 5) ^ data[i + 2]) & ((1 << HASH_BITS) - 1);
  const matchLength = (i, distance) => {
    const limit = Math.min(MAX_MATCH, data.length - i);
    let n = 0;
    while (n < limit && data[i + n] === data[i + n - distance]) n++;
    return n;
  };
  let i = 0;
  while (i < data.length) {
    let best = 0, bestDistance = 0;
    if (i + 2 < data.length) {
      const last = head[hashAt(i)];
      for (const distance of [3, stride, last >= 0 ? i - last : 0]) {
        if (distance < 1 || distance > MAX_DISTANCE || distance > i) continue;
        const n = matchLength(i, distance);
        if (n > best) [best, bestDistance] = [n, distance];
      }
    }
    const step = best >= 3 ? best : 1;
    for (let k = i; k < i + step && k + 2 < data.length; k++) head[hashAt(k)] = k;
    if (best >= 3) {
      const l = codeIndex(LENGTH_BASE, best), d = codeIndex(DISTANCE_BASE, bestDistance);
      literal(257 + l);
      put(best - LENGTH_BASE[l], LENGTH_EXTRA[l]);
      code(d, 5);
      put(bestDistance - DISTANCE_BASE[d], DISTANCE_EXTRA[d]);
    } else literal(data[i]);
    i += step;
  }
  literal(256);
  if (count) out.push(bits & 0xff);
  let a = 1, b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  out.push(b >>> 8, b & 0xff, a >>> 8, a & 0xff);
  return Buffer.from(out);
}

const crcTable = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// 8-bit RGB PNG from a width*height*3 pixel buffer.
export function encodePng(width, height, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', zlibDeflate(raw, width * 3 + 1)), chunk('IEND', Buffer.alloc(0))]);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = v => {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0];
};

// camera: {projection: 'orthographic'|'perspective', position, target, up, orthographicScale (half height) | fov (degrees)}
// triangles: [{vertices: [[x,y,z] x3], color: [r,g,b] in 0..1}]
// Returns {png, width, height, foreground: {pixels, minX, minY, maxX, maxY} | null}.
export function renderTriangles({triangles, camera, viewport, background = [1, 1, 1], uniformColor = null}) {
  const [width, height] = viewport;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('Viewport must be two positive integers');
  const forward = normalize(sub(camera.target, camera.position));
  const right = normalize(cross(forward, camera.up));
  const up = cross(right, forward);
  if (!dot(right, right)) throw Error('Camera up must not be parallel to the view direction');
  const aspect = width / height;
  const perspective = camera.projection === 'perspective';
  const tanHalf = perspective ? Math.tan((camera.fov * Math.PI) / 360) : 0;
  const light = normalize([-forward[0] + 0.5 * up[0] + 0.3 * right[0], -forward[1] + 0.5 * up[1] + 0.3 * right[1], -forward[2] + 0.5 * up[2] + 0.3 * right[2]]);
  const depth = new Float64Array(width * height).fill(-Infinity);
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = Math.round(background[0] * 255);
    rgb[i * 3 + 1] = Math.round(background[1] * 255);
    rgb[i * 3 + 2] = Math.round(background[2] * 255);
  }
  const project = v => {
    const relative = sub(v, camera.position);
    const x = dot(relative, right), y = dot(relative, up), z = dot(relative, forward);
    if (perspective) {
      if (z <= 1e-6) return null;
      return {x: ((x / (z * tanHalf * aspect)) * 0.5 + 0.5) * width, y: (0.5 - (y / (z * tanHalf)) * 0.5) * height, key: 1 / z};
    }
    return {x: ((x / (camera.orthographicScale * aspect)) * 0.5 + 0.5) * width, y: (0.5 - (y / camera.orthographicScale) * 0.5) * height, key: -z};
  };
  for (const triangle of triangles) {
    const [a, b, c] = triangle.vertices.map(project);
    if (!a || !b || !c) continue;
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-12) continue;
    let normal = normalize(cross(sub(triangle.vertices[1], triangle.vertices[0]), sub(triangle.vertices[2], triangle.vertices[0])));
    if (dot(normal, forward) > 0) normal = normal.map(n => -n);
    const shade = 0.3 + 0.7 * Math.max(0, dot(normal, light));
    const base = uniformColor ?? triangle.color;
    const color = base.map(v => Math.round(Math.min(1, Math.max(0, v * shade)) * 255));
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
        const w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const key = w0 * a.key + w1 * b.key + w2 * c.key;
        const index = y * width + x;
        if (key <= depth[index]) continue;
        depth[index] = key;
        rgb[index * 3] = color[0];
        rgb[index * 3 + 1] = color[1];
        rgb[index * 3 + 2] = color[2];
      }
    }
  }
  let pixels = 0, fMinX = width, fMinY = height, fMaxX = -1, fMaxY = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (depth[y * width + x] === -Infinity) continue;
    pixels++;
    fMinX = Math.min(fMinX, x); fMaxX = Math.max(fMaxX, x);
    fMinY = Math.min(fMinY, y); fMaxY = Math.max(fMaxY, y);
  }
  const foreground = pixels ? {pixels, minX: fMinX, minY: fMinY, maxX: fMaxX, maxY: fMaxY} : null;
  return {png: encodePng(width, height, rgb), width, height, foreground};
}

// Whole-part comparison views in the board frame (+Y the top-face normal, the top edge at z = 0, the rear edge at
// x = 0), set up like the usual product photos. 'front' looks straight down on the top face with the top edge at the
// top of the image; 'side' is a perspective three-quarter view from above the rear edge; 'rear_io' looks at the rear
// edge from outside. Each view has a 'beauty' pass in material colours and a colourless 'geometry_only' pass.
export function partViews({triangles, views, viewport = [1024, 1024]}) {
  if (!triangles.length) throw Error('Nothing to render');
  for (const view of views) if (!PART_VIEWS.includes(view)) throw Error('Unknown whole-part view ' + view + '; use ' + PART_VIEWS.join(', '));
  const points = triangles.flatMap(t => t.vertices);
  const min = [0, 1, 2].map(a => points.reduce((m, p) => Math.min(m, p[a]), Infinity));
  const max = [0, 1, 2].map(a => points.reduce((m, p) => Math.max(m, p[a]), -Infinity));
  const center = [0, 1, 2].map(a => (min[a] + max[a]) / 2);
  const radius = Math.max(1e-9, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const fit = (direction, cameraUp) => {
    const f = normalize(direction.map(v => -v)), r = normalize(cross(f, cameraUp)), u = cross(r, f);
    const halfWidth = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), r))), 0);
    const halfHeight = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), u))), 0);
    return Math.max(halfHeight, halfWidth / (viewport[0] / viewport[1])) * 1.05;
  };
  const at = (direction, distance) => center.map((c, a) => c + normalize(direction)[a] * distance);
  const side = [-0.6, 1, 0.15];
  const cameras = {
    front: {projection: 'orthographic', position: at([0, 1, 0], radius * 4), target: center, up: [0, 0, -1], orthographicScale: fit([0, 1, 0], [0, 0, -1])},
    side: {projection: 'perspective', position: at(side, (radius * 1.1) / Math.tan((30 * Math.PI) / 360)), target: center, up: [0, 0, -1], fov: 30},
    rear_io: {projection: 'orthographic', position: at([-1, 0, 0], radius * 4), target: center, up: [0, 1, 0], orthographicScale: fit([-1, 0, 0], [0, 1, 0])}
  };
  return views.flatMap(view => VIEW_MODES.map(mode => {
    const image = renderTriangles({triangles, camera: cameras[view], viewport, uniformColor: mode === 'geometry_only' ? [0.7, 0.7, 0.72] : null});
    return {view, mode, camera: cameras[view], viewport, png: image.png};
  }));
}

// Three inspection cameras around a set of triangles, given the outward mating normal.
// mating_face looks straight down the normal; oblique is a perspective three-quarter view;
// geometry_only is an orthographic side view rendered in one neutral colour, so shape is judged without colour cues.
export function interfaceViews({triangles, normal, viewport = [256, 256]}) {
  if (!triangles.length) throw Error('Nothing to render');
  const points = triangles.flatMap(t => t.vertices);
  // Loops, not Math.min(...points): dense connectors exceed the engine's argument limit.
  const min = [0, 1, 2].map(a => points.reduce((m, p) => Math.min(m, p[a]), Infinity));
  const max = [0, 1, 2].map(a => points.reduce((m, p) => Math.max(m, p[a]), -Infinity));
  const center = [0, 1, 2].map(a => (min[a] + max[a]) / 2);
  const radius = Math.max(1e-9, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  const n = normalize(normal);
  const inPlaneUp = Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
  const side = normalize(cross(inPlaneUp, n));
  const fit = (direction, cameraUp) => {
    const f = normalize(direction.map(v => -v)), r = normalize(cross(f, cameraUp)), u = cross(r, f);
    const halfWidth = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), r))), 0);
    const halfHeight = points.reduce((m, p) => Math.max(m, Math.abs(dot(sub(p, center), u))), 0);
    return Math.max(halfHeight, halfWidth / (viewport[0] / viewport[1])) * 1.15;
  };
  const at = (direction, distance) => center.map((c, a) => c + normalize(direction)[a] * distance);
  const oblique = normalize([0, 1, 2].map(a => 0.7 * n[a] + 0.6 * side[a] - 0.6 * inPlaneUp[a]));
  const cameras = {
    mating_face: {projection: 'orthographic', position: at(n, radius * 4), target: center, up: inPlaneUp, orthographicScale: fit(n, inPlaneUp)},
    oblique: {projection: 'perspective', position: at(oblique, (radius * 1.25) / Math.tan((30 * Math.PI) / 360)), target: center, up: n, fov: 30},
    geometry_only: {projection: 'orthographic', position: at(side, radius * 4), target: center, up: n, orthographicScale: fit(side, n)}
  };
  return CLOSEUP_MODES.map(mode => {
    const camera = cameras[mode];
    const image = renderTriangles({triangles, camera, viewport, uniformColor: mode === 'geometry_only' ? [0.7, 0.7, 0.72] : null});
    const f = image.foreground;
    return {mode, camera, viewport, png: image.png, interfacePixels: f ? Math.min(f.maxX - f.minX + 1, f.maxY - f.minY + 1) : 0};
  });
}

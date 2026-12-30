// Photos: gridded crops an agent reads coordinates off (photo_crop) and the homography from board mm to photo px
// (photo_register), checked by its own held-out residuals. Nothing here detects anything in an image by itself. PNG
// decoding uses node:zlib, encoding render.mjs. No three.js.
import {isPartPhoto} from '../generators/shared/source-kinds.mjs';
import {inflateSync} from 'node:zlib';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, imageInfo, readJsonOr, save, saveBytes, withFileLock, words} from './files.mjs';
import {encodePng} from './render.mjs';
import {readJob, sourceBytes} from './sources.mjs';
import {LAYOUT, cropFile} from './paths.mjs';
import {REGISTRATION_TARGETS, checkPointOrientation, homography, interpolationError, projectPoint, solve8} from '../generators/shared/appearance.mjs';

// ---- PNG decoding ----

const CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};
// Decode an 8-bit, non-interlaced PNG to RGB, compositing any alpha over white: {width, height, rgb}.
export function decodePng(bytes) {
  if (imageInfo(bytes)?.format !== 'png') throw Error('photo_crop reads PNG photos only');
  let offset = 8, header = null, palette = null;
  const data = [];
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('latin1', offset + 4, offset + 8), body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') header = {width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12]};
    else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!header || header.depth !== 8 || !(header.color in CHANNELS) || header.interlace !== 0) throw Error('photo_crop reads 8-bit, non-interlaced PNG photos only');
  if (header.color === 3 && !palette) throw Error('A palette PNG needs a PLTE chunk');
  const {width, height, color} = header, channels = CHANNELS[color], stride = width * channels, raw = inflateSync(Buffer.concat(data));
  if (raw.length < (stride + 1) * height) throw Error('PNG image data is shorter than its header says');
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? pixels[row + i - channels] : 0, b = y > 0 ? pixels[row - stride + i] : 0, c = y > 0 && i >= channels ? pixels[row - stride + i - channels] : 0;
      let value = line[i];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw Error('PNG row ' + y + ' has unknown filter ' + filter);
      pixels[row + i] = value & 0xff;
    }
  }
  const rgb = Buffer.alloc(width * height * 3), over = (v, alpha) => Math.round((v * alpha + 255 * (255 - alpha)) / 255);
  for (let p = 0; p < width * height; p++) {
    const s = p * channels;
    let r, g, b, alpha = 255;
    if (color === 0 || color === 4) {
      r = g = b = pixels[s];
      if (color === 4) alpha = pixels[s + 1];
    } else if (color === 3) [r, g, b] = palette.subarray(pixels[s] * 3, pixels[s] * 3 + 3);
    else {
      [r, g, b] = [pixels[s], pixels[s + 1], pixels[s + 2]];
      if (color === 6) alpha = pixels[s + 3];
    }
    rgb[p * 3] = over(r, alpha);
    rgb[p * 3 + 1] = over(g, alpha);
    rgb[p * 3 + 2] = over(b, alpha);
  }
  return {width, height, rgb};
}

// ---- Per-region material evidence ----

// After img2threejs extract_pbr_evidence.py and material_region_analysis.py (Apache-2.0, THIRD_PARTY_NOTICES.md):
// one region of a photo gives a palette by k-means seeded in luma order, its dominant colour as the albedo, and a
// roughness hint from the plastic prior 0.68, rougher with local gradient (texture) and smoother with bright
// highlights. Reference-derived evidence, not inverse rendering: the photo's lighting is baked into the pixels.
const luma = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const hexOf = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const percentile = (values, f) => [...values].sort((a, b) => a - b)[Math.round(f * (values.length - 1))];
export function colorClusters(samples, k) {
  const ordered = [...samples].sort((a, b) => luma(...a) - luma(...b) || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  let centres = Array.from({length: k}, (_, i) => ordered[Math.floor(((i + 0.5) * (ordered.length - 1)) / k)]), groups = [];
  for (let round = 0; round < 8; round++) {
    groups = centres.map(() => []);
    for (const s of samples) {
      let best = 0, bestD = Infinity;
      centres.forEach((c, i) => {
        const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2;
        if (d < bestD) [best, bestD] = [i, d];
      });
      groups[best].push(s);
    }
    centres = groups.map((g, i) => (g.length ? [0, 1, 2].map(c => g.reduce((sum, s) => sum + s[c], 0) / g.length) : centres[i]));
  }
  return centres.map((c, i) => ({rgb: c, count: groups[i].length})).filter(c => c.count).sort((a, b) => b.count - a.count);
}
// The evidence of the pixel box [x0, y0, x1, y1] of a decoded photo, or null for a box under 2 px.
export function regionEvidence(photo, box, maxSamples = 2500) {
  const [x0, y0, x1, y1] = [Math.max(1, Math.round(box[0])), Math.max(1, Math.round(box[1])), Math.min(photo.width - 1, Math.round(box[2])), Math.min(photo.height - 1, Math.round(box[3]))];
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / maxSamples))), at = (x, y) => [...photo.rgb.subarray((y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3)];
  const samples = [], gradients = [];
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    samples.push(at(x, y));
    gradients.push(Math.abs(luma(...at(x + 1, y)) - luma(...at(x - 1, y))) + Math.abs(luma(...at(x, y + 1)) - luma(...at(x, y - 1))));
  }
  const palette = colorClusters(samples, 3), lumas = samples.map(s => luma(...s)), p95 = percentile(lumas, 0.95);
  const rough = samples.map((s, i) => Math.min(1, Math.max(0, 0.68 + Math.min(0.22, gradients[i] * 2.6) - (Math.max(0, lumas[i] - p95) / Math.max(0.02, 1 - p95)) * 0.22)));
  const roughnessHint = Math.round(percentile(rough, 0.5) * 1000) / 1000, saturation = samples.reduce((sum, s) => sum + (Math.max(...s) ? (Math.max(...s) - Math.min(...s)) / Math.max(...s) : 0), 0) / samples.length;
  return {
    boxPx: [x0, y0, x1, y1], samples: samples.length, palette: palette.map(c => hexOf(c.rgb)), albedo: hexOf(palette[0].rgb), share: Math.round((palette[0].count / samples.length) * 1000) / 1000,
    roughnessHint, finishHint: roughnessHint < 0.45 ? 'gloss-plastic' : 'matte-plastic', observations: [saturation < 0.18 ? 'near-neutral colour response' : 'chromatic base-colour response']
  };
}

// ---- Text and gridded crops ----

export const GRID_STEPS = [5, 10, 20, 50];
export const MIN_LINES = 8, MAX_LINES = 30, MIN_CROP_PX = 480;
export const gridLines = (from, to, step) => {
  const lines = [];
  for (let c = Math.ceil(from / step) * step; c < to; c += step) lines.push(c);
  return lines;
};
// The smallest step showing at most MAX_LINES lines along the longer side, which must then show MIN_LINES.
export function gridStep([x0, y0, x1, y1]) {
  const [from, to] = x1 - x0 >= y1 - y0 ? [x0, x1] : [y0, y1];
  const step = GRID_STEPS.find(s => gridLines(from, to, s).length <= MAX_LINES);
  if (!step) throw Error('boxPx is too large for a gridded crop: ' + (to - from) + ' px shows more than ' + MAX_LINES + ' lines even every ' + GRID_STEPS.at(-1) + ' px; crop a smaller box');
  if (gridLines(from, to, step).length < MIN_LINES) throw Error('boxPx is too small for a gridded crop: ' + (to - from) + ' px shows fewer than ' + MIN_LINES + ' lines every ' + step + ' px; crop a larger box');
  return step;
}

// A 3 x 5 font, 15 bits per glyph row by row: digits, capitals (lower case is drawn as capitals) and a few marks.
const GLYPHS = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111',
  J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  '-': '000000111000000', _: '000000000000111', '.': '000000000000010', '/': '001001010100100', '@': '010101111100011', ':': '000010000010000', '+': '000010111010000', ' ': '000000000000000'
};
const FONT_SCALE = 2;
export const ADVANCE = 4 * FONT_SCALE, GLYPH_HEIGHT = 5 * FONT_SCALE;
export const LABEL_MARGIN = {left: 6 * ADVANCE, top: GLYPH_HEIGHT + 6};
const GRID = [255, 0, 255], INK = [0, 0, 0];
export function setPixel(image, x, y, color) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  image.rgb.set(color, (y * image.width + x) * 3);
}
export function drawText(image, text, x, y, color = INK) {
  [...String(text).toUpperCase()].forEach((ch, k) => {
    const glyph = GLYPHS[ch] ?? '111001010000010';
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      if (glyph[row * 3 + col] !== '1') continue;
      for (let dy = 0; dy < FONT_SCALE; dy++) for (let dx = 0; dx < FONT_SCALE; dx++) setPixel(image, x + k * ADVANCE + col * FONT_SCALE + dx, y + row * FONT_SCALE + dy, color);
    }
  });
}

// Box [x0, y0, x1, y1] of a decoded photo, each pixel enlarged scale times, with grid lines every step full-image px
// labelled along the top and left: {width, height, rgb, toCrop}, toCrop mapping a full-image point to crop pixels.
export function griddedCrop(photo, [x0, y0, x1, y1], step, scale) {
  const {left, top} = LABEL_MARGIN, width = left + (x1 - x0) * scale, height = top + (y1 - y0) * scale;
  const image = {width, height, rgb: Buffer.alloc(width * height * 3, 255)};
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const color = photo.rgb.subarray((y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3);
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) setPixel(image, left + (x - x0) * scale + dx, top + (y - y0) * scale + dy, color);
  }
  const toCrop = ([x, y]) => [left + (x - x0) * scale, top + (y - y0) * scale];
  const columns = gridLines(x0, x1, step), rows = gridLines(y0, y1, step);
  for (const c of columns) for (let y = top; y < height; y++) setPixel(image, toCrop([c, y0])[0], y, GRID);
  for (const r of rows) for (let x = left; x < width; x++) setPixel(image, x, toCrop([x0, r])[1], GRID);
  const every = Math.max(1, Math.ceil((String(Math.max(x1, y1)).length * ADVANCE + ADVANCE) / (step * scale)));
  // Each label is centred on its grid line: a column's over it in the top margin, a row's beside it in the left one.
  for (const c of columns.filter(c => (c / step) % every === 0)) drawText(image, String(c), Math.round(toCrop([c, y0])[0] - (String(c).length * ADVANCE - FONT_SCALE) / 2), 3);
  const everyRow = Math.max(1, Math.ceil((GLYPH_HEIGHT + 4) / (step * scale)));
  for (const r of rows.filter(r => (r / step) % everyRow === 0)) drawText(image, String(r), left - 4 - String(r).length * ADVANCE, Math.round(toCrop([x0, r])[1] - GLYPH_HEIGHT / 2));
  return {...image, toCrop};
}

export function cropPng(photo, box, scale) {
  const step = gridStep(box), image = griddedCrop(photo, box, step, scale);
  return {png: encodePng(image.width, image.height, image.rgb), gridStepPx: step, widthPx: image.width, heightPx: image.height};
}

// A layout drawing: a page of the part's manual or drawing rendered to PNG and added with derivedFrom. It is cropped
// and registered like a photo, but it is not to scale, so what it places is labelled estimated.
export const isLayoutDrawing = source => ['manufacturer_manual', 'manufacturer_drawing'].includes(source?.kind) && source.derivedFrom != null;

// A photo or layout drawing of the job, with its intact PNG bytes.
export async function photoSource(root, sourceId, job = null) {
  job ??= await readJob(root);
  const source = job.sources.find(s => s.id === sourceId);
  if (!source) throw Error('Unknown source ' + sourceId);
  if (!isPartPhoto(source) && !isLayoutDrawing(source)) throw Error(sourceId + ' is a ' + source.kind + ', not a part photograph or a layout drawing (a manual or drawing page added as PNG with derivedFrom)');
  const bytes = await sourceBytes(root, source);
  if (imageInfo(bytes)?.format !== 'png') throw Error(sourceId + ' is not a PNG; photo tools read PNG only, so add a PNG copy with source_add');
  return {job, source, bytes, drawing: isLayoutDrawing(source)};
}

export const readCrops = async root => (await readJsonOr(path.join(root, LAYOUT.cropIndex), {crops: []})).crops;

// photo_crop: write work/crops/<sourceId>-<x0>-<y0>-<x1>-<y1>.png and record its box in evidence/crops.json.
export async function photoCrop(root, {sourceId, boxPx: box, scale}) {
  const {source, bytes} = await photoSource(root, sourceId);
  const photo = decodePng(bytes);
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isInteger) || box[0] < 0 || box[1] < 0 || box[0] >= box[2] || box[1] >= box[3] || box[2] > photo.width || box[3] > photo.height) throw Error('boxPx must be four integers [x0, y0, x1, y1] with 0 <= x0 < x1 <= ' + photo.width + ' and 0 <= y0 < y1 <= ' + photo.height);
  const least = Math.ceil(MIN_CROP_PX / Math.max(box[2] - box[0], box[3] - box[1])), factor = scale ?? least;
  if (factor < least) throw Error('scale ' + factor + ' is too small; use at least ' + least + ' for ' + MIN_CROP_PX + ' px on the longer side');
  const {png, gridStepPx, widthPx, heightPx} = cropPng(photo, box, factor), file = cropFile(sourceId, box);
  const record = {file, sourceId, sourceSha256: source.sha256, boxPx: box, gridStepPx, scale: factor, sha256: hash(png), widthPx, heightPx};
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    await saveBytes(await confined(root, file, false), png);
    const crops = (await readCrops(root)).filter(c => c.file !== file);
    await save(path.join(root, LAYOUT.cropIndex), {crops: [...crops, record].sort((a, b) => a.file.localeCompare(b.file))});
    // fullPx: how pixel (u, v) of the crop file maps to the full photo, past the label margins, so a box read on the
    // crop needs no ruler arithmetic.
    const {left, top} = LABEL_MARGIN, fullPx = {x: 'x0 + (u - ' + left + ') / ' + factor, y: 'y0 + (v - ' + top + ') / ' + factor, x0: box[0], y0: box[1], left, top, scale: factor};
    return {file, boxPx: box, gridStepPx, scale: factor, fullPx, note: 'a grid line at N is the left or top edge of full-image pixel N'};
  });
}

// Cut again every recorded crop whose file is missing, from the current photo bytes: [{file, status}].
export async function recreateCrops(root, job) {
  const results = [], photos = new Map();
  for (const crop of await readCrops(root)) {
    const file = await confined(root, crop.file, false);
    if (await access(file).then(() => true, () => false)) continue;
    const source = job.sources.find(s => s.id === crop.sourceId);
    if (!source || source.sha256 !== crop.sourceSha256) {
      results.push({file: crop.file, status: 'not recreated: ' + crop.sourceId + ' changed or is gone'});
      continue;
    }
    if (!photos.has(source.id)) photos.set(source.id, decodePng(await sourceBytes(root, source)));
    const {png} = cropPng(photos.get(source.id), crop.boxPx, crop.scale);
    await saveBytes(file, png);
    results.push({file: crop.file, status: hash(png) === crop.sha256 ? 'recreated' : 'recreated with other bytes'});
  }
  return results;
}

// ---- Registration ----

export const CHECK_LIMIT_MM = 0.25, CHECK_LIMIT_MIN_PX = 2, MIN_CHECK_POINTS = 2;
const mul3 = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
function normalizer(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const k = Math.SQRT2 / (points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length);
  return {forward: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inverse: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1]};
}

// The homography from board mm to photo px (row-major, H[8] = 1): exact for four pairs, which must have no three on
// one line, else the least-squares fit on Hartley-normalised coordinates.
export function fitHomography(from, to) {
  if (from.length < 4 || from.length !== to.length) throw Error('registration needs at least four point pairs');
  if (from.length === 4) return homography(from, to);
  const a = normalizer(from), b = normalizer(to), n = (t, [x, y]) => [t[0] * x + t[1] * y + t[2], t[3] * x + t[4] * y + t[5]];
  const normal = Array.from({length: 8}, () => new Array(9).fill(0));
  for (let i = 0; i < from.length; i++) {
    const [x, y] = n(a.forward, from[i]), [u, v] = n(b.forward, to[i]);
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) normal[r][c] += row[r] * row[c];
      normal[r][8] += row[r] * rhs;
    }
  }
  const fitted = mul3(b.inverse, mul3([...solve8(normal), 1], a.forward));
  return fitted.map(value => value / fitted[8]);
}

// Millimetres per photo pixel at a board point.
export function mmPerPx(h, [x, z]) {
  const d = 0.5, [ax, ay] = projectPoint(h, [x - d, z]), [bx, by] = projectPoint(h, [x + d, z]), [cx, cy] = projectPoint(h, [x, z - d]), [ex, ey] = projectPoint(h, [x, z + d]);
  return 1 / Math.sqrt(Math.abs((bx - ax) * (ey - cy) - (by - ay) * (ex - cx)));
}

// The largest linear-interpolation error across the two triangles of the first four points, in photo px.
export function quadInterpolationError(h, boardMm) {
  const corners = [0, 1, 2, 0, 2, 3].map(i => boardMm[i]);
  return interpolationError(corners.flatMap(([x, z]) => [x, 0, z]), corners.flatMap(p => projectPoint(h, p)), null, 0, 6, (x, z) => projectPoint(h, [x, z]), {width: 1, height: 1});
}

const offPx = (h, p) => Math.hypot(...projectPoint(h, p.boardMm).map((v, k) => v - p.imagePx[k]));
// The held-out residuals of a registration, in photo px: each point against the fit of all the others
// (leave-one-out), or, with checkPoints, each check point against the fit of the points. Passes when every residual
// is within limitPx. [{name, px}] is null for a point the other points cannot fix a homography without.
export function heldOutResiduals(points, checkPoints, limitPx) {
  let method, residuals;
  if (checkPoints?.length) {
    const h = fitHomography(points.map(p => p.boardMm), points.map(p => p.imagePx));
    [method, residuals] = ['check points', checkPoints.map(p => ({name: p.name, px: round(offPx(h, p))}))];
  } else if (points.length > 4) {
    method = 'leave-one-out';
    residuals = points.map((p, i) => {
      const rest = points.filter((_, j) => j !== i);
      try {
        return {name: p.name, px: round(offPx(fitHomography(rest.map(q => q.boardMm), rest.map(q => q.imagePx)), p))};
      } catch {
        return {name: p.name, px: null};
      }
    });
  } else return {method: null, status: 'not_assessable', reason: 'four points fix the homography exactly and leave none to check it: give a fifth point or checkPoints', limitPx: round(limitPx)};
  const known = residuals.filter(r => r.px !== null), worst = known.reduce((a, b) => (!a || b.px > a.px ? b : a), null);
  const rmsPx = known.length ? round(Math.sqrt(known.reduce((s, r) => s + r.px ** 2, 0) / known.length)) : null;
  const unfixed = residuals.filter(r => r.px === null).map(r => r.name);
  const reason = residuals.length < (method === 'leave-one-out' ? 0 : MIN_CHECK_POINTS) ? 'fewer than ' + MIN_CHECK_POINTS + ' check points'
    : unfixed.length ? 'without ' + unfixed.join(', ') + ' three of the other points lie on a line: add points off the board diagonals' : null;
  const status = worst && worst.px > limitPx ? 'fail' : reason ? 'not_assessable' : 'pass';
  return {method, residuals, rmsPx, maxPx: worst?.px ?? null, maxAt: worst?.name ?? null, limitPx: round(limitPx), status, ...(reason && status !== 'fail' ? {reason} : {})};
}

export const readRegistrations = async root => (await readJsonOr(path.join(root, LAYOUT.registrations), {registrations: {}})).registrations;

function pointIssues(list, label, job) {
  const issues = [], names = new Set();
  for (const [i, p] of list.entries()) {
    const where = label + '[' + i + ']';
    if (!words(p?.name) || names.has(p.name)) issues.push(where + ' needs a unique name');
    names.add(p?.name);
    if (!point2(p?.imagePx) || !point2(p?.boardMm)) issues.push(where + ' needs imagePx [x, y] and boardMm [x, z]');
    if (!words(p?.sourceId) || !words(p?.locator)) issues.push(where + ' boardMm needs the sourceId and locator of the source that gives it');
    else if (!p.sourceId.startsWith('lib:') && !job.sources.some(s => s.id === p.sourceId)) issues.push(where + ' cites unknown source ' + p.sourceId);
  }
  return issues;
}

// photo_register: fit the homography of one photo (or layout drawing) onto the top, rear or an edge plane from at least four
// points, each with the board position a cited source gives, and save it in evidence/registrations.json under the
// photo's ID, replacing an earlier one. It never refuses a fit for its quality: perspective is part of the
// homography, and the error of drawing the photo by linear interpolation across the points is reported, not a limit.
// Its check is automatic: the held-out residuals, leave-one-out over the points or of the checkPoints given. Within
// the limit the registration is checked, and positions read through it are measured; otherwise it is saved
// unchecked, with its residual, and they are estimated. A layout drawing is never to scale: layout_drawing. Only
// malformed points are refused: fewer than four, uncited, crossed or mirrored, or folding the board.
export async function photoRegister(root, {sourceId, target, points, checkPoints = []}) {
  if (!REGISTRATION_TARGETS.includes(target)) throw Error('target must be ' + REGISTRATION_TARGETS.slice(0, -1).join(', ') + ' or ' + REGISTRATION_TARGETS.at(-1));
  const {job, source, bytes, drawing} = await photoSource(root, sourceId);
  if (drawing && target !== 'top') throw Error(sourceId + ' is a layout drawing, a top view; register it with target top');
  if (points.length < 4) throw Error('A registration needs at least four points');
  const issues = [...pointIssues(points, 'points', job), ...pointIssues(checkPoints, 'checkPoints', job)];
  if (issues.length) throw Error(issues.join('; '));
  const boardMm = points.map(p => p.boardMm), imagePx = points.map(p => p.imagePx);
  checkPointOrientation(boardMm.slice(0, 4), imagePx.slice(0, 4));
  const h = fitHomography(boardMm, imagePx);
  if (boardMm.some(([x, z]) => h[6] * x + h[7] * z + h[8] <= 0)) throw Error('The registration flips the board');
  const interpolationPx = quadInterpolationError(h, boardMm);
  const centre = [0, 1].map(k => boardMm.reduce((s, p) => s + p[k], 0) / boardMm.length), scale = mmPerPx(h, centre);
  const check = heldOutResiduals(points, checkPoints, Math.max(CHECK_LIMIT_MIN_PX, CHECK_LIMIT_MM / scale));
  const {width, height} = imageInfo(bytes);
  const registration = {
    sourceId, sourceSha256: source.sha256, image: {width, height}, target, basis: drawing ? 'layout_drawing' : check.status === 'pass' ? 'checked' : 'unchecked',
    points, ...(checkPoints.length ? {checkPoints} : {}), homography: h, mmPerPx: round(scale, 6), interpolationErrorPx: round(interpolationPx),
    residualsPx: points.map(p => round(offPx(h, p))), check
  };
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    await save(path.join(root, LAYOUT.registrations), {registrations: {...await readRegistrations(root), [sourceId]: registration}});
    const {residuals: _, ...summary} = check;
    return {
      sourceId, target, basis: registration.basis, saved: true, mmPerPx: registration.mmPerPx, interpolationErrorPx: registration.interpolationErrorPx, check: summary, passed: check.status !== 'fail',
      ...(check.status === 'fail' ? {note: 'saved unchecked: the held-out residual ' + check.maxPx + ' px exceeds ' + check.limitPx + ' px, so what is placed on it is estimated; add or re-read points to check it'} : {})
    };
  });
}

export function invertHomography(h) {
  const [a, b, c, d, e, f, g, k, l] = h;
  const inverse = [e * l - f * k, c * k - b * l, b * f - c * e, f * g - d * l, a * l - c * g, c * d - a * f, d * k - e * g, b * g - a * k, a * e - b * d];
  if (Math.abs(inverse[8]) < 1e-15) throw Error('registration homography cannot be inverted');
  return inverse.map(v => v / inverse[8]);
}

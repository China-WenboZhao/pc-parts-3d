// Photos: gridded crops an agent reads coordinates off (photo_crop), marks read off those crops (photo_mark), the
// homography from board mm to photo px (photo_register) and the measurement maths that maps marks back to the board.
// Nothing here detects anything in an image by itself. PNG decoding uses node:zlib, encoding render.mjs. No three.js.
import {inflateSync} from 'node:zlib';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, imageInfo, readJsonOr, save, saveBytes, withFileLock, words} from './files.mjs';
import {encodePng} from './render.mjs';
import {readJob, sourceBytes} from './sources.mjs';
import {LAYOUT, cropFile} from './paths.mjs';
import {APPEARANCE_TARGETS, checkPointOrientation, homography, interpolationError, onPlane, projectPoint, solve8} from '../generators/shared/appearance.mjs';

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

// ---- Gridded crops ----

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

// A 3 x 5 digit font, one string of 15 bits per digit, drawn at FONT_SCALE.
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
const FONT_SCALE = 2, ADVANCE = 4 * FONT_SCALE, GLYPH_HEIGHT = 5 * FONT_SCALE;
export const LABEL_MARGIN = {left: 6 * ADVANCE, top: GLYPH_HEIGHT + 6};
const GRID = [255, 0, 255], INK = [0, 0, 0];
function setPixel(image, x, y, color) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  image.rgb.set(color, (y * image.width + x) * 3);
}
function drawText(image, text, x, y) {
  [...text].forEach((ch, k) => {
    const glyph = DIGITS[Number(ch)];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      if (glyph[row * 3 + col] !== '1') continue;
      for (let dy = 0; dy < FONT_SCALE; dy++) for (let dx = 0; dx < FONT_SCALE; dx++) setPixel(image, x + k * ADVANCE + col * FONT_SCALE + dx, y + row * FONT_SCALE + dy, INK);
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
  for (const c of columns.filter(c => (c / step) % every === 0)) drawText(image, String(c), toCrop([c, y0])[0] + 2, 3);
  const everyRow = Math.max(1, Math.ceil((GLYPH_HEIGHT + 4) / (step * scale)));
  for (const r of rows.filter(r => (r / step) % everyRow === 0)) drawText(image, String(r), left - 4 - String(r).length * ADVANCE, toCrop([x0, r])[1] + 2);
  return {...image, toCrop};
}

// Overlay marks drawn by part_render on a gridded crop: lines, dots (filled squares) and rings, in crop pixels.
export const MARK_COLORS = {outline: [0, 200, 255], contact: [255, 220, 0], pin1: [0, 255, 0], landmark: [255, 0, 0]};
export function drawMarks(image, marks) {
  for (const mark of marks) {
    if (mark.type === 'line') {
      const [x0, y0] = mark.from, [x1, y1] = mark.to, steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let k = 0; k <= steps; k++) setPixel(image, Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps), mark.color);
    } else if (mark.type === 'dot') {
      const x = Math.round(mark.at[0]), y = Math.round(mark.at[1]);
      for (let dy = -mark.radius; dy <= mark.radius; dy++) for (let dx = -mark.radius; dx <= mark.radius; dx++) setPixel(image, x + dx, y + dy, mark.color);
    } else if (mark.type === 'ring') {
      const samples = Math.max(16, Math.ceil(4 * Math.PI * mark.radius));
      for (let k = 0; k < samples; k++) setPixel(image, Math.round(mark.at[0] + mark.radius * Math.cos((2 * Math.PI * k) / samples)), Math.round(mark.at[1] + mark.radius * Math.sin((2 * Math.PI * k) / samples)), mark.color);
    } else throw Error('Unknown mark type ' + mark.type);
  }
  return image;
}

export function cropPng(photo, box, scale) {
  const step = gridStep(box), image = griddedCrop(photo, box, step, scale);
  return {png: encodePng(image.width, image.height, image.rgb), gridStepPx: step, widthPx: image.width, heightPx: image.height};
}

// A layout drawing: a page of the part's manual or drawing rendered to PNG and added with derivedFrom. It is cropped,
// marked and registered like a photo, but it is not to scale, so what it places is labelled estimated.
export const isLayoutDrawing = source => ['manufacturer_manual', 'manufacturer_drawing'].includes(source?.kind) && source.derivedFrom != null;
// The PNG photos a reviewer can crop: the photos "every photo" means for a hidden housing.
export const croppable = ({width, height}) => gridLines(0, Math.max(width, height), GRID_STEPS[0]).length >= MIN_LINES;

// A photo or layout drawing of the job, with its intact PNG bytes.
export async function photoSource(root, sourceId, job = null) {
  job ??= await readJob(root);
  const source = job.sources.find(s => s.id === sourceId);
  if (!source) throw Error('Unknown source ' + sourceId);
  if (source.kind !== 'manufacturer_photo' && !isLayoutDrawing(source)) throw Error(sourceId + ' is a ' + source.kind + ', not a manufacturer_photo or a layout drawing (a manual or drawing page added as PNG with derivedFrom)');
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
    return {file, boxPx: box, gridStepPx, scale: factor, note: 'a grid line at N is the left or top edge of full-image pixel N'};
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

// ---- Marks ----

export const MARK_PURPOSES = ['blind', 'placement', 'look'];
const POINTS = {blind: 1, placement: 4, look: 2};
const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
export const readMarks = async root => (await readJsonOr(path.join(root, LAYOUT.marks), {marks: []})).marks;

// photo_mark: one mark read off a recorded crop, appended to evidence/marks.json. purpose blind: the reviewer's point
// for a check point, a landmark ("<instance> <landmark id>") or a hidden housing ("<instance> housing"), or hidden with
// why; placement: an instance's four housing corners in order; look: the two ends of a look dimension. On a
// registered photo the result gives the placement (centre, axis, size) or the distance in board mm.
export async function photoMark(root, {sourceId, crop, purpose, subject, imagePx, hidden, by}) {
  if (!MARK_PURPOSES.includes(purpose)) throw Error('purpose must be ' + MARK_PURPOSES.join(', '));
  const {job, source} = await photoSource(root, sourceId);
  if (purpose === 'blind' && by === job.author) throw Error('Blind marks come from the reviewer; ' + by + ' is the author of this job');
  if ((imagePx === undefined) === (hidden === undefined)) throw Error('Give imagePx, or hidden with why the subject cannot be seen');
  if (hidden !== undefined && (purpose !== 'blind' || !words(hidden))) throw Error('Only a blind mark may be hidden, with a nonempty reason');
  const record = (await readCrops(root)).find(c => c.file === crop);
  if (!record || record.sourceId !== sourceId || record.sourceSha256 !== source.sha256) throw Error(crop + ' is not a photo_crop crop of the current ' + sourceId + '; crop it first');
  let points = [];
  if (imagePx !== undefined) {
    points = POINTS[purpose] === 1 ? [imagePx] : imagePx;
    if (!Array.isArray(points) || points.length !== POINTS[purpose] || !points.every(point2)) throw Error('A ' + purpose + ' mark gives ' + (POINTS[purpose] === 1 ? 'imagePx [x, y]' : POINTS[purpose] + ' points [[x, y], ...]') + ' in full-image pixels');
    const [x0, y0, x1, y1] = record.boxPx;
    for (const [x, y] of points) if (x < x0 || x > x1 || y < y0 || y > y1) throw Error('[' + x + ', ' + y + '] lies outside the crop box [' + record.boxPx.join(', ') + ']');
  }
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    const marks = await readMarks(root);
    const mark = {id: 'm-' + (marks.length + 1), sourceId, sourceSha256: source.sha256, crop, purpose, subject, ...(hidden !== undefined ? {hidden} : {imagePx}), by};
    await save(path.join(root, LAYOUT.marks), {marks: [...marks, mark]});
    const registration = (await readRegistrations(root))[sourceId];
    const measured = !registration || hidden !== undefined || purpose === 'blind' ? null : purpose === 'placement' ? measureCorners(registration, points) : measureDistance(registration, points);
    return {mark: mark.id, subject, ...(measured ? {measured} : {})};
  });
}

// The marks that count for a subject on one source: per reviewer, only their latest blind mark of it. Check points
// (several marks of one subject on one photo) keep every mark: latest false.
export function blindMarks(marks, {subject, sourceId, sourceSha256, author, latest = true}) {
  const found = marks.filter(m => m.purpose === 'blind' && m.subject === subject && m.sourceId === sourceId && m.sourceSha256 === sourceSha256 && m.by !== author);
  return latest ? [...new Map(found.map(m => [m.by, m])).values()] : found;
}

// ---- Registration ----

export const INTERPOLATION_LIMIT_PX = 1, CHECK_LIMIT_MM = 0.25, CHECK_LIMIT_MIN_PX = 2, MIN_CHECK_POINTS = 2;
const mul3 = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;
function normalizer(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const k = Math.SQRT2 / (points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length);
  return {forward: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inverse: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1]};
}

// The homography from board mm to photo px (row-major, H[8] = 1): exact for four pairs, else the least-squares fit on
// Hartley-normalised coordinates. The first four pairs must have no three on one line.
export function fitHomography(from, to) {
  if (from.length < 4 || from.length !== to.length) throw Error('registration needs at least four point pairs');
  const exact = homography(from.slice(0, 4), to.slice(0, 4));
  if (from.length === 4) return exact;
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

// Each check point [{name, boardMm}], mapped into the photo, against its nearest blind mark [{id, imagePx}]: passes
// with at least two check points, each matched to its own mark, RMS and largest error within limitPx.
export function crossCheck({h, checkPoints, observations, limitPx}) {
  const points = checkPoints.map(({name, boardMm}) => {
    const expectedPx = projectPoint(h, boardMm);
    let best = null;
    for (const o of observations) {
      const errorPx = Math.hypot(o.imagePx[0] - expectedPx[0], o.imagePx[1] - expectedPx[1]);
      if (!best || errorPx < best.errorPx) best = {observationId: o.id, errorPx};
    }
    return {name, expectedPx: expectedPx.map(v => round(v)), observationId: best?.observationId ?? null, errorPx: best ? round(best.errorPx) : null};
  });
  const ids = points.map(p => p.observationId).filter(id => id !== null), shared = ids.length !== new Set(ids).size;
  const matched = points.filter(p => p.errorPx !== null), worst = matched.reduce((a, b) => (!a || b.errorPx > a.errorPx ? b : a), null);
  const rmsPx = matched.length ? round(Math.sqrt(matched.reduce((s, p) => s + p.errorPx ** 2, 0) / matched.length)) : null;
  const passed = checkPoints.length >= MIN_CHECK_POINTS && matched.length === points.length && !shared && rmsPx <= limitPx && worst.errorPx <= limitPx;
  return {points, shared, rmsPx, maxPx: worst?.errorPx ?? null, maxAt: worst?.name ?? null, limitPx: round(limitPx), passed};
}

export const readRegistrations = async root => (await readJsonOr(path.join(root, LAYOUT.registrations), {registrations: {}})).registrations;

// photo_register: fit the homography of one photo (or layout drawing) onto the top or rear plane from at least four
// points, each with the board position a cited source gives, and save it in evidence/registrations.json under the
// photo's ID, replacing an earlier one. checkPoints (default: the kind rule's for this view, kindSet) are cross-checked
// against the reviewer's blind marks of kindSet.subject on this photo; a miss is refused. With fewer than two marked
// check points the registration is accepted unchecked, and what is measured through it is labelled estimated.
export async function photoRegister(root, {sourceId, target, points, checkPoints, kindSet = null}) {
  if (!APPEARANCE_TARGETS.includes(target)) throw Error('target must be ' + APPEARANCE_TARGETS.join(' or '));
  const {job, source, bytes, drawing} = await photoSource(root, sourceId);
  if (drawing && target !== 'top') throw Error(sourceId + ' is a layout drawing, a top view; register it with target top');
  if (points.length < 4) throw Error('A registration needs at least four points');
  const issues = [], names = new Set();
  for (const [i, p] of points.entries()) {
    if (!words(p?.name) || names.has(p.name)) issues.push('points[' + i + '] needs a unique name');
    names.add(p?.name);
    if (!point2(p?.imagePx) || !point2(p?.boardMm)) issues.push('points[' + i + '] needs imagePx [x, y] and boardMm [x, z]');
    if (!words(p?.sourceId) || !words(p?.locator)) issues.push('points[' + i + '] boardMm needs the sourceId and locator of the source that gives it');
    else if (!p.sourceId.startsWith('lib:') && !job.sources.some(s => s.id === p.sourceId)) issues.push('points[' + i + '] cites unknown source ' + p.sourceId);
  }
  if (issues.length) throw Error(issues.join('; '));
  const boardMm = points.map(p => p.boardMm), imagePx = points.map(p => p.imagePx);
  checkPointOrientation(boardMm.slice(0, 4), imagePx.slice(0, 4));
  const h = fitHomography(boardMm, imagePx);
  if (boardMm.some(([x, z]) => h[6] * x + h[7] * z + h[8] <= 0)) throw Error('The registration flips the board');
  const interpolationPx = quadInterpolationError(h, boardMm);
  if (interpolationPx > INTERPOLATION_LIMIT_PX) throw Error('The photo needs perspective: linear interpolation across the points is off by ' + interpolationPx.toFixed(1) + ' px (limit ' + INTERPOLATION_LIMIT_PX + ' px); register a straight-on photo');
  const centre = [0, 1].map(k => boardMm.reduce((s, p) => s + p[k], 0) / boardMm.length), scale = mmPerPx(h, centre);
  const checks = (checkPoints ?? kindSet?.points ?? []).map(p => ({name: p.name, boardMm: p.boardMm}));
  const marks = kindSet ? blindMarks(await readMarks(root), {subject: kindSet.subject, sourceId, sourceSha256: source.sha256, author: job.author, latest: false}).filter(m => m.imagePx) : [];
  let check;
  if (checks.length >= MIN_CHECK_POINTS && marks.length >= MIN_CHECK_POINTS) {
    check = crossCheck({h, checkPoints: checks, observations: marks, limitPx: Math.max(CHECK_LIMIT_MIN_PX, CHECK_LIMIT_MM / scale)});
    if (check.shared) throw Error('Two check points match the same blind mark; each check point needs its own mark');
    if (!check.passed) throw Error('The registration misses the blind check points: RMS ' + check.rmsPx + ' px, max ' + check.maxPx + ' px at ' + check.maxAt + ' (limit ' + check.limitPx + ' px)');
    check = {status: 'pass', subject: kindSet.subject, rmsPx: check.rmsPx, maxPx: check.maxPx, limitPx: check.limitPx, points: check.points};
  } else check = {status: 'not_assessable', reason: !kindSet ? 'the kind rules give no check points for the ' + target + ' view' : marks.length < MIN_CHECK_POINTS ? 'fewer than ' + MIN_CHECK_POINTS + ' blind ' + kindSet.subject + ' marks on ' + sourceId : 'fewer than ' + MIN_CHECK_POINTS + ' check points'};
  const {width, height} = imageInfo(bytes);
  const registration = {
    sourceId, sourceSha256: source.sha256, image: {width, height}, target, basis: drawing ? 'layout_drawing' : check.status === 'pass' ? 'checked' : 'unchecked',
    points, homography: h, mmPerPx: round(scale, 6), interpolationErrorPx: round(interpolationPx),
    residualsPx: points.map(p => round(Math.hypot(...projectPoint(h, p.boardMm).map((v, k) => v - p.imagePx[k])))), crossCheck: check
  };
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    await save(path.join(root, LAYOUT.registrations), {registrations: {...await readRegistrations(root), [sourceId]: registration}});
    const {points: _, ...summary} = check;
    return {sourceId, target, basis: registration.basis, mmPerPx: registration.mmPerPx, crossCheck: summary};
  });
}

// ---- Measurement maths ----

export const MARKING_UNCERTAINTY_PX = 1;
const mod = (value, m) => ((value % m) + m) % m;
// The angle between two axes in degrees, 0 to 90: an axis has no sign.
export const axisDifference = (a, b) => Math.abs(mod(a - b + 90, 180) - 90);
export function invertHomography(h) {
  const [a, b, c, d, e, f, g, k, l] = h;
  const inverse = [e * l - f * k, c * k - b * l, b * f - c * e, f * g - d * l, a * l - c * g, c * d - a * f, d * k - e * g, b * g - a * k, a * e - b * d];
  if (Math.abs(inverse[8]) < 1e-15) throw Error('registration homography cannot be inverted');
  return inverse.map(v => v / inverse[8]);
}
const uncertaintyPx = registration => Math.hypot(MARKING_UNCERTAINTY_PX, registration.crossCheck?.rmsPx ?? 0);

// A housing's four corners [x, y] in order, mapped to the registration's plane: centre, long-axis angle mod 180 (null
// when the sides are equal within the uncertainty), side lengths and the uncertainty in mm.
export function measureCorners(registration, cornersPx) {
  const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const turns = [0, 1, 2, 3].map(i => area(cornersPx[i], cornersPx[(i + 1) % 4], cornersPx[(i + 2) % 4]));
  if (!(turns.every(t => t > 0) || turns.every(t => t < 0))) throw Error('the four housing corners must go around the housing in order, with no three on one line');
  const toMm = invertHomography(registration.homography), cornersMm = cornersPx.map(p => projectPoint(toMm, p));
  const centreMm = [0, 1].map(k => cornersMm.reduce((s, p) => s + p[k], 0) / 4);
  const side = (i, j) => [cornersMm[j][0] - cornersMm[i][0], cornersMm[j][1] - cornersMm[i][1]];
  const [s01, s12, s32, s03] = [side(0, 1), side(1, 2), side(3, 2), side(0, 3)];
  const along = [(s01[0] + s32[0]) / 2, (s01[1] + s32[1]) / 2], across = [(s12[0] + s03[0]) / 2, (s12[1] + s03[1]) / 2];
  const [long, short] = Math.hypot(...along) >= Math.hypot(...across) ? [along, across] : [across, along];
  const lengthMm = Math.hypot(...long), widthMm = Math.hypot(...short), uncertaintyMm = mmPerPx(registration.homography, centreMm) * uncertaintyPx(registration);
  // A board axis (x, z) at angle a points along (cos a, -sin a): the direction local +x takes at rotationDeg a.
  const axisDeg = lengthMm - widthMm > 2 * uncertaintyMm ? round(mod(Math.atan2(-long[1], long[0]) * 180 / Math.PI, 180)) : null;
  return {target: registration.target, centreMm: centreMm.map(v => round(v)), axisDeg, lengthMm: round(lengthMm), widthMm: round(widthMm), uncertaintyMm: round(uncertaintyMm), axisUncertaintyDeg: axisDeg === null ? null : round(Math.atan2(2 * uncertaintyMm, lengthMm) * 180 / Math.PI)};
}

// The distance between two marked points, with √2 times the point uncertainty.
export function measureDistance(registration, [aPx, bPx]) {
  const toMm = invertHomography(registration.homography), [a, b] = [aPx, bPx].map(p => projectPoint(toMm, p));
  const scale = mmPerPx(registration.homography, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  return {distanceMm: round(Math.hypot(b[0] - a[0], b[1] - a[1])), uncertaintyMm: round(scale * uncertaintyPx(registration) * Math.SQRT2)};
}

// ---- Landmarks against blind marks ----

export const LANDMARK_LIMIT_MIN_PX = 3;
const SEEN_AS = {missing_contact: 'gap', contact: 'contact', key: 'key', latch: 'latch', polarizing_wall: 'polarizing wall', notch: 'notch'};

// One landmark, placed on the board as modelled, turned 180° and with mirrored numbering (points, board mm), against
// the latest blind mark of "<id> <landmark id>" on every registered photo of its view. Returns {status: pass | fail |
// not_assessable, reason}: a miss fails and names what matches instead; an unmarked, hidden or ambiguous landmark is
// not assessable.
export function judgeLandmark({subject, landmark, points, registrations, marks, author}) {
  const views = registrations.filter(r => r.target === landmark.view && r.basis !== 'layout_drawing');
  if (!views.length) return {status: 'not_assessable', reason: 'no registered ' + landmark.view + ' photo'};
  const misses = [], notes = [];
  let hit = false;
  for (const registration of views) {
    for (const seen of blindMarks(marks, {subject, sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, author})) {
      if (seen.hidden !== undefined) {
        notes.push('hidden on ' + registration.sourceId);
        continue;
      }
      const plane = p => onPlane(registration.target, p), limitPx = Math.max(LANDMARK_LIMIT_MIN_PX, landmark.toleranceMm / mmPerPx(registration.homography, plane(points.modelled)));
      const offPx = p => Math.hypot(...projectPoint(registration.homography, plane(p)).map((v, k) => v - seen.imagePx[k]));
      const same = p => Math.hypot(...p.map((v, k) => v - points.modelled[k])) <= 1e-6;
      if (offPx(points.modelled) <= limitPx) {
        const alike = [['a 180° turn', points.turned], ['mirrored numbering', points.mirrored]].filter(([, p]) => !same(p) && offPx(p) <= limitPx).map(([n]) => n);
        if (alike.length) notes.push('ambiguous on ' + registration.sourceId + ': ' + alike.join(' and ') + ' also land within ' + limitPx.toFixed(1) + ' px');
        else hit = true;
        continue;
      }
      const turn = offPx(points.turned) <= limitPx, mirror = offPx(points.mirrored) <= limitPx;
      misses.push(subject + ' lands ' + offPx(points.modelled).toFixed(1) + ' px from ' + seen.by + '\'s ' + SEEN_AS[landmark.kind] + ' on ' + registration.sourceId + ' (limit ' + limitPx.toFixed(1) + ' px); ' + (turn && mirror ? 'a 180° turn or mirrored numbering matches' : turn ? 'a 180° turn matches' : mirror ? 'mirrored numbering matches' : 'neither a 180° turn nor mirrored numbering matches'));
    }
  }
  if (misses.length) return {status: 'fail', reason: misses.join('; ')};
  if (hit) return {status: 'pass'};
  return {status: 'not_assessable', reason: notes.length ? notes.join('; ') : 'not marked blind on a registered ' + landmark.view + ' photo'};
}

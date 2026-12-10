// Photo crops with a pixel grid (spec §3). An agent reads coordinates off the rulers of a gridded crop; no step of the
// workflow detects anything in an image by itself. PNG decoding uses node:zlib and encoding uses render.mjs, so the
// same photo and box always give the same bytes. No three.js and no macOS sips.
import {mkdir} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {confined, hash, json, save, saveBytes, withFileLock} from './job-files.mjs';
import {encodePng} from './render.mjs';
import {imageInfo} from './image-info.mjs';
import {receiptBytes} from './sources.mjs';
import {LAYOUT, cropFile} from './paths.mjs';

const CHANNELS = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4};

// Decode an 8-bit, non-interlaced PNG to RGB, compositing any alpha over white. Returns {width, height, rgb}.
export function decodePng(bytes) {
  if (imageInfo(bytes)?.format !== 'png') throw Error('photo_crop reads PNG photos only');
  let offset = 8, header = null, palette = null;
  const data = [];
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset), type = bytes.toString('latin1', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') header = {width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12]};
    else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!header || header.depth !== 8 || !(header.color in CHANNELS) || header.interlace !== 0) throw Error('photo_crop reads 8-bit, non-interlaced PNG photos only');
  if (header.color === 3 && !palette) throw Error('A palette PNG needs a PLTE chunk');
  const {width, height, color} = header, channels = CHANNELS[color], stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  if (raw.length < (stride + 1) * height) throw Error('PNG image data is shorter than its header says');
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride, previous = row - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? pixels[row + i - channels] : 0;
      const b = y > 0 ? pixels[previous + i] : 0;
      const c = y > 0 && i >= channels ? pixels[previous + i - channels] : 0;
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
  const rgb = Buffer.alloc(width * height * 3);
  const over = (value, alpha) => Math.round((value * alpha + 255 * (255 - alpha)) / 255);
  for (let p = 0; p < width * height; p++) {
    const s = p * channels;
    let r, g, b, alpha = 255;
    if (color === 0 || color === 4) {
      r = g = b = pixels[s];
      if (color === 4) alpha = pixels[s + 1];
    } else if (color === 3) {
      const entry = pixels[s] * 3;
      [r, g, b] = [palette[entry], palette[entry + 1], palette[entry + 2]];
    } else {
      [r, g, b] = [pixels[s], pixels[s + 1], pixels[s + 2]];
      if (color === 6) alpha = pixels[s + 3];
    }
    rgb[p * 3] = over(r, alpha);
    rgb[p * 3 + 1] = over(g, alpha);
    rgb[p * 3 + 2] = over(b, alpha);
  }
  return {width, height, rgb};
}

// Grid steps in full-image pixels. A crop shows between MIN_LINES and MAX_LINES lines along its longer side.
export const GRID_STEPS = [5, 10, 20, 50];
export const MIN_LINES = 8, MAX_LINES = 30;
export const MIN_CROP_PX = 480;

// Grid lines at multiples of step inside [from, to): the full-image coordinates, each marking a pixel's left or top edge.
export const gridLines = (from, to, step) => {
  const lines = [];
  for (let c = Math.ceil(from / step) * step; c < to; c += step) lines.push(c);
  return lines;
};

// The grid step for a box: the smallest step that shows at most MAX_LINES lines along the longer side, which must then
// show at least MIN_LINES. Throws when no step fits.
export function gridStep([x0, y0, x1, y1]) {
  const [from, to] = x1 - x0 >= y1 - y0 ? [x0, x1] : [y0, y1];
  const step = GRID_STEPS.find(s => gridLines(from, to, s).length <= MAX_LINES);
  if (!step) throw Error('boxPx is too large for a gridded crop: ' + (to - from) + ' px shows more than ' + MAX_LINES + ' lines even every ' + GRID_STEPS.at(-1) + ' px; crop a smaller box');
  if (gridLines(from, to, step).length < MIN_LINES) throw Error('boxPx is too small for a gridded crop: ' + (to - from) + ' px shows fewer than ' + MIN_LINES + ' lines every ' + step + ' px; crop a larger box');
  return step;
}

// A 3 x 5 digit font, drawn at FONT_SCALE: one string of 15 bits per digit, row by row.
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
const FONT_SCALE = 2, ADVANCE = 4 * FONT_SCALE, GLYPH_HEIGHT = 5 * FONT_SCALE;
export const LABEL_MARGIN = {left: 6 * ADVANCE, top: GLYPH_HEIGHT + 6};
const GRID = [255, 0, 255], INK = [0, 0, 0];

function setPixel(image, x, y, color) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const i = (y * image.width + x) * 3;
  image.rgb[i] = color[0];
  image.rgb[i + 1] = color[1];
  image.rgb[i + 2] = color[2];
}

function drawText(image, text, x, y, color = INK) {
  [...text].forEach((ch, k) => {
    const glyph = DIGITS[Number(ch)];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
      if (glyph[row * 3 + col] !== '1') continue;
      for (let dy = 0; dy < FONT_SCALE; dy++) for (let dx = 0; dx < FONT_SCALE; dx++) setPixel(image, x + k * ADVANCE + col * FONT_SCALE + dx, y + row * FONT_SCALE + dy, color);
    }
  });
}

// The crop image of box [x0, y0, x1, y1] from a decoded photo: each pixel enlarged scale times, with grid lines every
// step full-image pixels and their full-image coordinates along the top and left edges. Returns {width, height, rgb,
// toCrop}, where toCrop maps a full-image point [x, y] to crop pixels; encode it with encodePng.
export function griddedCrop(photo, [x0, y0, x1, y1], step, scale) {
  const left = LABEL_MARGIN.left, top = LABEL_MARGIN.top;
  const width = left + (x1 - x0) * scale, height = top + (y1 - y0) * scale;
  const image = {width, height, rgb: Buffer.alloc(width * height * 3, 255)};
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const s = (y * photo.width + x) * 3, color = [photo.rgb[s], photo.rgb[s + 1], photo.rgb[s + 2]];
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) setPixel(image, left + (x - x0) * scale + dx, top + (y - y0) * scale + dy, color);
  }
  const toCrop = ([x, y]) => [left + (x - x0) * scale, top + (y - y0) * scale];
  const columns = gridLines(x0, x1, step), rows = gridLines(y0, y1, step);
  for (const c of columns) for (let y = top; y < height; y++) setPixel(image, toCrop([c, y0])[0], y, GRID);
  for (const r of rows) for (let x = left; x < width; x++) setPixel(image, x, toCrop([x0, r])[1], GRID);
  // Label every line, or every few lines where the labels would touch.
  const longest = String(Math.max(x1, y1)).length * ADVANCE;
  const every = Math.max(1, Math.ceil((longest + ADVANCE) / (step * scale)));
  for (const c of columns.filter(c => (c / step) % every === 0)) drawText(image, String(c), toCrop([c, y0])[0] + 2, 3);
  const everyRow = Math.max(1, Math.ceil((GLYPH_HEIGHT + 4) / (step * scale)));
  for (const r of rows.filter(r => (r / step) % everyRow === 0)) drawText(image, String(r), left - 4 - String(r).length * ADVANCE, toCrop([x0, r])[1] + 2);
  return {...image, toCrop};
}

// Overlay marks (spec §6.5), drawn by part_render on a gridded crop: the model outline, its contacts, contact 1 and the
// landmarks.
export const MARK_COLORS = {outline: [0, 200, 255], contact: [255, 220, 0], pin1: [0, 255, 0], landmark: [255, 0, 0]};

// Draw marks in crop pixels on an image from griddedCrop: {type: 'line', from, to, color}, {type: 'dot', at, radius,
// color}, a filled square, and {type: 'ring', at, radius, color}. Returns the image.
export function drawMarks(image, marks) {
  for (const mark of marks) {
    if (mark.type === 'line') {
      const [x0, y0] = mark.from, [x1, y1] = mark.to;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let k = 0; k <= steps; k++) setPixel(image, Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps), mark.color);
    } else if (mark.type === 'dot') {
      const x = Math.round(mark.at[0]), y = Math.round(mark.at[1]);
      for (let dy = -mark.radius; dy <= mark.radius; dy++) for (let dx = -mark.radius; dx <= mark.radius; dx++) setPixel(image, x + dx, y + dy, mark.color);
    } else if (mark.type === 'ring') {
      const samples = Math.max(16, Math.ceil(4 * Math.PI * mark.radius));
      for (let k = 0; k < samples; k++) {
        const angle = (2 * Math.PI * k) / samples;
        setPixel(image, Math.round(mark.at[0] + mark.radius * Math.cos(angle)), Math.round(mark.at[1] + mark.radius * Math.sin(angle)), mark.color);
      }
    } else throw Error('Unknown mark type ' + mark.type);
  }
  return image;
}

// The crop records photo_crop wrote, by file: {file, sourceId, sourceSha256, boxPx, gridStepPx, scale, sha256, widthPx, heightPx}.
// Only a missing index is empty: a damaged one is refused, so photo_crop never rewrites it without its earlier records.
export async function cropIndex(root) {
  let index;
  try {
    index = await json(await confined(root, LAYOUT.cropIndex));
  } catch (e) {
    if (e.code === 'ENOENT') return new Map();
    throw Error(LAYOUT.cropIndex + ' cannot be read (' + e.message + '); restore it from git');
  }
  if (!Array.isArray(index?.crops)) throw Error(LAYOUT.cropIndex + ' has no crops list; restore it from git');
  return new Map(index.crops.map(c => [c.file, c]));
}

// A layout drawing, the lower-grade image source: a page of the exact-part manual or drawing rendered to PNG and
// attached with source_attach as a manufacturer_manual or manufacturer_drawing receipt with derivedFrom, the receipt
// of the document it was rendered from. It is cropped, observed and registered like a photo, but it is not to scale:
// placement_measure places from it only an instance every photo hides, capped at T0, and photo_measure never
// measures it.
export const LAYOUT_DRAWING_KINDS = ['manufacturer_manual', 'manufacturer_drawing'];
export const isLayoutDrawing = receipt => LAYOUT_DRAWING_KINDS.includes(receipt?.kind) && receipt.derivedFrom != null;

// The PNG manufacturer_photo receipts, by the extension source tools give PNG bytes.
export const pngPhotoReceipts = state => (state?.sources ?? []).filter(s => s?.kind === 'manufacturer_photo' && /\.png$/i.test(s.file ?? ''));

// Whether photo_crop can crop some box of an image {width, height}: its longer side shows MIN_LINES grid lines at the
// finest step. A photo too small for that cannot be observed, so it gives no evidence either way.
export const croppable = ({width, height}) => gridLines(0, Math.max(width, height), GRID_STEPS[0]).length >= MIN_LINES;

// The PNG photo receipts an observer can crop, whose bytes are intact: the photos "hidden in every photo" ranges over.
export async function observablePhotoReceipts(root, state) {
  const photos = [];
  for (const receipt of pngPhotoReceipts(state)) {
    const info = await receiptBytes(root, receipt).then(imageInfo, () => null);
    if (info?.format === 'png' && croppable(info)) photos.push(receipt);
  }
  return photos;
}

// The receipt and bytes of a photo receipt or a layout drawing, checked against its sha256. Only PNG images can be
// cropped. drawing: whether it is a layout drawing.
export async function photoReceipt(root, sourceId) {
  const state = await json(await confined(root, LAYOUT.workflow));
  const receipt = (state.sources ?? []).find(s => s.id === sourceId);
  if (!receipt) throw Error('Unknown source receipt ' + sourceId);
  const drawing = isLayoutDrawing(receipt);
  if (receipt.kind !== 'manufacturer_photo' && !drawing) throw Error(sourceId + ' is a ' + receipt.kind + ' receipt, not a manufacturer_photo or a layout drawing (a manufacturer_manual or manufacturer_drawing page attached as PNG with derivedFrom)');
  const bytes = await receiptBytes(root, receipt);
  if (imageInfo(bytes)?.format !== 'png') throw Error('photo_crop reads PNG photos only');
  return {state, receipt, bytes, drawing};
}

// The gridded crop photo_crop cuts from a decoded photo for box at scale: {png, gridStepPx, widthPx, heightPx}.
// part_regenerate cuts a recorded crop again through it, so the bytes are the ones photo_crop wrote.
export function cropPng(photo, box, scale) {
  const step = gridStep(box);
  const image = griddedCrop(photo, box, step, scale);
  return {png: encodePng(image.width, image.height, image.rgb), gridStepPx: step, widthPx: image.width, heightPx: image.height};
}

// photo_crop: write work/crops/<sourceId>-<x0>-<y0>-<x1>-<y1>.png and record it in evidence/crops.json (paths.mjs),
// which is committed, so a fresh clone can cut the crop again.
export async function photoCrop(root, {sourceId, boxPx: box, scale}) {
  const {receipt, bytes} = await photoReceipt(root, sourceId);
  const photo = decodePng(bytes);
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isInteger) || box[0] < 0 || box[1] < 0 || box[0] >= box[2] || box[1] >= box[3] || box[2] > photo.width || box[3] > photo.height) {
    throw Error('boxPx must be four integers [x0, y0, x1, y1] with 0 <= x0 < x1 <= ' + photo.width + ' and 0 <= y0 < y1 <= ' + photo.height);
  }
  const longer = Math.max(box[2] - box[0], box[3] - box[1]), least = Math.ceil(MIN_CROP_PX / longer);
  const factor = scale ?? least;
  if (factor < least) throw Error('scale ' + factor + ' enlarges the box to ' + factor * longer + ' px; use at least ' + least + ' for ' + MIN_CROP_PX + ' px on the longer side');
  const {png, gridStepPx: step, widthPx, heightPx} = cropPng(photo, box, factor);
  const file = cropFile(sourceId, box);
  const record = {file, sourceId, sourceSha256: receipt.sha256, boxPx: box, gridStepPx: step, scale: factor, sha256: hash(png), widthPx, heightPx};
  await mkdir(await confined(root, LAYOUT.crops, false), {recursive: true});
  await mkdir(await confined(root, LAYOUT.evidence, false), {recursive: true});
  return withFileLock(await confined(root, LAYOUT.cropLock, false), 'The crop index of ' + root + ' is locked; retry', async () => {
    await saveBytes(await confined(root, file, false), png);
    const crops = [...(await cropIndex(root)).values()].filter(c => c.file !== file);
    await save(await confined(root, LAYOUT.cropIndex, false), {crops: [...crops, record].sort((a, b) => a.file.localeCompare(b.file))});
    return {...record, note: 'Grid lines every ' + step + ' full-image px; a line at N marks the left or top edge of pixel N. Read coordinates off the rulers.'};
  });
}

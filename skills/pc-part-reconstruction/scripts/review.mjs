// The review and the job's status. part_render draws what the reviewer reads: the whole-part views and contact
// sheets, each instance's model beside the same region of its registered photo or layout drawing. part_review records
// one review round for model.glb and asset.json. part_status says what to do next.
import {isPartPhoto} from '../generators/shared/source-kinds.mjs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {hash, json, jsonDigest, readJsonOr, save, saveBytes, withFileLock, confined, words} from './files.mjs';
import {readAccessoryFiles} from './accessory-files.mjs';
import {readJob, sourceBytes} from './sources.mjs';
import {readRegistrations, decodePng, drawText, ADVANCE, GLYPH_HEIGHT} from './photo.mjs';
import {readGeometry, bounds, transformPoint, transformDirection, invertRigid} from './glb.mjs';
import {partViews, wholePartViews, renderTriangles, encodePng, framing, GEOMETRY_GREY, EDGE_STEP_MM} from './render.mjs';
import {resolveConnector, connectorInterface, libraryVersions, parseRef} from './connectors.mjs';
import {effectiveParams, buildInputs, loadGenerator, knownIssues, reviewMatches, MODEL_NAME} from './build.mjs';
import {LAYOUT, componentFile, sheetFile, viewFile, compareFile, closeupFile} from './paths.mjs';
import {onPlane, projectPoint, TARGETS, SIDE_TARGETS, REGISTRATION_TARGETS} from '../generators/shared/appearance.mjs';
import {variantKey} from '../generators/shared/variants.mjs';

export const ROUNDS = 2, SEVERITIES = ['major', 'minor'];
const PREVIOUS_ROUNDS = 3;
const SHOWN = 8;
const list = items => items.slice(0, SHOWN).concat(items.length > SHOWN ? ['and ' + (items.length - SHOWN) + ' more'] : []);
export const readReviews = async root => (await readJsonOr(path.join(root, LAYOUT.review), {reviews: []})).reviews;

// ---- part_render ----

const CELL = 200, PAIRS = 3, ROWS = 4, PAD = 8, LABEL = GLYPH_HEIGHT + 6, MARGIN_PX = 12, PIN1 = [0, 0.8, 0.2];
const PAIR_W = 2 * CELL + 4, SHEET_W = PAD + PAIRS * (PAIR_W + PAD), ROW_H = LABEL + CELL + PAD;

// The registration an instance is compared on: the one it was placed on, else the photo of the side it faces (the
// rear photo for a rear-facing part, the bottom or an edge photo for a part facing it), else a top photo, else a layout
// drawing. A rear-facing part with no rear photo has none.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function comparedOn(row, normal, registrations) {
  if (row.placedOn && registrations[row.placedOn]) return registrations[row.placedOn];
  const all = Object.values(registrations), faces = ['rear', ...SIDE_TARGETS].find(t => dot(normal, TARGETS[t].direction) < -0.5);
  const facing = faces && all.find(r => r.target === faces && r.basis !== 'layout_drawing');
  if (facing || faces === 'rear') return facing ?? null;
  return all.find(r => r.target === 'top' && r.basis !== 'layout_drawing') ?? all.find(r => r.basis === 'layout_drawing') ?? null;
}

// The marks drawn over the photo cell, so a part turned or mirrored on the board shows against the photo: the
// model's footprint outline, pin 1 (a green ring, at its cell when it is a site with no land) and, in magenta, each
// missing position (a ring) and the side of the housing the key or wall is on (a bar), from the report row's marks.
const OUTLINE = [255, 214, 0], PIN1_RING = [0, 210, 60], KEY = [235, 40, 205];
function drawLine(rgb, [x0, y0], [x1, y1], colour) {
  const steps = Math.min(4 * CELL, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps), y = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (const [i, j] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) if (i >= 0 && j >= 0 && i < CELL && j < CELL) rgb.set(colour, (j * CELL + i) * 3);
  }
}
const polygon = (rgb, points, colour) => points.forEach((p, k) => drawLine(rgb, p, points[(k + 1) % points.length], colour));
const ring = (rgb, [x, y], r, colour) => polygon(rgb, Array.from({length: 20}, (_, k) => [x + r * Math.cos((k * Math.PI) / 10), y + r * Math.sin((k * Math.PI) / 10)]), colour);
function overlay(cell, {geometry, node, registration, marks, toCell}) {
  const toLocal = invertRigid(node.world), toBoard = mm => transformPoint(node.world, mm.map(v => v / 1000)).map(v => v * 1000);
  const local = bounds(geometry.subtree(node).flatMap(n => geometry.vertices(n)).map(p => transformPoint(toLocal, p)));
  if (local) {
    const [lo, hi] = [local.min.map(v => v * 1000), local.max.map(v => v * 1000)];
    if (registration.target === 'top') polygon(cell, [[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]].map(([x, z]) => toCell(toBoard([x, 0, z]))), OUTLINE);
    else {
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(k => toCell(toBoard([k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]])));
      const [x0, x1, y0, y1] = [Math.min(...corners.map(c => c[0])), Math.max(...corners.map(c => c[0])), Math.min(...corners.map(c => c[1])), Math.max(...corners.map(c => c[1]))];
      polygon(cell, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], OUTLINE);
    }
  }
  const pin1 = geometry.subtree(node).filter(n => n.extras.featureType === 'contact' && n.extras.contactPosition === 1).flatMap(n => geometry.vertices(n));
  if (pin1.length) ring(cell, toCell(bounds(pin1).center.map(v => v * 1000)), 6, PIN1_RING);
  else if (marks?.pin1Mm) ring(cell, toCell(toBoard(marks.pin1Mm)), 6, PIN1_RING);
  for (const mm of marks?.missingMm ?? []) ring(cell, toCell(toBoard(mm)), 5, KEY);
  if (marks?.keySide) {
    const {min, max} = marks.envelopeMm, [sign, axis] = [marks.keySide[0], marks.keySide[1] === 'x' ? 0 : 2], other = 2 - axis, at = sign === '+' ? max[axis] : min[axis];
    const end = v => {
      const p = [0, max[1], 0];
      [p[axis], p[other]] = [at, v];
      return toCell(toBoard(p));
    };
    const [a, b] = [end(min[other]), end(max[other])];
    drawLine(cell, a, b, KEY);
    drawLine(cell, a.map(v => v + 2), b.map(v => v + 2), KEY);
  }
}

// A camera that draws board points (mm) through a photo's registration into its px box [x0, y0, x1, y1], scaled to
// the viewport: the model at the photo's own scale and crop, lit from the photo's side. Nearer the camera is further
// against its direction: higher for the top, further out for the rear and an edge.
function photoCamera(registration, [x0, y0, x1, y1], [width, height]) {
  const {direction, up} = TARGETS[registration.target];
  return {
    projection: 'mapped', direction, up,
    map: p => {
      const [u, v] = projectPoint(registration.homography, onPlane(registration.target, p));
      return [((u - x0) * width) / (x1 - x0), ((v - y0) * height) / (y1 - y0), -dot(p, direction)];
    }
  };
}
// The photo's px box [x0, y0, x1, y1] resampled (nearest) to width x height, white outside the photo.
function photoCrop(photo, [x0, y0, x1, y1], width, height) {
  const crop = Buffer.alloc(width * height * 3, 255);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = Math.floor(x0 + ((i + 0.5) * (x1 - x0)) / width), y = Math.floor(y0 + ((j + 0.5) * (y1 - y0)) / height);
    if (x >= 0 && y >= 0 && x < photo.width && y < photo.height) photo.rgb.copy(crop, (j * width + i) * 3, (y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3);
  }
  return crop;
}
const mmTriangles = triangles => triangles.map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));

// One instance's pair of cells: its model drawn through the registration and the same square of the photo, with the
// overlay marks on it; pin 1 in green on both.
function pairCells(geometry, node, registration, photo, marks, images) {
  const pin1 = n => n.extras.featureType === 'contact' && n.extras.contactPosition === 1;
  const tris = mmTriangles(geometry.subtree(node).flatMap(n => geometry.triangles(n).map(t => (pin1(n) ? {...t, color: PIN1, material: {metalness: 0, roughness: 0.6, image: null}} : t))));
  const px = tris.flatMap(t => t.vertices.map(p => projectPoint(registration.homography, onPlane(registration.target, p))));
  // A reduce, not a spread: a socket's thousands of contacts give more vertices than a call's arguments may hold.
  const lo = [0, 1].map(k => px.reduce((m, p) => Math.min(m, p[k]), Infinity)), hi = [0, 1].map(k => px.reduce((m, p) => Math.max(m, p[k]), -Infinity));
  const centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], side = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 1.3 + 2 * MARGIN_PX;
  const box = [centre[0] - side / 2, centre[1] - side / 2, centre[0] + side / 2, centre[1] + side / 2];
  const model = renderTriangles({triangles: tris, camera: photoCamera(registration, box, [CELL, CELL]), viewport: [CELL, CELL], images});
  const crop = photoCrop(photo, box, CELL, CELL);
  const toCell = boardMm => {
    const [u, v] = projectPoint(registration.homography, onPlane(registration.target, boardMm));
    return [((u - box[0]) * CELL) / side, ((v - box[1]) * CELL) / side];
  };
  overlay(crop, {geometry, node, registration, marks, toCell});
  return [model.rgb, crop];
}

// The sheet layout of img2threejs forge/stage4_review/make_comparison_sheet.py: on a warm-white canvas, panels side by
// side under dark title bars, separated by a gold divider. panels: [{title, width, height, rgb}], equal heights.
const CANVAS = [246, 242, 236], BAR = [40, 45, 48], PANEL = [230, 230, 230], DIVIDER = [170, 146, 92], BAR_H = 28;
function panelRow(panels, gutter = 24) {
  const width = panels.reduce((s, p) => s + p.width, 0) + gutter * (panels.length + 1), height = Math.max(...panels.map(p => p.height)) + 2 * gutter + BAR_H;
  const image = {width, height, rgb: Buffer.alloc(width * height * 3)};
  for (let p = 0; p < width * height; p++) image.rgb.set(CANVAS, p * 3);
  const fill = (x0, y0, w, h, colour) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < width && y < height) image.rgb.set(colour, (y * width + x) * 3);
  };
  let x0 = gutter;
  for (const [k, panel] of panels.entries()) {
    fill(x0, gutter, panel.width, BAR_H, BAR);
    drawText(image, panel.title.slice(0, Math.floor((panel.width - 16) / ADVANCE)), x0 + 8, gutter + (BAR_H - GLYPH_HEIGHT) / 2, CANVAS);
    fill(x0, gutter + BAR_H, panel.width, panel.height, PANEL);
    for (let j = 0; j < panel.height; j++) panel.rgb.copy(image.rgb, ((gutter + BAR_H + j) * width + x0) * 3, j * panel.width * 3, (j + 1) * panel.width * 3);
    const line = Math.max(2, Math.floor(gutter / 5));
    if (k < panels.length - 1) fill(x0 + panel.width + Math.floor((gutter - line) / 2), gutter, line, height - 2 * gutter, DIVIDER);
    x0 += panel.width + gutter;
  }
  return image;
}
const stack = rows => {
  const width = Math.max(...rows.map(r => r.width)), height = rows.reduce((s, r) => s + r.height, 0), rgb = Buffer.alloc(width * height * 3);
  for (let p = 0; p < width * height; p++) rgb.set(CANVAS, p * 3);
  let y0 = 0;
  for (const row of rows) {
    for (let j = 0; j < row.height; j++) row.rgb.copy(rgb, ((y0 + j) * width) * 3, j * row.width * 3, (j + 1) * row.width * 3);
    y0 += row.height;
  }
  return {width, height, rgb};
};

// The comparison passes, after img2threejs's one sheet per pass: the structure in one grey, then the materials.
export const COMPARE_PASSES = ['structural-pass', 'material-pass'];
const PANEL_W = 720, PANEL_MAX_H = 1080;
// Draw just the exported mesh's visible silhouette and through-holes over the original image.
// Coverage comes from the depth buffer, so black paint, white paint and the studio are treated alike.
function outlineOnPhoto(rgb, mask, width, height) {
  const turquoise = [0, 192, 215];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (mask[i] && (x === 0 || y === 0 || x + 1 === width || y + 1 === height ||
      !mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width])) rgb.set(turquoise, i * 3);
  }
}

// Keep nearby details large in the material pass. The whole GPU structural reference exposes
// registrations which accidentally cover a clamp, screw or background instead of the card.
async function comparisonSheets(job, triangles, images, registrations, photoOf, reviewPhoto) {
  const sheets = [], gpu = job.part.kind === 'gpu', {min: lo, max: hi} = bounds(triangles.flatMap(t => t.vertices));
  for (const r of Object.values(registrations)) {
    if (!isPartPhoto(job.sources.find(s => s.id === r.sourceId))) continue;
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(k => projectPoint(r.homography, onPlane(r.target, [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]])));
    const photo = await photoOf(r), size = [photo.width, photo.height], full = [0, 0, ...size];
    const box0 = [0, 1].map(k => Math.max(0, Math.min(...corners.map(c => c[k]))));
    const box1 = [0, 1].map(k => Math.min(size[k], Math.max(...corners.map(c => c[k]))));
    const inside = box1[0] > box0[0] && box1[1] > box0[1];
    if (!inside && !gpu) continue;
    const margin = 0.04 * Math.max(box1[0] - box0[0], box1[1] - box0[1]);
    const detail = inside ? [box0[0] - margin, box0[1] - margin, box1[0] + margin, box1[1] + margin] : full;
    const perspective = reviewPhoto?.sourceId === r.sourceId && reviewPhoto.camera;
    for (const pass of COMPARE_PASSES) {
      const structure = pass === 'structural-pass', overlay = gpu && structure;
      const box = overlay || perspective ? full : detail;
      const aspect = (box[3] - box[1]) / (box[2] - box[0]);
      const width = Math.max(1, Math.round(Math.min(PANEL_W, PANEL_MAX_H / aspect)));
      const height = Math.max(1, Math.round(width * aspect)), viewport = [width, height];
      const camera = perspective || photoCamera(r, box, viewport);
      const render = renderTriangles({triangles, camera, viewport, images, background: PANEL.map(v => v / 255),
        uniformColor: structure ? GEOMETRY_GREY : null, edges: EDGE_STEP_MM, captureMask: overlay});
      const rgb = photoCrop(photo, box, width, height);
      if (overlay) outlineOnPhoto(rgb, render.mask, width, height);
      const label = perspective ? 'estimated photo camera' : gpu ? r.target + ' plane projection' : r.target === 'top' ? 'orthographic top' : r.target;
      const image = panelRow([
        {title: (overlay ? 'full reference + GLB outline ' : 'reference ') + r.sourceId, width, height, rgb},
        {title: 'render ' + pass + ' - ' + label, width, height, rgb: render.rgb}
      ]);
      sheets.push({file: compareFile(r.sourceId, pass), png: encodePng(image.width, image.height, image.rgb), sourceId: r.sourceId,
        pass, layout: overlay ? 'left=full reference + GLB outline,right=render' : 'left=reference,right=render'});
    }
  }
  return sheets;
}

// A close-up sheet of one part, after img2threejs material_views.py: the mating face, the studio from three sides, a
// grazing view (elevation 8 degrees), the unlit albedo and the geometry in one grey, each framed on the part
// with its visible-footprint padding. triangles in mm; normal: the mating face's outward normal.
export function closeupSheet({title, triangles, normal, images = new Map(), tile = 320}) {
  const points = triangles.flatMap(t => t.vertices), heading = Math.abs(normal[1]) > 0.9 ? 0 : Math.atan2(normal[0], normal[2]);
  const from = (azimuthDeg, elevationDeg) => {
    const a = heading + (azimuthDeg * Math.PI) / 180, e = (elevationDeg * Math.PI) / 180;
    return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  };
  const views = [
    ['mating face', normal, Math.abs(normal[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0], {}],
    ['studio front-left', from(-45, 30), [0, 1, 0], {}], ['studio front-right', from(45, 30), [0, 1, 0], {}], ['studio back', from(225, 30), [0, 1, 0], {}],
    ['grazing', from(45, 8), [0, 1, 0], {}], ['albedo unlit', from(45, 30), [0, 1, 0], {shading: 'unlit'}], ['geometry', from(45, 30), [0, 1, 0], {uniformColor: GEOMETRY_GREY}]
  ].map(([name, direction, up, options]) => ({title: name, width: tile, height: tile, rgb: renderTriangles({triangles, camera: framing(points, direction, up, [tile, tile]), viewport: [tile, tile], images, background: PANEL.map(v => v / 255), ...options}).rgb}));
  const rows = [panelRow(views.slice(0, 4), 12), panelRow(views.slice(4), 12)], head = {width: rows[0].width, height: BAR_H + 12, rgb: Buffer.alloc(rows[0].width * (BAR_H + 12) * 3)};
  for (let p = 0; p < head.width * head.height; p++) head.rgb.set(p < head.width * BAR_H ? BAR : CANVAS, p * 3);
  drawText(head, title.slice(0, Math.floor((head.width - 16) / ADVANCE)), 8, (BAR_H - GLYPH_HEIGHT) / 2, CANVAS);
  const image = stack([head, ...rows]);
  return encodePng(image.width, image.height, image.rgb);
}

// The close-up of each component, on its first built instance, in the instance's own frame.
function closeups(objectFor, rows) {
  const seen = new Set(), sheets = [];
  for (const row of rows) {
    if (seen.has(row.component)) continue;
    seen.add(row.component);
    const {geometry, images} = objectFor(row.id);
    const node = geometry.byName.get('instance:' + row.id), frame = geometry.byName.get('interface:' + row.id), toLocal = invertRigid(node.world);
    const triangles = mmTriangles(geometry.subtree(node).flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(p => transformPoint(toLocal, p))})));
    const local = frame ? transformDirection(toLocal, transformDirection(frame.world, [0, 0, 1])) : [0, 1, 0];
    const png = closeupSheet({title: row.component + ' - ' + row.connector + ' - ' + row.id, triangles, normal: local.map(v => v / Math.hypot(...local)), images});
    sheets.push({file: closeupFile(row.component), png, component: row.component, instance: row.id});
  }
  return sheets;
}

// Contact sheets of PAIRS x ROWS instances each: the label (id, connector, labels), the model, the photo.
async function contactSheets(objectFor, rows, registrations, photoOf) {
  const sheets = [];
  for (let start = 0; start < rows.length; start += PAIRS * ROWS) {
    const batch = rows.slice(start, start + PAIRS * ROWS), height = PAD + Math.ceil(batch.length / PAIRS) * ROW_H;
    const image = {width: SHEET_W, height, rgb: Buffer.alloc(SHEET_W * height * 3, 235)};
    for (const [k, row] of batch.entries()) {
      const {geometry, images, accessory} = objectFor(row.id);
      const x0 = PAD + (k % PAIRS) * (PAIR_W + PAD), y0 = PAD + Math.floor(k / PAIRS) * ROW_H;
      const node = geometry.byName.get('instance:' + row.id), frame = geometry.byName.get('interface:' + row.id);
      const normal = [8, 9, 10].map(i => frame.world[i]);
      const registration = accessory ? registrations[row.placedOn] : comparedOn(row, normal, registrations);
      const text = (row.id + ' ' + row.connector + ' ' + row.position + '/' + row.shape).slice(0, Math.floor(PAIR_W / ADVANCE));
      drawText(image, text, x0, y0 + 2);
      const cells = registration ? pairCells(geometry, node, registration, await photoOf(registration), row.marks, images) : null;
      for (const [c, cell] of [0, 1].map(c => [c, cells?.[c]])) for (let j = 0; j < CELL; j++) {
        const at = ((y0 + LABEL + j) * SHEET_W + x0 + c * (CELL + 4)) * 3;
        if (cell) cell.copy(image.rgb, at, j * CELL * 3, (j + 1) * CELL * 3);
        else image.rgb.fill(200, at, at + CELL * 3);
      }
      if (!cells) drawText(image, 'NO REGISTERED PHOTO', x0 + 8, y0 + LABEL + CELL / 2);
    }
    sheets.push({file: sheetFile(sheets.length + 1), png: encodePng(image.width, image.height, image.rgb), instances: batch.map(r => r.id)});
  }
  return sheets;
}

// The model's embedded PNG textures, decoded for the renderer; a texture it cannot decode draws in its base colour.
function modelImages(geometry) {
  const images = new Map();
  for (const [index] of (geometry.gltf.images ?? []).entries()) {
    try {
      images.set(index, decodePng(geometry.imageBytes(index)));
    } catch {
      // not a PNG
    }
  }
  return images;
}

// part_render: the whole-part views (or those given), one comparison sheet per registered whole-part photo and pass,
// a close-up of each component and the contact sheets of every built instance (or of those given), into
// work/renders/, indexed in work/renders/index.json with the model they show. Given interfaces, only their sheets
// and close-ups.
export async function partRender(root, {interfaces = null, views = null}) {
  const job = await readJob(root), glb = await readFile(path.join(root, LAYOUT.glb)).catch(() => Promise.reject(Error(LAYOUT.glb + ' is missing; run part_build first')));
  const report = await json(path.join(root, LAYOUT.report)), geometry = readGeometry(glb), files = [], images = modelImages(geometry);
  const asset = await json(path.join(root, LAYOUT.asset)), accessoryFiles = await readAccessoryFiles(root, asset);
  const primary = {geometry, images}, owners = new Map(), accessoryViews = [];
  for (const entry of asset.accessories ?? []) {
    const loose = readGeometry(accessoryFiles.get(entry.glb)), textures = modelImages(loose);
    const object = {geometry: loose, images: textures, accessory: true};
    for (const id of entry.members) owners.set(id, object);
    if (interfaces || views) continue;
    const tris = mmTriangles(loose.nodes.flatMap(node => loose.triangles(node)));
    const viewport = [640, 480], camera = framing(tris.flatMap(t => t.vertices), [-0.6, 1, 0.55], [0, 1, 0], viewport);
    const file = LAYOUT.renders + '/accessories/' + entry.id + '.png';
    files.push({file, png: renderTriangles({triangles: tris, camera, viewport, images: textures}).png});
    accessoryViews.push({id: entry.id, file, sha256: entry.sha256});
  }
  const objectFor = id => owners.get(id) ?? primary;
  const rows = report.interfaces.filter(i => i.housing && (!interfaces || interfaces.includes(i.id)));
  for (const id of interfaces ?? []) if (!rows.some(r => r.id === id)) throw Error(LAYOUT.glb + ' has no built interface ' + id);
  const kinds = views ?? (interfaces ? [] : wholePartViews(job.part.kind));
  const meshes = geometry.nodes.filter(node => node.mesh !== null).map(node => ({node, triangles: mmTriangles(geometry.triangles(node))}));
  const triangles = meshes.flatMap(mesh => mesh.triangles);
  const frameBounds = job.part.kind === 'fan' ? (await json(path.join(root, LAYOUT.model))).bodyBoundsMm : undefined;
  if (kinds.length) for (const view of partViews({triangles, views: kinds, kind: job.part.kind, viewport: [1024, 1024], images, frameBounds})) files.push({file: viewFile(view.view, view.mode), png: view.png});
  if (job.part.kind === 'case' && views === null && interfaces === null) {
    const hidden = new Set();
    for (const id of asset.caseAssembly?.removablePanels ?? []) {
      const panel = geometry.byName.get('instance:' + id);
      if (panel) for (const node of geometry.subtree(panel)) hidden.add(node.index);
    }
    const visible = meshes.filter(mesh => !hidden.has(mesh.node.index)).flatMap(mesh => mesh.triangles);
    if (visible.length && visible.length < triangles.length) {
      const points = triangles.flatMap(t => t.vertices), viewport = [1024, 1024];
      for (const [view, direction] of [['interior', [-1, 0.31, 0.6]], ['service', [1, 0.27, -0.58]]]) {
        const camera = framing(points, direction, [0, 1, 0], viewport, 0.05);
        files.push({file: viewFile(view, 'beauty'), png: renderTriangles({triangles: visible, camera, viewport, images}).png});
      }
    }
  }
  const registrations = await readRegistrations(root), photos = new Map();
  const photoOf = async r => {
    if (!photos.has(r.sourceId)) photos.set(r.sourceId, decodePng(await sourceBytes(root, job.sources.find(s => s.id === r.sourceId))));
    return photos.get(r.sourceId);
  };
  const reviewPhoto = job.part.kind === 'gpu' && !interfaces
    ? (await import('../generators/gpu/review.mjs')).gpuReviewPhoto((await json(path.join(root, LAYOUT.part))).appearance, job.sources, registrations, report.appearance) : null;
  const compare = interfaces ? [] : await comparisonSheets(job, triangles, images, registrations, photoOf, reviewPhoto);
  const details = interfaces ? [] : (report.visualDetails ?? []).filter(i => i.housing);
  const close = closeups(objectFor, [...rows, ...details]), sheets = await contactSheets(objectFor, rows, registrations, photoOf);
  for (const {file, png} of [...files, ...compare, ...close, ...sheets]) await saveBytes(await confined(root, file, false), png);
  const index = {
    modelSha256: hash(glb), views: files.map(f => f.file), compare: compare.map(({file, sourceId, pass, layout}) => ({file, sourceId, pass, layout})),
    ...(reviewPhoto && {reviewPhoto}),
    ...(accessoryViews.length && {accessories: accessoryViews, accessoriesSha256: jsonDigest(asset.accessories)}),
    closeups: close.map(({file, component, instance}) => ({file, component, instance})), sheets: sheets.map(({file, instances}) => ({file, instances}))
  };
  await save(await confined(root, LAYOUT.renderIndex, false), index);
  return {modelSha256: index.modelSha256, views: files.length, compare: compare.length, closeups: close.length, sheets: sheets.length, folder: LAYOUT.renders, index: LAYOUT.renderIndex};
}

// ---- part_review ----

// A regenerated release starts a new budget and keeps its historical receipt numbers.
// A release already in review uses its recorded limit or the previous workflow's limit.
function reviewCycle(reviews, glb, assetSha256, hasAccessories) {
  const previousRelease = reviews.findLastIndex(r => r.verdict === 'ship' && !reviewMatches(r, glb, assetSha256, hasAccessories));
  const used = reviews.length - previousRelease - 1;
  return {round: used + 1, limit: used ? (reviews.at(-1).roundLimit ?? PREVIOUS_ROUNDS) : ROUNDS};
}


// The state the review and the status read: the report, whether it is current, and the model on disk.
async function current(root) {
  const [report, glb, assetBytes] = await Promise.all([
    json(path.join(root, LAYOUT.report)).catch(() => null),
    readFile(path.join(root, LAYOUT.glb)).then(hash, () => null),
    readFile(path.join(root, LAYOUT.asset)).catch(() => null)
  ]);
  const assetSha256 = assetBytes && hash(assetBytes);
  const legacyManifest = report && !report.assetSha256 ? await json(path.join(root, LAYOUT.manifest)).catch(() => null) : null;
  const builtAsset = report?.assetSha256 ?? legacyManifest?.outputs?.[LAYOUT.asset];
  let fresh = !!report && !!assetSha256 && builtAsset === assetSha256 &&
    report.modelSha256 === glb && report.inputs === await buildInputs(root);
  let accessoriesSha256;
  if (fresh) try {
    const asset = JSON.parse(assetBytes), files = await readAccessoryFiles(root, asset);
    if (files.size) accessoriesSha256 = jsonDigest(asset.accessories);
  } catch {
    fresh = false;
  }
  return {report, glb, assetSha256, accessoriesSha256, fresh};
}

const rendersMatch = (index, glb, accessoriesSha256) => index?.modelSha256 === glb && index.accessoriesSha256 === accessoriesSha256;

// part_review {by, verdict: ship | fix, issues, passes}: one review round by a reviewer who is not the job's author,
// bound to the current model.glb and asset.json, after part_render. passes: a decision on each comparison sheet part_render made,
// as img2threejs append_review.py records one per pass: [{sheet, decision: continue | refine, notes}]. On the final
// round the reviewer records ship with any remaining findings. The round's issues join report.json's
// knownIssues.
export const PASS_DECISIONS = ['continue', 'refine'];
export async function partReview(root, {by, verdict, issues = [], passes = []}) {
  const job = await readJob(root);
  if (by === job.author) throw Error(by + ' is the author of this job; the reviewer is another agent');
  if (!['ship', 'fix'].includes(verdict)) throw Error('verdict must be ship or fix');
  const {report, glb, assetSha256, accessoriesSha256, fresh} = await current(root);
  if (!fresh) throw Error('The build is missing or older than the job\'s files; the author runs part_build and part_render first');
  const rendered = await readJsonOr(path.join(root, LAYOUT.renderIndex), null);
  if (!rendersMatch(rendered, glb, accessoriesSha256)) throw Error('The renders are missing or show another model.glb or accessory set; the author runs part_render first');
  // An issue's instance is an instance or a look: a look's id or, in a batch, one of its numbered parts (report.json looks).
  const part = await json(path.join(root, LAYOUT.part)), ids = new Set([...(part.instances ?? []), ...(part.unplaced ?? []), ...(Array.isArray(part.looks) ? part.looks : []), ...(report.looks ?? [])].map(i => i?.id));
  for (const i of issues) if (!words(i?.issue) || !SEVERITIES.includes(i?.severity) || (i.instance !== undefined && !ids.has(i.instance)) || Object.keys(i).some(k => !['instance', 'issue', 'severity'].includes(k))) throw Error('issue ' + JSON.stringify(i) + ' needs issue, severity major|minor and, optionally, instance, an instance or look id of part.json');
  if (verdict === 'fix' && !issues.length) throw Error('A fix lists the issues to fix');
  const sheets = (rendered.compare ?? []).map(c => c.file);
  for (const p of passes) if (!sheets.includes(p?.sheet) || !PASS_DECISIONS.includes(p?.decision) || !words(p?.notes) || Object.keys(p).some(k => !['sheet', 'decision', 'notes'].includes(k))) throw Error('pass ' + JSON.stringify(p) + ' needs sheet (one of the comparison sheets: ' + sheets.join(', ') + '), decision ' + PASS_DECISIONS.join(' | ') + ' and notes');
  const undecided = sheets.filter(s => !passes.some(p => p.sheet === s));
  if (undecided.length) throw Error('Record a decision on each comparison sheet in passes: ' + undecided.join(', ') + ' has none');
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    const reviews = await readReviews(root), latest = reviews.at(-1);
    if (latest?.verdict === 'ship' && reviewMatches(latest, glb, assetSha256, !!accessoriesSha256)) {
      throw Error('This export already has a ship review.');
    }
    const {round, limit} = reviewCycle(reviews, glb, assetSha256, !!accessoriesSha256);
    if (verdict === 'fix' && round >= limit) throw Error('Round ' + limit + ' of ' + limit + ' is final. Record ship with any remaining issues.');
    const record = {round: reviews.length + 1, roundLimit: limit, by, verdict, issues, ...(passes.length ? {passes} : {}), modelSha256: glb, assetSha256};
    await save(path.join(root, LAYOUT.review), {reviews: [...reviews, record]});
    await save(path.join(root, LAYOUT.report), {...report, knownIssues: knownIssues(report.checks, [...reviews, record], glb, assetSha256)});
    return {round: record.round, verdict, issues: issues.length, bound: 'model.glb ' + glb.slice(0, 12), assetSha256, roundsLeft: Math.max(0, limit - round), done: verdict === 'ship'};
  });
}

// ---- part_status ----

const DOCUMENTS = ['manufacturer_manual', 'manufacturer_drawing', 'manufacturer_cad'];

// The spec's issues without building anything: each job model and its connector resolve, each instance is placed
// on a registered photo or cites its position. Also the connectors used, for the notes.
async function specIssues(root, roots, job, part, registrations) {
  const issues = [], connectors = new Map(), seen = new Set();
  for (const instance of part.instances ?? []) {
    // A relief is placed by its outline, so it needs no at.
    if (instance.at === undefined && !(MODEL_NAME.test(instance.component ?? '') && (await readJsonOr(path.join(root, componentFile(instance.component, 'component')), {})).relief)) issues.push(instance.id + ' has no at: place it, or list it under unplaced');
    else if (instance.at?.view !== undefined && !registrations[instance.at.view] && !Object.values(registrations).some(r => job.sources.find(s => s.id === r.sourceId)?.view === instance.at.view)) issues.push(instance.id + ' is placed on ' + instance.at.view + ', which is not registered: photo_register it');
    const key = variantKey(instance);
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      if (!MODEL_NAME.test(instance.component ?? '')) throw Error(instance.id + ' needs a component, the job model it places');
      const model = await json(path.join(root, componentFile(instance.component, 'component'))).catch(() => Promise.reject(Error('job model ' + instance.component + ' needs ' + componentFile(instance.component, 'component'))));
      if (!connectors.has(model.implements)) connectors.set(model.implements, await resolveConnector(roots, model.implements, root, job));
      const connector = connectors.get(model.implements), {params, issue} = effectiveParams(instance.component, model, connector, instance);
      if (issue) throw Error(issue);
      const iface = connectorInterface(connector, params);
      if (iface.issues.length || connector.schemaIssues.length) throw Error(connector.ref + ': ' + [...connector.schemaIssues, ...iface.issues][0]);
    } catch (e) {
      issues.push(e.message);
    }
  }
  return {issues, connectors: [...connectors.values()]};
}

// part_status: the phase (init, sources, spec, build, review, done), what is missing or failing and what to do
// next. Missing evidence is listed, never blocking; notes say what is worth knowing but asks nothing.
export async function partStatus(root, roots) {
  const result = phase => ({job: root, phase, done: phase === 'done'});
  let job;
  try {
    job = await readJob(root);
  } catch {
    return {...result('init'), next: 'part_init {job, kind, manufacturer, name, generator, author}'};
  }
  const sourceIssues = [];
  for (const source of job.sources) await sourceBytes(root, source).catch(e => sourceIssues.push(e.message));
  const photos = job.sources.filter(isPartPhoto), counts = {sources: job.sources.length, photos: photos.length};
  const documents = job.sources.some(s => DOCUMENTS.includes(s.kind));
  if (!documents || !photos.length || sourceIssues.length) return {...result('sources'), counts, missing: list([...sourceIssues, ...(documents ? [] : ['the exact part\'s manual or drawing']), ...(photos.length ? [] : ['manufacturer photos showing the whole part'])]), next: 'source_add the missing sources'};
  const part = await json(path.join(root, LAYOUT.part)).catch(() => null), knowledge = await json(path.join(root, LAYOUT.knowledge)).catch(() => null);
  const registrations = await readRegistrations(root), missing = [], INVENTORY = LAYOUT.part + ' inventory.complete is not true';
  if (!part) missing.push(LAYOUT.part + ' is missing or not JSON');
  else if (part.inventory?.complete !== true) missing.push(INVENTORY);
  if (!knowledge?.facts?.length) missing.push(LAYOUT.knowledge + ' has no facts');
  const spec = part ? await specIssues(root, roots, job, part, registrations) : {issues: [], connectors: []};
  missing.push(...spec.issues);
  // A whole-part photo no plane registers is compared on no sheet, so what only it shows (a graphics card's top edge)
  // is checked by nobody: say so. An angled photo registers on no plane.
  const notes = photos.filter(s => s.view && s.view !== 'angled' && !registrations[s.id]).map(s => s.id + ' (view ' + s.view + ') is registered on no plane, so no sheet compares it: photo_register it with target ' + REGISTRATION_TARGETS.join(', ').replace(/, (?=[^,]*$)/, ' or '));
  for (const c of spec.connectors) {
    // A relief is board-specific and never promoted, so it gets no promote note.
    if (c.origin === 'job' && c.standard?.kind === 'relief') continue;
    if (c.origin === 'job') notes.push('job connector ' + c.ref + ' is labelled estimated; library_promote it between batches if it is a real connector interface');
    else {
      const newest = (await libraryVersions(roots.libraryRoot, c.standard.id)).at(-1);
      if (newest > Number(parseRef(c.ref).version)) notes.push('a newer version ' + c.standard.id + '@' + newest + ' exists');
    }
  }
  const reviews = await readReviews(root);
  Object.assign(counts, {instances: part?.instances?.length ?? 0, placed: (part?.instances ?? []).filter(i => i.at !== undefined).length, registered: Object.keys(registrations).length, rounds: reviews.length});
  const withNotes = notes.length ? {notes: list(notes)} : {};
  if (missing.length) {
    const generator = await loadGenerator(roots.generatorsRoot, job.generator).catch(() => null);
    const points = part && typeof generator?.registrationPoints === 'function' ? generator.registrationPoints(part).filter(set => !Object.values(registrations).some(r => r.target === set.target && r.basis !== 'layout_drawing')) : [];
    const onlyInventory = missing.length === 1 && missing[0] === INVENTORY;
    if (onlyInventory) return {...result('spec'), counts, missing, ...withNotes, next: 'only inventory.complete: false is left: set it to true in ' + LAYOUT.part + ' once every part the inventory sources list is an instance or in unplaced, then part_build'};
    return {...result('spec'), counts, missing: list(missing), ...withNotes, ...(points.length ? {registrationPoints: points} : {}), next: 'write ' + LAYOUT.part + ', ' + LAYOUT.knowledge + ' and the job models (a connector the library lacks goes in ' + LAYOUT.connectors + '/), photo_register the photos, and give each instance at and rotationDeg'};
  }
  const {report, glb, assetSha256, accessoriesSha256, fresh} = await current(root);
  if (!fresh) return {...result('build'), counts, missing: [report ? LAYOUT.report + ' is older than the job\'s files' : 'no ' + LAYOUT.report], ...withNotes, next: 'part_build'};
  const failing = report.checks.filter(c => c.status === 'fail').flatMap(c => c.issues.map(i => c.id + ': ' + i)), latest = reviews.at(-1);
  const state = {counts, confidence: report.confidence.score, ...(failing.length ? {failing: list(failing)} : {}), knownIssues: report.knownIssues.length, ...withNotes};
  const reviewed = reviewMatches(latest, glb, assetSha256, !!accessoriesSha256);
  if (latest?.verdict === 'ship' && reviewed) {
    const reviewIssues = Object.fromEntries(SEVERITIES.map(s => [s, latest.issues.filter(i => i.severity === s).length]));
    return {...result('done'), ...state, reviewIssues, unknowns: report.unknowns.length, next: 'commit the job: git commit -- ' + path.relative(roots.repoRoot, root) + '; the commit is the release'};
  }
  const rendered = rendersMatch(await readJsonOr(path.join(root, LAYOUT.renderIndex), null), glb, accessoriesSha256);
  const {round, limit} = reviewCycle(reviews, glb, assetSha256, !!accessoriesSha256);
  const spent = round > limit;
  let next;
  if (latest?.verdict === 'fix' && reviewed && !spent) next = 'fix the reviewer\'s round ' + latest.round + ' issues, part_build and part_render, then the reviewer reviews round ' + round + ' of ' + limit;
  else if (!rendered) next = 'part_render, then dispatch the reviewer (agents/reviewer.md) for round ' + Math.min(round, limit) + ' of ' + limit;
  else if (spent) next = 'the reviewer records a final ship with the remaining known issues';
  else if (latest?.modelSha256 === glb && !reviewed) next = 'review the updated asset.json with the existing renders, then part_review for round ' + round + ' of ' + limit;
  else next = 'dispatch the reviewer (agents/reviewer.md) for round ' + round + ' of ' + limit + ': part_review {job, by, verdict, issues, passes}';
  if (round === limit) next += '. This is the final round. Record ship with any remaining issues.';
  return {...result('review'), ...state, ...(latest ? {latest: {round: latest.round, verdict: latest.verdict, issues: latest.issues.length, onCurrentModel: latest.modelSha256 === glb}} : {}), next};
}

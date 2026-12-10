// Photo registration (spec §4). An author marks at least four points of a photo whose board positions a cited,
// non-reconstruction source gives, and the tool fits the homography from board millimetres to photo pixels. An
// independent observer's unlabelled check points, marked before with photo_observe, then decide whether the
// registration is accepted. The fit, the projection and the refusals of crossed, mirrored or perspective points
// reuse the skill's generators/shared/appearance.mjs, which imports nothing. No three.js.
import {mkdir, readFile} from 'node:fs/promises';
import {confined, hash, save, withFileLock} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {SOURCE_ID, librarySources} from './sources.mjs';
import {readObservations, observationsOf} from './observations.mjs';
import {isLayoutDrawing, photoReceipt} from './photo.mjs';
import {independenceIssues, jobStamps, reconstructionIssues, stampIssues, stampOf} from './policies.mjs';
import {APPEARANCE_TARGETS, checkPointOrientation, homography, interpolationError, projectPoint, solve8} from '../generators/shared/appearance.mjs';
import {LAYOUT, registrationFile, registrationLock} from './paths.mjs';

export const REGISTRATION_DIR = LAYOUT.registrations;
export const INTERPOLATION_LIMIT_PX = 1;
export const CHECK_LIMIT_MM = 0.25, CHECK_LIMIT_MIN_PX = 2;
// A registration is cross-checked against at least this many of the observer's check-point marks.
export const MIN_CHECK_POINTS = 2;

const mul3 = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));

// A similarity that moves points to their centroid and scales their mean distance from it to sqrt(2) (Hartley).
function normalizer(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length, cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  const spread = points.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / points.length;
  const k = Math.SQRT2 / spread;
  return {forward: [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1], inverse: [1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1]};
}

// The homography from board mm to photo px (row-major, H[8] = 1) that fits every point pair. Four pairs give the
// exact homography of appearance.mjs; more give the least-squares fit on normalised coordinates. The first four
// pairs must be spread like appearance.mjs requires: no three on one line.
export function fitHomography(from, to) {
  if (from.length < 4 || from.length !== to.length) throw Error('registration needs at least four point pairs');
  const exact = homography(from.slice(0, 4), to.slice(0, 4));
  if (from.length === 4) return exact;
  const a = normalizer(from), b = normalizer(to);
  const n = (t, [x, y]) => [t[0] * x + t[1] * y + t[2], t[3] * x + t[4] * y + t[5]];
  const normal = Array.from({length: 8}, () => new Array(9).fill(0));
  for (let i = 0; i < from.length; i++) {
    const [x, y] = n(a.forward, from[i]), [u, v] = n(b.forward, to[i]);
    for (const [row, rhs] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) normal[r][c] += row[r] * row[c];
        normal[r][8] += row[r] * rhs;
      }
    }
  }
  // Undo the normalisation: H = B^-1 * H' * A, every matrix a row-major 3 x 3.
  const fitted = mul3(b.inverse, mul3([...solve8(normal), 1], a.forward));
  return fitted.map(value => value / fitted[8]);
}

// Millimetres per photo pixel at a board point: one over the square root of the area scale of the homography there.
export function mmPerPx(h, [x, z]) {
  const d = 0.5, [ax, ay] = projectPoint(h, [x - d, z]), [bx, by] = projectPoint(h, [x + d, z]), [cx, cy] = projectPoint(h, [x, z - d]), [ex, ey] = projectPoint(h, [x, z + d]);
  return 1 / Math.sqrt(Math.abs((bx - ax) * (ey - cy) - (by - ay) * (ex - cx)));
}

// The largest linear-interpolation error, in photo px, across the two triangles of the first four points: what a
// GPU would show if the board top were those two triangles. Above INTERPOLATION_LIMIT_PX the photo needs perspective.
export function quadInterpolationError(h, boardMm) {
  const corners = [0, 1, 2, 0, 2, 3].map(i => boardMm[i]);
  const positions = corners.flatMap(([x, z]) => [x, 0, z]);
  const uvs = corners.flatMap(p => projectPoint(h, p));
  return interpolationError(positions, uvs, null, 0, 6, (x, z) => projectPoint(h, [x, z]), {width: 1, height: 1});
}

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;

// Match each expected check point, mapped into the photo, with its nearest observation, and score the errors.
// checkPoints: [{name, boardMm}]; observations: [{id, imagePx}]. Each check point needs its own observation.
// Passes when there are at least two check points, every one is matched with its own observation, and the
// root-mean-square and the largest error are both within limitPx.
export function crossCheck({h, checkPoints, observations, limitPx}) {
  const points = checkPoints.map(({name, boardMm}) => {
    const expectedPx = projectPoint(h, boardMm);
    let best = null;
    for (const o of observations) {
      const errorPx = Math.hypot(o.imagePx[0] - expectedPx[0], o.imagePx[1] - expectedPx[1]);
      if (!best || errorPx < best.errorPx) best = {observationId: o.id, observedPx: o.imagePx, errorPx};
    }
    return {name, expectedPx: expectedPx.map(v => round(v)), observationId: best?.observationId ?? null, observedPx: best?.observedPx ?? null, errorPx: best ? round(best.errorPx) : null};
  });
  const firstUse = new Map(), shared = [];
  for (const p of points) {
    if (p.observationId === null) continue;
    if (firstUse.has(p.observationId)) shared.push({observationId: p.observationId, checkPoints: [firstUse.get(p.observationId), p.name]});
    else firstUse.set(p.observationId, p.name);
  }
  const matched = points.filter(p => p.errorPx !== null);
  const worst = matched.reduce((a, b) => (!a || b.errorPx > a.errorPx ? b : a), null);
  const rmsPx = matched.length ? round(Math.sqrt(matched.reduce((s, p) => s + p.errorPx ** 2, 0) / matched.length)) : null;
  const passed = checkPoints.length >= MIN_CHECK_POINTS && matched.length === points.length && !shared.length && rmsPx <= limitPx && worst.errorPx <= limitPx;
  return {points, shared, rmsPx, maxPx: worst?.errorPx ?? null, maxAt: worst?.name ?? null, limitPx: round(limitPx), passed};
}

// The kinds of the job receipts and library sources a registration cites: [{id, kind}]. Unknown IDs are issues.
async function citedSources(state, ids, roots) {
  const {entries, issues} = await librarySources(roots, ids.filter(id => id.startsWith('lib:')));
  const receipts = [...(state.sources ?? []).map(s => ({id: s.id, kind: s.kind})), ...[...entries].map(([id, entry]) => ({id, kind: entry.kind}))];
  for (const id of ids) if (!id.startsWith('lib:') && !receipts.some(r => r.id === id)) issues.push('Unknown source receipt ' + id);
  return {receipts, issues};
}

const point2 = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const text = v => typeof v === 'string' && v.trim() !== '';

// The problems of a list of registration points or check points, each {name, boardMm, sourceId, locator}, and with
// imagePx when withImage.
function pointIssues(list, label, withImage) {
  const issues = [], names = new Set();
  for (const [i, p] of list.entries()) {
    const where = label + '[' + i + ']';
    if (!text(p?.name)) issues.push(where + ': name must be a nonempty string');
    else if (names.has(p.name)) issues.push(where + ': duplicate name ' + p.name);
    names.add(p?.name);
    if (withImage && !point2(p?.imagePx)) issues.push(where + ': imagePx must be [x, y] in full-image pixels');
    if (!point2(p?.boardMm)) issues.push(where + ': boardMm must be [x, z] in millimetres');
    if (!text(p?.sourceId) || !text(p?.locator)) issues.push(where + ': boardMm needs a sourceId and a locator for where the source gives it');
  }
  return issues;
}

// A registration file and its sha256. Throws when it is missing, refused or made from other photo bytes.
export async function readRegistration(root, id, state) {
  if (typeof id !== 'string' || !SOURCE_ID.test(id)) throw Error('Registration ID ' + id + ' must match ' + SOURCE_ID);
  let bytes;
  try {
    bytes = await readFile(await confined(root, registrationFile(id)));
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Registration ' + id + ' is not in ' + REGISTRATION_DIR + '/; register the photo with photo_register');
    throw e;
  }
  const registration = JSON.parse(bytes.toString('utf8'));
  if (registration.status !== 'accepted') throw Error('Registration ' + id + ' is ' + registration.status + ', not accepted');
  const receipt = (state.sources ?? []).find(s => s.id === registration.sourceId);
  if (!receipt || receipt.sha256 !== registration.sourceSha256) throw Error('Registration ' + id + ' was made from other bytes of ' + registration.sourceId + '; register the current photo');
  if (isLayoutDrawing(receipt) !== (registration.basis === LAYOUT_DRAWING)) throw Error('Registration ' + id + (isLayoutDrawing(receipt) ? ' registers the layout drawing ' + registration.sourceId + ' but does not record it' : ' records a layout drawing, but ' + registration.sourceId + ' is not one') + '; register it again with photo_register');
  if (registration.basis !== undefined && ![LAYOUT_DRAWING, UNCHECKED].includes(registration.basis)) throw Error('Registration ' + id + ' records basis ' + registration.basis + ', which photo_register never writes; register it again with photo_register');
  if ((registration.basis === UNCHECKED) !== (registration.crossCheck?.status === 'not_assessable')) throw Error('Registration ' + id + ' must record basis ' + UNCHECKED + ' exactly when its cross-check is not assessable; register it again with photo_register');
  return {registration, sha256: hash(bytes)};
}

// The four board points of a registration and their fitted photo points: the exact registration a generator view
// takes, which reproduces the fitted homography.
export const registrationQuad = registration => {
  const boardMm = registration.points.slice(0, 4).map(p => p.boardMm);
  return {boardMm, imagePx: boardMm.map(p => projectPoint(registration.homography, p))};
};

// The check-point subject photo_register cross-checks by default: the mounting holes on a top photo, the corners of
// the rear I/O aperture on a rear photo (generators/motherboard/kind-rules.mjs checkPoints).
export const DEFAULT_CHECK_SUBJECT = {top: 'mounting-hole', rear: 'io-aperture-corner'};
// The basis a registration of a layout drawing records: placement_measure on it places only an instance every photo
// hides, and photo_measure refuses it, since a layout drawing is not to scale.
export const LAYOUT_DRAWING = 'layout_drawing';
// The basis of a photo registration accepted without the blind cross-check, because there are no check points to
// mark: the kind rules give none for its view, or the observer recorded them hidden on that photo. What is measured
// through it is capped one tier lower.
export const UNCHECKED = 'unchecked';

// Why a registration with no check points is accepted without the blind cross-check, or null when it must be checked.
// kindSet: the kind rules' check-point set for the target view, {subject, count}, null when they give none, or
// undefined when the caller does not know (then check points are required). observed: the observer's records of the
// set's subject on the photo.
function uncheckedReason({kindSet, target, sourceId, observed}) {
  if (kindSet === undefined) return null;
  if (kindSet === null) return 'the kind rules give no check points for the ' + target + ' view';
  const marked = observed.filter(o => o.imagePx).length, hidden = observed.filter(o => o.hidden !== undefined).length;
  const accounted = kindSet.count ? marked + hidden >= kindSet.count : hidden > 0;
  return marked < MIN_CHECK_POINTS && accounted ? 'the observer recorded the ' + kindSet.subject + ' check points hidden on ' + sourceId : null;
}

// photo_register: fit, check and write evidence/registrations/<id>.json (paths.mjs). sourceId is a PNG photo, or a
// layout drawing (photo.mjs isLayoutDrawing), which is registered on the top view only. With no checkPoints, a photo
// is accepted without the blind cross-check only when there are no check points to mark (uncheckedReason), and it
// records basis UNCHECKED; otherwise a registration whose check points miss is refused.
export async function photoRegister(root, {id, sourceId, target, points, checkPoints = [], checkSubject, kindSet, author, session}, roots) {
  if (!SOURCE_ID.test(id)) throw Error('Registration ID ' + id + ' must match ' + SOURCE_ID);
  if (!APPEARANCE_TARGETS.includes(target)) throw Error('target must be ' + APPEARANCE_TARGETS.join(' or '));
  if (points.length < 4) throw Error('Registration ' + id + ' needs at least four points');
  checkSubject ??= kindSet?.subject ?? DEFAULT_CHECK_SUBJECT[target];
  const stamp = stampOf({agent: author, session}, 'author');
  const {state, receipt, bytes, drawing} = await photoReceipt(root, sourceId);
  if (drawing && target !== 'top') throw Error(sourceId + ' is a layout drawing, a top view of the board; register it with target top');
  let unchecked = null;
  if (checkPoints.length < MIN_CHECK_POINTS) {
    const observed = observationsOf(await readObservations(root), {sourceId, sourceSha256: receipt.sha256, subject: checkSubject});
    unchecked = checkPoints.length || drawing ? null : uncheckedReason({kindSet, target, sourceId, observed});
    if (!unchecked) throw Error('Registration ' + id + ' needs at least two check points' + (kindSet ? ': the kind rules give ' + kindSet.subject + ' check points for the ' + target + ' view, and the observer marked ' + observed.filter(o => o.imagePx).length + ' on ' + sourceId + '; give checkPoints where the cited source puts them' : drawing ? ': a layout drawing is registered only against the observer\'s check points' : ''));
  }
  const ids = [...new Set([...points, ...checkPoints].map(p => p?.sourceId).filter(text))];
  const cited = await citedSources(state, ids, roots);
  const issues = [
    ...stampIssues(stamp, 'author'),
    ...pointIssues(points, 'points', true),
    ...pointIssues(checkPoints, 'checkPoints', false),
    ...cited.issues,
    ...reconstructionIssues(ids, cited.receipts, 'Registration ' + id)
  ];
  if (issues.length) throw Error(issues.join('; '));
  const boardMm = points.map(p => p.boardMm), imagePx = points.map(p => p.imagePx);
  checkPointOrientation(boardMm.slice(0, 4), imagePx.slice(0, 4));
  const h = fitHomography(boardMm, imagePx);
  if (boardMm.some(([x, z]) => h[6] * x + h[7] * z + h[8] <= 0)) throw Error('registration flips the board');
  const interpolationPx = quadInterpolationError(h, boardMm);
  if (interpolationPx > INTERPOLATION_LIMIT_PX) throw Error('Registration ' + id + ' needs perspective: linear interpolation across its points is off by ' + interpolationPx.toFixed(1) + ' px (limit ' + INTERPOLATION_LIMIT_PX + ' px); register a rectified or orthographic photo');
  const centre = [boardMm.reduce((s, p) => s + p[0], 0) / boardMm.length, boardMm.reduce((s, p) => s + p[1], 0) / boardMm.length];
  const scale = mmPerPx(h, centre), limitPx = Math.max(CHECK_LIMIT_MIN_PX, CHECK_LIMIT_MM / scale);
  const {width, height} = imageInfo(bytes);
  await mkdir(await confined(root, REGISTRATION_DIR, false), {recursive: true});
  return withFileLock(await confined(root, registrationLock(id), false), 'Registration ' + id + ' is locked; retry', async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const file = await confined(root, registrationFile(id), false);
    if (await readFile(file).then(() => true, e => (e.code === 'ENOENT' ? false : Promise.reject(e)))) throw Error('Registration ' + id + ' already exists; registrations never change, so register under a new id');
    if (unchecked) {
      const registration = {
        id, sourceId, sourceSha256: receipt.sha256, image: {width, height}, target, basis: UNCHECKED,
        points, homography: h, mmPerPx: round(scale, 6),
        residualsPx: points.map(p => ({name: p.name, px: round(Math.hypot(...projectPoint(h, p.boardMm).map((v, k) => v - p.imagePx[k])))})),
        interpolationErrorPx: round(interpolationPx),
        crossCheck: {subject: checkSubject, status: 'not_assessable', reason: unchecked},
        author: stamp,
        status: 'accepted'
      };
      await save(file, registration);
      return registration;
    }
    const observed = observationsOf(await readObservations(root), {sourceId, sourceSha256: receipt.sha256, subject: checkSubject}).filter(o => o.imagePx);
    if (!observed.length) throw Error('Registration ' + id + ' has no ' + checkSubject + ' observations of ' + sourceId + '; an observer marks them with photo_observe first');
    const check = crossCheck({h, checkPoints, observations: observed, limitPx});
    if (check.shared.length) throw Error('Registration ' + id + ' matches ' + check.shared[0].observationId + ' to both ' + check.shared[0].checkPoints.join(' and ') + '; each check point needs its own observation');
    if (!check.passed) throw Error('Registration ' + id + ' misses its check points: RMS ' + check.rmsPx.toFixed(1) + ' px, max ' + check.maxPx.toFixed(1) + ' px at ' + check.maxAt + ' (limit ' + check.limitPx.toFixed(1) + ' px)');
    const usedIds = new Set(check.points.map(p => p.observationId));
    const observers = [...new Map(observed.filter(o => usedIds.has(o.id)).map(o => [o.observer.id + '/' + o.observer.session, o.observer])).values()];
    const registration = {
      id, sourceId, sourceSha256: receipt.sha256, image: {width, height}, target, ...(drawing ? {basis: LAYOUT_DRAWING} : {}),
      points, homography: h, mmPerPx: round(scale, 6),
      residualsPx: points.map(p => ({name: p.name, px: round(Math.hypot(...projectPoint(h, p.boardMm).map((v, k) => v - p.imagePx[k])))})),
      interpolationErrorPx: round(interpolationPx),
      crossCheck: {subject: checkSubject, observers, checkPoints, ...check},
      author: stamp,
      status: 'accepted'
    };
    await save(file, registration);
    return registration;
  });
}

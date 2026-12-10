// Placement measurement (spec §5) and the rules for citing it (decisions D3 and D9). An author marks the four corners
// of a housing in a registered photo; the tool maps them to board millimetres through the registration and records the
// centre, the long-axis angle, the size and the uncertainty. part_build then checks every instance position against
// its measurement. A position that is neither measured nor dimensioned by a kind rule is a measured-gate issue, and
// a measured position is T0. No three.js.
import {mkdir} from 'node:fs/promises';
import {confined, json, save, withFileLock} from './job-files.mjs';
import {LAYOUT_DRAWING, UNCHECKED, mmPerPx, readRegistration} from './registration.mjs';
import {hiddenIssues, hiddenRecords, housingSubject, readObservations} from './observations.mjs';
import {observablePhotoReceipts} from './photo.mjs';
import {independenceIssues, jobStamps, stampIssues, stampOf} from './policies.mjs';
import {invertRigid, transformPoint} from './transform.mjs';
import {onPlane, projectPoint} from '../generators/shared/appearance.mjs';
import {LAYOUT, dimensionFile} from './paths.mjs';

export const PLACEMENTS_FILE = LAYOUT.placements;
export const POSITION_TOLERANCE_MM = 0.01, ROTATION_TOLERANCE_DEG = 0.01;
export const MARKING_UNCERTAINTY_PX = 1;
const INSTANCE_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;
const mod = (value, m) => ((value % m) + m) % m;
// The angle between two axis directions, in degrees from 0 to 90: axes have no sign, so 0° and 180° are the same.
export const axisDifference = (a, b) => Math.abs(mod(a - b + 90, 180) - 90);

// The inverse of a homography, row-major with H[8] = 1.
export function invertHomography(h) {
  const [a, b, c, d, e, f, g, k, l] = h;
  const inverse = [e * l - f * k, c * k - b * l, b * f - c * e, f * g - d * l, a * l - c * g, c * d - a * f, d * k - e * g, b * g - a * k, a * e - b * d];
  if (Math.abs(inverse[8]) < 1e-15) throw Error('registration homography cannot be inverted');
  return inverse.map(v => v / inverse[8]);
}

// The housing a photo shows between four corners [x, y] in order: its corners and centre on the target plane in mm,
// the long-axis angle modulo 180 (null when the sides are equal within the uncertainty, as for a round hole), the
// two side lengths, and the uncertainty of a marked point combined with the registration RMS.
export function measureCorners(registration, cornersPx) {
  const area = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const turns = [0, 1, 2, 3].map(i => area(cornersPx[i], cornersPx[(i + 1) % 4], cornersPx[(i + 2) % 4]));
  if (!(turns.every(t => t > 0) || turns.every(t => t < 0))) throw Error('cornersPx must be the four housing corners in order around the housing, with no three on one line');
  const toMm = invertHomography(registration.homography);
  const cornersMm = cornersPx.map(p => projectPoint(toMm, p));
  const centreMm = [0, 1].map(k => cornersMm.reduce((s, p) => s + p[k], 0) / 4);
  const side = (i, j) => [cornersMm[j][0] - cornersMm[i][0], cornersMm[j][1] - cornersMm[i][1]];
  const [s01, s12, s32, s03] = [side(0, 1), side(1, 2), side(3, 2), side(0, 3)];
  const along = [(s01[0] + s32[0]) / 2, (s01[1] + s32[1]) / 2], across = [(s12[0] + s03[0]) / 2, (s12[1] + s03[1]) / 2];
  const [long, short] = Math.hypot(...along) >= Math.hypot(...across) ? [along, across] : [across, along];
  const lengthMm = Math.hypot(...long), widthMm = Math.hypot(...short);
  const scale = mmPerPx(registration.homography, centreMm);
  const uncertaintyMm = scale * Math.hypot(MARKING_UNCERTAINTY_PX, registration.crossCheck?.rmsPx ?? 0);
  // A board axis (x, z) is at angle a when it points along (cos a, -sin a): the direction local +x takes at rotationDeg a.
  const axisDeg = lengthMm - widthMm > 2 * uncertaintyMm ? round(mod(Math.atan2(-long[1], long[0]) * 180 / Math.PI, 180)) : null;
  return {
    cornersMm: cornersMm.map(p => p.map(v => round(v))), centreMm: centreMm.map(v => round(v)), axisDeg,
    lengthMm: round(lengthMm), widthMm: round(widthMm), mmPerPx: round(scale, 6), uncertaintyMm: round(uncertaintyMm),
    axisUncertaintyDeg: axisDeg === null ? null : round(Math.atan2(2 * uncertaintyMm, lengthMm) * 180 / Math.PI)
  };
}

// The placement measurements of a job, oldest first. A job with no measurements file has none.
export async function readPlacements(root) {
  let file;
  try {
    file = await confined(root, PLACEMENTS_FILE);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return (await json(file)).placements ?? [];
}

// placement_measure: append one stamped measurement to evidence/measurements/placements.json (paths.mjs).
export async function placementMeasure(root, {interfaceId, registrationId, cornersPx, heightMm, author, session}) {
  if (!INSTANCE_ID.test(interfaceId)) throw Error('interfaceId must match ' + INSTANCE_ID);
  if (heightMm !== undefined && !(heightMm > 0)) throw Error('heightMm must be a positive number of millimetres');
  const stamp = stampOf({agent: author, session}, 'author');
  const stampProblems = stampIssues(stamp, 'author');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const state = await json(await confined(root, LAYOUT.workflow));
  const {registration, sha256} = await readRegistration(root, registrationId, state);
  const {width, height} = registration.image;
  for (const [x, y] of cornersPx) if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error('cornersPx [' + x + ', ' + y + '] lies outside the ' + width + ' x ' + height + ' px photo');
  const measured = measureCorners(registration, cornersPx);
  const drawing = registration.basis === LAYOUT_DRAWING, unchecked = registration.basis === UNCHECKED;
  // A layout drawing is not to scale: it places only an instance the observer recorded hidden on every PNG photo.
  const hidden = async () => {
    if (!drawing) return;
    const issues = hiddenIssues(await readObservations(root), await observablePhotoReceipts(root, state), interfaceId);
    if (issues.length) throw Error(registrationId + ' registers the layout drawing ' + registration.sourceId + ', which places only an instance every photo hides: ' + issues.join('; ') + '; measure ' + interfaceId + ' on a photo instead');
  };
  const independent = async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    await hidden();
  };
  // A failed measurement writes nothing (spec §10): every check runs before the directory is made, and again under the lock.
  await independent();
  await mkdir(await confined(root, LAYOUT.measurements, false), {recursive: true});
  return withFileLock(await confined(root, LAYOUT.placementsLock, false), 'The placement measurements of ' + root + ' are locked; retry', async () => {
    await independent();
    const placements = await readPlacements(root);
    const entry = {
      id: 'pm-' + (placements.length + 1), interfaceId, registrationId, registrationSha256: sha256,
      sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, target: registration.target,
      cornersPx, ...measured, ...(heightMm !== undefined ? {heightMm} : {}), ...(registration.basis ? {basis: registration.basis} : {}),
      method: 'The four housing corners marked on ' + registration.sourceId + ' and mapped to board mm through registration ' + registrationId + '; the centre is their mean, the axis the longer pair of opposite sides, and the uncertainty ' + MARKING_UNCERTAINTY_PX + ' px of marking combined with the registration RMS of ' + (registration.crossCheck?.rmsPx ?? 0) + ' px'
        + (drawing ? '; ' + registration.sourceId + ' is a layout drawing, a lower-grade source that is not to scale, so the instance is hidden in every photo and placed from it' : '')
        + (unchecked ? '; registration ' + registrationId + ' was accepted without the blind cross-check (' + registration.crossCheck.reason + '), so the position is capped one tier lower' : ''),
      author: stamp
    };
    await save(await confined(root, PLACEMENTS_FILE, false), {placements: [...placements, entry]});
    return entry;
  });
}

// Photo measurement (spec §7.3): one distance between two points of a registered photo, each read off a photo_crop
// crop. Each end carries the marking uncertainty combined with the registration RMS, so the distance carries √2 times
// that. A job model cites the record as look.<name>.measurement; a standard cites it as a physical_measurement
// library source after library_source_import, at T1.
export const DIMENSIONS_DIR = LAYOUT.dimensions;
const MEASUREMENT_NAME = /^[a-z0-9][a-z0-9-]*$/;

// photo_measure: write evidence/measurements/dimensions/<name>.json once (paths.mjs); a measurement never changes.
export async function photoMeasure(root, {registrationId, aPx, bPx, name, note, author, session}) {
  if (typeof name !== 'string' || !MEASUREMENT_NAME.test(name)) throw Error('name must be lowercase letters, digits and dashes, such as sata-housing-length');
  if (typeof note !== 'string' || !note.trim()) throw Error('note must say what was measured');
  const stamp = stampOf({agent: author, session}, 'author');
  const stampProblems = stampIssues(stamp, 'author');
  if (stampProblems.length) throw Error(stampProblems.join('; '));
  const state = await json(await confined(root, LAYOUT.workflow));
  const {registration, sha256} = await readRegistration(root, registrationId, state);
  if (registration.basis === LAYOUT_DRAWING) throw Error(registrationId + ' registers the layout drawing ' + registration.sourceId + ', which is not to scale; measure dimensions on a registered photo');
  const {width, height} = registration.image;
  for (const [label, [x, y]] of [['aPx', aPx], ['bPx', bPx]]) if (!(x >= 0 && y >= 0 && x <= width && y <= height)) throw Error(label + ' [' + x + ', ' + y + '] lies outside the ' + width + ' x ' + height + ' px photo');
  if (aPx[0] === bPx[0] && aPx[1] === bPx[1]) throw Error('aPx and bPx are the same point; mark the two ends of the distance');
  const toMm = invertHomography(registration.homography);
  const [aMm, bMm] = [aPx, bPx].map(p => projectPoint(toMm, p));
  const scale = mmPerPx(registration.homography, [(aMm[0] + bMm[0]) / 2, (aMm[1] + bMm[1]) / 2]);
  const rmsPx = registration.crossCheck?.rmsPx ?? 0;
  const file = dimensionFile(name);
  const writable = async () => {
    const independence = independenceIssues(stamp, await jobStamps(root));
    if (independence.length) throw Error(independence.join('; '));
    const present = await confined(root, file).then(() => true, e => (e.code === 'ENOENT' ? false : Promise.reject(e)));
    if (present) throw Error(file + ' already exists; a measurement never changes, so measure again under a new name');
  };
  // A failed measurement writes nothing (spec §10): every check runs before the directory is made, and again under the lock.
  await writable();
  await mkdir(await confined(root, DIMENSIONS_DIR, false), {recursive: true});
  return withFileLock(await confined(root, LAYOUT.dimensionsLock, false), 'The dimension measurements of ' + root + ' are locked; retry', async () => {
    await writable();
    const record = {
      name, registrationId, registrationSha256: sha256, sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, target: registration.target,
      aPx, bPx, aMm: aMm.map(v => round(v)), bMm: bMm.map(v => round(v)), distanceMm: round(Math.hypot(bMm[0] - aMm[0], bMm[1] - aMm[1])),
      uncertaintyMm: round(scale * Math.hypot(MARKING_UNCERTAINTY_PX, rmsPx) * Math.SQRT2), mmPerPx: round(scale, 6), note,
      // Measured through a registration accepted without the blind cross-check: a job model citing it takes one tier lower.
      ...(registration.basis === UNCHECKED ? {basis: UNCHECKED} : {}),
      method: 'Two ends marked on ' + registration.sourceId + ' and mapped to board mm through registration ' + registrationId + '; the uncertainty is √2 times ' + MARKING_UNCERTAINTY_PX + ' px of marking combined with the registration RMS of ' + rmsPx + ' px, at the mm per px of the midpoint' + (registration.basis === UNCHECKED ? '; registration ' + registrationId + ' was accepted without the blind cross-check (' + registration.crossCheck.reason + '), so the measurement is capped one tier lower' : ''),
      author: stamp
    };
    await save(await confined(root, file, false), record);
    return {file, ...record};
  });
}

// The long axis of a built instance in its own frame, 'x' or 'z', whichever its vertices extend further along. It is
// read from the instance node of model.glb, so it is the job model's footprint whatever part.json now says.
function footprintAxis(geometry, id) {
  const node = geometry.byName.get('instance:' + id);
  const points = node ? geometry.subtree(node).flatMap(n => geometry.vertices(n)) : [];
  if (!points.length) return null;
  const inverse = invertRigid(node.world);
  const local = points.map(p => transformPoint(inverse, p));
  const extent = k => local.reduce((hi, p) => Math.max(hi, p[k]), -Infinity) - local.reduce((lo, p) => Math.min(lo, p[k]), Infinity);
  return extent(0) >= extent(2) ? 'x' : 'z';
}

// The placement citing rules, for buildGates. kindRuled: the instance IDs a kind rule measures. Returns
// {issues, failed, drawn, unchecked, unknowns}: a failed placement counts as T0, and issues fail the measured gate;
// drawn lists the instances placed from the layout drawing that every PNG photo still hides; unchecked gives, by
// instance ID, why its position is not assessable on a cross-checked photo: it was measured through a registration
// accepted without the blind cross-check; unknowns lists the unplaced instances whose housing the observer has not
// yet looked for on every PNG photo. Each of the last three is given only when it has entries.
export async function placementIssues({root, state, resolved, geometry, kindRuled}) {
  const issues = [], failed = new Set(), drawn = new Set(), unchecked = {}, unknowns = [];
  let recorded = [], observations = null;
  try {
    recorded = await readPlacements(root);
  } catch (e) {
    issues.push(PLACEMENTS_FILE + ' cannot be read: ' + e.message);
  }
  const placements = new Map(recorded.map(p => [p.id, p]));
  const registrations = new Map();
  // A registration's sha256 and record, or the reason it cannot be read.
  const registrationSha = async id => {
    if (!registrations.has(id)) registrations.set(id, await readRegistration(root, id, state).then(r => ({sha256: r.sha256, registration: r.registration}), e => ({error: e.message})));
    return registrations.get(id);
  };
  const observed = async () => (observations ??= await readObservations(root).catch(e => (issues.push(LAYOUT.observations + ' cannot be read: ' + e.message), [])));
  let photos = null;
  const observable = async () => (photos ??= await observablePhotoReceipts(root, state));
  // An instance left unplaced (part.json unplaced) holds only while every PNG photo hides it: a photo that shows it is
  // a check that ran and failed, and one with no record yet is pending for the observer.
  for (const entry of resolved.part.unplaced ?? []) {
    const {shownOn, unrecorded} = hiddenRecords(await observed(), await observable(), entry.id);
    if (shownOn.length) issues.push(entry.id + ' is left unplaced as hidden in every photo, but the observer marked "' + housingSubject(entry.id) + '" on ' + shownOn.join(', ') + ', so that photo shows it: place it there with placement_measure and model it');
    else if (unrecorded.length) unknowns.push(entry.id + ' housing on ' + unrecorded.join(', ') + ' not observed');
  }
  for (const instance of resolved.part.instances) {
    const fail = message => {
      issues.push(instance.id + ' ' + message);
      failed.add(instance.id);
    };
    const position = instance.evidence?.position ?? {};
    if (position.measurementId === undefined) {
      if (!kindRuled.has(instance.id)) fail('position has no placement measurement; measure it with placement_measure, or cite a kind rule\'s standard');
      continue;
    }
    const m = placements.get(position.measurementId);
    if (!m) {
      fail('position cites placement measurement ' + position.measurementId + ', which is not in ' + PLACEMENTS_FILE);
      continue;
    }
    if (m.interfaceId !== instance.id) {
      fail('position cites placement measurement ' + m.id + ', which measures ' + m.interfaceId);
      continue;
    }
    const registration = await registrationSha(m.registrationId);
    if (registration.error) {
      fail('placement measurement ' + m.id + ' cites registration ' + m.registrationId + ', which cannot be read: ' + registration.error);
      continue;
    }
    if (registration.sha256 !== m.registrationSha256) {
      fail('placement measurement ' + m.id + ' was made on another version of registration ' + m.registrationId + '; measure it again');
      continue;
    }
    if (position.tier !== 'T0') fail('position is measured on a photo, so its tier is T0, not ' + position.tier);
    // A placement from the layout drawing holds only while every PNG photo still hides the instance.
    if (m.basis === LAYOUT_DRAWING) {
      const shown = hiddenIssues(await observed(), await observable(), instance.id);
      if (shown.length) fail('is placed from the layout drawing ' + m.sourceId + ', which places only an instance every photo hides: ' + shown.join('; ') + '; measure it on a photo with placement_measure');
      else drawn.add(instance.id);
    }
    if (m.basis === UNCHECKED) unchecked[instance.id] = 'measured through registration ' + m.registrationId + ', accepted without the blind cross-check: ' + (registration.registration.crossCheck?.reason ?? 'no check points');
    const planar = onPlane(m.target, instance.placement.positionMm);
    const offset = Math.hypot(planar[0] - m.centreMm[0], planar[1] - m.centreMm[1]);
    if (offset > POSITION_TOLERANCE_MM) fail('position ' + (m.target === 'rear' ? '(z, -y)' : '(x, z)') + ' [' + planar.map(v => round(v)).join(', ') + '] is ' + offset.toFixed(4) + ' mm from placement measurement ' + m.id + ' centre [' + m.centreMm.join(', ') + '] (tolerance ' + POSITION_TOLERANCE_MM + ' mm)');
    if (m.target === 'top' && m.axisDeg !== null && geometry) {
      const axis = footprintAxis(geometry, instance.id);
      if (!axis) fail('has no instance node in model.glb to measure its long axis');
      else {
        const turn = axis === 'x' ? 0 : 90;
        const tolerance = Math.max(ROTATION_TOLERANCE_DEG, m.axisUncertaintyDeg);
        if (axisDifference(instance.placement.rotationDeg - turn, m.axisDeg) > tolerance) {
          const expected = mod(m.axisDeg + turn, 180);
          fail('rotation ' + instance.placement.rotationDeg + '° does not match placement measurement ' + m.id + ': its long axis (local ' + axis + ') is at ' + m.axisDeg + '° ± ' + tolerance + '°, so rotationDeg is ' + round(expected, 2) + ' or ' + round(expected + 180, 2));
        }
      }
    }
  }
  const placed = [...drawn].filter(id => !failed.has(id));
  return {issues, failed: [...failed], ...(placed.length ? {drawn: placed} : {}), ...(Object.keys(unchecked).length ? {unchecked} : {}), ...(unknowns.length ? {unknowns} : {})};
}

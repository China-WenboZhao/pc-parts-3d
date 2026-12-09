// The landmark gate (spec §6.3). A landmark is a visibly asymmetric point of a component, such as a missing contact
// or a key. The gate places each landmark on the board with the instance placement, maps it into every registered
// photo of its view, and compares it with the latest blind observation of it there. When the observation misses, it
// tries the 180° turn about the instance's vertical axis and the mirrored contact numbering, and names whichever
// matches. Like every gate it never throws: an unreadable file is an issue. No three.js.
import {readdir} from 'node:fs/promises';
import {confined} from './job-files.mjs';
import {componentLandmarks} from './library.mjs';
import {placementMatrix} from './measured-checks.mjs';
import {transformPoint} from './transform.mjs';
import {OBSERVATIONS_FILE, observationsOf, readObservations} from './observations.mjs';
import {REGISTRATION_DIR, mmPerPx, readRegistration} from './registration.mjs';
import {projectPoint} from '../../../generators/shared/appearance.mjs';

export const LANDMARK_LIMIT_MIN_PX = 3;
// What the observer marked, by landmark kind, for the messages.
const SEEN_AS = {missing_contact: 'gap', contact: 'contact', key: 'key', latch: 'latch', polarizing_wall: 'polarizing wall', notch: 'notch'};

// A board point [x, y, z] on a registration's target plane: (x, z) for the top, (z, -y) for the rear.
export const onPlane = (target, [x, y, z]) => (target === 'rear' ? [z, -y] : [x, z]);

// The board points of one landmark: as modelled, turned 180° about the instance's vertical axis, and with the contact
// numbering mirrored, which reflects the landmark across the long axis of the component outline (local x or z,
// whichever is longer) through the outline centre.
export function landmarkPoints(placement, landmark, outlineMm) {
  const place = (point, rotationDeg = placement.rotationDeg) => transformPoint(placementMatrix({...placement, rotationDeg}), point);
  const centre = [0, 1, 2].map(k => (outlineMm.min[k] + outlineMm.max[k]) / 2);
  const longX = outlineMm.max[0] - outlineMm.min[0] >= outlineMm.max[2] - outlineMm.min[2];
  const [x, y, z] = landmark.localMm;
  const mirrored = longX ? [x, y, 2 * centre[2] - z] : [2 * centre[0] - x, y, z];
  return {modelled: place(landmark.localMm), turned: place(landmark.localMm, placement.rotationDeg + 180), mirrored: place(mirrored)};
}

// One landmark against the latest observation of "<interfaceId> <landmark id>" on each registered photo of its view.
// registrations: [{id, registration}]. The limit is max(3 px, toleranceMm / mm-per-px at the landmark).
// Returns {status: 'pass' | 'fail' | 'unknown', issues, unknowns}: any miss fails; a hit that cannot be told from a
// turned or mirrored position is unknown (ambiguous); otherwise a hit passes; a landmark with no registered photo,
// no observation or only hidden observations is unknown.
export function judgeLandmark({interfaceId, landmark, points, registrations, observations}) {
  const subject = interfaceId + ' ' + landmark.id, named = interfaceId + ' landmark ' + landmark.id;
  const views = registrations.filter(r => r.registration.target === landmark.view);
  if (!views.length) return {status: 'unknown', issues: [], unknowns: [named + ' has no registered ' + landmark.view + ' photo; register one with photo_register']};
  const issues = [], hidden = [], ambiguous = [];
  let hit = false;
  for (const {registration} of views) {
    const seen = observationsOf(observations, {sourceId: registration.sourceId, sourceSha256: registration.sourceSha256, subject}).at(-1);
    if (!seen) continue;
    if (seen.hidden !== undefined) {
      hidden.push(named + ' is hidden on ' + registration.sourceId + ': ' + seen.hidden);
      continue;
    }
    const plane = point => onPlane(registration.target, point);
    const limitPx = Math.max(LANDMARK_LIMIT_MIN_PX, landmark.toleranceMm / mmPerPx(registration.homography, plane(points.modelled)));
    const offPx = point => {
      const [u, v] = projectPoint(registration.homography, plane(point));
      return Math.hypot(u - seen.imagePx[0], v - seen.imagePx[1]);
    };
    const distancePx = offPx(points.modelled);
    if (distancePx <= limitPx) {
      const same = p => Math.hypot(p[0] - points.modelled[0], p[1] - points.modelled[1], p[2] - points.modelled[2]) <= 1e-6;
      const alike = [['a 180° turn', points.turned], ['mirrored numbering', points.mirrored]].filter(([, p]) => !same(p) && offPx(p) <= limitPx).map(([name]) => name);
      if (alike.length) {
        ambiguous.push(named + ' is ambiguous on ' + registration.sourceId + ': ' + alike.join(' and ') + ' also land' + (alike.length > 1 ? '' : 's') + ' within ' + limitPx.toFixed(1) + ' px of the observed ' + SEEN_AS[landmark.kind] + '; observe it on a sharper photo');
        continue;
      }
      hit = true;
      continue;
    }
    const turn = offPx(points.turned) <= limitPx, mirror = offPx(points.mirrored) <= limitPx;
    const alternative = turn && mirror ? 'a 180° turn or mirrored numbering matches the photo'
      : turn ? 'a 180° turn matches the photo'
      : mirror ? 'mirrored numbering matches the photo'
      : 'neither a 180° turn nor mirrored numbering matches the photo';
    issues.push(subject + ' lands ' + distancePx.toFixed(1) + ' px from the observed ' + SEEN_AS[landmark.kind] + ' on ' + registration.sourceId + ' (limit ' + limitPx.toFixed(1) + ' px); ' + alternative);
  }
  if (issues.length) return {status: 'fail', issues, unknowns: []};
  if (hit) return {status: 'pass', issues: [], unknowns: []};
  const unknowns = [...ambiguous, ...hidden];
  return {status: 'unknown', issues: [], unknowns: unknowns.length ? unknowns : [named + ' not observed']};
}

// Every registration in registrations/, as [{id, registration, sha256}], read as photo_register wrote it. A registration
// that no longer matches its photo is pushed to issues, and is not used.
export async function readRegistrations(root, state, issues) {
  let names = [];
  try {
    names = (await readdir(await confined(root, REGISTRATION_DIR))).filter(name => name.endsWith('.json')).sort();
  } catch (e) {
    if (e.code !== 'ENOENT') issues.push(REGISTRATION_DIR + '/ cannot be read: ' + e.message);
  }
  const registrations = [];
  for (const name of names) {
    const id = name.slice(0, -'.json'.length);
    try {
      const result = await readRegistration(root, id, state);
      const reg = result.registration;
      const wellFormed = Array.isArray(reg?.homography) && reg.homography.length === 9 && reg.homography.every(Number.isFinite)
        && ['top', 'rear'].includes(reg?.target)
        && typeof reg?.sourceId === 'string';
      if (!wellFormed) {
        issues.push('Registration ' + id + ' is malformed, so it is not used');
        continue;
      }
      registrations.push({id, ...result});
    } catch (e) {
      issues.push(e.message);
    }
  }
  return registrations;
}

// The landmark gate for buildGates, over every instance whose component has landmarks. Returns
// {issues, unknowns, byInterface: {id: 'pass' | 'fail' | 'unknown'}}: an instance fails when a landmark fails or its
// landmarks are malformed, and is unknown when a landmark is not observed or hidden (decision D6).
export async function landmarkGate({root, state, resolved}) {
  const issues = [], unknowns = [], byInterface = {}, keyed = [];
  for (const instance of resolved.part.instances) {
    const component = resolved.components.get(instance.component);
    if (!component) continue;
    const params = instance.params ?? {};
    const found = componentLandmarks(component, params);
    issues.push(...found.issues.map(issue => instance.id + ' landmarks: ' + issue));
    if (found.issues.length) byInterface[instance.id] = 'fail';
    if (found.landmarks.length) keyed.push({instance, landmarks: found.landmarks, outlineMm: component.mating.expected(structuredClone(params)).outlineMm});
  }
  if (!keyed.length) return {issues, unknowns, byInterface};
  const registrations = await readRegistrations(root, state, issues);
  let observations = [];
  try {
    observations = await readObservations(root);
  } catch (e) {
    issues.push(OBSERVATIONS_FILE + ' cannot be read: ' + e.message);
  }
  if (!Array.isArray(observations)) {
    issues.push(OBSERVATIONS_FILE + ' has no observations list');
    observations = [];
  } else {
    const valid = [];
    observations.forEach((entry, index) => {
      const wellFormed = entry && typeof entry === 'object'
        && typeof entry.sourceId === 'string'
        && typeof entry.sourceSha256 === 'string'
        && typeof entry.subject === 'string'
        && (
          (Array.isArray(entry.imagePx) && entry.imagePx.length === 2 && entry.imagePx.every(Number.isFinite)) ||
          typeof entry.hidden === 'string'
        );
      if (wellFormed) valid.push(entry);
      else issues.push(OBSERVATIONS_FILE + ' entry ' + (index + 1) + ' is malformed, so it is not used');
    });
    observations = valid;
  }
  for (const {instance, landmarks, outlineMm} of keyed) {
    const statuses = landmarks.map(landmark => {
      const result = judgeLandmark({interfaceId: instance.id, landmark, points: landmarkPoints(instance.placement, landmark, outlineMm), registrations, observations});
      issues.push(...result.issues);
      unknowns.push(...result.unknowns);
      return result.status;
    });
    if (byInterface[instance.id] === 'fail' || statuses.includes('fail')) byInterface[instance.id] = 'fail';
    else byInterface[instance.id] = statuses.includes('unknown') ? 'unknown' : 'pass';
  }
  return {issues, unknowns, byInterface};
}

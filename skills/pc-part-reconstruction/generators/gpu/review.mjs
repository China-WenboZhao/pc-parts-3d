// Fit a perspective camera to an independent photo's registered plane. All model coordinates
// are millimetres. A photo used only for reviewing may establish camera pose without supplying UVs.
import {Euler, Vector3} from 'three';
import {isPartPhoto, samePhotoIds} from '../shared/source-kinds.mjs';
import {onPlane} from '../shared/appearance.mjs';

const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const mean = values => values.reduce((sum, n) => sum + n, 0) / values.length;

// Refine the homography decomposition against the original pixel readings. Rotation and focal
// length vary about the landmark centre. For each trial the best image translation is linear.
function refinePose(points, centre, axes, initialFocal, initialDepth, principal) {
  const [u, v] = centre;
  function fit(params) {
    const rotation = new Euler(params[0], params[1], params[2]);
    const [a, b] = axes.map(axis => axis.clone().applyEuler(rotation));
    const focal = initialFocal * Math.exp(params[4]), depth = initialDepth * Math.exp(params[3] + params[4]);
    const rows = points.map(({boardMm: [x, y], imagePx: [px, py]}) => {
      const p = a.clone().multiplyScalar(x - u).addScaledVector(b, y - v), k = focal / (depth + p.z);
      return {k, dx: px - principal[0] - k * p.x, dy: py - principal[1] - k * p.y};
    });
    if (!rows.every(row => row.k > 0 && Number.isFinite(row.k))) return {error: Infinity};
    const weight = rows.reduce((sum, row) => sum + row.k ** 2, 0);
    const tx = rows.reduce((sum, row) => sum + row.k * row.dx, 0) / weight;
    const ty = rows.reduce((sum, row) => sum + row.k * row.dy, 0) / weight;
    const error = mean(rows.map(row => (row.dx - row.k * tx) ** 2 + (row.dy - row.k * ty) ** 2));
    return {a, b, focal, error, translation: new Vector3(tx, ty, depth).addScaledVector(a, -u).addScaledVector(b, -v)};
  }
  let params = [0, 0, 0, 0, 0], best = fit(params), step = 0.06;
  for (let round = 0; round < 120 && step > 1e-6 && best.error > 1e-10; round++) {
    const previous = best;
    for (let axis = 0; axis < params.length; axis++) {
      const start = params;
      for (const sign of [-1, 1]) {
        const next = [...start];
        next[axis] += sign * step;
        const trial = fit(next);
        if (trial.error < best.error) { best = trial; params = next; }
      }
    }
    if (previous === best) step /= 2;
  }
  return best;
}

function cameraOnPlane(registration, offset) {
  const {homography: h, image: {width, height}, points} = registration;
  const cx = width / 2, cy = height / 2;
  // For square pixels and a centred principal point, the first two inverse-intrinsic
  // columns of the homography are orthogonal and equally long. Solve both for 1/f².
  const column = i => new Vector3(h[i] - cx * h[i + 6], h[i + 3] - cy * h[i + 6], h[i + 6]);
  const a = column(0), b = column(1), t = column(2);
  const orthogonal = 2 * (a.x * b.x + a.y * b.y);
  const equalLength = a.x ** 2 + a.y ** 2 - b.x ** 2 - b.y ** 2;
  const inverseF2 = (-2 * orthogonal * a.z * b.z + equalLength * (b.z ** 2 - a.z ** 2)) /
    (orthogonal ** 2 + equalLength ** 2);
  if (!(inverseF2 > 0 && Number.isFinite(inverseF2))) return null;
  const f = 1 / Math.sqrt(inverseF2);
  for (const col of [a, b, t]) { col.x /= f; col.y /= f; }
  const scale = 2 / (a.length() + b.length());
  const normal = new Vector3().crossVectors(a, b).normalize();
  const first = a.clone().normalize().add(new Vector3().crossVectors(b.clone().normalize(), normal)).normalize();
  const second = new Vector3().crossVectors(normal, first);
  // Anchor translation at the middle of the landmarks when the photograph is approximate.
  const u = mean(points.map(p => p.boardMm[0])), v = mean(points.map(p => p.boardMm[1]));
  const centreDepth = t.addScaledVector(a, u).addScaledVector(b, v).z * scale;
  const fit = refinePose(points, [u, v], [first, second], f, centreDepth, [cx, cy]);
  if (!Number.isFinite(fit.error)) return null;
  const {a: r1, b: r2, translation} = fit;
  normal.crossVectors(r1, r2);
  const planeAxes = axes.map(axis => onPlane(registration.target, axis));
  const across = new Vector3(...planeAxes.map(p => p[0])), down = new Vector3(...planeAxes.map(p => p[1]));
  const into = new Vector3().crossVectors(across, down);
  const toWorld = q => across.clone().multiplyScalar(r1.dot(q)).addScaledVector(down, r2.dot(q)).addScaledVector(into, normal.dot(q));
  const position = into.clone().multiplyScalar(-offset).sub(toWorld(translation));
  const forward = toWorld(new Vector3(0, 0, 1));
  if (!(normal.z > 0 && forward.lengthSq() > 0)) return null;
  return {
    camera: {projection: 'perspective', position: position.toArray(), target: position.clone().add(forward).toArray(),
      up: toWorld(new Vector3(0, -1, 0)).toArray(), fov: 2 * Math.atan(height / (2 * fit.focal)) * 180 / Math.PI},
    fitRmsPx: Math.sqrt(fit.error)
  };
}

export function gpuReviewPhoto(appearance, sources, registrations, projectedViews = appearance?.views ?? []) {
  const choice = appearance?.reviewPhoto;
  const unavailable = reason => ({status: 'unassessable', ...(choice?.source && {sourceId: choice.source}), reason});
  if (!choice) return unavailable('No independent whole-card angle was selected.');
  const photo = sources.find(s => s.id === choice.source);
  if (!isPartPhoto(photo)) return unavailable('The selected reference has no exact-part photo receipt.');
  const related = samePhotoIds(photo.id, sources);
  if (projectedViews.some(view => related.has(view.source))) return unavailable('The selected photograph also supplies a surface texture.');
  const registration = registrations[photo.id];
  if (!Array.isArray(registration?.points) || registration.points.length < 4 || !Number.isFinite(choice.planeOffsetMm) || !choice.locator?.trim?.()) {
    return unavailable('A registered plane, signed plane offset in millimetres and landmark locator are needed to estimate this camera.');
  }
  if (registration.sourceSha256 && registration.sourceSha256 !== photo.sha256) return unavailable('The plane landmarks were measured on a different photo revision.');
  const fit = cameraOnPlane(registration, choice.planeOffsetMm);
  if (!fit) return unavailable('The plane landmarks do not determine a front-facing perspective camera.');
  return {status: 'estimated', sourceId: photo.id, sourceSha256: photo.sha256, locator: choice.locator, ...fit};
}

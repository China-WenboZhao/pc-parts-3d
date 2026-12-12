// Photo appearance: a registered photo is projected onto a model surface through UVs, never warped.
// Registration is four point pairs, each a point on the target plane in millimetres and the same point in the
// photo in pixels. The homography between them generalises e48523c scripts/register.py, whose photos were
// registered by a scale and an offset. No three.js: this is plain arithmetic, so the same inputs give the same UVs.

// The planes a photo registers on, each with its plane coordinates in millimetres, the direction a camera looks along
// to see it (into the board) and the board direction that is up in its photo:
// - 'top', the board top face, in board (x, z);
// - 'rear', the outer face of body.rearShield, in board (z, -y). Seen from behind the board, z runs right and -y runs
//   down, as in the photo. These are the local (x, z) of the e48523c rear I/O basis.
// - 'bottom', the board's bottom face seen from below, in board (x, -z): a graphics card's backplate side.
// - the edges, each seen from outside: 'edge-z' (the z = 0 edge, a graphics card's top edge) in board (x, y),
//   'edge+z' (the z = depth edge) in (x, -y) and 'edge+x' (the x = width edge) in (z, y). Each is unmirrored, so a
//   photo of the edge registers turned any way.
// A bottom or edge photo (SIDE_TARGETS) is compared (its sheet, the contact sheet of each part facing it) and projected
// (onto the faces of photoTop parts toward it), never placed from: it does not give how far a part sits from its plane.
// slug names a target in ids and material names, which take no '+'.
export const TARGETS = {
  top: {plane: ([x, , z]) => [x, z], direction: [0, -1, 0], up: [0, 0, -1]},
  rear: {plane: ([, y, z]) => [z, -y], direction: [1, 0, 0], up: [0, 1, 0]},
  bottom: {plane: ([x, , z]) => [x, -z], direction: [0, 1, 0], up: [0, 0, 1], slug: 'bottom'},
  'edge-z': {plane: ([x, y]) => [x, y], direction: [0, 0, 1], up: [0, -1, 0], slug: 'edge-minus-z'},
  'edge+z': {plane: ([x, y]) => [x, -y], direction: [0, 0, -1], up: [0, 1, 0], slug: 'edge-plus-z'},
  'edge+x': {plane: ([, y, z]) => [z, y], direction: [-1, 0, 0], up: [0, -1, 0], slug: 'edge-plus-x'}
};
export const REGISTRATION_TARGETS = Object.keys(TARGETS), SIDE_TARGETS = REGISTRATION_TARGETS.filter(t => t !== 'top' && t !== 'rear');
// The surfaces a view may project onto: the board top and the tops of photoTop parts, the rear plate's outer face, and
// for the bottom or an edge the faces of photoTop parts toward it.
export const APPEARANCE_TARGETS = REGISTRATION_TARGETS;

// A board point [x, y, z] on a target plane: (x, z) for the top, (z, -y) for the rear, and so on (TARGETS).
export const onPlane = (target, p) => TARGETS[target].plane(p);

// Twice the signed area of triangle a, b, c.
const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

// Refuse four points with three on one line: no homography maps them, or the mapping would be singular.
function checkSpread(points, label) {
  let extent = 0;
  for (const p of points) for (const q of points) extent = Math.max(extent, Math.hypot(p[0] - q[0], p[1] - q[1]));
  for (const [i, j, k] of [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]) {
    if (Math.abs(area2(points[i], points[j], points[k])) <= 1e-9 * extent * extent) throw Error('registration ' + label + ' points must not have three on one line');
  }
}

// The 3x3 homography H, row-major with H[8] = 1, that maps each from[i] = [x, y] onto to[i] = [u, v]:
// u = (H0 x + H1 y + H2) / (H6 x + H7 y + 1), v = (H3 x + H4 y + H5) / (H6 x + H7 y + 1).
export function homography(from, to) {
  if (from?.length !== 4 || to?.length !== 4) throw Error('registration needs exactly four point pairs');
  checkSpread(from, 'target');
  checkSpread(to, 'image');
  const rows = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  return [...solve8(rows), 1];
}

// The eight unknowns h0..h7 of a homography from an 8 x 9 augmented matrix, by Gauss-Jordan elimination with partial
// pivoting, in place. homography solves the four-point system and photo.mjs fitHomography its normal equations.
export function solve8(rows) {
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    if (Math.abs(rows[pivot][col]) < 1e-12) throw Error('registration points give a singular homography');
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c < 9; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row, i) => row[8] / row[i]);
}

// Apply a homography to one point [x, y].
export function projectPoint(h, [x, y]) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

// UVs for one registered view: a target-plane point (x, z) in mm -> [u, v] in glTF convention (origin at the
// image's top-left corner, v down). image is {width, height} in pixels. A UV that is not finite is refused.
export function viewUv(registration, image) {
  const h = homography(registration.boardMm, registration.imagePx);
  return (x, z) => {
    const [px, py] = projectPoint(h, [x, z]);
    const uv = [px / image.width, py / image.height];
    if (!uv.every(Number.isFinite)) throw Error('Appearance UV at (' + x + ', ' + z + ') is not finite; check the registration and the image size');
    return uv;
  };
}

// Check that board and image point lists are in the same orientation (not crossed or mirrored).
// For each of the four triangles formed by leaving one point out, the signed area must have the same sign
// in boardMm as in imagePx. A correct, non-mirrored registration always satisfies this.
export function checkPointOrientation(boardMm, imagePx) {
  for (const [i, j, k] of [[1, 2, 3], [0, 2, 3], [0, 1, 3], [0, 1, 2]]) {
    if (Math.sign(area2(boardMm[i], boardMm[j], boardMm[k])) !== Math.sign(area2(imagePx[i], imagePx[j], imagePx[k]))) {
      throw Error('registration points are crossed or mirrored; list them in the same order on the board and in the image');
    }
  }
}

// Maximum UV interpolation error in image pixels over all triangles in the top cap. GPU interpolates UVs
// linearly inside each triangle; a perspective homography (h6 or h7 ≠ 0) would render incorrectly.
// positions and uvs are flat typed arrays from Three.js geometry attributes (after extrude and rotateX);
// board (x, z) is at positions[i*3] and positions[i*3+2]. start and count are vertex positions for
// non-indexed geometry (indices null) or positions in the index buffer otherwise.
export function interpolationError(positions, uvs, indices, start, count, uvFn, image) {
  let maxError = 0;
  for (let t = start; t < start + count; t += 3) {
    const i0 = indices ? indices[t] : t, i1 = indices ? indices[t + 1] : t + 1, i2 = indices ? indices[t + 2] : t + 2;
    const x0 = positions[i0 * 3], z0 = positions[i0 * 3 + 2];
    const x1 = positions[i1 * 3], z1 = positions[i1 * 3 + 2];
    const x2 = positions[i2 * 3], z2 = positions[i2 * 3 + 2];
    const u0 = uvs[i0 * 2], v0 = uvs[i0 * 2 + 1];
    const u1 = uvs[i1 * 2], v1 = uvs[i1 * 2 + 1];
    const u2 = uvs[i2 * 2], v2 = uvs[i2 * 2 + 1];
    for (const [b0, b1, b2] of [[1 / 3, 1 / 3, 1 / 3], [1 / 2, 1 / 2, 0], [0, 1 / 2, 1 / 2], [1 / 2, 0, 1 / 2]]) {
      const px = b0 * x0 + b1 * x1 + b2 * x2, pz = b0 * z0 + b1 * z1 + b2 * z2;
      const pu = b0 * u0 + b1 * u1 + b2 * u2, pv = b0 * v0 + b1 * v1 + b2 * v2;
      const [tu, tv] = uvFn(px, pz);
      const du = (pu - tu) * image.width, dv = (pv - tv) * image.height;
      maxError = Math.max(maxError, Math.sqrt(du * du + dv * dv));
    }
  }
  return maxError;
}

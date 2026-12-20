// Closed impeller blade from radial stations in millimetres. Each station supplies the leading and
// trailing edge [x,y,z] relative to its spindle. The y coordinates carry the measured or estimated
// pitch; interpolate the chord around the spindle so a wide tip stays round. Both sweep directions
// have outward-facing normals. Duplicate the rim vertices to keep its edges distinct from the faces.
import {BufferGeometry, Float32BufferAttribute, MathUtils} from 'three';

const radiusOf = ([x, , z]) => Math.hypot(x, z);
const angleOf = ([x, , z]) => Math.atan2(z, x);
const angleBetween = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const pointAt = (r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)];
const separation = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Monotone cubic Hermite interpolation on unequally spaced radii. At a local extremum the
// tangent is horizontal. An explicitly sharp station takes its own interval's secant on each side.
function profile(radii, values, stations) {
  const widths = radii.slice(1).map((r, i) => r - radii[i]);
  const slopes = widths.map((h, i) => (values[i + 1] - values[i]) / h);
  const tangents = values.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === slopes.length) return slopes[i - 1];
    const a = slopes[i - 1], b = slopes[i];
    if (a * b <= 0) return 0;
    const w1 = 2 * widths[i] + widths[i - 1], w2 = widths[i] + 2 * widths[i - 1];
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (i, t) => {
    const a = stations[i].corner ? slopes[i] : tangents[i];
    const b = stations[i + 1].corner ? slopes[i] : tangents[i + 1];
    const u = 1 - t;
    return u*u*(1 + 2*t)*values[i] + t*t*(3 - 2*t)*values[i + 1] +
      widths[i]*u*t*(u*a - t*b);
  };
}

function smoothSections(stations, tolerance) {
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw Error('edgeToleranceMm must be positive and finite');
  const radii = stations.map(s => (radiusOf(s.leading) + radiusOf(s.trailing)) / 2);
  if (radii.length < 2 || radii.some((r, i) => !Number.isFinite(r) || (i && r <= radii[i - 1])))
    throw Error('Smooth blade stations must run from the hub to the tip in strictly increasing radius');
  let angle = angleOf(stations[0].leading);
  const rows = stations.map(({leading, trailing}) => {
    angle += angleBetween(angle, angleOf(leading));
    return [radiusOf(leading), angle, leading[1], radiusOf(trailing), angleBetween(angle, angleOf(trailing)), trailing[1]];
  });
  const curves = rows[0].map((_, k) => profile(radii, rows.map(v => v[k]), stations));
  const sample = (i, t) => {
    const [a, start, ay, b, sweep, by] = curves.map(fn => fn(i, t));
    return {leading: pointAt(a, start, ay), trailing: pointAt(b, start + sweep, by)};
  };
  const result = [stations[0]];
  function split(i, t0, a, t1, b, depth) {
    let mid;
    let deviation = 0;
    for (const f of [0.25, 0.5, 0.75]) {
      const q = sample(i, MathUtils.lerp(t0, t1, f));
      if (f === 0.5) mid = q;
      for (const edge of ['leading', 'trailing']) {
        const chord = a[edge].map((v, k) => MathUtils.lerp(v, b[edge][k], f));
        deviation = Math.max(deviation, separation(chord, q[edge]));
      }
    }
    if (deviation <= tolerance) { result.push(b); return; }
    if (depth === 16) throw Error('Blade edge tolerance exceeds the subdivision limit');
    const t = (t0 + t1) / 2;
    split(i, t0, a, t, mid, depth + 1);
    split(i, t, mid, t1, b, depth + 1);
  }
  for (let i = 0; i + 1 < stations.length; i++) split(i, 0, stations[i], 1, stations[i + 1], 0);
  return result;
}

export function pitchedBlade(stations, {thickness, camber = 0, subdivisions = 8, edgeToleranceMm}) {
  const smooth = edgeToleranceMm !== undefined;
  let widestChord = 0;
  if (smooth) {
    stations = smoothSections(stations, edgeToleranceMm);
    // Bound the chord error of the circular sweep and sinusoidal camber along the blade width.
    for (const {leading, trailing} of stations) {
      const a = radiusOf(leading), b = radiusOf(trailing), sweep = Math.abs(angleBetween(angleOf(leading), angleOf(trailing)));
      const curvature = Math.max(a, b) * sweep*sweep + 2 * Math.abs(a - b) * sweep + Math.abs(camber) * Math.PI**2;
      subdivisions = Math.max(subdivisions, Math.ceil(Math.sqrt(curvature / (8 * edgeToleranceMm))));
      widestChord = Math.max(widestChord, Math.hypot(leading[0] - trailing[0], leading[2] - trailing[2]));
    }
  }
  const points = [], indices = [], width = subdivisions + 1;
  const collapsed = stations.map(s => smooth && separation(s.leading, s.trailing) < 1e-8);
  let faceVertices = 0;
  const starts = collapsed.map(tip => { const start = faceVertices; faceVertices += tip ? 1 : width; return start; });
  const vertex = (side, row, col) => side * faceVertices + starts[row] + (collapsed[row] ? 0 : col);
  for (const side of [0, 1]) {
    for (const [i, {leading: [x0, y0, z0], trailing: [x1, y1, z1]}] of stations.entries()) {
      const start = Math.atan2(z0, x0), end = Math.atan2(z1, x1);
      const sweep = Math.atan2(Math.sin(end - start), Math.cos(end - start));
      const lift = smooth ? camber * Math.hypot(x1 - x0, z1 - z0) / widestChord : camber;
      for (let j = 0; j <= (collapsed[i] ? 0 : subdivisions); j++) {
        const t = j / subdivisions, angle = start + t * sweep;
        const radius = MathUtils.lerp(Math.hypot(x0, z0), Math.hypot(x1, z1), t);
        const y = MathUtils.lerp(y0, y1, t) + lift * Math.sin(Math.PI * t) - side * thickness;
        points.push([radius * Math.cos(angle), y, radius * Math.sin(angle)]);
      }
    }
  }
  // For these radially ordered sections, an increasing chord angle gives the upper face a +Y normal.
  const opening = stations.find(({leading: a, trailing: b}) => Math.abs(a[0] * b[2] - a[2] * b[0]) > 1e-8);
  if (!opening) throw Error('A blade needs a station with a nonzero angular width');
  const {leading, trailing} = opening;
  const forward = leading[0] * trailing[2] > leading[2] * trailing[0];
  const triangle = (a, b, c) => {
    if (a !== b && b !== c && a !== c) indices.push(a, forward ? b : c, forward ? c : b);
  };
  const quad = (a, b, c, d) => { triangle(a, b, c); triangle(a, c, d); };
  const rim = new Map();
  const cap = (a, b, strip) => {
    if (a === b) return;
    const copy = index => {
      const key = strip + '/' + index;
      if (smooth && rim.has(key)) return rim.get(key);
      const vertex = points.push(points[index]) - 1;
      if (smooth) rim.set(key, vertex);
      return vertex;
    };
    quad(copy(a), copy(a + faceVertices), copy(b + faceVertices), copy(b));
  };
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < subdivisions; j++) {
      for (const side of [0, 1]) {
        const a = vertex(side, i, j), b = vertex(side, i, j + 1);
        const d = vertex(side, i + 1, j), c = vertex(side, i + 1, j + 1);
        if (side === 0) quad(a, b, c, d);
        else quad(a, d, c, b);
      }
    }
    cap(vertex(0, i + 1, 0), vertex(0, i, 0), 'leading');
    cap(vertex(0, i, subdivisions), vertex(0, i + 1, subdivisions), 'trailing');
  }
  for (let j = 0; j < subdivisions; j++) {
    cap(vertex(0, 0, j), vertex(0, 0, j + 1), 'root');
    cap(vertex(0, stations.length - 1, j + 1), vertex(0, stations.length - 1, j), 'tip');
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

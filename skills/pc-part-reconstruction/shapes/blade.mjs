// Closed impeller blade from radial stations in millimetres. Each station supplies the leading and
// trailing edge [x,y,z] relative to its spindle. The y coordinates carry the measured or estimated
// pitch; interpolate the chord around the spindle so a wide tip stays round. Both sweep directions
// have outward-facing normals. Duplicate the rim vertices to keep its edges distinct from the faces.
import {BufferGeometry, Float32BufferAttribute, MathUtils} from 'three';

export function pitchedBlade(stations, {thickness, camber = 0, subdivisions = 8}) {
  const points = [], indices = [], width = subdivisions + 1;
  const vertex = (side, row, col) => (side * stations.length + row) * width + col;
  for (const side of [0, 1]) {
    for (const {leading: [x0, y0, z0], trailing: [x1, y1, z1]} of stations) {
      const start = Math.atan2(z0, x0), end = Math.atan2(z1, x1);
      const sweep = Math.atan2(Math.sin(end - start), Math.cos(end - start));
      for (let j = 0; j <= subdivisions; j++) {
        const t = j / subdivisions, angle = start + t * sweep;
        const radius = MathUtils.lerp(Math.hypot(x0, z0), Math.hypot(x1, z1), t);
        const y = MathUtils.lerp(y0, y1, t) + camber * Math.sin(Math.PI * t) - side * thickness;
        points.push([radius * Math.cos(angle), y, radius * Math.sin(angle)]);
      }
    }
  }
  // For these radially ordered sections, an increasing chord angle gives the upper face a +Y normal.
  const {leading, trailing} = stations.find(({leading: a, trailing: b}) => Math.abs(a[0] * b[2] - a[2] * b[0]) > 1e-8);
  const forward = leading[0] * trailing[2] > leading[2] * trailing[0];
  const quad = (a, b, c, d) => forward ? indices.push(a, b, c, a, c, d) : indices.push(a, c, b, a, d, c);
  const cap = (a, b) => {
    const first = points.length, under = stations.length * width;
    points.push(points[a], points[a + under], points[b + under], points[b]);
    quad(first, first + 1, first + 2, first + 3);
  };
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < subdivisions; j++) {
      for (const side of [0, 1]) {
        const a = vertex(side, i, j), b = a + 1, d = a + width, c = d + 1;
        if (side === 0) quad(a, b, c, d);
        else quad(a, d, c, b);
      }
    }
    cap(vertex(0, i + 1, 0), vertex(0, i, 0));
    cap(vertex(0, i, subdivisions), vertex(0, i + 1, subdivisions));
  }
  for (let j = 0; j < subdivisions; j++) {
    cap(vertex(0, 0, j), vertex(0, 0, j + 1));
    cap(vertex(0, stations.length - 1, j + 1), vertex(0, stations.length - 1, j));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

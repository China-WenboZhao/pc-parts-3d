// The figure standard_render draws for one param combination of a library standard: its buildCore() contacts, or a
// marker at each contact position when it has none, the envelope's twelve edges, the mating face as a thin plate and
// a marker at each landmark. Millimetres, in the standard frame. Loads three.js; standards.mjs imports it on first use.
// An outline-only standard gives no contacts, and an envelope and a mating face only where a source does: without an
// envelope the figure draws the frame origin as three short bars along the axes, so the landmarks have a reference.
import {box, group, material, mesh} from '#shapes/geometry.mjs';

const edgeMaterial = material('standard-envelope', [0.35, 0.45, 0.6]);
const faceMaterial = material('standard-mating-face', [0.2, 0.55, 0.3]);
const contactMaterial = material('standard-contact', [0.85, 0.65, 0.2], 1, 0.35);
const landmarkMaterial = material('standard-landmark', [0.85, 0.15, 0.15]);
const originMaterial = material('standard-origin', [0.35, 0.45, 0.6]);

// iface: standardInterface() of the combination. core: buildCore()'s object, or null.
export function standardFigure({core, iface}) {
  const {envelope, matingFace, expected, landmarks} = iface;
  const points = envelope ? [envelope.min, envelope.max] : [...(matingFace ? [matingFace.min, matingFace.max] : []), ...landmarks.landmarks.map(l => l.localMm), [0, 0, 0]];
  const size = [0, 1, 2].map(k => Math.max(...points.map(p => p[k])) - Math.min(...points.map(p => p[k])));
  const span = Math.max(size[0], size[1], size[2]);
  const bar = Math.max(0.05, span / 100);
  const centre = (lo, hi) => (lo + hi) / 2;
  const edges = [];
  if (envelope) for (let k = 0; k < 3; k++) {
    const [a, b] = [0, 1, 2].filter(j => j !== k);
    for (const ua of [envelope.min[a], envelope.max[a]]) for (const ub of [envelope.min[b], envelope.max[b]]) {
      const dims = [bar, bar, bar], at = [0, 0, 0];
      dims[k] = size[k] + bar;
      at[k] = centre(envelope.min[k], envelope.max[k]);
      at[a] = ua;
      at[b] = ub;
      edges.push(mesh('envelope-edge-' + edges.length, box(dims, at), edgeMaterial));
    }
  }
  // Without an envelope: the origin, three bars along +x, +y and +z, a fifth of the landmarks' spread long (5 mm
  // when there is nothing else to draw).
  const reach = span > 0 ? span / 5 : 5;
  const origin = envelope ? [] : [0, 1, 2].map(k => {
    const dims = [bar, bar, bar], at = [0, 0, 0];
    dims[k] = reach;
    at[k] = reach / 2;
    return mesh('origin-' + 'xyz'[k], box(dims, at), originMaterial);
  });
  const face = matingFace ? [mesh('mating-face-plate', box([0, 1, 2].map(k => Math.max(bar, matingFace.max[k] - matingFace.min[k])), [0, 1, 2].map(k => centre(matingFace.min[k], matingFace.max[k]))), faceMaterial)] : [];
  const marker = Math.max(bar, envelope ? 0 : reach / 10) * 4;
  const contacts = core ? [core] : expected.positions.map(p => mesh('contact-' + p.position, box([marker, marker, marker], p.mm), contactMaterial));
  const marks = landmarks.landmarks.map(l => mesh('landmark-' + l.id.replaceAll(':', '-'), box([marker * 1.5, marker * 1.5, marker * 1.5], l.localMm), landmarkMaterial));
  return group('standard-figure', [...edges, ...origin, ...face, ...contacts, ...marks]);
}

// The figure standard_render draws for one param combination of a library standard: its buildCore() contacts, or a
// marker at each contact position when it has none, the envelope's twelve edges, the mating face as a thin plate and
// a marker at each landmark. Millimetres, in the standard frame. Loads three.js; standards.mjs imports it on first use.
import {box, group, material, mesh} from '#kernel/1/geometry.mjs';

const edgeMaterial = material('standard-envelope', [0.35, 0.45, 0.6]);
const faceMaterial = material('standard-mating-face', [0.2, 0.55, 0.3]);
const contactMaterial = material('standard-contact', [0.85, 0.65, 0.2], 1, 0.35);
const landmarkMaterial = material('standard-landmark', [0.85, 0.15, 0.15]);

// iface: standardInterface() of the combination. core: buildCore()'s object, or null.
export function standardFigure({core, iface}) {
  const {envelope, matingFace, expected, landmarks} = iface;
  const size = [0, 1, 2].map(k => envelope.max[k] - envelope.min[k]);
  const bar = Math.max(0.05, Math.max(size[0], size[1], size[2]) / 100);
  const centre = (lo, hi) => (lo + hi) / 2;
  const edges = [];
  for (let k = 0; k < 3; k++) {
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
  const faceSize = [0, 1, 2].map(k => Math.max(bar, matingFace.max[k] - matingFace.min[k]));
  const face = mesh('mating-face-plate', box(faceSize, [0, 1, 2].map(k => centre(matingFace.min[k], matingFace.max[k]))), faceMaterial);
  const marker = bar * 4;
  const contacts = core ? [core] : expected.positions.map(p => mesh('contact-' + p.position, box([marker, marker, marker], p.mm), contactMaterial));
  const marks = landmarks.landmarks.map(l => mesh('landmark-' + l.id.replaceAll(':', '-'), box([marker * 1.5, marker * 1.5, marker * 1.5], l.localMm), landmarkMaterial));
  return group('standard-figure', [...edges, face, ...contacts, ...marks]);
}

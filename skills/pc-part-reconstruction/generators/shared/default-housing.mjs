// The default housing of a job model with no model.mjs: the connector's housing() (the detailed starting shape, its
// meshes in surface roles), otherwise a block in role housing: the connector's envelope, or for an outline-only
// connector with no envelope the job's look dimensions width (x), depth (z) and height (along the insertion axis for
// a top-inserted part). Either way the contacts are added: the connector's buildCore(), else a simple pin in role pin
// at each position contacts() lists, tagged with its position, so the contact and pin-1 checks measure every
// connector. part_build gives each role the job's finish and labels a housing() drawn, a block estimated.
import {box, mesh, group, role} from '#shapes/geometry.mjs';

function lookBox(look, axis) {
  const {width, depth, height} = look ?? {};
  if (!(width > 0 && depth > 0 && height > 0)) return null;
  if (axis[1] !== 0) return {min: [-width / 2, axis[1] > 0 ? 0 : -height, -depth / 2], max: [width / 2, axis[1] > 0 ? height : 0, depth / 2]};
  return {min: [-width / 2, -height / 2, -depth / 2], max: [width / 2, height / 2, depth / 2]};
}

// A pin at each listed position, centred exactly on it: a quarter of the closest contact spacing across (at most
// 0.25 mm), twice that along the insertion axis, and kept inside the envelope (within toleranceMm) at its faces.
// It shows where a contact is, never its shape.
export function defaultPins(expected, envelope, axis, toleranceMm) {
  const positions = expected?.positions ?? [];
  if (!positions.length) return null;
  let spacing = Infinity;
  for (let i = 0; i < positions.length; i++) for (let j = i + 1; j < positions.length; j++) spacing = Math.min(spacing, Math.hypot(...positions[i].mm.map((v, k) => v - positions[j].mm[k])));
  const half = Math.min(0.25, Number.isFinite(spacing) ? spacing / 4 : 0.25);
  const pins = positions.map(({position, mm}) => {
    const size = mm.map((v, k) => {
      const want = axis[k] !== 0 ? 2 * half : half;
      return 2 * Math.max(toleranceMm / 2, Math.min(want, envelope ? v - envelope.min[k] + toleranceMm / 2 : want, envelope ? envelope.max[k] - v + toleranceMm / 2 : want));
    });
    return mesh('pin' + position, box(size, mm), role('pin'), {featureType: 'contact', contactPosition: position});
  });
  return group('contacts', pins);
}

// The default housing as {object3d, kind: 'standard' | 'block'}, or null when nothing gives its size.
export function defaultHousing({core, dims, params, iface, look, axis, toleranceMm = 0.05}) {
  const pins = typeof core.buildCore === 'function' ? core.buildCore(dims, structuredClone(params)) : defaultPins(iface.expected, iface.envelope, axis, toleranceMm);
  const contacts = pins ? [pins] : [];
  if (typeof core.housing === 'function') return {object3d: group('default-housing', [core.housing(dims, structuredClone(params)), ...contacts]), kind: 'standard'};
  const outline = iface.envelope ?? lookBox(look, axis);
  if (!outline) return null;
  const size = [0, 1, 2].map(k => outline.max[k] - outline.min[k]), centre = [0, 1, 2].map(k => (outline.min[k] + outline.max[k]) / 2);
  return {object3d: group('default-housing', [mesh('housing', box(size, centre), role('housing')), ...contacts]), kind: 'block'};
}

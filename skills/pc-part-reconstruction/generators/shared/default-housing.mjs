// The default housing of a job model with no model.mjs. With the connector's housing(), the maker drawing's housing
// in the job's housing colour; otherwise a block: the connector's envelope, or for an outline-only connector with no
// envelope the job's look dimensions width (x), depth (z) and height (along the insertion axis for a top-inserted
// part). Either way the connector's buildCore() contacts are added. part_build labels a housing() drawn, a block
// estimated.
import {box, mesh, group} from '#shapes/geometry.mjs';
import {hexMaterial} from '#shapes/profile.mjs';

// The colour of a housing whose component.json gives none.
const UNCOLOURED = '#5a5a5e';

function lookBox(look, axis) {
  const {width, depth, height} = look ?? {};
  if (!(width > 0 && depth > 0 && height > 0)) return null;
  if (axis[1] !== 0) return {min: [-width / 2, axis[1] > 0 ? 0 : -height, -depth / 2], max: [width / 2, axis[1] > 0 ? height : 0, depth / 2]};
  return {min: [-width / 2, -height / 2, -depth / 2], max: [width / 2, height / 2, depth / 2]};
}

// The default housing as {object3d, kind: 'standard' | 'block'}, or null when nothing gives its size.
export function defaultHousing({core, dims, params, iface, look, colors, axis}) {
  const colour = hexMaterial('housing', colors?.housing ?? Object.values(colors ?? {})[0] ?? UNCOLOURED);
  const contacts = typeof core.buildCore === 'function' ? [core.buildCore(dims, structuredClone(params))] : [];
  if (typeof core.housing === 'function') {
    const housing = core.housing(dims, structuredClone(params));
    housing.traverse(node => {
      if (node.isMesh && node.userData?.featureType !== 'contact') node.material = colour;
    });
    return {object3d: group('default-housing', [housing, ...contacts]), kind: 'standard'};
  }
  const outline = iface.envelope ?? lookBox(look, axis);
  if (!outline) return null;
  const size = [0, 1, 2].map(k => outline.max[k] - outline.min[k]), centre = [0, 1, 2].map(k => (outline.min[k] + outline.max[k]) / 2);
  return {object3d: group('default-housing', [mesh('housing', box(size, centre), colour), ...contacts]), kind: 'block'};
}

// Board bodies in the board frame: millimetres, the top surface at y = 0, +Y the board normal.
import {mesh} from '../../library/kernel/geometry.mjs';
import {rectangle, extrude} from '../../library/kernel/profile.mjs';
import {interpolationError} from './appearance.mjs';

// The board outline extruded from y = -thickness to y = 0, as one mesh named 'body'.
// With top = {material, uv, viewId, image}, the top face carries that material and the view's UVs; the bottom
// face and edges keep sideMaterial. extrude() puts both caps in group 0, the bottom cap first.
// A perspective registration (h6 or h7 ≠ 0) would render incorrectly since UVs are interpolated per triangle;
// top.image triggers a check and throws when the max pixel error across all top-cap triangles exceeds 1 px.
export function boardBody({width, depth, thickness, sideMaterial, top = null}) {
  const geometry = extrude(rectangle(width / 2, depth / 2, width, depth), [], -thickness, thickness, top?.uv ?? null);
  if (!top) return mesh('body', geometry, sideMaterial);
  const [caps, sides] = geometry.groups, half = caps.count / 2;
  if (top.image) {
    const err = interpolationError(geometry.attributes.position.array, geometry.attributes.uv.array, geometry.index?.array ?? null, caps.start + half, half, top.uv, top.image);
    if (err > 1) throw Error('Appearance view ' + top.viewId + ' needs perspective: its texture would be off by ' + err.toFixed(1) + ' px inside faces (limit 1 px); register a rectified or orthographic photo');
  }
  geometry.clearGroups();
  geometry.addGroup(caps.start, half, 1);
  geometry.addGroup(caps.start + half, half, 0);
  geometry.addGroup(sides.start, sides.count, 1);
  return mesh('body', geometry, [top.material, sideMaterial]);
}

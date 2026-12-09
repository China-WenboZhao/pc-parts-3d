// Board bodies in the board frame: millimetres, the top surface at y = 0, +Y the board normal.
import {mesh} from '../../library/kernel/geometry.mjs';
import {rectangle, extrude} from '../../library/kernel/profile.mjs';

// The board outline extruded from y = -thickness to y = 0, as one mesh named 'body'.
// With top = {material, uv}, the top face carries that material and the view's UVs; the bottom face and the
// edges keep sideMaterial. extrude() puts both caps in group 0, the bottom cap first, so the group is split.
export function boardBody({width, depth, thickness, sideMaterial, top = null}) {
  const geometry = extrude(rectangle(width / 2, depth / 2, width, depth), [], -thickness, thickness, top?.uv ?? null);
  if (!top) return mesh('body', geometry, sideMaterial);
  const [caps, sides] = geometry.groups, half = caps.count / 2;
  geometry.clearGroups();
  geometry.addGroup(caps.start, half, 1);
  geometry.addGroup(caps.start + half, half, 0);
  geometry.addGroup(sides.start, sides.count, 1);
  return mesh('body', geometry, [top.material, sideMaterial]);
}

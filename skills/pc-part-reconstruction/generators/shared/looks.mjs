// Look parts: the parts that carry no interface but make the board look real (capacitors, chokes, chips, heatsinks,
// fans), each a generic solid filling a box read on the top photo, from baseMm to baseMm + heightMm in the board
// frame. part_build reads the boxes through the photo's registration and samples each one's colour there; this draws
// them, as group 'look:<id>' with meshes '<id>/<piece>' in role body, and gives their faces the photos as it does a
// photoTop instance's. They are look-only: no contacts, never in the library, labelled estimated.
import {THREE, group, mesh} from '#shapes/geometry.mjs';
import {rectangle, roundedRect, extrude} from '#shapes/profile.mjs';
import {finishMaterial} from './finishes.mjs';
import {projectPhotos} from './assemble.mjs';
import {LOOK_SHAPES} from './part.mjs';

// The proportions of the generic shapes, as shares of the box. A choke's corners are rounded by a fifth of its
// shorter side; a heatsink's base plate is a quarter of its height and each fin two fifths of its pitch; a fan's ring
// is the outer 8% of its radius, its hub a third of the inner radius, its blades span 70% of their share of the turn,
// sweep by a third of a radian and rise to at most 80% of its height.
const CHOKE_CORNER = 0.2, HEATSINK_BASE = 0.25, FIN_SHARE = 0.4, FAN_RING = 0.92, FAN_HUB = 0.34, BLADE_SPAN = 0.7, BLADE_SWEEP = 1 / 3, BLADE_RISE = 0.8, BLADE_THICKNESS = 0.08;
const SEGMENTS = 32;

// A round cylinder along axis 'x', 'y' or 'z' in the box: its length the box's along the axis, its diameter the
// smaller of the box's two sizes across it (a can's box read long by parallax stays round), centred across the box
// and resting on its base.
function roundCylinder(axis, [x0, b, z0], [w, h, d]) {
  const k = 'xyz'.indexOf(axis), size = [w, h, d], across = [0, 1, 2].filter(j => j !== k), diameter = Math.min(...across.map(j => size[j]));
  const geometry = new THREE.CylinderGeometry(diameter / 2, diameter / 2, size[k], SEGMENTS);
  if (axis === 'x') geometry.rotateZ(-Math.PI / 2);
  if (axis === 'z') geometry.rotateX(Math.PI / 2);
  const centre = [x0 + w / 2, axis === 'y' ? b + h / 2 : b + diameter / 2, z0 + d / 2];
  geometry.translate(...centre);
  return geometry;
}
// An ellipse of half-sizes rx, rz about (cx, cz).
const ellipse = (cx, cz, rx, rz) => Array.from({length: SEGMENTS}, (_, i) => [cx + rx * Math.cos((2 * Math.PI * i) / SEGMENTS), cz + rz * Math.sin((2 * Math.PI * i) / SEGMENTS)]);

// The pieces of one look: [[name, geometry, takesPhoto]].
function pieces(look) {
  const {boxMm: {min: [x0, z0], max: [x1, z1]}, baseMm: b, heightMm: h} = look, [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
  if (look.shape === 'block') return [['body', extrude(rectangle(cx, cz, w, d), [], b, h), true]];
  if (look.shape === 'choke') return [['body', extrude(roundedRect(cx, cz, w, d, CHOKE_CORNER * Math.min(w, d)), [], b, h), true]];
  if (look.shape === 'cylinder') return [['body', roundCylinder(look.axis ?? 'y', [x0, b, z0], [w, h, d]), true]];
  if (look.shape === 'heatsink') {
    // Fins run along the box's longer side unless fins.along says otherwise, spread evenly across the other.
    const along = look.fins.along ?? (w >= d ? 'x' : 'z'), across = along === 'x' ? d : w, pitch = across / look.fins.count, plate = HEATSINK_BASE * h;
    const out = [['base', extrude(rectangle(cx, cz, w, d), [], b, plate), true]];
    for (let k = 0; k < look.fins.count; k++) {
      const at = (along === 'x' ? z0 : x0) + pitch * (k + 0.5), t = FIN_SHARE * pitch;
      out.push(['fin' + k, extrude(along === 'x' ? rectangle(cx, at, w, t) : rectangle(at, cz, t, d), [], b + plate, h - plate), true]);
    }
    return out;
  }
  // A fan: its frame (a ring, a square with a round opening, or none), a hub and pitched blades, scaled to the box.
  const [rx, rz] = [w / 2, d / 2], inner = look.frame === 'none' ? 1 : FAN_RING, out = [];
  if (look.frame !== 'none') out.push(['frame', extrude(look.frame === 'square' ? rectangle(cx, cz, w, d) : ellipse(cx, cz, rx, rz), [ellipse(cx, cz, inner * rx, inner * rz)], b, h), true]);
  out.push(['hub', extrude(ellipse(cx, cz, FAN_HUB * inner * rx, FAN_HUB * inner * rz), [], b, h), true]);
  const share = (2 * Math.PI) / look.blades, span = BLADE_SPAN * share, hub = FAN_HUB * inner, tip = inner * 0.98, thickness = BLADE_THICKNESS * h;
  // Each blade on a circle of the box's smaller half-size r, centred on angle 0: its root on the hub, its tip swept
  // back, pitched about its radial line so it rises to at most BLADE_RISE of the height, centred on the box's
  // mid-height, turned to its angle and stretched to the box.
  const r = Math.min(rx, rz), arc = (radius, from, to) => Array.from({length: 9}, (_, i) => [r * radius * Math.cos(from + ((to - from) * i) / 8), r * radius * Math.sin(from + ((to - from) * i) / 8)]);
  // A mirrored fan (mirror: true) is the same fan reflected across the box's x centre line: it turns the other way.
  const flip = look.mirror ? -1 : 1, swept = [...arc(hub, -span / 2, span / 2), ...arc(tip, span / 2 + BLADE_SWEEP, -span / 2 + BLADE_SWEEP)];
  const outline = swept.map(([x, z]) => [x, flip * z]), zs = outline.map(p => p[1]);
  const across = Math.max(...zs) - Math.min(...zs), pitch = Math.asin(Math.max(0, Math.min(0.5, (BLADE_RISE * h - thickness) / Math.max(1e-9, across))));
  const blade = extrude(outline, [], -thickness / 2, thickness);
  blade.rotateX(flip * pitch);
  blade.computeBoundingBox();
  blade.translate(0, -(blade.boundingBox.min.y + blade.boundingBox.max.y) / 2, 0);
  for (let k = 0; k < look.blades; k++) {
    const geometry = blade.clone();
    geometry.rotateY(-flip * k * share);
    geometry.scale(rx / r, 1, rz / r);
    geometry.translate(cx, b + h / 2, cz);
    out.push(['blade' + k, geometry, false]);
  }
  return out;
}

// The layer 'looks' of every look, and the indices of the photos its faces took. photos as projectPhotos takes them.
export function assembleLooks(looks, photos = []) {
  const layer = group('looks'), photosUsed = new Set();
  for (const look of looks) {
    if (!LOOK_SHAPES.includes(look.shape)) throw Error('look ' + look.id + ': shape must be one of ' + LOOK_SHAPES.join(', '));
    const body = finishMaterial('body', {hex: look.finish.hex, finish: look.finish.finish, sampled: look.finish.sampled === true});
    const built = pieces(look), node = group('look:' + look.id, built.map(([name, geometry]) => mesh(look.id + '/' + name, geometry, body, look.photoTargets ? {photoTargets: look.photoTargets} : {})));
    layer.add(node);
    layer.updateMatrixWorld(true);
    // A piece that takes no photo (a fan's blades) keeps its finish, but still covers what lies behind it.
    const plain = new Set(built.filter(([, , takesPhoto]) => !takesPhoto).map(([name]) => look.id + '/' + name));
    if (photos.length && look.photoTop) for (const k of projectPhotos(node, photos, m => plain.has(m.name))) photosUsed.add(k);
  }
  return {layer, photosUsed};
}

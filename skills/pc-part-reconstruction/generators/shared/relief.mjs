// Relief parts: heatsinks, covers and shrouds, the board-specific large parts. A relief job model gives an outline
// read off a registered photo, a base and a height, optional fins and an optional overhang; part_build turns the
// outline into the connector frame (centred on its bounding box) and this draws it, in role body. After the earlier
// hand-built model's relief (c1afc65 build.js): the outline extruded, and with fins a core under full-outline slabs
// thicknessMm thick every pitchMm down from the top. The core is the outline shrunk by the gap between two fins on
// each side, so it stays hidden behind them. The overhang is a top plate on its own outline, reaching past the body.
import {group, mesh, role} from '#shapes/geometry.mjs';
import {extrude} from '#shapes/profile.mjs';

const extent = outline => {
  const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
  return {min: [Math.min(...xs), Math.min(...zs)], max: [Math.max(...xs), Math.max(...zs)]};
};

// relief: {outlineMm: [[x, z], ...] in the connector frame, baseMm, heightMm, fins?: {pitchMm, thicknessMm},
// overhang?: {outlineMm, thicknessMm}}. The top of the part is at baseMm + heightMm.
export function reliefObject({outlineMm, baseMm, heightMm, fins, overhang}) {
  const body = role('body'), top = baseMm + heightMm, nodes = [];
  if (!fins) nodes.push(mesh('relief-body', extrude(outlineMm, [], baseMm, heightMm), body));
  else {
    const {min, max} = extent(outlineMm), gap = fins.pitchMm - fins.thicknessMm, cx = (min[0] + max[0]) / 2, cz = (min[1] + max[1]) / 2;
    const scale = k => Math.max(0.1, 1 - (2 * gap) / Math.max(1e-9, max[k] - min[k]));
    const core = outlineMm.map(([x, z]) => [cx + (x - cx) * scale(0), cz + (z - cz) * scale(1)]);
    nodes.push(mesh('relief-core', extrude(core, [], baseMm, heightMm), body));
    for (let k = 0; top - k * fins.pitchMm - fins.thicknessMm >= baseMm - 1e-9; k++) nodes.push(mesh('relief-fin' + k, extrude(outlineMm, [], top - k * fins.pitchMm - fins.thicknessMm, fins.thicknessMm), body));
  }
  if (overhang) nodes.push(mesh('relief-overhang', extrude(overhang.outlineMm, [], top - overhang.thicknessMm, overhang.thicknessMm), body));
  return group('relief', nodes);
}

// The envelope of a relief in the connector frame: the outline and the overhang, from its base to its top.
export function reliefEnvelope({outlineMm, baseMm, heightMm, overhang}) {
  const {min, max} = extent([...outlineMm, ...(overhang?.outlineMm ?? [])]);
  return {min: [min[0], baseMm, min[1]], max: [max[0], baseMm + heightMm, max[1]]};
}

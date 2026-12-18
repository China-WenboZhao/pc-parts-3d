// Compare dimensions of the exported rigid geometry in product coordinates (GLB metres, source mm).
// Membership follows the physical GLB and the author's cable/accessory annotations. A flexible
// display pose or a clearance limit is useful as a boundary, but is not an exterior dimension.
import {bounds} from './glb.mjs';

const axes = ['x', 'y', 'z'];
const round = n => Math.round(n * 1000) / 1000;

export function physicalSize({geometry, instances, body, facts = [], toleranceMm}) {
  const measurements = [], issues = [], nodeBoxes = new Map();
  function combinedBounds(nodes) {
    const corners = [];
    for (const node of nodes) {
      if (node.mesh === null) continue;
      if (!nodeBoxes.has(node.index)) nodeBoxes.set(node.index, bounds(geometry.vertices(node)));
      const box = nodeBoxes.get(node.index);
      if (box) corners.push(box.min, box.max);
    }
    return bounds(corners);
  }
  function compare(id, box, expectedMm, order, sourceIds, locator) {
    if (!box) {
      issues.push(id + ': no geometry for the documented measurement');
      return;
    }
    const measured = order.map(a => (box.max[axes.indexOf(a)] - box.min[axes.indexOf(a)]) * 1000);
    measurements.push({id, axes: order, expectedMm, measuredMm: measured.map(round), toleranceMm, sourceIds, locator});
    for (const [i, value] of measured.entries()) {
      const delta = value - expectedMm[i];
      if (Math.abs(delta) > toleranceMm + 1e-4) issues.push(id + ' on ' + order[i] + ': mesh measures ' + round(value) + ' mm, source gives ' +
        round(expectedMm[i]) + ' mm (' + round(Math.abs(delta)) + ' mm ' + (delta < 0 ? 'short' : 'over') + ')');
    }
  }
  const envelope = body.envelopeMm;
  if (envelope?.label === 'drawn' && envelope.scope !== 'clearance') {
    const excluded = new Set();
    for (const i of instances.filter(i => i.cable || i.accessory)) {
      const root = geometry.byName.get('instance:' + i.id);
      if (root) for (const n of geometry.subtree(root)) excluded.add(n.index);
    }
    compare('Rigid exterior', combinedBounds(geometry.nodes.filter(n => !excluded.has(n.index))),
      envelope.max.map((v, i) => round(v - envelope.min[i])), axes, envelope.sources, envelope.locator);
  }
  for (const fact of facts) {
    const measurement = fact.modelMeasurement;
    if (measurement === undefined) continue;
    const values = Array.isArray(fact.value) ? fact.value : [fact.value];
    const order = measurement?.axes, ids = measurement?.members;
    if (!Array.isArray(order) || !order.length || order.length !== values.length || new Set(order).size !== order.length ||
        !order.every(a => axes.includes(a)) || !values.every(n => Number.isFinite(n) && n > 0) ||
        !Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) {
      issues.push(fact.id + ': modelMeasurement needs rigid members and one product axis per positive dimension in mm');
      continue;
    }
    const roots = ids.map(id => geometry.byName.get('instance:' + id) ?? geometry.byName.get('look:' + id));
    if (roots.some(n => !n)) {
      issues.push(fact.id + ': missing measured member ' + ids.filter((id, i) => !roots[i]).join(', '));
      continue;
    }
    if (['documented', 'nominal', 'verified', 'measured'].includes(fact.status) && fact.sourceIds?.length)
      compare(fact.id, combinedBounds(roots.flatMap(n => geometry.subtree(n))), values, order, fact.sourceIds, fact.locator);
  }
  return {measurements, issues};
}

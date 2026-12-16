// Validate only information supplied by the author. A case can ship with undocumented
// mounts or clearances. References point to the same exported interfaces used by the viewer.
export function caseAssemblyIssues(assembly, interfaces, sources) {
  if (assembly === undefined) return [];
  if (!assembly || typeof assembly !== 'object' || Array.isArray(assembly)) return ['caseAssembly must be an object'];
  const issues = [], ids = new Set(interfaces.map(i => i.id)), receipts = new Set(sources.map(s => s.id));
  const text = value => typeof value === 'string' && value.trim().length > 0;
  const list = (values, field) => {
    if (values === undefined) return [];
    if (Array.isArray(values)) return values;
    issues.push(field + ' must be an array');
    return [];
  };
  const ref = (id, where) => {
    if (!ids.has(id)) issues.push(where + ' references missing interface ' + id);
  };
  const unique = (id, seen, where) => {
    if (seen.has(id)) issues.push(where + ' repeats ' + id);
    seen.add(id);
  };
  const evidence = (row, where) => {
    if (!Array.isArray(row.sources) || !row.sources.length || !row.sources.every(id => receipts.has(id)) || !text(row.locator))
      issues.push(where + ' needs its source receipts and locator');
    if (row.status !== undefined && !['documented', 'estimated', 'unknown'].includes(row.status))
      issues.push(where + ' status must be documented, estimated or unknown');
  };
  const locations = new Set();
  for (const loc of list(assembly.locations, 'caseAssembly.locations')) {
    if (!loc) { issues.push('Invalid case location'); continue; }
    ref(loc.interfaceId, 'case location');
    unique(loc.interfaceId, locations, 'case locations');
    const options = new Set(), occupants = new Set();
    for (const item of list(loc.options, 'case location options')) {
      if (!item || !text(item.id) || !text(item.kind) || !text(item.format) || !Number.isSafeInteger(item.count) || item.count < 1) {
        issues.push('Invalid mounting option at ' + loc.interfaceId);
        continue;
      }
      unique(item.id, options, 'options at ' + loc.interfaceId);
      evidence(item, loc.interfaceId + '/' + item.id);
    }
    for (const id of list(loc.installed, 'case location installed parts')) {
      ref(id, loc.interfaceId + ' installed part');
      unique(id, occupants, 'installed parts at ' + loc.interfaceId);
    }
  }
  for (const item of list(assembly.limits, 'caseAssembly.limits')) {
    if (!item || !text(item.kind) || !text(item.dimension) || !text(item.conditions) ||
      !(item.valueMm === null || (Number.isFinite(item.valueMm) && item.valueMm >= 0))) {
      issues.push('Case clearance needs a kind, dimension, conditions and nonnegative valueMm or null');
      continue;
    }
    if (item.interfaceId !== undefined) ref(item.interfaceId, 'case clearance');
    if (item.status === 'unknown' && item.valueMm !== null) issues.push('An unknown case clearance must have valueMm null');
    evidence(item, item.kind + ' ' + item.dimension);
  }
  const panels = new Set();
  for (const id of list(assembly.removablePanels, 'caseAssembly.removablePanels')) {
    ref(id, 'removable panel');
    unique(id, panels, 'removable panels');
  }
  return issues;
}

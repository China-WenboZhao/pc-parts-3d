// Cable families can share sockets. Membership identifies only which loose ends are on one cable.
export function cableAssemblyIssues(cables, interfaces, sources) {
  if (cables === undefined) return [];
  if (!Array.isArray(cables)) return ['cableAssemblies must be an array'];
  const issues = [], ids = new Set(), members = new Set();
  const placed = new Set(interfaces.map(i => i.id)), receipts = new Set(sources.map(s => s.id));
  for (const cable of cables) {
    if (!cable?.id || ids.has(cable.id) || !cable.label || !cable.locator) {
      issues.push('Cable needs a unique ID, label and source locator');
      continue;
    }
    ids.add(cable.id);
    if (!Array.isArray(cable.sources) || !cable.sources.length || cable.sources.some(id => !receipts.has(id)))
      issues.push(cable.id+' needs cable source receipts');
    if (cable.lengthMm != null && !(Number.isFinite(cable.lengthMm) && cable.lengthMm > 0))
      issues.push(cable.id+' has an invalid nominal length');
    if (!Array.isArray(cable.ends) || !Array.isArray(cable.bodies ?? [])) {
      issues.push(cable.id+' needs a list of ends and optional bodies');
      continue;
    }
    for (const end of cable.ends) if (!['psu', 'device', 'wall'].includes(end?.side)) issues.push(cable.id+' has an invalid cable end');
    for (const id of [...cable.ends.map(end => end?.interfaceId), ...(cable.bodies ?? [])]) {
      if (!placed.has(id) || members.has(id)) issues.push(cable.id+' has an unknown or repeated member '+id);
      members.add(id);
    }
  }
  return issues;
}

import {accessoryFile} from '../../scripts/paths.mjs';

function checkGroups(groups) {
  if (!Array.isArray(groups)) throw Error('accessories must be an array');
  const ids = new Set(), members = new Set();
  for (const entry of groups) {
    accessoryFile(entry?.id);
    if (ids.has(entry.id)) throw Error('Duplicate accessory id ' + entry.id);
    ids.add(entry.id);
    if (typeof entry.label !== 'string' || !entry.label.trim() || !Array.isArray(entry.members) || !entry.members.length)
      throw Error(entry.id + ' needs an accessory label and members');
    for (const id of entry.members) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(id) || members.has(id))
        throw Error(entry.id + ' has an invalid or repeated accessory member ' + id);
      members.add(id);
    }
  }
  return members;
}

// One owner for each physical member. A fixed lead has no PSU-side plug. The old per-instance
// accessory annotation identifies a single loose item when no authored group already owns it.
export function accessoryGroups(part) {
  const authored = part.accessories === undefined ? [] : part.accessories;
  const claimed = checkGroups(authored), groups = [...authored];
  const slug = id => id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  if (part.identity.kind === 'psu' && Array.isArray(part.cableAssemblies)) for (const cable of part.cableAssemblies) {
    if (!Array.isArray(cable?.ends) || !cable.ends.some(e => e?.side === 'psu') || !cable.ends.some(e => ['device', 'wall'].includes(e?.side))) continue;
    const members = [...cable.ends.map(e => e.interfaceId), ...(cable.bodies ?? [])];
    if (groups.some(group => members.every(id => group.members.includes(id)))) continue;
    groups.push({id: slug(cable.id), label: cable.label, members});
    for (const id of members) claimed.add(id);
  }
  for (const instance of part.instances) if (instance.accessory && !claimed.has(instance.id))
    groups.push({id: slug(instance.id), label: instance.label ?? instance.id.replace(/[_-]+/g, ' '), members: [instance.id]});
  const built = new Set([...part.instances, ...(part.looks ?? [])].map(i => i.id));
  for (const id of checkGroups(groups)) if (!built.has(id)) throw Error('No built accessory member ' + id);
  return groups.map(({id, label, members}) => ({id, label, members}));
}

// Validate paths before any caller reads or writes a catalog member.
export function accessoryCatalog(asset) {
  const entries = asset.accessories === undefined ? [] : asset.accessories;
  checkGroups(entries);
  for (const entry of entries) {
    if (entry.glb !== accessoryFile(entry.id) || typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256))
      throw Error(entry.id + ' has an invalid accessory GLB path or SHA-256');
  }
  return entries;
}

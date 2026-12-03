// Shared GLB structure and per-contact annotation checks; these do not prove physical geometry.
export function parseGlb(bytes) {
  if (bytes.length < 28 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw Error('Invalid GLB header or size');
  const length = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || length % 4 || 20 + length > bytes.length) throw Error('Invalid GLB JSON chunk');
  return JSON.parse(bytes.toString('utf8', 20, 20 + length));
}

export function contactEvidence(gltf, iface) {
  const tagged = (gltf.nodes ?? []).filter(n => n.extras?.interfaceId === iface.id && n.extras?.featureType === 'contact');
  const positions = tagged.map(n => n.extras.contactPosition);
  const contacts = iface.contacts ?? {};
  const expectedCount = ['verified', 'nominal'].includes(contacts.populated?.status) ? contacts.populated.value : null;
  const totalPositions = contacts.positions?.value;
  const missing = contacts.layout?.missingPositions ?? [];
  const issues = [];
  if (tagged.some(n => !Number.isInteger(n.mesh) || n.mesh < 0 || n.mesh >= (gltf.meshes?.length ?? 0))) issues.push('Contact annotation does not identify an actual mesh');
  if (new Set(positions).size !== positions.length) issues.push('Duplicate modeled pin identity');
  if (positions.some(p => !Number.isInteger(p) || p < 1 || (Number.isInteger(totalPositions) && p > totalPositions) || missing.includes(p))) issues.push('Invalid or absent modeled contact position');
  if (expectedCount !== null && positions.length !== expectedCount) issues.push('Tagged modeled contacts ' + positions.length + ' vs documented ' + expectedCount);
  if (contacts.modeledCount != null && contacts.modeledCount !== positions.length) issues.push('Declared modeled contact count disagrees with GLB');
  return {count: positions.length, positions, expectedCount, annotationCoverage: issues.length ? 'fail' : expectedCount === null ? 'unknown' : 'pass', issues, note: 'Annotation coverage only; actual contact shape, dimensions and physical pin-1 mapping require review'};
}

// Shared GLB structure and per-contact annotation checks; these do not prove physical geometry.
import {readGlb} from './glb-reader.mjs';

// The glTF JSON of GLB bytes, through the one GLB container reader.
export const parseGlb = bytes => readGlb(bytes).gltf;

export function contactEvidence(gltf, iface) {
  const tagged = (gltf.nodes ?? []).filter(n => n.extras?.interfaceId === iface.id && n.extras?.featureType === 'contact');
  const positions = tagged.map(n => n.extras.contactPosition);
  const contacts = iface.contacts ?? {};
  // An outline-only interface models no contacts, whatever count its source gives.
  const expectedCount = iface.outlineOnly ? 0 : ['verified', 'nominal'].includes(contacts.populated?.status) ? contacts.populated.value : null;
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

// The Khronos glTF Validator, the npm package gltf-validator: an exact-pinned devDependency (package.json), installed
// by npm ci and loaded from node_modules on first use, never on import. part_build validates every GLB it writes and
// records the receipt in evidence/format.json (paths.mjs LAYOUT.format); the format gate validates the current GLB
// itself when no current receipt exists, so no step waits for a manual command. validate-glb.mjs is the same check
// for a hand-built job. No three.js and no network: the validator reads only the bytes it is given.
import {createRequire} from 'node:module';
import {hash} from './job-files.mjs';
import {LAYOUT} from './paths.mjs';

export const VALIDATOR_TOOL = 'Khronos glTF Validator';
export const VALIDATOR_PACKAGE = 'gltf-validator';

let validator = null;
const receipts = new Map();

// The format receipt of GLB bytes: {tool, validatorVersion, modelSha256, errors, warnings, infos, issueCounts,
// severeMessages}, the shape evidence/format.json holds. The same bytes give the same receipt, so it is computed once
// per process. Throws when the package is not installed.
export async function validateGlb(bytes) {
  const modelSha256 = hash(bytes);
  if (!receipts.has(modelSha256)) {
    validator ??= createRequire(import.meta.url)(VALIDATOR_PACKAGE);
    // A GLB is self-contained, so the URI only names it in the messages; a fixed name keeps the receipt path-free.
    const report = await validator.validateBytes(new Uint8Array(bytes), {uri: LAYOUT.glb.split('/').pop(), maxIssues: 0});
    const messages = report.issues?.messages ?? [];
    const issueCounts = {};
    for (const message of messages) issueCounts[message.code] = (issueCounts[message.code] ?? 0) + 1;
    receipts.set(modelSha256, {
      tool: VALIDATOR_TOOL, validatorVersion: report.validatorVersion, modelSha256,
      errors: report.issues.numErrors, warnings: report.issues.numWarnings, infos: report.issues.numInfos,
      issueCounts, severeMessages: messages.filter(m => m.severity < 2)
    });
  }
  return structuredClone(receipts.get(modelSha256));
}

// Why a receipt does not pass the format gate, or null: another tool, or any error or warning. Infos and hints pass.
export function receiptIssue(receipt) {
  if (receipt?.tool === VALIDATOR_TOOL && receipt.errors === 0 && receipt.warnings === 0) return null;
  const codes = (receipt?.severeMessages ?? []).map(m => m.code + (m.pointer ? ' at ' + m.pointer : '')).slice(0, 5);
  return 'GLB format validator has errors/warnings or wrong tool' + (receipt?.tool === VALIDATOR_TOOL ? ': ' + receipt.errors + ' errors, ' + receipt.warnings + ' warnings' + (codes.length ? ' (' + codes.join('; ') + ')' : '') : '');
}

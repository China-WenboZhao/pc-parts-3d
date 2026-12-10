// Write the Khronos glTF Validator receipt of a GLB to a format report, for a hand-built job: part_build writes a
// tiered job's report itself, and the format gate validates a GLB without a current report. The validator is the
// gltf-validator package in node_modules (glb-validator.mjs).
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {validateGlb} from './glb-validator.mjs';
import {LAYOUT} from './paths.mjs';
const [file, out] = process.argv.slice(2);
if (!out) {
  console.error('Usage: node validate-glb.mjs JOB/' + LAYOUT.glb + ' JOB/' + LAYOUT.format);
  process.exitCode = 2;
} else {
  try {
    const receipt = await validateGlb(await readFile(file));
    await mkdir(dirname(out), {recursive: true});
    await writeFile(out, JSON.stringify(receipt, null, 2) + '\n');
    console.log(JSON.stringify({errors: receipt.errors, warnings: receipt.warnings, modelSha256: receipt.modelSha256}));
    if (receipt.errors || receipt.warnings) process.exitCode = 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

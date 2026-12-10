#!/usr/bin/env node
// Writes a SYNTHETIC released tiered job to demo/motherboard/synthetic-board, for the viewer. It runs the whole
// loop through agent tools, releasing synthetic standards in a temporary library in tmp/, removed on exit. Nothing
// here describes real hardware.
// demo/ is git-ignored. Usage: node skills/pc-part-reconstruction/scripts/demo-library-job.mjs [root]
// root defaults to the repository; tests pass a temporary directory inside the repository's tmp/, so the job models'
// '#kernel/1/...' imports resolve.
import {access} from 'node:fs/promises';
import path from 'node:path';
import {repoRoot, resolveRoots} from './roots.mjs';
import {createLibrary, runSyntheticLoop} from './test-library-fixture.mjs';

export const DEMO_JOB = 'demo/motherboard/synthetic-board';

const root = path.resolve(process.argv[2] ?? repoRoot);
const job = path.join(root, DEMO_JOB);
if (await access(job).then(() => true, () => false)) {
  console.error(DEMO_JOB + ' already exists under ' + root + '; remove that directory to regenerate it');
  process.exit(1);
}
const library = await createLibrary();
const loop = await runSyntheticLoop(resolveRoots({...library, jobsRoot: path.join(root, 'demo')}), job);
if (!loop.release.released) {
  console.error('The demo job did not release: ' + loop.release.next);
  process.exit(1);
}
console.log('Released SYNTHETIC demo job ' + DEMO_JOB + ' with interfaces ' + Object.keys(loop.release.tiers.interfaces).join(', '));
console.log('Its library was temporary (' + library.root + ') and is removed on exit, so part_verify from the CLI fails the gates that read the library; the files are for viewing.');
console.log('View it: node viewer/serve.mjs 5181, then open http://127.0.0.1:5181/viewer/?job=' + DEMO_JOB);

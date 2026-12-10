// Default locations of the repository, library, jobs and generators. Every caller can pass its own roots, which is
// how tests use temporary directories. Source bytes live beside their users: a job's in its resources/ folder, a
// library source's in library/sources/ (paths.mjs). The generators and the geometry kernel are code of this skill,
// in skills/pc-part-reconstruction/generators/ and kernel/<version>/.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const skillRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
// The kernel components import as '#kernel/<version>/<file>' (package.json imports). Released components pin the
// files of KERNEL_VERSION, the only version a 2.0.0 mating.mjs may import.
export const KERNEL_VERSION = '1';
export const kernelDir = (version = KERNEL_VERSION) => path.join(skillRoot, 'kernel', version);
// Test roots that hold component or generator code live in this git-ignored folder, inside the repository, so their
// '#kernel/...' and 'three' imports resolve through the repository's package.json and node_modules/.
export const testRootsDir = path.join(repoRoot, 'tmp');

export function resolveRoots(roots = {}) {
  return {
    repoRoot: path.resolve(roots.repoRoot ?? repoRoot),
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(skillRoot, 'generators'))
  };
}

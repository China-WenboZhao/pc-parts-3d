// Default locations of the repository, library, jobs and generators. Every caller can pass its own roots, which is
// how tests use temporary directories in the OS temp folder: resolve-hooks.mjs resolves three and '#kernel/...' from
// the repository wherever the code lives. Source bytes live beside their users: a job's in its resources/ folder, a
// library source's in library/sources/ (paths.mjs). The generators and the geometry kernel are code of this skill,
// in skills/pc-part-reconstruction/generators/ and kernel/<version>/.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const skillRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
// The kernel that standards' core.mjs and job models' model.mjs import as '#kernel/<version>/<file>' (package.json
// imports). A standard release pins the files of KERNEL_VERSION, the only version they may import.
export const KERNEL_VERSION = '1';
export const kernelDir = (version = KERNEL_VERSION) => path.join(skillRoot, 'kernel', version);

export function resolveRoots(roots = {}) {
  return {
    repoRoot: path.resolve(roots.repoRoot ?? repoRoot),
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(skillRoot, 'generators'))
  };
}

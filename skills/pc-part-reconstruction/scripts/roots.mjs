// Default locations of the repository, library, store, jobs and generators. Every caller can pass its own roots,
// which is how tests use temporary directories.
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

export function resolveRoots(roots = {}) {
  return {
    repoRoot: path.resolve(roots.repoRoot ?? repoRoot),
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    storeRoot: path.resolve(roots.storeRoot ?? path.join(repoRoot, 'store')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(repoRoot, 'generators'))
  };
}

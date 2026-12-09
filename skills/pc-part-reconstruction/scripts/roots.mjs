// Default locations of the repository, library, jobs and generators. Every caller can pass its own roots, which is
// how tests use temporary directories. Source bytes live beside their users: a job's in its resources/ folder, a
// library source's in library/sources/ (paths.mjs).
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

export function resolveRoots(roots = {}) {
  return {
    repoRoot: path.resolve(roots.repoRoot ?? repoRoot),
    libraryRoot: path.resolve(roots.libraryRoot ?? path.join(repoRoot, 'library')),
    jobsRoot: path.resolve(roots.jobsRoot ?? path.join(repoRoot, 'jobs')),
    generatorsRoot: path.resolve(roots.generatorsRoot ?? path.join(repoRoot, 'generators'))
  };
}

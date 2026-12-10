// A Node module resolve hook (module.register, Node >= 20.6) that resolves 'three', 'three/addons/...' and
// '#kernel/<version>/...' from the repository, wherever the importing file lives. Node resolves a bare specifier
// through the node_modules/ folders above the importing file, and a '#' specifier through the nearest package.json,
// so a standard's core.mjs, a job model's model.mjs or a generator outside the repository (a job anywhere on disk,
// or a test root in the OS temp folder) could resolve neither. The hook resolves these specifiers as if the
// repository's package.json imported them: '#kernel/*' through its imports field, three through its node_modules/,
// so every caller shares the repository's one three.js instance and its kernel files. Every other specifier
// resolves as Node would.
//
// The code that loads standards, job models and generators (standards.mjs, job-models.mjs, build-job.mjs) calls
// registerResolveHooks() before its first dynamic import; the CLI and the check scripts load code only through it.
// Node loads this file a second time, on its hooks thread, for resolve(); importing it loads nothing else.
import {register} from 'node:module';

// The specifiers the hook resolves from the repository: three and its subpaths, and the kernel.
export const REPOSITORY_SPECIFIERS = /^(three(\/|$)|#kernel\/)/;
const repositoryPackage = new URL('../../../package.json', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (REPOSITORY_SPECIFIERS.test(specifier)) return nextResolve(specifier, {...context, parentURL: repositoryPackage});
  return nextResolve(specifier, context);
}

let registered = false;
// Register the hook once per process; later calls do nothing.
export function registerResolveHooks() {
  if (registered) return;
  register(import.meta.url);
  registered = true;
}

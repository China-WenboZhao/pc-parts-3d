// A Node module resolve hook that resolves 'three', 'three/addons/...' and '#kernel/<version>/...' from the
// repository, wherever the importing file lives. Node resolves a bare specifier through the node_modules/ folders
// above the importing file, and a '#' specifier through the nearest package.json, so a standard's core.mjs, a job
// model's model.mjs or a generator outside the repository (a job anywhere on disk, or a test root in the OS temp
// folder) could resolve neither. The hook resolves these specifiers as if the repository's package.json imported
// them: '#kernel/*' through its imports field, three through its node_modules/, so every caller shares the
// repository's one three.js instance and its kernel files. Every other specifier resolves as Node would.
//
// Where Node has module.registerHooks (22.15 and later), the hook runs in-thread through it; module.register, which
// Node 26 deprecates, is the fallback for Node 20.6 and later. Either way the same resolve rule applies.
//
// The code that loads standards, job models and generators (standards.mjs, job-models.mjs, build-job.mjs) calls
// registerResolveHooks() before its first dynamic import; the CLI and the check scripts load code only through it.
// With module.register, Node loads this file a second time, on its hooks thread, for resolve(); importing it loads
// nothing else.
import * as nodeModule from 'node:module';

// The specifiers the hook resolves from the repository: three and its subpaths, and the kernel.
export const REPOSITORY_SPECIFIERS = /^(three(\/|$)|#kernel\/)/;
const repositoryPackage = new URL('../../../package.json', import.meta.url).href;
const redirect = (specifier, context) => (REPOSITORY_SPECIFIERS.test(specifier) ? {...context, parentURL: repositoryPackage} : context);

// The module.register form: asynchronous, on the hooks thread.
export async function resolve(specifier, context, nextResolve) {
  return nextResolve(specifier, redirect(specifier, context));
}

let registered = false;
// Register the hook once per process; later calls do nothing.
export function registerResolveHooks() {
  if (registered) return;
  if (typeof nodeModule.registerHooks === 'function') nodeModule.registerHooks({resolve: (specifier, context, nextResolve) => nextResolve(specifier, redirect(specifier, context))});
  else nodeModule.register(import.meta.url);
  registered = true;
}

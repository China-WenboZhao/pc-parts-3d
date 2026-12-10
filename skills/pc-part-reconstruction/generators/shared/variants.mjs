// Job model variants, shared by the generator (part.mjs, assemble.mjs) and the tools (build-job.mjs, job-models.mjs,
// the gates and the briefs). Pure, with no imports, so the tools stay free of three.js.

// The key of an instance's resolved job model in the components map: the model name, then the params the instance
// gives in part.json, if any, in key order. Instances that give the same params share one resolution.
export function variantKey(instance) {
  const params = instance?.params;
  if (params === undefined) return instance?.component;
  const ordered = params && typeof params === 'object' && !Array.isArray(params) ? Object.fromEntries(Object.keys(params).sort().map(k => [k, params[k]])) : params;
  return instance?.component + ' ' + JSON.stringify(ordered);
}

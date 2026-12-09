// The one module that names a job's files and folders. Every tool, gate, generator, test fixture, the viewer and the
// project hook take job paths from here; check-workflow.mjs fails when another module names a job file.
// Pure, with no imports, so the browser viewer, the hook and the generators load it as cheaply as the tools do.
//
// jobs/<kind>/<slug>/
//   workflow.json   the job: request, source receipts, revisions and the ledger anchor (tool-managed)
//   resources/      fetched sources
//   spec/           what the author agent derives: part.json, knowledge.json, components/
//   evidence/       tool-written records that a gate or a ledger binding checks; never edited by hand
//   work/           regenerable by a tool from other files: crops, close-ups, views, overlays, reports
//   output/         the deliverables: model.glb, model.json, asset.json, inventory.json, build-manifest.json, release.json
//   scripts/        job-specific checks, if any
//
// LAYOUT holds job-relative paths, always with '/' separators: the form ledger bindings, receipts and tool arguments
// use. jobPaths(jobDir) gives the same paths under one job directory.

export const LAYOUT = Object.freeze({
  workflow: 'workflow.json',
  resources: 'resources',
  spec: 'spec',
  part: 'spec/part.json',
  knowledge: 'spec/knowledge.json',
  components: 'spec/components',
  evidence: 'evidence',
  ledger: 'evidence/evidence-ledger.jsonl',
  ledgerLock: 'evidence/evidence-ledger.lock',
  review: 'evidence/review.json',
  reviewLock: 'evidence/review.lock',
  renders: 'evidence/renders.json',
  observations: 'evidence/observations.json',
  observationsLock: 'evidence/observations.lock',
  registrations: 'evidence/registrations',
  measurements: 'evidence/measurements',
  placements: 'evidence/measurements/placements.json',
  placementsLock: 'evidence/measurements/placements.lock',
  dimensions: 'evidence/measurements/dimensions',
  dimensionsLock: 'evidence/measurements/dimensions.lock',
  format: 'evidence/format.json',
  work: 'work',
  crops: 'work/crops',
  cropIndex: 'work/crops/index.json',
  cropLock: 'work/crops/index.lock',
  closeups: 'work/closeups',
  views: 'work/views',
  overlays: 'work/overlays',
  report: 'work/workflow-report.json',
  handoff: 'work/workflow-handoff.json',
  output: 'output',
  glb: 'output/model.glb',
  model: 'output/model.json',
  asset: 'output/asset.json',
  inventory: 'output/inventory.json',
  manifest: 'output/build-manifest.json',
  release: 'output/release.json',
  scripts: 'scripts'
});

// The deliverables part_build writes, in the order it writes them.
export const BUILD_OUTPUTS = Object.freeze([LAYOUT.glb, LAYOUT.asset, LAYOUT.inventory, LAYOUT.model, LAYOUT.manifest]);

// The tool-stamped evidence (policies.mjs jobStamps). A directory entry covers the *.json files directly inside it.
export const STAMP_FILES = Object.freeze([
  {dir: LAYOUT.registrations},
  {file: LAYOUT.placements},
  {dir: LAYOUT.dimensions},
  {file: LAYOUT.observations}
]);

// Per-record files, job-relative.
export const registrationFile = id => LAYOUT.registrations + '/' + id + '.json';
export const registrationLock = id => LAYOUT.registrations + '/' + id + '.lock';
export const dimensionFile = name => LAYOUT.dimensions + '/' + name + '.json';
export const cropFile = (sourceId, boxPx) => LAYOUT.crops + '/' + sourceId + '-' + boxPx.join('-') + '.png';
export const closeupFile = (interfaceId, mode) => LAYOUT.closeups + '/' + interfaceId + '-' + mode + '.png';
export const viewFile = (view, mode) => LAYOUT.views + '/' + view + '-' + mode + '.png';
export const overlayFile = (interfaceId, registrationId) => LAYOUT.overlays + '/' + interfaceId + '-' + registrationId + '.png';
export const resourceFile = (id, extension) => LAYOUT.resources + '/' + id + extension;
export const componentDir = (id, version) => LAYOUT.components + '/' + id + '/' + version;
export const workFile = name => LAYOUT.work + '/' + name;

// True when the job-relative path is the folder or lies inside it.
export const within = (folder, relative) => relative === folder || String(relative).startsWith(folder + '/');

// Absolute paths of one job: every LAYOUT entry, and the per-record helpers. The job directory is joined with '/',
// which Node's file APIs accept on every platform.
export function jobPaths(jobDir) {
  const base = String(jobDir).replace(/[\/\\]+$/, '');
  const at = relative => base + '/' + relative;
  return Object.freeze({
    root: base,
    ...Object.fromEntries(Object.entries(LAYOUT).map(([key, relative]) => [key, at(relative)])),
    registrationFile: id => at(registrationFile(id)),
    dimensionFile: name => at(dimensionFile(name)),
    cropFile: (sourceId, boxPx) => at(cropFile(sourceId, boxPx)),
    closeupFile: (interfaceId, mode) => at(closeupFile(interfaceId, mode)),
    viewFile: (view, mode) => at(viewFile(view, mode)),
    overlayFile: (interfaceId, registrationId) => at(overlayFile(interfaceId, registrationId)),
    resourceFile: (id, extension) => at(resourceFile(id, extension)),
    componentDir: (id, version) => at(componentDir(id, version)),
    workFile: name => at(workFile(name)),
    file: relative => at(relative)
  });
}

// The one module that names a job's files and folders. Every tool, gate, generator, test fixture, the viewer and the
// project hook take job paths from here; check-workflow.mjs fails when another module names a job file.
// Pure, with no imports, so the browser viewer, the hook and the generators load it as cheaply as the tools do.
//
// jobs/<kind>/<slug>/
//   workflow.json   the job: request, source receipts, revisions and the ledger anchor (tool-managed)
//   resources/      the source bytes, one <source id>.<ext> per receipt (source_fetch, source_attach, source_import)
//   spec/           what the author agent derives: part.json, knowledge.json, components/<name>/ (the job models)
//   evidence/       tool-written records that a gate or a ledger binding checks, release.json among them; never edited
//                   by hand, and committed
//   work/           regenerable by a tool from other files: crops, close-ups, views, overlays, reports
//   output/         the deliverables part_build writes: model.glb, model.json, asset.json, inventory.json,
//                   build-manifest.json
//   scripts/        job-specific checks, if any
// work/ and output/ are git-ignored: a fresh clone regenerates them from the rest with part_regenerate, which checks
// each file against the sha256 evidence/ records (build.json, crops.json, renders.json).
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
  build: 'evidence/build.json',
  release: 'evidence/release.json',
  // The crop records, committed so a fresh clone can cut each crop again (part_regenerate); the PNGs are in work/.
  cropIndex: 'evidence/crops.json',
  cropLock: 'evidence/crops.lock',
  work: 'work',
  crops: 'work/crops',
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
  scripts: 'scripts'
});

// The deliverables part_build writes, in the order it writes them.
export const BUILD_OUTPUTS = Object.freeze([LAYOUT.glb, LAYOUT.asset, LAYOUT.inventory, LAYOUT.model, LAYOUT.manifest]);

// The tool-stamped evidence (policies.mjs jobStamps). A directory entry covers the *.json files directly inside it.
// build.json holds the author stamp of every part_build: the agent that wrote part.json and the job models.
export const STAMP_FILES = Object.freeze([
  {dir: LAYOUT.registrations},
  {file: LAYOUT.placements},
  {dir: LAYOUT.dimensions},
  {file: LAYOUT.observations},
  {file: LAYOUT.build}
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
export const workFile = name => LAYOUT.work + '/' + name;

// A job model, spec/components/<name>/: the board's own model of one part, which implements a library standard.
//   component.json   implements, the standard's params, the look dimensions, the colours and the housing features
//   model.mjs        build(): the housing, drawn with '#kernel/1/...'
export const MODEL_LAYOUT = Object.freeze({component: 'component.json', model: 'model.mjs'});
export const componentDir = name => LAYOUT.components + '/' + name;
export const componentFile = (name, file) => componentDir(name) + '/' + MODEL_LAYOUT[file];

// True when the job-relative path is the folder or lies inside it.
export const within = (folder, relative) => relative === folder || String(relative).startsWith(folder + '/');

// The library, relative to its root (library/ in the repository, a temporary folder in tests):
//   standards/<id>/<version>/    standard versions: the interface of one connector or mount type
//   sources/index.json           the library source index (library_source_import)
//   sources/<id>.<ext>           each library source's bytes, beside the index, which names the file
// The geometry kernel standards and job models import is code, not library data:
// skills/pc-part-reconstruction/kernel/<version>/, imported as '#kernel/<version>/<file>' (package.json imports).
export const LIBRARY_LAYOUT = Object.freeze({
  standards: 'standards',
  sources: 'sources',
  sourceIndex: 'sources/index.json'
});
export const librarySourceFile = name => LIBRARY_LAYOUT.sources + '/' + name;
export const libraryStandardDir = (id, version) => LIBRARY_LAYOUT.standards + '/' + id + '/' + version;

// One standard version, relative to library/standards/<id>/<version>/. evidence/ is tool-written: standard_review
// writes the review, standard_release the release record and standard_deprecate the deprecation. Once the release
// record exists, no file of the version changes; a fix becomes a new version.
export const STANDARD_LAYOUT = Object.freeze({
  standard: 'standard.json',
  core: 'core.mjs',
  note: 'standard.md',
  renders: 'renders',
  renderIndex: 'renders/renders.json',
  evidence: 'evidence',
  review: 'evidence/review.json',
  reviewLock: 'evidence/review.lock',
  release: 'evidence/release.json',
  deprecation: 'evidence/deprecation.json'
});

// Absolute paths of one library root, joined with '/' like jobPaths.
export function libraryPaths(libraryRoot) {
  const base = String(libraryRoot).replace(/[\/\\]+$/, '');
  const at = relative => base + '/' + relative;
  return Object.freeze({
    root: base,
    ...Object.fromEntries(Object.entries(LIBRARY_LAYOUT).map(([key, relative]) => [key, at(relative)])),
    sourceFile: name => at(librarySourceFile(name)),
    standardDir: (id, version) => at(libraryStandardDir(id, version))
  });
}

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
    componentDir: name => at(componentDir(name)),
    componentFile: (name, file) => at(componentFile(name, file)),
    workFile: name => at(workFile(name)),
    file: relative => at(relative)
  });
}

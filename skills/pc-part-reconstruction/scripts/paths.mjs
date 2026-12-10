// The one module that names a job's and a standard's files. Pure, with no imports, so the browser viewer, the
// generators and the tools load it cheaply.
//
// jobs/<kind>/<slug>/
//   job.json      the request, the author id and the sources (part_init, source_add)
//   resources/    the fetched manufacturer files, one <source id>.<ext> each (source_add only; the hook blocks others)
//   spec/         what the author writes: part.json, knowledge.json, components/<name>/ (the job models)
//   evidence/     tool-written records: crops.json, marks.json, registrations.json, review.json
//   work/         regenerable: crops (photo_crop, part_build), renders (part_render); git-ignored
//   output/       part_build's outputs and report.json; git-ignored

export const LAYOUT = Object.freeze({
  job: 'job.json',
  resources: 'resources',
  part: 'spec/part.json',
  knowledge: 'spec/knowledge.json',
  components: 'spec/components',
  evidence: 'evidence',
  cropIndex: 'evidence/crops.json',
  marks: 'evidence/marks.json',
  registrations: 'evidence/registrations.json',
  review: 'evidence/review.json',
  lock: 'evidence/.lock',
  work: 'work',
  crops: 'work/crops',
  renders: 'work/renders',
  closeups: 'work/renders/closeups',
  views: 'work/renders/views',
  overlays: 'work/renders/overlays',
  output: 'output',
  glb: 'output/model.glb',
  model: 'output/model.json',
  asset: 'output/asset.json',
  inventory: 'output/inventory.json',
  manifest: 'output/build-manifest.json',
  report: 'output/report.json'
});

// The files the generator returns, by job-relative path.
export const BUILD_OUTPUTS = Object.freeze([LAYOUT.glb, LAYOUT.asset, LAYOUT.inventory, LAYOUT.model, LAYOUT.manifest]);

export const cropFile = (sourceId, boxPx) => LAYOUT.crops + '/' + sourceId + '-' + boxPx.join('-') + '.png';
export const closeupFile = (interfaceId, mode) => LAYOUT.closeups + '/' + interfaceId + '-' + mode + '.png';
export const viewFile = (view, mode) => LAYOUT.views + '/' + view + '-' + mode + '.png';
export const overlayFile = (interfaceId, sourceId) => LAYOUT.overlays + '/' + interfaceId + '-' + sourceId + '.png';
export const resourceFile = (id, extension) => LAYOUT.resources + '/' + id + extension;
export const MODEL_LAYOUT = Object.freeze({component: 'component.json', model: 'model.mjs'});
export const componentFile = (name, file) => LAYOUT.components + '/' + name + '/' + MODEL_LAYOUT[file];

// The library, relative to its root (library/ in the repository, a temporary folder in tests).
export const LIBRARY_LAYOUT = Object.freeze({standards: 'standards', sources: 'sources', sourceIndex: 'sources/index.json'});

// One standard version, relative to library/standards/<id>/<version>/. renders/ is regenerable by standard_check;
// review.json holds the standard verdicts (part_review) and freeze.json the hashes standard_freeze pinned.
export const STANDARD_LAYOUT = Object.freeze({
  standard: 'standard.json',
  core: 'core.mjs',
  note: 'standard.md',
  renders: 'renders',
  review: 'review.json',
  freeze: 'freeze.json'
});

// Absolute paths of one library root.
export function libraryPaths(libraryRoot) {
  const base = String(libraryRoot).replace(/[\/\\]+$/, '');
  return Object.freeze({
    root: base,
    standards: base + '/' + LIBRARY_LAYOUT.standards,
    sources: base + '/' + LIBRARY_LAYOUT.sources,
    sourceIndex: base + '/' + LIBRARY_LAYOUT.sourceIndex,
    sourceFile: name => base + '/' + LIBRARY_LAYOUT.sources + '/' + name,
    standardDir: (id, version) => base + '/' + LIBRARY_LAYOUT.standards + '/' + id + '/' + version
  });
}

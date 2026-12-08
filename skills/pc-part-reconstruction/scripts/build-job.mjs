// Generated jobs: resolve part.json against the library, run the job's generator, and check the outputs on disk.
// A part may pin draft or candidate library components. They are built, so the model can be inspected, but the
// library gate fails, which blocks release. Job-local components are never built.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {hash, confined} from './job-files.mjs';
import {resolveComponent, componentSources, librarySources, validateParams, contactTolerance} from './library.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {fromTRS, scaleMatrix} from './transform.mjs';
import {DEFAULT_TOLERANCE_MM, measureContactGrid, placementMatrix, interfaceFrameMatrix, compareFrames, rebuildIssues} from './measured-checks.mjs';

export const PART_FILE = 'part.json';
export const BUILD_OUTPUTS = ['model.glb', 'asset.json', 'inventory.json', 'model.json', 'build-manifest.json'];
const GENERATOR_ID = /^[a-z0-9][a-z0-9-]*$/;

// generators/<id>/generate.mjs must export generator {id, version} and generate(input).
export async function loadGenerator(generatorsRoot, id) {
  if (typeof id !== 'string' || !GENERATOR_ID.test(id)) throw Error('workflow.json build.generator must name a generator directory');
  const file = path.join(generatorsRoot, id, 'generate.mjs');
  let module;
  try {
    module = await import(pathToFileURL(file).href);
  } catch (e) {
    throw Error('Cannot load generator ' + id + ': ' + e.message);
  }
  if (module.generator?.id !== id || typeof module.generate !== 'function') throw Error('Generator ' + id + ' must export generator {id: "' + id + '", version} and generate()');
  return module;
}

// Everything a generator needs, resolved from the job and the library. Throws when the build cannot run.
// Problems that only block release (a component that is not released, a stale release record, a missing
// library source) are returned as libraryIssues.
export async function resolveBuild(root, state, roots) {
  const generator = await loadGenerator(roots.generatorsRoot, state.build?.generator);
  let partBytes;
  try {
    partBytes = await readFile(await confined(root, PART_FILE));
  } catch (e) {
    throw Error('part.json is missing or unreadable: ' + e.message);
  }
  let part;
  try {
    part = JSON.parse(partBytes.toString('utf8'));
  } catch (e) {
    throw Error('part.json is not valid JSON: ' + e.message);
  }
  const instances = Array.isArray(part?.instances) ? part.instances : [];
  const refs = [...new Set(instances.map(i => i?.component).filter(ref => typeof ref === 'string'))].sort();
  const components = new Map();
  const libraryIssues = [];
  for (const ref of refs) {
    const resolved = await resolveComponent({libraryRoot: roots.libraryRoot, jobRoot: root}, ref);
    if (resolved.origin === 'job') throw Error('Cannot build ' + ref + ': it is a job-local component; promote it to library/components to build');
    const sources = await librarySources(roots, [...componentSources(resolved.component)]);
    libraryIssues.push(...resolved.issues, ...sources.issues.map(issue => ref + ': ' + issue));
    components.set(ref, {...resolved, sources: [...sources.entries].map(([id, entry]) => ({...entry, id}))});
  }
  const paramIssues = [];
  for (const instance of instances) {
    const resolved = components.get(instance?.component);
    if (resolved) paramIssues.push(...validateParams(resolved.component, instance.params ?? {}).map(issue => instance.id + ': ' + issue));
  }
  if (paramIssues.length) throw Error('part.json params are invalid: ' + paramIssues.join('; '));
  return {generator, part, partSha256: hash(partBytes), sources: state.sources ?? [], components, libraryIssues};
}

// Run the generator. Returns the output bytes by name, and the resolution they came from.
export async function generateJob(root, state, roots) {
  const resolved = await resolveBuild(root, state, roots);
  const files = await resolved.generator.generate({part: resolved.part, partSha256: resolved.partSha256, sources: resolved.sources, components: resolved.components});
  const names = Object.keys(files ?? {}).sort();
  if (JSON.stringify(names) !== JSON.stringify([...BUILD_OUTPUTS].sort())) throw Error('Generator ' + resolved.generator.generator.id + ' must return exactly ' + BUILD_OUTPUTS.join(', '));
  return {files, resolved};
}

async function currentBytes(root, name) {
  try {
    return await readFile(await confined(root, name));
  } catch {
    return null;
  }
}

const parseJson = bytes => {
  try {
    return bytes ? JSON.parse(bytes.toString('utf8')) : null;
  } catch {
    return null;
  }
};

// Contacts and frames for every instance, measured from model.glb and asset.json on disk.
function measureInstances({resolved, glb, asset}) {
  const issues = [];
  const byInterface = {};
  let geometry = null;
  try {
    geometry = readGeometry(glb);
  } catch (e) {
    issues.push('model.glb cannot be read: ' + e.message);
  }
  const contract = new Map((asset?.interfaces ?? []).map(i => [i.id, i]));
  for (const instance of resolved.part.instances) {
    const component = resolved.components.get(instance.component);
    const params = instance.params ?? {};
    const expected = component.mating.expected(structuredClone(params));
    const built = component.mating.build(structuredClone(params));
    const result = {contacts: 'fail', frames: 'fail'};
    byInterface[instance.id] = result;
    if (!geometry) continue;
    const centres = contactCentres(geometry, instance.id).map(c => ({...c, center: c.center && c.center.map(v => v * 1000)}));
    const contacts = measureContactGrid({centres, expected, toleranceMm: contactTolerance(component.component), expectedToFrame: placementMatrix(instance.placement)});
    issues.push(...contacts.issues.map(issue => instance.id + ' contacts: ' + issue));
    result.contacts = contacts.status;
    const expectedFrame = interfaceFrameMatrix(instance.placement, built.frame);
    const frameIssues = [];
    const node = geometry.byName.get('interface:' + instance.id);
    if (!node) frameIssues.push('model.glb has no node interface:' + instance.id);
    else frameIssues.push(...compareFrames(scaleMatrix(node.world, 1000), expectedFrame, DEFAULT_TOLERANCE_MM, 'interface:' + instance.id));
    const declared = contract.get(instance.id)?.frame;
    if (!declared?.positionMm || !declared?.quaternion) frameIssues.push('asset.json has no frame for ' + instance.id);
    else frameIssues.push(...compareFrames(fromTRS(declared.positionMm, declared.quaternion), expectedFrame, DEFAULT_TOLERANCE_MM, 'asset.json frame'));
    issues.push(...frameIssues.map(issue => instance.id + ' frame: ' + issue));
    result.frames = frameIssues.length ? 'fail' : 'pass';
  }
  return {issues, byInterface};
}

// The library, measured and rebuild gates of a generated job. Never throws: when the build cannot run, all
// three gates fail with the reason. The rebuild gate marks integrityError when an output no longer matches
// build-manifest.json, which means it was changed outside part_build.
export async function buildGates(root, state, roots) {
  let generated;
  try {
    generated = await generateJob(root, state, roots);
  } catch (e) {
    const fail = id => ({id, status: 'fail', issues: [e.message]});
    return {gates: [fail('library'), fail('measured'), fail('rebuild')], measured: {}, resolved: null};
  }
  const {files, resolved} = generated;
  const current = {};
  const bytes = {};
  for (const name of BUILD_OUTPUTS) {
    bytes[name] = await currentBytes(root, name);
    current[name] = bytes[name] ? hash(bytes[name]) : null;
  }
  const manifest = parseJson(bytes['build-manifest.json']);
  const rebuilt = Object.fromEntries(BUILD_OUTPUTS.map(name => [name, hash(files[name])]));
  const rebuild = rebuildIssues({rebuilt, current, manifestOutputs: manifest?.outputs ?? null});
  if (manifest && manifest.part?.sha256 !== resolved.partSha256) rebuild.issues.unshift('part.json changed after the last part_build; run part_build');
  const measured = bytes['model.glb'] ? measureInstances({resolved, glb: bytes['model.glb'], asset: parseJson(bytes['asset.json'])}) : {issues: ['model.glb is missing; run part_build'], byInterface: {}};
  const gate = (id, issues, extra = {}) => ({id, status: issues.length ? 'fail' : 'pass', issues, ...extra});
  return {
    gates: [
      gate('library', resolved.libraryIssues),
      gate('measured', measured.issues),
      gate('rebuild', rebuild.issues, rebuild.tampered ? {integrityError: true} : {})
    ],
    measured: measured.byInterface,
    resolved
  };
}

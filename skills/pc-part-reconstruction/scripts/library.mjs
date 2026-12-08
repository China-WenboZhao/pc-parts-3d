// Component library: load, validate, golden-test, resolve and release component versions.
// library/components/<id>/<version>/ holds component.json, mating.mjs, golden/ renders, review.json and,
// once released, release.json. Released versions never change.
import {readFile, readdir, access} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json} from './job-files.mjs';
import {genders, roles} from './asset-contract.mjs';
import {TIERS, isTier, tierIndex} from './tiers.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {DEFAULT_TOLERANCE_MM, gridCell, measureContactGrid, measureOutline} from './measured-checks.mjs';
import {exportGlb, THREE} from '../../../generators/shared/glb-export.mjs';

export const MAX_PARAM_COMBOS = 256;
export const STATUSES = ['draft', 'candidate', 'released', 'deprecated'];
export const NUMBERINGS = ['row_major', 'column_major', 'zigzag'];
export const PIN_DIRECTIONS = ['input', 'output', 'reference', 'bidirectional'];

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const exists = async file => access(file).then(() => true, () => false);

export function parseRef(ref) {
  const match = /^([a-z0-9][a-z0-9-]*)@(\d+\.\d+\.\d+)$/.exec(typeof ref === 'string' ? ref : '');
  if (!match) throw Error('Component reference must look like id@1.2.3: ' + ref);
  return {id: match[1], version: match[2]};
}

// JSON with object keys sorted at every level, so hashes ignore key order and formatting.
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}

// componentSha256 excludes the lifecycle fields, so releasing or deprecating does not make reviews stale.
export function componentDigest(component) {
  const {status, deprecation, ...content} = component;
  return hash(canonicalJson(content));
}

// Every string under a "source" key or inside a "sources" array, anywhere in the component.
export function componentSources(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach(v => componentSources(v, found));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'source' && typeof child === 'string') found.add(child);
      else if (key === 'sources' && Array.isArray(child)) child.filter(s => typeof s === 'string').forEach(s => found.add(s));
      else componentSources(child, found);
    }
  }
  return found;
}

export function validateParams(component, params) {
  const declared = component.params ?? {};
  if (!params || typeof params !== 'object' || Array.isArray(params)) return ['params must be an object'];
  const issues = [];
  for (const key of Object.keys(params)) if (!(key in declared)) issues.push('Unknown param ' + key);
  for (const [key, spec] of Object.entries(declared)) {
    const value = params[key];
    if (value === undefined) issues.push('Missing param ' + key);
    else if (spec.enum && !spec.enum.includes(value)) issues.push('Param ' + key + ' must be one of ' + spec.enum.join(', '));
    else if (spec.type === 'integer' && (!Number.isInteger(value) || value < spec.min || value > spec.max)) issues.push('Param ' + key + ' must be an integer from ' + spec.min + ' to ' + spec.max);
  }
  return issues;
}

// Golden test combinations: golden.params when given, else the cartesian product of enum params.
export function paramCombos(component) {
  const declared = component.params ?? {};
  if (Array.isArray(component.golden?.params)) {
    if (!component.golden.params.length) throw Error('golden.params must list at least one combination');
    for (const params of component.golden.params) {
      const issues = validateParams(component, params);
      if (issues.length) throw Error('golden.params ' + JSON.stringify(params) + ': ' + issues.join('; '));
    }
    return component.golden.params.map(p => structuredClone(p));
  }
  const names = Object.keys(declared).sort();
  const integers = names.filter(n => !declared[n].enum);
  if (integers.length) throw Error('Integer params (' + integers.join(', ') + ') need an explicit golden.params list');
  let combos = [{}];
  for (const name of names) {
    combos = combos.flatMap(c => declared[name].enum.map(value => ({...c, [name]: value})));
    if (combos.length > MAX_PARAM_COMBOS) throw Error('More than ' + MAX_PARAM_COMBOS + ' param combinations; list golden.params explicitly');
  }
  return combos;
}

// Static component.json rules. where = {id, version} from the directory path.
export function validateComponent(component, where) {
  const issues = [];
  if (!component || typeof component !== 'object') return ['component.json must be an object'];
  if (component.id !== where.id || component.version !== where.version) issues.push('component.json id/version must match its directory ' + where.id + '@' + where.version);
  if (!/^\d+\.\d+\.\d+$/.test(component.version ?? '')) issues.push('version must be semver major.minor.patch');
  if (!STATUSES.includes(component.status)) issues.push('status must be one of ' + STATUSES.join(', '));
  if (typeof component.family !== 'string' || !component.family) issues.push('family is required');
  if (!roles.has(component.matingRole) || component.matingRole === 'unknown') issues.push('matingRole must be a known role other than unknown');
  const mount = component.matingRole === 'mount';
  if (!genders.has(component.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (component.gender === 'unknown')) issues.push(mount ? 'Contactless mounts use gender unknown' : 'Contact gender must be known');
  if (typeof component.pinoutRequired !== 'boolean') issues.push('pinoutRequired must be true or false');
  for (const [name, spec] of Object.entries(component.params ?? {})) {
    const enumOk = Array.isArray(spec?.enum) && spec.enum.length > 0 && new Set(spec.enum).size === spec.enum.length;
    const intOk = spec?.type === 'integer' && Number.isInteger(spec.min) && Number.isInteger(spec.max) && spec.min <= spec.max;
    if (!enumOk && !intOk) issues.push('param ' + name + ' must be {enum: [...]} or {type: "integer", min, max}');
  }
  const pinout = component.contacts?.pinout;
  if (pinout !== undefined) {
    if (!Array.isArray(pinout) || !pinout.length) issues.push('contacts.pinout must be a non-empty array when present');
    else {
      const seen = new Set();
      for (const pin of pinout) {
        if (!Number.isInteger(pin?.pos) || pin.pos < 1 || seen.has(pin.pos)) issues.push('pinout positions must be unique integers from 1');
        seen.add(pin?.pos);
        if (typeof pin?.function !== 'string' || !pin.function || !PIN_DIRECTIONS.includes(pin?.direction)) issues.push('pinout pin ' + pin?.pos + ' needs a function and a direction (' + PIN_DIRECTIONS.join(', ') + ')');
      }
    }
  }
  if (component.pinoutRequired === true && pinout === undefined && !Object.keys(component.params ?? {}).length) issues.push('pinoutRequired without params needs a static contacts.pinout');
  if (!isTier(component.shapeTier)) issues.push('shapeTier must be one of ' + TIERS.join(', '));
  for (const [name, d] of Object.entries(component.dimensions ?? {})) {
    if (!(Number.isFinite(d?.value) && d.value > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !isTier(d?.tier) || typeof d?.source !== 'string') {
      issues.push('dimension ' + name + ' needs value > 0, toleranceMm >= 0, tier and source');
    } else if (tierIndex(component.shapeTier) >= 2 && tierIndex(d.tier) < tierIndex(component.shapeTier)) {
      issues.push('dimension ' + name + ' is ' + d.tier + ', below shapeTier ' + component.shapeTier);
    }
  }
  if (tierIndex(component.shapeTier) >= 2 && !Object.keys(component.dimensions ?? {}).length) issues.push('shapeTier ' + component.shapeTier + ' needs sourced dimensions');
  for (const source of componentSources(component)) if (!source.startsWith('lib:')) issues.push('Component source ' + source + ' must be a lib: ID from library/sources/index.json');
  return issues;
}

// mating.mjs may import only the library kernel and must not reach for clocks, randomness, I/O or the process.
export function scanMatingSource(text) {
  const issues = [];
  for (const match of text.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) {
    const specifier = match[1] ?? match[2];
    if (!/^\.\.\/\.\.\/\.\.\/kernel\/[\w.-]+\.mjs$/.test(specifier)) issues.push('mating.mjs may import only ../../../kernel/*.mjs, not ' + specifier);
  }
  const forbidden = [[/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bprocess\b/, 'process'], [/\bDate\b/, 'Date'], [/Math\.random/, 'Math.random'], [/\bfetch\s*\(/, 'fetch'], [/\bglobalThis\b/, 'globalThis'], [/\bperformance\b/, 'performance']];
  for (const [pattern, what] of forbidden) if (pattern.test(text)) issues.push('mating.mjs must be pure; it uses ' + what);
  return issues;
}

// expected(params) must describe a consistent grid: every populated position at its cell, counts that add up.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': expected() must return an object'];
  const {positions, populated, rows, cols, missing, numbering, pitchMm, pin1Mm, outlineMm} = expected;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0) fail('rows and cols must be non-negative integers');
  if (!NUMBERINGS.includes(numbering)) fail('numbering must be one of ' + NUMBERINGS.join(', '));
  if (!Number.isFinite(pitchMm?.row) || !Number.isFinite(pitchMm?.col) || pitchMm.row < 0 || pitchMm.col < 0) fail('pitchMm needs finite row and col');
  if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p?.position) || !finite3(p?.mm))) fail('positions must be [{position, mm: [x, y, z]}]');
  if (!Array.isArray(missing) || missing.some(p => !Number.isInteger(p)) || new Set(missing).size !== missing.length) fail('missing must be unique integers');
  if (!finite3(outlineMm?.min) || !finite3(outlineMm?.max) || outlineMm.min.some((v, a) => v > outlineMm.max[a])) fail('outlineMm needs min <= max');
  if (issues.length) return issues;
  const total = rows * cols, numbers = positions.map(p => p.position);
  if (populated !== positions.length) fail('populated ' + populated + ' differs from ' + positions.length + ' positions');
  if (new Set(numbers).size !== numbers.length) fail('duplicate positions');
  if (numbers.some(p => p < 1 || p > total || missing.includes(p))) fail('positions must be 1..rows*cols and not missing');
  if (missing.some(p => p < 1 || p > total)) fail('missing positions must be 1..rows*cols');
  if (positions.length + missing.length !== total) fail('populated plus missing must equal rows*cols');
  if (positions.length) {
    if (!finite3(pin1Mm)) fail('pin1Mm is required when contacts are populated');
    else {
      for (const p of positions) {
        const cell = gridCell(expected, p.position);
        if (Math.hypot(cell[0] - p.mm[0], cell[1] - p.mm[1], cell[2] - p.mm[2]) > 1e-6) fail('position ' + p.position + ' is not at its ' + numbering + ' grid cell');
      }
    }
  }
  return issues;
}

export async function loadComponent(dir) {
  const component = await json(path.join(dir, 'component.json'));
  const matingFile = path.join(dir, 'mating.mjs');
  const matingBytes = await readFile(matingFile);
  const matingSha256 = hash(matingBytes);
  // The content hash in the URL makes a changed mating.mjs load fresh instead of from the module cache.
  const mating = await import(pathToFileURL(matingFile).href + '?sha256=' + matingSha256);
  if (typeof mating.build !== 'function' || typeof mating.expected !== 'function') throw Error(matingFile + ' must export build(params) and expected(params)');
  return {dir, component, mating, matingSource: matingBytes.toString('utf8'), componentSha256: componentDigest(component), matingSha256};
}

// Relative paths (with /) of every file under dir, sorted.
export async function listFiles(dir, prefix = '') {
  const out = [];
  const entries = (await readdir(path.join(dir, prefix), {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const relative = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...await listFiles(dir, relative));
    else out.push(relative);
  }
  return out;
}

export async function kernelHashes(libraryRoot) {
  const dir = path.join(libraryRoot, 'kernel'), out = {};
  for (const file of (await listFiles(dir)).filter(f => f.endsWith('.mjs'))) out[file] = hash(await readFile(path.join(dir, file)));
  return out;
}

// Problems that make a released version unusable: changed files, changed content, changed kernel or three.js.
export async function releaseRecordIssues(loaded, libraryRoot) {
  let record;
  try {
    record = await json(path.join(loaded.dir, 'release.json'));
  } catch {
    return ['release.json is missing or unreadable'];
  }
  const issues = [];
  if (record.componentSha256 !== loaded.componentSha256) issues.push('component.json changed since release');
  const files = (await listFiles(loaded.dir)).filter(f => f !== 'component.json' && f !== 'release.json');
  for (const file of files) if (record.files?.[file] !== hash(await readFile(path.join(loaded.dir, file)))) issues.push(file + ' changed or was added since release');
  for (const file of Object.keys(record.files ?? {})) if (!files.includes(file)) issues.push(file + ' was removed since release');
  if (canonicalJson(record.kernel) !== canonicalJson(await kernelHashes(libraryRoot))) issues.push('library/kernel changed since release; release a new component version');
  if (record.threeRevision !== THREE.REVISION) issues.push('three.js r' + THREE.REVISION + ' differs from r' + record.threeRevision + ' used at release');
  return issues;
}

// Find id@version in the job (escape hatch, always draft) or the library, and say whether it may ship.
// Job-local components are reported but not loaded: their code runs only after promotion into the library.
export async function resolveComponent({libraryRoot, jobRoot = null}, ref) {
  const {id, version} = parseRef(ref);
  const libraryDir = path.join(libraryRoot, 'components', id, version);
  const jobDir = jobRoot ? path.join(jobRoot, 'components', id, version) : null;
  const inLibrary = await exists(path.join(libraryDir, 'component.json'));
  const inJob = jobDir ? await exists(path.join(jobDir, 'component.json')) : false;
  if (inLibrary && inJob) throw Error(ref + ' exists both in the library and in the job; remove one');
  if (!inLibrary && !inJob) throw Error('Unknown component ' + ref);
  if (inJob) {
    const component = await json(path.join(jobDir, 'component.json'));
    return {
      dir: jobDir, component, mating: null, ref, id, version, origin: 'job', releaseSha256: null, usable: false,
      componentSha256: componentDigest(component), matingSha256: null,
      issues: [ref + ' is a job-local component, which is always draft; promote it to library/components and release it']
    };
  }
  const loaded = await loadComponent(libraryDir);
  const issues = validateComponent(loaded.component, {id, version}).map(i => ref + ': ' + i);
  let releaseSha256 = null;
  if (loaded.component.status !== 'released') issues.push(ref + ' is ' + loaded.component.status + '; only released components can ship');
  else {
    const releaseIssues = await releaseRecordIssues(loaded, libraryRoot);
    issues.push(...releaseIssues.map(i => ref + ': ' + i));
    if (!releaseIssues.length) releaseSha256 = hash(await readFile(path.join(loaded.dir, 'release.json')));
  }
  return {...loaded, ref, id, version, origin: 'library', releaseSha256, usable: issues.length === 0, issues};
}

function builtIssues(built, label) {
  if (!built?.object3d?.isObject3D) return [label + ': build() must return {object3d: THREE.Object3D, contacts, frame, keepOut}'];
  const issues = [];
  if (!Array.isArray(built.contacts) || built.contacts.some(p => !Number.isInteger(p))) issues.push(label + ': contacts must be a list of populated position numbers');
  const q = built.frame?.quaternion;
  if (!finite3(built.frame?.positionMm) || !Array.isArray(q) || q.length !== 4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > 1e-6) issues.push(label + ': frame needs positionMm [3] and a unit quaternion [x, y, z, w]');
  if (!Array.isArray(built.keepOut) || built.keepOut.some(v => !finite3(v?.minMm) || !finite3(v?.maxMm))) issues.push(label + ': keepOut must be [{minMm, maxMm}]');
  return issues;
}

export const contactTolerance = component => component.dimensions?.pitch?.toleranceMm ?? DEFAULT_TOLERANCE_MM;

// Gate 2: for every param combination, build, export, read the GLB back and measure it against expected(),
// then build again and require identical bytes.
export async function goldenTest(loaded) {
  const {component, mating} = loaded, ref = component.id + '@' + component.version, issues = [], combos = [];
  let list;
  try {
    list = paramCombos(component);
  } catch (e) {
    return {status: 'fail', issues: [ref + ': ' + e.message], combos};
  }
  for (const params of list) {
    const label = ref + ' ' + JSON.stringify(params);
    let expected, built, again;
    try {
      expected = mating.expected(structuredClone(params));
      built = mating.build(structuredClone(params));
    } catch (e) {
      issues.push(label + ': ' + e.message);
      continue;
    }
    const shape = [...validateExpected(expected, label), ...builtIssues(built, label)];
    if (shape.length) {
      issues.push(...shape);
      continue;
    }
    const positions = expected.positions.map(p => p.position).sort((a, b) => a - b);
    if (canonicalJson([...built.contacts].sort((a, b) => a - b)) !== canonicalJson(positions)) issues.push(label + ': build() contacts differ from expected() positions');
    const tagged = [];
    built.object3d.traverse(node => {
      if (node.userData?.featureType === 'contact') tagged.push(node);
    });
    if (tagged.some(node => !node.isMesh)) issues.push(label + ': every contact-tagged node must be a mesh');
    if (component.pinoutRequired && component.contacts?.pinout) {
      const pins = component.contacts.pinout.map(p => p.pos).sort((a, b) => a - b);
      if (canonicalJson(pins) !== canonicalJson(positions)) issues.push(label + ': static pinout must cover exactly the populated positions');
    }
    const bytes = await exportGlb(built.object3d);
    const geometry = readGeometry(bytes);
    const mm = v => v.map(x => x * 1000);
    const centres = contactCentres(geometry).map(c => ({position: c.position, center: c.center && mm(c.center)}));
    const grid = measureContactGrid({centres, expected, toleranceMm: contactTolerance(component)});
    issues.push(...grid.issues.map(i => label + ': ' + i));
    const outline = measureOutline({points: geometry.nodes.flatMap(n => geometry.vertices(n)).map(mm), expected, toleranceMm: contactTolerance(component)});
    issues.push(...outline.issues.map(i => label + ': ' + i));
    try {
      again = await exportGlb(mating.build(structuredClone(params)).object3d);
    } catch (e) {
      issues.push(label + ': second build failed: ' + e.message);
      continue;
    }
    if (!again.equals(bytes)) issues.push(label + ': building twice gave different GLB bytes; build() is not pure');
    if (canonicalJson(mating.expected(structuredClone(params))) !== canonicalJson(expected)) issues.push(label + ': expected() is not pure');
    combos.push({params, glbSha256: hash(bytes)});
  }
  return {status: issues.length ? 'fail' : 'pass', issues, combos};
}

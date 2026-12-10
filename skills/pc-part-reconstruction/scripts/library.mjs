// Component library: load, validate, golden-test, resolve and release component versions.
// library/components/<id>/<version>/ holds component.json, mating.mjs, golden/ renders, review.json and,
// once released, release.json. Released versions never change.
import {readFile, readdir, access, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, save, withFileLock} from './job-files.mjs';
import {librarySourceBytes} from './sources.mjs';
import {imageInfo} from './image-info.mjs';
import {rotateVector} from './transform.mjs';
import {interfaceViews} from './render.mjs';
import {CLOSEUP_MODES} from './review-vocabulary.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {genders, roles} from './asset-contract.mjs';
import {TIERS, isTier, tierIndex} from './tiers.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {DEFAULT_TOLERANCE_MM, contactCell, contactSegments, contactTotal, measureContactGrid, measureOutline} from './measured-checks.mjs';
import {checkRawMeasurement} from './measurements.mjs';
import {DIMENSION_SOURCE_TIERS, derivedShapeTier, evidenceRulesApply, photoMeasureRecord, reconstructionIssues} from './policies.mjs';
import {loadRubric, rubricIssues} from './rubric.mjs';
import {jobPaths, libraryPaths, LIBRARY_LAYOUT} from './paths.mjs';
import {KERNEL_VERSION, kernelDir, repoRoot} from './roots.mjs';

// glb-export.mjs loads three.js. It is imported on first use, so importing this module (and, through it,
// workflow.mjs and agent-tools.mjs) never loads three.js for jobs that do not build or release components.
let exportModule = null;
const glbExport = () => (exportModule ??= import('../generators/shared/glb-export.mjs'));
const exportGlb = async object => (await glbExport()).exportGlb(object);

// The kernel modules a 2.0.0 mating.mjs may import: the files of kernel/1, by the package.json imports specifier.
export const KERNEL_IMPORTS = ['#kernel/' + KERNEL_VERSION + '/geometry.mjs', '#kernel/' + KERNEL_VERSION + '/profile.mjs'];
const IMPORT_SPECIFIERS = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
const importSpecifiers = text => [...text.matchAll(IMPORT_SPECIFIERS)].map(m => m[1] ?? m[2]);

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

// Every string under a "source" or "sourceId" key or inside a "sources" array, anywhere in the component.
export function componentSources(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach(v => componentSources(v, found));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if ((key === 'source' || key === 'sourceId') && typeof child === 'string') found.add(child);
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

// The §7 component rules, for versions from 2.0.0 (spec §7.1 and §7.5, decision D2): a dimension table whose every
// entry matches its raw reading and cites a library source, the variant the photo shows, and parameters that carry
// millimetres, counts or names of dimensions, never photo pixels.
const DIMENSION_NAME = /^[a-z][A-Za-z0-9]*$/;
const usesEvidenceTable = component => component.variantObserved !== undefined
  || Object.values(component.dimensions ?? {}).some(d => d && typeof d === 'object' && ['valueMm', 'raw', 'sourceId'].some(key => key in d));

function evidenceRuleIssues(component) {
  const issues = [], dimensions = Object.entries(component.dimensions ?? {});
  if (!dimensions.length) issues.push('a component authored under the evidence rules needs a dimensions table, {<name>: {valueMm, raw: {value, unit, locator}, sourceId}}');
  for (const [name, d] of dimensions) {
    if (!DIMENSION_NAME.test(name)) issues.push('dimension ' + name + ' must be a camelCase name, so mating.mjs can read it as dims.' + name);
    if (!(Number.isFinite(d?.valueMm) && d.valueMm > 0) || typeof d?.sourceId !== 'string' || !d.sourceId) {
      issues.push('dimension ' + name + ' needs valueMm > 0, raw {value, unit, locator} and a lib: sourceId');
      continue;
    }
    const raw = checkRawMeasurement({value: d.valueMm, raw: d.raw, status: 'verified'});
    if (!raw.valid) issues.push('dimension ' + name + ': ' + raw.reason);
    if (d.toleranceMm !== undefined && !(Number.isFinite(d.toleranceMm) && d.toleranceMm >= 0)) issues.push('dimension ' + name + ' toleranceMm must be a number >= 0');
  }
  const variant = component.variantObserved;
  if (typeof variant?.sourceId !== 'string' || !['locator', 'description'].every(key => typeof variant?.[key] === 'string' && variant[key].trim())) {
    issues.push('variantObserved needs sourceId, locator and description: the variant the photo shows, which the drawing must be for');
  }
  for (const [name, spec] of Object.entries(component.params ?? {})) {
    if (/px$/i.test(name)) issues.push('param ' + name + ' is in photo pixels; parameters carry millimetres, counts or names of dimensions, never photo-grid units');
    else if (Array.isArray(spec?.enum) && spec.enum.some(v => typeof v === 'number' && !Number.isInteger(v)) && !name.endsWith('Mm')) issues.push('param ' + name + ' has fractional values, so it carries millimetres; name it ' + name + 'Mm');
  }
  return issues;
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
  // contacts.modeled false: a connector whose contacts are not modelled yet. Its gender may stay unknown.
  const modeled = component.contacts?.modeled;
  if (modeled !== undefined && typeof modeled !== 'boolean') issues.push('contacts.modeled must be true or false');
  if (!genders.has(component.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount && component.gender !== 'unknown') issues.push('Contactless mounts use gender unknown');
  else if (!mount && component.gender === 'unknown' && modeled !== false) issues.push('Contact gender must be known unless contacts.modeled is false');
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
  if (evidenceRulesApply(component.version)) issues.push(...evidenceRuleIssues(component));
  else if (usesEvidenceTable(component)) issues.push('components authored under the evidence rules start at 2.0.0');
  else {
    for (const [name, d] of Object.entries(component.dimensions ?? {})) {
      if (!(Number.isFinite(d?.value) && d.value > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !isTier(d?.tier) || typeof d?.source !== 'string') {
        issues.push('dimension ' + name + ' needs value > 0, toleranceMm >= 0, tier and source');
      } else if (tierIndex(component.shapeTier) >= 2 && tierIndex(d.tier) < tierIndex(component.shapeTier)) {
        issues.push('dimension ' + name + ' is ' + d.tier + ', below shapeTier ' + component.shapeTier);
      }
    }
    if (tierIndex(component.shapeTier) >= 2 && !Object.keys(component.dimensions ?? {}).length) issues.push('shapeTier ' + component.shapeTier + ' needs sourced dimensions');
  }
  for (const source of componentSources(component)) if (!source.startsWith('lib:')) issues.push('Component source ' + source + ' must be a lib: ID from library/sources/index.json');
  return issues;
}

// mating.mjs may import only the geometry kernel, as '#kernel/<version>/<file>.mjs', and must not reach for clocks,
// randomness, I/O or the process.
export function scanMatingSource(text) {
  const issues = [];
  for (const specifier of importSpecifiers(text)) {
    if (!/^#kernel\/\d+\/[\w-]+\.mjs$/.test(specifier)) issues.push('mating.mjs may import only #kernel/<version>/*.mjs, not ' + specifier);
  }
  const forbidden = [[/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bprocess\b/, 'process'], [/\bDate\b/, 'Date'], [/Math\.random/, 'Math.random'], [/\bfetch\s*\(/, 'fetch'], [/\bglobalThis\b/, 'globalThis'], [/\bperformance\b/, 'performance']];
  for (const [pattern, what] of forbidden) if (pattern.test(text)) issues.push('mating.mjs must be pure; it uses ' + what);
  return issues;
}

// Under the evidence rules mating.mjs may write only these numbers (spec §7.2); -1 is the unary minus on 1. Every other
// number is a dimension in component.json with its source. Math constants such as Math.PI are names, not literals.
// A regular-expression literal is detected and refused: it hides code from the scan (a '/' or '`' inside the
// regex switches the tokenizer into division, template or comment mode unless the regex body is consumed).
export const ALLOWED_LITERALS = [0, 1, 2, 0.5];
const NUMBER = /^(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/;
const KEYWORDS = new Set(['return','typeof','case','do','else','in','of','new','delete','void','throw','instanceof','yield','await']);

// The numeric literals of a mating.mjs source outside its comments, strings and template text; the ${} expressions of a
// template are code. A regular-expression literal is refused with its own message; a '/' after a value is division.
// prevValue: true after an identifier (non-keyword), number, ')', ']', string or template; false otherwise.
export function literalIssues(text) {
  const issues = [], templates = [];
  let line = 1, depth = 0, i = 0, prevValue = false;
  const skipTo = end => {
    for (; i < end && i < text.length; i++) if (text[i] === '\n') line++;
  };
  // Template text from i up to its closing backtick, or into its next ${ expression.
  const templateText = () => {
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '$' && text[i + 1] === '{') {
        i += 2;
        templates.push(++depth);
        return;
      } else skipTo(i + 1);
    }
    i++;
    prevValue = true; // the template literal closes as a value
  };
  // Regex body from i (after the opening '/'); consume until the closing '/', accounting for escapes and classes.
  const regexBody = () => {
    while (i < text.length && text[i] !== '\n') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '[') {
        i++;
        while (i < text.length && text[i] !== ']' && text[i] !== '\n') {
          if (text[i] === '\\') skipTo(i + 2);
          else skipTo(i + 1);
        }
        if (text[i] === ']') i++;
      } else if (text[i] === '/') {
        i++;
        while (i < text.length && /[a-z]/i.test(text[i])) i++;
        return;
      } else skipTo(i + 1);
    }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      skipTo(end < 0 ? text.length : end);
      // comments don't change prevValue
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      skipTo(end < 0 ? text.length : end + 2);
      // comments don't change prevValue
    } else if (c === '/' && !prevValue) {
      // regex literal: a 2.0.0 mating.mjs may not use one
      issues.push('mating.mjs line ' + line + ' has a regular-expression literal; a 2.0.0 mating.mjs may not use one, because the literal lint reads it as code');
      i++;
      regexBody();
      prevValue = true; // regex literal is a value
    } else if (c === '"' || c === "'") {
      i++;
      while (i < text.length && text[i] !== c && text[i] !== '\n') skipTo(text[i] === '\\' ? i + 2 : i + 1);
      if (text[i] === c) i++;
      prevValue = true;
    } else if (c === '`') {
      i++;
      templateText();
      // prevValue set inside templateText() when the template closes
    } else if (c === '{') {
      depth++;
      i++;
      prevValue = false;
    } else if (c === '}') {
      const closesTemplate = templates.at(-1) === depth;
      depth--;
      i++;
      if (closesTemplate) {
        templates.pop();
        templateText(); // prevValue set inside templateText() when it closes
      } else {
        prevValue = false;
      }
    } else if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < text.length && /[\w$]/.test(text[i])) i++;
      prevValue = !KEYWORDS.has(text.slice(start, i));
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
      const literal = NUMBER.exec(text.slice(i))[0];
      if (!ALLOWED_LITERALS.includes(Number(literal.replace(/_|n$/g, '')))) issues.push('mating.mjs line ' + line + ' uses the literal ' + literal + '; put the dimension in component.json dimensions with its source');
      i += literal.length;
      prevValue = true;
    } else if (c === ')' || c === ']') {
      skipTo(i + 1);
      prevValue = true;
    } else if (/\s/.test(c)) {
      skipTo(i + 1);
      // whitespace does not change prevValue
    } else {
      skipTo(i + 1);
      prevValue = false;
    }
  }
  return issues;
}

const SINGLE_GRID = ['rows', 'cols', 'numbering', 'pitchMm', 'pin1Mm'];

// Segments of a segmented layout: each needs a size, a numbering and its steps, and each starts right after the
// previous one, so positions are numbered continuously from 1.
function segmentIssues(segments) {
  if (!Array.isArray(segments) || !segments.length) return ['segments must be a non-empty array'];
  const issues = [];
  let next = 1;
  segments.forEach((segment, index) => {
    const where = 'segment ' + (index + 1);
    if (!Number.isInteger(segment?.rows) || !Number.isInteger(segment?.cols) || segment.rows < 1 || segment.cols < 1) issues.push(where + ' needs integer rows and cols of at least 1');
    if (!NUMBERINGS.includes(segment?.numbering)) issues.push(where + ' numbering must be one of ' + NUMBERINGS.join(', '));
    if (!finite3(segment?.pin1Mm) || !finite3(segment?.colStepMm) || !finite3(segment?.rowStepMm)) issues.push(where + ' needs pin1Mm, colStepMm and rowStepMm as [x, y, z]');
    if (segment?.firstPosition !== next) issues.push(where + ' must start at position ' + next);
    next += (segment?.rows * segment?.cols) || 0;
  });
  return issues;
}

// expected(params) must describe a consistent layout: every populated position at its cell, counts that add up.
// The layout is either one grid (rows, cols, numbering, pitchMm, pin1Mm) or a list of segments.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': expected() must return an object'];
  const {positions, populated, rows, cols, missing, numbering, pitchMm, pin1Mm, outlineMm, segments, keying} = expected;
  if (segments !== undefined) {
    if (SINGLE_GRID.some(key => expected[key] !== undefined)) fail('segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form');
    segmentIssues(segments).forEach(fail);
  } else {
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0) fail('rows and cols must be non-negative integers');
    if (!NUMBERINGS.includes(numbering)) fail('numbering must be one of ' + NUMBERINGS.join(', '));
    if (!Number.isFinite(pitchMm?.row) || !Number.isFinite(pitchMm?.col) || pitchMm.row < 0 || pitchMm.col < 0) fail('pitchMm needs finite row and col');
  }
  if (keying !== undefined && keying !== null && (typeof keying !== 'string' || !keying)) fail('keying must be a non-empty string or null');
  if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p?.position) || !finite3(p?.mm))) fail('positions must be [{position, mm: [x, y, z]}]');
  if (!Array.isArray(missing) || missing.some(p => !Number.isInteger(p)) || new Set(missing).size !== missing.length) fail('missing must be unique integers');
  if (!finite3(outlineMm?.min) || !finite3(outlineMm?.max) || outlineMm.min.some((v, a) => v > outlineMm.max[a])) fail('outlineMm needs min <= max');
  if (issues.length) return issues;
  const total = contactTotal(expected), numbers = positions.map(p => p.position);
  if (populated !== positions.length) fail('populated ' + populated + ' differs from ' + positions.length + ' positions');
  if (new Set(numbers).size !== numbers.length) fail('duplicate positions');
  if (numbers.some(p => p < 1 || p > total || missing.includes(p))) fail('positions must be 1..' + total + ' (every layout position) and not missing');
  if (missing.some(p => p < 1 || p > total)) fail('missing positions must be 1..' + total);
  if (positions.length + missing.length !== total) fail('populated plus missing must equal the ' + total + ' layout positions');
  if (positions.length) {
    if (segments === undefined && !finite3(pin1Mm)) fail('pin1Mm is required when contacts are populated');
    else {
      for (const p of positions) {
        const cell = contactCell(expected, p.position);
        if (Math.hypot(cell[0] - p.mm[0], cell[1] - p.mm[1], cell[2] - p.mm[2]) > 1e-6) fail('position ' + p.position + ' is not at its ' + (segments === undefined ? numbering : 'segment') + ' grid cell');
      }
    }
  }
  return issues;
}

// Under the evidence rules mating.mjs reads every length from dims, the component.json dimension table as
// {name: valueMm}, which it receives after params (spec §7.1). Callers keep calling build(params), expected(params)
// and landmarks(params).
function withDims(matingModule, component) {
  if (!evidenceRulesApply(component.version)) return matingModule;
  const dims = Object.freeze(Object.fromEntries(Object.entries(component.dimensions ?? {}).map(([name, d]) => [name, d?.valueMm])));
  return {
    build: params => matingModule.build(params, dims),
    expected: params => matingModule.expected(params, dims),
    ...(typeof matingModule.landmarks === 'function' ? {landmarks: params => matingModule.landmarks(params, dims)} : {})
  };
}

export async function loadComponent(dir) {
  const component = await json(path.join(dir, 'component.json'));
  const matingFile = path.join(dir, 'mating.mjs');
  const matingBytes = await readFile(matingFile);
  const matingSha256 = hash(matingBytes);
  const matingSource = matingBytes.toString('utf8');
  // Under the evidence rules, skip the actual import if mating.mjs cites a forbidden module: the import would throw
  // ERR_MODULE_NOT_FOUND, but the schema gate catches the issue from the source text without loading the module.
  if (evidenceRulesApply(component.version)) {
    const forbidden = importSpecifiers(matingSource).find(spec => !KERNEL_IMPORTS.includes(spec));
    if (forbidden) {
      const stub = msg => { throw Error(msg); };
      const stubMating = {build: () => stub('mating.mjs has a forbidden import; fix the schema issues first'), expected: () => stub('mating.mjs has a forbidden import; fix the schema issues first')};
      return {dir, component, mating: withDims(stubMating, component), matingSource, componentSha256: componentDigest(component), matingSha256};
    }
  }
  // The content hash in the URL makes a changed mating.mjs load fresh instead of from the module cache.
  const mating = await import(pathToFileURL(matingFile).href + '?sha256=' + matingSha256);
  if (typeof mating.build !== 'function' || typeof mating.expected !== 'function') throw Error(matingFile + ' must export build(params) and expected(params)');
  return {dir, component, mating: withDims(mating, component), matingSource, componentSha256: componentDigest(component), matingSha256};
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

// The hash of every module of one kernel version, keyed '<version>/<file>' (for example '1/geometry.mjs').
export async function kernelHashes(dir = kernelDir()) {
  const version = path.basename(dir), out = {};
  for (const file of (await listFiles(dir)).filter(f => f.endsWith('.mjs'))) out[version + '/' + file] = hash(await readFile(path.join(dir, file)));
  return out;
}

// What a release pins besides its own files: the kernel/1 hashes, and the three.js the kernel imports, by the
// version and integrity package-lock.json locks. installedThree is the version in node_modules/, which npm ci makes
// equal to the locked one. Reads files only, so it never loads three.js. Tests pass copies of the kernel and repository.
export async function releasePins({kernel = kernelDir(), repo = repoRoot} = {}) {
  const lock = await json(path.join(repo, 'package-lock.json')).catch(() => ({}));
  const locked = lock.packages?.['node_modules/three'] ?? {};
  const installed = await json(path.join(repo, 'node_modules', 'three', 'package.json')).catch(() => ({}));
  return {
    kernel: await kernelHashes(kernel).catch(() => ({})),
    three: {version: locked.version ?? null, integrity: locked.integrity ?? null},
    installedThree: installed.version ?? null
  };
}

// Why the three.js in node_modules/ cannot build a release: missing from package-lock.json, or not the locked version.
function installedThreeIssues(pins) {
  if (!pins.three.version || !pins.three.integrity) return ['package-lock.json pins no three.js version and integrity; run npm install'];
  if (pins.installedThree !== pins.three.version) return ['node_modules has three.js ' + (pins.installedThree ?? 'missing') + ', not the ' + pins.three.version + ' package-lock.json pins; run npm ci'];
  return [];
}

// Problems that make a released version unusable: changed files, changed content, changed kernel or three.js.
// pinRoots ({kernel, repo}) replaces the kernel/1 folder and the repository whose lockfile is read, for tests.
export async function releaseRecordIssues(loaded, libraryRoot, pinRoots = {}) {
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
  const pins = await releasePins(pinRoots), recorded = Object.entries(record.kernel ?? {});
  const changed = recorded.filter(([f, d]) => pins.kernel[f] !== d).map(([f]) => f);
  if (!recorded.length || changed.length) issues.push('kernel changed since release (' + (changed.join(', ') || 'no kernel record') + '); release a new component version');
  const three = record.three ?? {};
  if (three.version !== pins.three.version || three.integrity !== pins.three.integrity) {
    issues.push('three.js ' + pins.three.version + ' (' + pins.three.integrity + ') in package-lock.json differs from ' + three.version + ' (' + three.integrity + ') used at release');
  }
  // A lockfile without three.js is reported once, by the comparison above.
  if (pins.three.version) issues.push(...installedThreeIssues(pins));
  let sourceIndex = {sources: []};
  try { sourceIndex = await json(libraryPaths(libraryRoot).sourceIndex); } catch {}
  for (const s of record.sources ?? []) {
    const entry = (sourceIndex.sources ?? []).find(e => 'lib:' + e.id === s.id);
    if (!entry || entry.sha256 !== s.sha256 || entry.license !== s.license) issues.push('Library source ' + s.id + ' changed since release; release a new component version');
  }
  return issues;
}

// Find id@version in the job (escape hatch, always draft) or the library, and say whether it may ship.
// Job-local components are reported but not loaded: their code runs only after promotion into the library.
export async function resolveComponent({libraryRoot, jobRoot = null}, ref) {
  const {id, version} = parseRef(ref);
  const libraryDir = libraryPaths(libraryRoot).componentDir(id, version);
  const jobDir = jobRoot ? jobPaths(jobRoot).componentDir(id, version) : null;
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
  // Released and deprecated versions are trusted through their hash-locked release record: validateComponent
  // ran when they were released, so a schema rule added later never makes an existing release unusable.
  const trusted = ['released', 'deprecated'].includes(loaded.component.status);
  const schema = trusted
    ? (loaded.component.id === id && loaded.component.version === version ? [] : ['component.json id/version must match its directory ' + ref])
    : validateComponent(loaded.component, {id, version});
  const issues = schema.map(i => ref + ': ' + i);
  let releaseSha256 = null;
  if (loaded.component.status !== 'released') issues.push(ref + ' is ' + loaded.component.status + '; only released components can ship');
  if (['released', 'deprecated'].includes(loaded.component.status)) {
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

// Landmarks (spec §6.1): visibly asymmetric points, each {id, kind, localMm: [x, y, z], view, toleranceMm} in the
// component frame. An id is its kind, or its kind and a colon and a name, such as missing_contact:14 or latch:left.
export const LANDMARK_KINDS = ['missing_contact', 'contact', 'key', 'latch', 'polarizing_wall', 'notch'];
export const LANDMARK_VIEWS = ['top', 'rear'];
export const DEFAULT_LANDMARK_TOLERANCE_MM = 1;

// The landmarks of one parameter combination: those mating.mjs declares with landmarks(params), plus a
// missing_contact landmark at the cell of every gap in the modelled contacts of a component inserted from the top,
// so the released 1.0.0 pin headers have theirs without a change to their files. toleranceMm defaults to half the
// contact pitch, or 1 mm when there is no pitch. Returns {landmarks, issues}; a symmetric component has none.
export function componentLandmarks(loaded, params) {
  const {component, mating} = loaded;
  const expected = mating.expected(structuredClone(params));
  const segments = contactSegments(expected);
  const halfPitch = list => {
    const steps = list.flatMap(s => [s.colStepMm, s.rowStepMm]).map(step => Math.hypot(...step)).filter(v => v > 0);
    return steps.length ? steps.reduce((a, b) => Math.min(a, b)) / 2 : DEFAULT_LANDMARK_TOLERANCE_MM;
  };
  let declared = [];
  if (typeof mating.landmarks === 'function') {
    try {
      declared = mating.landmarks(structuredClone(params));
    } catch (e) {
      return {landmarks: [], issues: ['landmarks() failed: ' + e.message]};
    }
    if (!Array.isArray(declared)) return {landmarks: [], issues: ['landmarks() must return an array']};
  }
  const issues = [], landmarks = [], ids = new Set();
  declared.forEach((landmark, index) => {
    const name = 'landmark ' + (typeof landmark?.id === 'string' ? landmark.id : index + 1);
    const problems = [];
    if (!LANDMARK_KINDS.includes(landmark?.kind)) problems.push(name + ' kind must be one of ' + LANDMARK_KINDS.join(', '));
    else if (typeof landmark.id !== 'string' || !/^\S+$/.test(landmark.id) || !(landmark.id === landmark.kind || landmark.id.startsWith(landmark.kind + ':'))) problems.push(name + ' id must be ' + landmark.kind + ' or start with "' + landmark.kind + ':", with no spaces');
    if (!finite3(landmark?.localMm)) problems.push(name + ' localMm must be [x, y, z] in mm');
    if (!LANDMARK_VIEWS.includes(landmark?.view)) problems.push(name + ' view must be ' + LANDMARK_VIEWS.join(' or '));
    if (landmark?.toleranceMm !== undefined && !(Number.isFinite(landmark.toleranceMm) && landmark.toleranceMm > 0)) problems.push(name + ' toleranceMm must be a positive number');
    if (!problems.length && ids.has(landmark.id)) problems.push(name + ' is declared twice');
    issues.push(...problems);
    if (problems.length) return;
    ids.add(landmark.id);
    landmarks.push({id: landmark.id, kind: landmark.kind, localMm: [...landmark.localMm], view: landmark.view, toleranceMm: landmark.toleranceMm ?? halfPitch(segments)});
  });
  const axis = component.frame?.insertionAxis;
  if (expected.populated > 0 && Array.isArray(axis) && axis[0] === 0 && axis[1] === 1 && axis[2] === 0) {
    for (const position of expected.missing ?? []) {
      const id = 'missing_contact:' + position, cell = contactCell(expected, position);
      if (ids.has(id) || !cell) continue;
      const segment = segments.find(s => position >= s.firstPosition && position < s.firstPosition + s.rows * s.cols);
      landmarks.push({id, kind: 'missing_contact', localMm: cell, view: 'top', toleranceMm: halfPitch([segment])});
    }
  }
  return {landmarks, issues};
}

// The keying the contract states for one parameter combination: one rule, shared with generators/shared/contract.mjs.
export {statedKeying};

// Under the evidence rules the outline from expected() is centred on the frame origin in the board plane (x, z),
// and also at mid-height (y) for a part inserted from the side, within the contact tolerance. The position rule of
// placement_measure and the 180° turn of the landmark gate both rely on it.
export function originIssues(component, expected) {
  const axis = component.frame?.insertionAxis;
  const length = finite3(axis) ? Math.hypot(axis[0], axis[1], axis[2]) : 0;
  if (!length) return ['frame.insertionAxis must be a direction [x, y, z]'];
  const unit = axis.map(v => v / length);
  const centre = [0, 1, 2].map(k => (expected.outlineMm.min[k] + expected.outlineMm.max[k]) / 2);
  const along = centre[0] * unit[0] + centre[1] * unit[1] + centre[2] * unit[2];
  const offset = centre.map((v, k) => v - along * unit[k]);
  offset[0] += along * unit[0]; offset[2] += along * unit[2];
  const distance = Math.hypot(offset[0], offset[1], offset[2]), tolerance = contactTolerance(component);
  if (distance <= tolerance) return [];
  const mm = v => String(Number(v.toFixed(3)) || 0);
  return ['outlineMm is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin (tolerance ' + tolerance + ' mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side'];
}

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
    // A connector with no populated contacts is unmodelled: its contract says unknown, so it declares no layout.
    if (component.matingRole !== 'mount' && expected.populated === 0 && contactTotal(expected) !== 0) issues.push(label + ': a connector without modelled contacts must declare no layout (rows and cols 0, no segments)');
    if (component.contacts?.modeled === false && expected.populated !== 0) issues.push(label + ': contacts.modeled is false, so expected() must have no contacts');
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
    issues.push(...componentLandmarks(loaded, params).issues.map(i => label + ': ' + i));
    if (evidenceRulesApply(component.version)) issues.push(...originIssues(component, expected).map(i => label + ': ' + i));
    try {
      again = await exportGlb(mating.build(structuredClone(params)).object3d);
    } catch (e) {
      issues.push(label + ': second build failed: ' + e.message);
      continue;
    }
    if (!again.equals(bytes)) issues.push(label + ': building twice gave different GLB bytes; build() is not pure');
    if (canonicalJson(mating.expected(structuredClone(params))) !== canonicalJson(expected)) issues.push(label + ': expected() is not pure');
    combos.push({params, keying: statedKeying(component, expected), glbSha256: hash(bytes)});
  }
  return {status: issues.length ? 'fail' : 'pass', issues, combos};
}

// Golden renders use the interface close-up modes.
export const RENDER_MODES = CLOSEUP_MODES;
export const GOLDEN_VIEWPORT = [256, 256];
export const JUDGMENTS = ['housingProfile', 'cavity', 'contactShape', 'contactLayout', 'polarization', 'retention', 'matingFace'];
const MAY_BE_NOT_APPLICABLE = ['cavity', 'retention'];
const MOUNT_NOT_APPLICABLE = ['contactShape', 'contactLayout', 'polarization'];
// A connector whose contacts are not modelled (contacts.modeled false) has no contact shape or layout to pass: the
// reviewer records fail until a version models the contacts. Existing releases are not re-validated.
const CONTACT_JUDGMENTS = ['contactShape', 'contactLayout'];
const contactPassRefused = (component, judgment, status) =>
  status === 'pass' && CONTACT_JUDGMENTS.includes(judgment) && component.matingRole !== 'mount' && component.contacts?.modeled === false
    ? judgment + ' cannot pass while the contacts are not modelled; record fail or model the contacts'
    : null;

const versionDir = (libraryRoot, ref) => {
  const {id, version} = parseRef(ref);
  return libraryPaths(libraryRoot).componentDir(id, version);
};

async function editableComponent(libraryRoot, ref) {
  const dir = versionDir(libraryRoot, ref);
  if (!await exists(path.join(dir, 'component.json'))) throw Error('Unknown library component ' + ref);
  if (await exists(path.join(dir, 'release.json'))) throw Error(ref + ' is released; released versions never change, so create a new version');
  return loadComponent(dir);
}

// Render mating_face, oblique and geometry_only for every golden combination from the exported GLB,
// write golden/combo-<n>-<mode>.png and golden/renders.json, and return the render records.
export async function renderGolden({libraryRoot}, ref) {
  const loaded = await editableComponent(libraryRoot, ref);
  const renders = [];
  await mkdir(path.join(loaded.dir, 'golden'), {recursive: true});
  for (const [index, params] of paramCombos(loaded.component).entries()) {
    const built = loaded.mating.build(structuredClone(params));
    const keying = statedKeying(loaded.component, loaded.mating.expected(structuredClone(params)));
    const geometry = readGeometry(await exportGlb(built.object3d));
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of interfaceViews({triangles, normal: rotateVector(built.frame.quaternion, [0, 0, 1]), viewport: GOLDEN_VIEWPORT})) {
      const file = 'golden/combo-' + index + '-' + view.mode + '.png';
      await writeFile(path.join(loaded.dir, file), view.png);
      renders.push({params, keying, mode: view.mode, file, sha256: hash(view.png), viewport: view.viewport, camera: view.camera, interfacePixels: view.interfacePixels});
    }
  }
  const record = {componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256, renders};
  await save(path.join(loaded.dir, 'golden', 'renders.json'), record);
  return {component: ref, file: 'golden/renders.json', renders};
}

// Gate 3: every combination has all three renders, as PNGs of the recorded size and hash, for the current content.
export async function goldenRenderIssues(loaded) {
  let record;
  try {
    record = await json(path.join(loaded.dir, 'golden', 'renders.json'));
  } catch {
    return {issues: ['golden/renders.json is missing; run component_render'], files: new Set()};
  }
  const issues = [], files = new Set();
  if (record.componentSha256 !== loaded.componentSha256 || record.matingSha256 !== loaded.matingSha256) issues.push('Golden renders are stale; run component_render again');
  for (const params of paramCombos(loaded.component)) {
    for (const mode of RENDER_MODES) {
      const entry = (record.renders ?? []).find(r => r.mode === mode && canonicalJson(r.params) === canonicalJson(params));
      if (!entry) {
        issues.push('Missing ' + mode + ' golden render for ' + JSON.stringify(params));
        continue;
      }
      if (typeof entry.file !== 'string' || !/^golden\/[\w.-]+\.png$/.test(entry.file)) {
        issues.push('Golden render path must be golden/<name>.png: ' + entry.file);
        continue;
      }
      let bytes;
      try {
        bytes = await readFile(path.join(loaded.dir, entry.file));
      } catch {
        issues.push('Missing golden render file ' + entry.file);
        continue;
      }
      const info = imageInfo(bytes);
      if (hash(bytes) !== entry.sha256) issues.push('Golden render hash differs: ' + entry.file);
      if (info?.format !== 'png') issues.push('Golden render is not a PNG: ' + entry.file);
      else if (info.width !== entry.viewport?.[0] || info.height !== entry.viewport?.[1]) issues.push('Golden render ' + entry.file + ' is ' + info.width + 'x' + info.height + ' but declares ' + entry.viewport);
      files.add(entry.file);
    }
  }
  return {issues, files};
}

// A judgment is one verdict or a list of verdicts. Any reviewer type satisfies a gate, but the latest human
// verdict takes precedence over agent verdicts.
export function effectiveVerdict(value) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  return verdicts.findLast(v => v?.reviewer?.type === 'human') ?? verdicts.at(-1) ?? null;
}

export function verdictStampIssues(value, label) {
  const verdicts = Array.isArray(value) ? value : value ? [value] : [];
  if (!verdicts.length) return [label + ': no verdict'];
  const issues = [];
  for (const v of verdicts) {
    if (!['pass', 'fail', 'not_applicable'].includes(v?.status) || typeof v?.reason !== 'string' || !v.reason.trim()) issues.push(label + ': each verdict needs status pass|fail|not_applicable and a reason');
    const r = v?.reviewer;
    if (!['human', 'agent'].includes(r?.type) || typeof r?.id !== 'string' || !r.id.trim() || typeof r?.session !== 'string' || !r.session.trim()) issues.push(label + ': each verdict needs reviewer {type: human|agent, id, session}');
  }
  return issues;
}

// Gate 4: every judgment is stamped, not stale, and passes (or is justifiably not applicable) against golden renders.
export async function judgmentIssues(loaded, goldenFiles) {
  let review;
  try {
    review = await json(path.join(loaded.dir, 'review.json'));
  } catch {
    return ['review.json is missing; record a verdict for every judgment'];
  }
  const issues = [];
  if (review.componentSha256 !== loaded.componentSha256 || review.matingSha256 !== loaded.matingSha256) issues.push('review.json is stale: component.json or mating.mjs changed after review');
  const mount = loaded.component.matingRole === 'mount';
  for (const name of JUDGMENTS) {
    const value = review.judgments?.[name];
    const stamps = verdictStampIssues(value, name);
    if (stamps.length) {
      issues.push(...stamps);
      continue;
    }
    const verdict = effectiveVerdict(value);
    const naAllowed = MAY_BE_NOT_APPLICABLE.includes(name) || (mount && MOUNT_NOT_APPLICABLE.includes(name));
    const refusedPass = contactPassRefused(loaded.component, name, verdict.status);
    if (verdict.status === 'fail') issues.push(name + ' failed (' + verdict.reviewer.type + ' ' + verdict.reviewer.id + '): ' + verdict.reason);
    else if (verdict.status === 'not_applicable' && !naAllowed) issues.push(name + ' cannot be not_applicable for this component');
    else if (refusedPass) issues.push(refusedPass);
    if (!Array.isArray(verdict.renderFiles) || !verdict.renderFiles.length || verdict.renderFiles.some(f => !goldenFiles.has(f))) issues.push(name + ': cite the golden renders the verdict was made from');
  }
  return issues;
}

// The node names in the GLB of every golden combination, built and exported as the golden test builds them.
async function goldenNodeNames(loaded) {
  const combos = [];
  for (const params of paramCombos(loaded.component)) {
    const geometry = readGeometry(await exportGlb(loaded.mating.build(structuredClone(params)).object3d));
    combos.push({params, names: new Set(geometry.nodes.map(node => node.name).filter(name => name !== null))});
  }
  return combos;
}

// A structured housingProfile verdict (spec §7.6): features [{name, seenIn, modelledAs}], one for every housing
// feature the reviewer saw in the drawing or the photo. seenIn lists the lib: sources it was seen in, and modelledAs
// names the node of the golden GLB that models it, or is null when nothing does. A named node must be in the GLB of
// every golden combination, and a pass needs every feature modelled. combos: from goldenNodeNames.
function housingFeatureIssues(features, status, combos) {
  if (!Array.isArray(features) || !features.length) return ['housingProfile needs features [{name, seenIn, modelledAs}], one for every housing feature seen in the drawing or the photo'];
  const issues = [], names = new Set();
  features.forEach((feature, index) => {
    const named = typeof feature?.name === 'string' && feature.name.trim() !== '';
    const seen = Array.isArray(feature?.seenIn) && feature.seenIn.length > 0 && feature.seenIn.every(id => typeof id === 'string' && id.startsWith('lib:'));
    const modelled = feature?.modelledAs === null || (typeof feature?.modelledAs === 'string' && feature.modelledAs.trim() !== '');
    if (!named || !seen || !modelled) {
      issues.push('housingProfile feature ' + (index + 1) + ' needs name, seenIn [lib: source IDs] and modelledAs, a golden GLB node name or null');
      return;
    }
    if (names.has(feature.name)) issues.push('housingProfile feature ' + feature.name + ' is listed twice');
    names.add(feature.name);
    if (feature.modelledAs === null) {
      if (status === 'pass') issues.push('housingProfile cannot pass: ' + feature.name + ' is not modelled (modelledAs null); record fail, or model it and run component_render again');
      return;
    }
    for (const combo of combos) {
      if (!combo.names.has(feature.modelledAs)) issues.push('housingProfile feature ' + feature.name + ' names node ' + feature.modelledAs + ', which the golden GLB of ' + JSON.stringify(combo.params) + ' does not contain');
    }
  });
  return issues;
}

// Whether a component is keyed for the review rubric: a golden combination states a keying or has landmarks.
// A combination whose landmarks are malformed or throw counts as keyed (the component cannot be verified as symmetric),
// whether componentLandmarks reports them as issues or expected() throws.
function componentKeyed(loaded) {
  return paramCombos(loaded.component).some(params => {
    try {
      const keying = statedKeying(loaded.component, loaded.mating.expected(structuredClone(params)));
      if (keying !== null && keying !== 'none') return true;
      const found = componentLandmarks(loaded, params);
      return found.landmarks.length > 0 || found.issues.length > 0;
    } catch {
      return true;
    }
  });
}

// component_review: append one stamped agent verdict for one judgment to an unreleased version's review.json.
// The verdict cites current golden renders (all of them by default) and, optionally, the lib: sources the
// reviewer compared them with; from 2.0.0 a housingProfile verdict also lists the housing features, and every
// verdict answers the review rubric items of its judgment (references/review-rubric.json). A review made
// for other content is replaced: none of its verdicts describe the current component.json and mating.mjs. A
// separate reviewer agent records verdicts, never the component author.
export async function recordComponentVerdict({libraryRoot}, input) {
  const loaded = await editableComponent(libraryRoot, input.component);
  if (!JUDGMENTS.includes(input.judgment)) throw Error('judgment must be one of ' + JUDGMENTS.join(', '));
  if (!['pass', 'fail', 'not_applicable'].includes(input.status)) throw Error('status must be pass, fail or not_applicable');
  const mount = loaded.component.matingRole === 'mount';
  const naAllowed = MAY_BE_NOT_APPLICABLE.includes(input.judgment) || (mount && MOUNT_NOT_APPLICABLE.includes(input.judgment));
  if (input.status === 'not_applicable' && !naAllowed) throw Error(input.judgment + ' cannot be not_applicable for ' + input.component);
  const refusedPass = contactPassRefused(loaded.component, input.judgment, input.status);
  if (refusedPass) throw Error(refusedPass);
  if (input.features !== undefined && input.judgment !== 'housingProfile') throw Error('features belong to a housingProfile verdict only');
  const renders = await goldenRenderIssues(loaded);
  if (renders.issues.length) throw Error('Golden renders are not current (' + renders.issues.join('; ') + '); run component_render first');
  const renderFiles = input.renderFiles ?? [...renders.files].sort();
  const unknown = renderFiles.filter(f => !renders.files.has(f));
  if (!renderFiles.length || unknown.length) throw Error('Cite current golden renders; not current: ' + (unknown.join(', ') || 'none given'));
  // From 2.0.0 a housingProfile verdict lists the housing features; given for an earlier version, they are checked too.
  const structured = input.judgment === 'housingProfile' && (input.features !== undefined || evidenceRulesApply(loaded.component.version));
  if (structured) {
    const issues = housingFeatureIssues(input.features, input.status, await goldenNodeNames(loaded));
    if (issues.length) throw Error(issues.join('; '));
  }
  const features = structured ? input.features.map(({name, seenIn, modelledAs}) => ({name, seenIn, modelledAs})) : null;
  // From 2.0.0 a verdict answers the rubric items of its judgment; given for an earlier version, they are checked too.
  if (input.rubric !== undefined || evidenceRulesApply(loaded.component.version)) {
    const issues = rubricIssues(await loadRubric(), {target: 'component', feature: input.judgment, keyed: componentKeyed(loaded)}, input.rubric ?? {});
    if (issues.length) throw Error(issues.join('; '));
  }
  const sourceIds = input.sourceIds ?? [];
  const sources = await librarySources({libraryRoot}, [...new Set([...sourceIds, ...(features ?? []).flatMap(f => f.seenIn)])]);
  if (sources.issues.length) throw Error(sources.issues.join('; '));
  const verdict = {
    status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session},
    renderFiles, ...(sourceIds.length ? {sourceIds} : {}), ...(features ? {features} : {}), ...(input.rubric !== undefined ? {rubric: input.rubric} : {}), recordedAt: new Date().toISOString()
  };
  const file = path.join(loaded.dir, 'review.json');
  return withFileLock(path.join(loaded.dir, 'review.lock'), 'Component review for ' + input.component + ' is locked; retry', async () => {
    let review = null;
    try {
      review = await json(file);
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error('review.json is unreadable: ' + e.message);
    }
    const current = review?.componentSha256 === loaded.componentSha256 && review?.matingSha256 === loaded.matingSha256 && review?.judgments && typeof review.judgments === 'object';
    const next = current ? review : {componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256, judgments: {}};
    const previous = next.judgments[input.judgment];
    next.judgments[input.judgment] = [...(Array.isArray(previous) ? previous : previous ? [previous] : []), verdict];
    await save(file, next);
    return {component: input.component, judgment: input.judgment, verdict, replacedStaleReview: review !== null && !current, pending: JUDGMENTS.filter(name => !next.judgments[name])};
  });
}

// Gate 5 and the references gate: lib:<id> resolves through library/sources/index.json to the file it names,
// library/sources/<id>.<ext>, whose bytes have the entry's hash.
export async function librarySources({libraryRoot}, ids) {
  const entries = new Map(), issues = [];
  let index = {sources: []};
  try {
    index = await json(libraryPaths(libraryRoot).sourceIndex);
  } catch {
    if (ids.length) issues.push('library/' + LIBRARY_LAYOUT.sourceIndex + ' is missing or unreadable');
  }
  for (const id of ids) {
    const entry = id.startsWith('lib:') ? (index.sources ?? []).find(s => s.id === id.slice(4)) : null;
    if (!entry) {
      issues.push('Library source ' + id + ' is not in library/sources/index.json');
      continue;
    }
    if (!entry.kind || !entry.title || !entry.locator || !['restricted', 'redistributable'].includes(entry.license)) {
      issues.push('Library source ' + id + ' needs kind, title, locator and license restricted|redistributable');
      continue;
    }
    try {
      await librarySourceBytes(libraryRoot, entry);
      entries.set(id, entry);
    } catch (e) {
      issues.push('Library source ' + id + ': ' + e.message);
    }
  }
  return {entries, issues};
}

// Under the evidence rules (spec §2.1 and §2.2): no dimension cites a reconstruction, and the stated shapeTier is the
// lowest tier among the dimension sources. entries: the resolved library sources by lib: ID; a source that did not
// resolve is already a sources issue.
export function dimensionSourceIssues(component, entries) {
  const cited = Object.entries(component.dimensions ?? {}).map(([name, d]) => ({name, id: d?.sourceId, entry: entries.get(d?.sourceId)}));
  if (cited.some(c => !c.entry)) return [];
  const reconstruction = cited.flatMap(c => reconstructionIssues([c.id], [{id: c.id, kind: c.entry.kind}], 'dimension ' + c.name));
  if (reconstruction.length) return reconstruction;
  const {tier, issues} = derivedShapeTier(cited.map(c => c.entry.kind));
  if (issues.length) return issues;
  return tier === component.shapeTier ? [] : ['shapeTier ' + component.shapeTier + ' differs from ' + tier + ', the lowest tier its dimension sources give; state shapeTier ' + tier];
}

// Under the evidence rules a dimension citing a physical_measurement source is the distance of that photo_measure
// record: its valueMm lies within the record's distanceMm ± uncertaintyMm. entries: the resolved library sources.
export async function measuredDimensionIssues(component, entries, libraryRoot) {
  const issues = [];
  for (const [name, d] of Object.entries(component.dimensions ?? {})) {
    const entry = entries.get(d?.sourceId);
    if (entry?.kind !== 'physical_measurement') continue;
    const {record, issues: malformed} = photoMeasureRecord(await librarySourceBytes(libraryRoot, entry));
    if (!record || malformed.length) {
      issues.push('dimension ' + name + ' cites ' + d.sourceId + ', a physical_measurement that is not a photo_measure record');
      continue;
    }
    if (Math.abs(d.valueMm - record.distanceMm) > record.uncertaintyMm + 1e-9) issues.push('dimension ' + name + ' is ' + d.valueMm + ' mm, outside ' + d.sourceId + ', which measures ' + record.distanceMm + ' ± ' + record.uncertaintyMm + ' mm');
  }
  return issues;
}

// Run the five component gates and, when all pass, write release.json and mark the version released.
export async function releaseComponent({libraryRoot}, ref) {
  const loaded = await editableComponent(libraryRoot, ref);
  const gate = (id, issues) => ({id, status: issues.length ? 'fail' : 'pass', issues});
  // Under the evidence rules mating.mjs is linted for literals (spec §7.2) and restricted to the two kernel/1 modules.
  const evidence = evidenceRulesApply(loaded.component.version);
  const schema = [...validateComponent(loaded.component, parseRef(ref)), ...scanMatingSource(loaded.matingSource), ...(evidence ? literalIssues(loaded.matingSource) : [])];
  if (evidence) {
    for (const spec of importSpecifiers(loaded.matingSource)) {
      if (!KERNEL_IMPORTS.includes(spec)) schema.push('mating.mjs imports \'' + spec + '\'; a 2.0.0 mating.mjs may import only ' + KERNEL_IMPORTS.join(' and '));
    }
  }
  if (loaded.component.status !== 'candidate') schema.push('status is ' + loaded.component.status + '; set it to candidate when the version is ready for release');
  // The release pins the kernel and the locked three.js, so the three.js in node_modules/ must be the locked one.
  const pins = await releasePins();
  schema.push(...installedThreeIssues(pins));
  const golden = await goldenTest(loaded);
  const renders = await goldenRenderIssues(loaded);
  const sources = await librarySources({libraryRoot}, [...componentSources(loaded.component)]);
  const sourceIssues = [...sources.issues];
  if (evidence) {
    sourceIssues.push(...dimensionSourceIssues(loaded.component, sources.entries));
    sourceIssues.push(...await measuredDimensionIssues(loaded.component, sources.entries, libraryRoot));
  } else {
    // §2.1 and §2.2 also apply to M1 (non-evidence-rules) releases: a reconstruction source is refused, and a source
    // whose kind gives a tier must not be stated above that tier in the dimension.
    for (const [name, d] of Object.entries(loaded.component.dimensions ?? {})) {
      if (typeof d?.source !== 'string') continue;
      const entry = sources.entries.get(d.source);
      if (!entry) continue;
      const rec = reconstructionIssues([d.source], [{id: d.source, kind: entry.kind}], 'dimension ' + name);
      if (rec.length) { sourceIssues.push(...rec); continue; }
      const kindTier = DIMENSION_SOURCE_TIERS[entry.kind];
      if (kindTier && d.tier && tierIndex(kindTier) < tierIndex(d.tier)) sourceIssues.push('dimension ' + name + ' states ' + d.tier + ', above the ' + kindTier + ' that ' + d.source + ', a ' + entry.kind + ', gives');
    }
  }
  const gates = [gate('schema', schema), gate('golden', golden.issues), gate('renders', renders.issues), gate('judgments', await judgmentIssues(loaded, renders.files)), gate('sources', sourceIssues)];
  if (gates.some(g => g.status === 'fail')) return {released: false, component: ref, gates, issues: gates.flatMap(g => g.issues)};
  await save(path.join(loaded.dir, 'component.json'), {...loaded.component, status: 'released'});
  const files = {};
  for (const file of (await listFiles(loaded.dir)).filter(f => f !== 'component.json' && f !== 'release.json' && f !== 'review.lock')) files[file] = hash(await readFile(path.join(loaded.dir, file)));
  const record = {
    schemaVersion: '1.0', component: ref, releasedAt: new Date().toISOString(),
    componentSha256: loaded.componentSha256, matingSha256: loaded.matingSha256,
    files, kernel: pins.kernel, three: pins.three,
    golden: golden.combos, sources: [...sources.entries].map(([id, entry]) => ({id, sha256: entry.sha256, license: entry.license}))
  };
  await save(path.join(loaded.dir, 'release.json'), record);
  return {released: true, component: ref, gates, release: record};
}

// Deprecation is a status change on a released version; every job pinning it then fails its library gate.
export async function deprecateComponent({libraryRoot}, ref, reason) {
  if (typeof reason !== 'string' || !reason.trim()) throw Error('Explain why the version is deprecated');
  const dir = versionDir(libraryRoot, ref);
  const component = await json(path.join(dir, 'component.json'));
  if (component.status !== 'released' || !await exists(path.join(dir, 'release.json'))) throw Error('Only a released version can be deprecated; ' + ref + ' is ' + component.status);
  await save(path.join(dir, 'component.json'), {...component, status: 'deprecated', deprecation: {reason}});
  return {deprecated: true, component: ref, reason};
}

// Jobs under jobsRoot/<kind>/<sku>/ whose build manifest (paths.mjs) pins this component, exactly or at another version.
export async function libraryImpact({jobsRoot}, ref) {
  const {id} = parseRef(ref);
  const pinned = [], otherVersions = [];
  const dirs = async dir => (await readdir(dir, {withFileTypes: true}).catch(() => [])).filter(e => e.isDirectory()).map(e => path.join(dir, e.name)).sort();
  for (const kindDir of await dirs(jobsRoot)) {
    for (const jobDir of await dirs(kindDir)) {
      let manifest;
      try {
        manifest = await json(jobPaths(jobDir).manifest);
      } catch {
        continue;
      }
      const job = path.relative(jobsRoot, jobDir).split(path.sep).join('/');
      for (const c of manifest.components ?? []) {
        if (c.ref === ref) pinned.push({job, componentSha256: c.componentSha256});
        else if (c.ref?.startsWith(id + '@')) otherVersions.push({job, ref: c.ref});
      }
    }
  }
  return {component: ref, pinned, otherVersions};
}

// Library standards: the interface of one connector or mount type, at library/standards/<id>/<version>/ (paths.mjs
// STANDARD_LAYOUT). standard.json holds the sourced dimension table, the params and the insertion axis; core.mjs the
// pure functions of (dims, params) that give the contacts, the mating face, the envelope and the landmarks, and
// optionally buildCore(), which draws the contacts. No colours and no housing style: each board's job model draws
// its own housing and must conform to the standard (job-models.mjs). standard_render, standard_review and
// standard_release write the renders, the review and the release record; a released version never changes.
import {readFile, readdir, access, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, save, withFileLock} from './job-files.mjs';
import {librarySources, librarySourceBytes, librarySourceEntries} from './sources.mjs';
import {imageInfo} from './image-info.mjs';
import {interfaceViews} from './render.mjs';
import {CLOSEUP_MODES} from './review-vocabulary.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {genders, roles} from './asset-contract.mjs';
import {TIERS, isTier, tierIndex} from './tiers.mjs';
import {readGeometry, contactCentres, bounds} from './glb-reader.mjs';
import {DEFAULT_TOLERANCE_MM, contactCell, contactSegments, contactTotal, measureContactGrid} from './measured-checks.mjs';
import {DIMENSION_SOURCE_TIERS, RECONSTRUCTION, dimensionSourceIssue, lowestTier, photoMeasureRecord} from './policies.mjs';
import {effectiveVerdict, verdictStampIssues} from './verdicts.mjs';
import {loadRubric, refusingAnswers, rubricIssues} from './rubric.mjs';
import {STANDARD_LAYOUT, libraryPaths} from './paths.mjs';
import {shapesDir, repoRoot} from './roots.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';

// glb-export.mjs and standard-figure.mjs load three.js. They are imported on first use, so importing this module (and,
// through it, workflow.mjs and agent-tools.mjs) never loads three.js.
let exportModule = null, figureModule = null;
export const exportGlb = async object => (await (exportModule ??= import('../generators/shared/glb-export.mjs'))).exportGlb(object);
const standardFigure = async input => (await (figureModule ??= import('../generators/shared/standard-figure.mjs'))).standardFigure(input);

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const exists = async file => access(file).then(() => true, () => false);
const words = v => typeof v === 'string' && v.trim() !== '';
const mm = v => String(Number(v.toFixed(3)) || 0);
const AXES = 'xyz';

// ---- Code rules for core.mjs and model.mjs ----

// The modules core.mjs and model.mjs may import: the shapes/ files, by the package.json imports specifier.
export const SHAPE_IMPORTS = ['#shapes/geometry.mjs', '#shapes/profile.mjs'];
const IMPORT_SPECIFIERS = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
export const importSpecifiers = text => [...text.matchAll(IMPORT_SPECIFIERS)].map(m => m[1] ?? m[2]);

// Imports outside the allowlist; such a file is never loaded.
export const forbiddenImports = (text, file) => importSpecifiers(text).filter(spec => !SHAPE_IMPORTS.includes(spec)).map(spec => file + ' imports \'' + spec + '\'; it may import only ' + SHAPE_IMPORTS.join(' and '));

// No clocks, randomness, I/O or the process.
export function purityIssues(text, file) {
  const forbidden = [[/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bprocess\b/, 'process'], [/\bDate\b/, 'Date'], [/Math\.random/, 'Math.random'], [/\bfetch\s*\(/, 'fetch'], [/\bglobalThis\b/, 'globalThis'], [/\bperformance\b/, 'performance']];
  return forbidden.filter(([pattern]) => pattern.test(text)).map(([, what]) => file + ' must be pure; it uses ' + what);
}

// The literal lint: core.mjs and model.mjs may write only these numbers; -1 is the unary minus on 1. Every other
// number is a dimension in the table with its source. Math constants such as Math.PI are names, not literals. A
// regular-expression literal is refused: it hides code from the scan. A colour written as a '#rrggbb' string is
// refused too: colours come from the job model's component.json, each with the photo it was read from.
export const ALLOWED_LITERALS = [0, 1, 2, 0.5];
const NUMBER = /^(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/;
const KEYWORDS = new Set(['return','typeof','case','do','else','in','of','new','delete','void','throw','instanceof','yield','await']);
const COLOUR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

// The literal issues of a source outside its comments; the ${} expressions of a template are code. where: {file,
// table}, the file name and where its dimensions belong. prevValue: true after an identifier (non-keyword), number,
// ')', ']', string or template, when a '/' is division.
export function literalIssues(text, {file, table}) {
  const issues = [], templates = [];
  let line = 1, depth = 0, i = 0, prevValue = false;
  const skipTo = end => {
    for (; i < end && i < text.length; i++) if (text[i] === '\n') line++;
  };
  const colour = (value, at) => {
    if (COLOUR.test(value)) issues.push(file + ' line ' + at + ' writes the colour "' + value + '"; ' + (table === 'standard.json dimensions' ? 'a standard has no colours' : 'put it in component.json colors with the photo it was read from'));
  };
  const templateText = () => {
    let start = i, at = line;
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '$' && text[i + 1] === '{') {
        colour(text.slice(start, i), at);
        i += 2;
        templates.push(++depth);
        return;
      } else skipTo(i + 1);
    }
    colour(text.slice(start, i), at);
    i++;
    prevValue = true;
  };
  const regexBody = () => {
    while (i < text.length && text[i] !== '\n') {
      if (text[i] === '\\') skipTo(i + 2);
      else if (text[i] === '[') {
        i++;
        while (i < text.length && text[i] !== ']' && text[i] !== '\n') skipTo(text[i] === '\\' ? i + 2 : i + 1);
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
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      skipTo(end < 0 ? text.length : end + 2);
    } else if (c === '/' && !prevValue) {
      issues.push(file + ' line ' + line + ' has a regular-expression literal, which the literal lint cannot read as code');
      i++;
      regexBody();
      prevValue = true;
    } else if (c === '"' || c === "'") {
      const start = ++i, at = line;
      while (i < text.length && text[i] !== c && text[i] !== '\n') skipTo(text[i] === '\\' ? i + 2 : i + 1);
      colour(text.slice(start, i), at);
      if (text[i] === c) i++;
      prevValue = true;
    } else if (c === '`') {
      i++;
      templateText();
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
        templateText();
      } else prevValue = false;
    } else if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < text.length && /[\w$]/.test(text[i])) i++;
      prevValue = !KEYWORDS.has(text.slice(start, i));
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] ?? ''))) {
      const literal = NUMBER.exec(text.slice(i))[0];
      if (!ALLOWED_LITERALS.includes(Number(literal.replace(/_|n$/g, '')))) issues.push(file + ' line ' + line + ' uses the literal ' + literal + '; put the dimension in ' + table + ' with its source');
      i += literal.length;
      prevValue = true;
    } else if (c === ')' || c === ']') {
      skipTo(i + 1);
      prevValue = true;
    } else {
      skipTo(i + 1);
      if (!/\s/.test(c)) prevValue = false;
    }
  }
  return issues;
}

// Every code rule of one core.mjs or model.mjs source.
export const codeIssues = (text, where) => [...forbiddenImports(text, where.file), ...purityIssues(text, where.file), ...literalIssues(text, where)];

// ---- References, hashes and release pins ----

export function parseStandardRef(ref) {
  const match = /^([a-z0-9][a-z0-9-]*)@([1-9]\d*)$/.exec(typeof ref === 'string' ? ref : '');
  if (!match) throw Error('A standard reference must look like id@1, such as sata-7pin@1: ' + ref);
  return {id: match[1], version: match[2]};
}

// JSON with object keys sorted at every level, so hashes ignore key order and formatting.
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
export const jsonDigest = value => hash(canonicalJson(value));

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

// The hash of every module in shapes/, keyed by file name (for example 'geometry.mjs').
export async function shapeHashes(dir = shapesDir()) {
  const out = {};
  for (const file of (await listFiles(dir)).filter(f => f.endsWith('.mjs'))) out[file] = hash(await readFile(path.join(dir, file)));
  return out;
}

// What a release pins besides its own files: the shapes/ hashes, and the three.js the shapes import, by the
// version and integrity package-lock.json locks. installedThree is the version in node_modules/, which npm ci makes
// equal to the locked one. Reads files only, so it never loads three.js. Tests pass copies of shapes/ and the repository.
export async function releasePins({shapes = shapesDir(), repo = repoRoot} = {}) {
  const lock = await json(path.join(repo, 'package-lock.json')).catch(() => ({}));
  const locked = lock.packages?.['node_modules/three'] ?? {};
  const installed = await json(path.join(repo, 'node_modules', 'three', 'package.json')).catch(() => ({}));
  return {
    shapes: await shapeHashes(shapes).catch(() => ({})),
    three: {version: locked.version ?? null, integrity: locked.integrity ?? null},
    installedThree: installed.version ?? null
  };
}

function installedThreeIssues(pins) {
  if (!pins.three.version || !pins.three.integrity) return ['package-lock.json pins no three.js version and integrity; run npm install'];
  if (pins.installedThree !== pins.three.version) return ['node_modules has three.js ' + (pins.installedThree ?? 'missing') + ', not the ' + pins.three.version + ' package-lock.json pins; run npm ci'];
  return [];
}

// ---- standard.json ----

export const MAX_PARAM_COMBOS = 256;
export const NUMBERINGS = ['row_major', 'column_major', 'zigzag'];
export const PIN_DIRECTIONS = ['input', 'output', 'reference', 'bidirectional'];
const DIMENSION_NAME = /^[a-z][A-Za-z0-9]*$/;
const UNIT_AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const isUnitAxis = axis => UNIT_AXES.some(u => Array.isArray(axis) && axis.length === 3 && u.every((v, k) => v === axis[k]));
export const axisIndex = axis => axis.findIndex(v => v !== 0);

// Params are counts and names only: {enum: [integers or strings]} or {type: 'integer', min, max}; never photo pixels.
function paramSpecIssues(params) {
  const issues = [];
  if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) return ['params must be an object'];
  for (const [name, spec] of Object.entries(params ?? {})) {
    if (/px$/i.test(name)) issues.push('param ' + name + ' is in photo pixels; params are counts and names, never photo-grid units');
    const enumOk = Array.isArray(spec?.enum) && spec.enum.length > 0 && new Set(spec.enum).size === spec.enum.length && spec.enum.every(v => Number.isInteger(v) || (typeof v === 'string' && v !== ''));
    const intOk = spec?.type === 'integer' && Number.isInteger(spec.min) && Number.isInteger(spec.max) && spec.min <= spec.max;
    if (!enumOk && !intOk) issues.push('param ' + name + ' must be {enum: [integers or names]} or {type: "integer", min, max}; a length belongs in the dimension table');
  }
  return issues;
}

export function validateParams(declared, params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return ['params must be an object'];
  const issues = [];
  for (const key of Object.keys(params)) if (!(key in (declared ?? {}))) issues.push('Unknown param ' + key);
  for (const [key, spec] of Object.entries(declared ?? {})) {
    const value = params[key];
    if (value === undefined) issues.push('Missing param ' + key);
    else if (spec.enum && !spec.enum.includes(value)) issues.push('Param ' + key + ' must be one of ' + spec.enum.join(', '));
    else if (spec.type === 'integer' && (!Number.isInteger(value) || value < spec.min || value > spec.max)) issues.push('Param ' + key + ' must be an integer from ' + spec.min + ' to ' + spec.max);
  }
  return issues;
}

// The param combinations the self-test and the renders cover: standard.combos when given, else every enum combination.
export function paramCombos(standard) {
  const declared = standard.params ?? {};
  if (standard.combos !== undefined) {
    if (!Array.isArray(standard.combos) || !standard.combos.length) throw Error('combos must list at least one param combination');
    for (const params of standard.combos) {
      const issues = validateParams(declared, params);
      if (issues.length) throw Error('combos ' + JSON.stringify(params) + ': ' + issues.join('; '));
    }
    return standard.combos.map(p => structuredClone(p));
  }
  const names = Object.keys(declared).sort();
  const integers = names.filter(n => !declared[n].enum);
  if (integers.length) throw Error('Integer params (' + integers.join(', ') + ') need an explicit combos list');
  let combos = [{}];
  for (const name of names) {
    combos = combos.flatMap(c => declared[name].enum.map(value => ({...c, [name]: value})));
    if (combos.length > MAX_PARAM_COMBOS) throw Error('More than ' + MAX_PARAM_COMBOS + ' param combinations; list combos explicitly');
  }
  return combos;
}

function pinoutIssues(pinout) {
  if (pinout === undefined) return [];
  if (!Array.isArray(pinout) || !pinout.length) return ['pinout must be a non-empty array when present'];
  const issues = [], seen = new Set();
  for (const pin of pinout) {
    if (!Number.isInteger(pin?.pos) || pin.pos < 1 || seen.has(pin.pos)) issues.push('pinout positions must be unique integers from 1');
    seen.add(pin?.pos);
    if (!words(pin?.function) || !PIN_DIRECTIONS.includes(pin?.direction)) issues.push('pinout pin ' + pin?.pos + ' needs a function and a direction (' + PIN_DIRECTIONS.join(', ') + ')');
  }
  return issues;
}

// ---- Outline-only standards ----
// A part with no public drawing, such as a CPU socket or a DIMM socket whose drawing is not published, is an
// outline-only standard: standard.json carries outlineOnly {contactCount, source, locator, drawingSearch}. It gives the
// contact count a source states (a mount gives none) and no contact geometry, so its contacts are recorded as unknown;
// core.mjs exports no contacts() or buildCore(), and may export envelope(), matingFace() and landmarks() only where a
// source gives them. The job model draws the housing from this board's photo_measure records. drawingSearch records
// the search for a drawing that failed: an outline-only standard is a recorded last resort, and its review asks
// whether the search was a reasonable attempt (R-SEARCH-1). An interface placing one reaches T1 at most, and release
// lists it under unknowns, to upgrade when a drawing is found.
export {OUTLINE_ONLY_UNKNOWN as OUTLINE_ONLY_REASON, OUTLINE_ONLY_UPGRADE} from './tiers.mjs';
export const isOutlineOnly = standard => standard?.outlineOnly !== undefined;

// One attempt of the drawing search: {maker, partNumber, url, query, failed}, the maker and the part number tried
// (null when none is known), the URL fetched or the query run, and why it gave no drawing.
function drawingSearchIssues(search) {
  if (!Array.isArray(search) || !search.length) return ['outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}], the makers and part numbers tried, each URL fetched and query run, and why each failed; an outline-only standard is a last resort'];
  const issues = [];
  search.forEach((attempt, index) => {
    const where = 'outlineOnly.drawingSearch[' + index + ']';
    if (!attempt || typeof attempt !== 'object' || Array.isArray(attempt)) return issues.push(where + ' must be {maker, partNumber, url or query, failed}');
    if (!words(attempt.maker)) issues.push(where + ' needs maker, the maker whose drawing was sought');
    if (attempt.partNumber !== undefined && attempt.partNumber !== null && !words(attempt.partNumber)) issues.push(where + ' partNumber must be the part number tried, or null when none is known');
    if (attempt.url !== undefined && !(typeof attempt.url === 'string' && /^https?:\/\/\S+$/.test(attempt.url))) issues.push(where + ' url must be the URL fetched');
    if (attempt.query !== undefined && !words(attempt.query)) issues.push(where + ' query must be the search query run');
    if (attempt.url === undefined && attempt.query === undefined) issues.push(where + ' needs the url fetched or the query run');
    if (!words(attempt.failed)) issues.push(where + ' needs failed, why it gave no drawing');
  });
  return issues;
}

function outlineOnlyIssues(standard, sources) {
  const o = standard.outlineOnly;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['outlineOnly must be {contactCount, source, locator, drawingSearch}'];
  const issues = [];
  if (standard.matingRole === 'mount') {
    if (o.contactCount !== undefined) issues.push('a mount has no contacts; leave outlineOnly.contactCount out');
  } else {
    if (!Number.isInteger(o.contactCount) || o.contactCount < 1) issues.push('outlineOnly.contactCount must be the contact count a source gives, a positive integer');
    if (typeof o.source !== 'string' || !sources.includes(o.source)) issues.push('outlineOnly.source must be the lib: source listed in sources that gives the contact count');
    if (!words(o.locator)) issues.push('outlineOnly.locator must say where its source gives the contact count');
  }
  issues.push(...drawingSearchIssues(o.drawingSearch));
  if (standard.pinout !== undefined) issues.push('an outline-only standard models no contacts, so it has no static pinout; an instance gives the manual\'s pinout in part.json');
  return issues;
}

// Static standard.json rules. where = {id, version} from the directory path.
export function validateStandard(standard, where) {
  if (!standard || typeof standard !== 'object' || Array.isArray(standard)) return ['standard.json must be an object'];
  const issues = [];
  const outline = isOutlineOnly(standard);
  if (standard.id !== where.id || standard.version !== where.version) issues.push('standard.json id/version must match its directory ' + where.id + '@' + where.version);
  if (!words(standard.title)) issues.push('title is required');
  if (!words(standard.author?.id) || !words(standard.author?.session)) issues.push('author must be {id, session} of the agent that wrote the standard; its reviewer must be another agent');
  if (!words(standard.family)) issues.push('family is required');
  const mount = standard.matingRole === 'mount';
  if (!roles.has(standard.matingRole) || standard.matingRole === 'unknown') issues.push('matingRole must be a known role other than unknown');
  if (!genders.has(standard.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (standard.gender === 'unknown')) issues.push(mount ? 'A contactless mount has gender unknown' : 'A connector standard states its contact gender');
  if (typeof standard.pinoutRequired !== 'boolean') issues.push('pinoutRequired must be true or false');
  issues.push(...pinoutIssues(standard.pinout));
  if (standard.keying !== undefined && standard.keying !== null && !words(standard.keying)) issues.push('keying must be a name or null');
  const sources = Array.isArray(standard.sources) ? standard.sources : [];
  // An outline-only mount may cite nothing: it gives no contact count, and its dimensions only where a source gives them.
  if (!Array.isArray(standard.sources) || (!sources.length && !outline) || sources.some(s => typeof s !== 'string' || !s.startsWith('lib:')) || new Set(sources).size !== sources.length) issues.push('sources must list the lib: IDs the standard cites, from library/sources/index.json');
  const dimensions = Object.entries(standard.dimensions ?? {});
  if (standard.dimensions !== undefined && (!standard.dimensions || typeof standard.dimensions !== 'object' || Array.isArray(standard.dimensions))) issues.push('dimensions must be an object');
  else if (!dimensions.length && !outline) issues.push('dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator, tier}}');
  if (outline) issues.push(...outlineOnlyIssues(standard, sources));
  for (const [name, d] of dimensions) {
    if (!DIMENSION_NAME.test(name)) issues.push('dimension ' + name + ' must be a camelCase name, so core.mjs reads it as dims.' + name);
    if (!(Number.isFinite(d?.valueMm) && d.valueMm > 0) || !(Number.isFinite(d?.toleranceMm) && d.toleranceMm >= 0) || !words(d?.locator) || !isTier(d?.tier)) issues.push('dimension ' + name + ' needs valueMm > 0, toleranceMm >= 0, a locator and a tier (' + TIERS.join(', ') + ')');
    if (typeof d?.source !== 'string' || !sources.includes(d.source)) issues.push('dimension ' + name + ' needs a source listed in sources');
  }
  issues.push(...paramSpecIssues(standard.params));
  if (!isUnitAxis(standard.insertionAxis)) issues.push('insertionAxis must be a unit axis, such as [0, 1, 0] for a part inserted from the top');
  if (!(Number.isFinite(standard.toleranceMm) && standard.toleranceMm > 0)) issues.push('toleranceMm, the conformance tolerance of job models, must be a positive number');
  try {
    paramCombos(standard);
  } catch (e) {
    issues.push(e.message);
  }
  return issues;
}

// The standard's tier: the lowest tier of its dimensions.
export const standardTier = standard => lowestTier(Object.values(standard.dimensions ?? {}).map(d => d?.tier).filter(isTier)) ?? 'T0';

// The quaternion [x, y, z, w] that turns +Z, the mating frame's outward normal, onto the insertion axis.
export function frameQuaternion(axis) {
  if (axis[2] === -1) return [0, 1, 0, 0];
  const w = 1 + axis[2], length = Math.hypot(axis[1], axis[0], w);
  return [-axis[1] / length, axis[0] / length, 0, w / length];
}

// ---- Loading and the interface of one param combination ----

export async function loadStandard(dir) {
  const file = name => path.join(dir, STANDARD_LAYOUT[name]);
  let standard;
  try {
    standard = await json(file('standard'));
  } catch (e) {
    throw Error(STANDARD_LAYOUT.standard + ' of ' + dir + ' is missing or not JSON: ' + e.message);
  }
  const coreBytes = await readFile(file('core')).catch(() => {
    throw Error(STANDARD_LAYOUT.core + ' of ' + dir + ' is missing');
  });
  const coreSource = coreBytes.toString('utf8'), coreSha256 = hash(coreBytes);
  // A core.mjs with a forbidden import is never loaded.
  const forbidden = forbiddenImports(coreSource, STANDARD_LAYOUT.core);
  if (forbidden.length) throw Error(forbidden.join('; '));
  // The content hash in the URL makes a changed core.mjs load fresh instead of from the module cache. The resolve hook
  // resolves the '#shapes/...' imports of a library outside the repository.
  registerResolveHooks();
  const core = await import(pathToFileURL(file('core')).href + '?sha256=' + coreSha256);
  // An outline-only standard models no contacts, and gives a mating face and an envelope only where a source does.
  if (!isOutlineOnly(standard)) for (const name of ['contacts', 'matingFace', 'envelope']) if (typeof core[name] !== 'function') throw Error(STANDARD_LAYOUT.core + ' of ' + dir + ' must export contacts, matingFace and envelope, each a function of (dims, params)');
  const dims = Object.freeze(Object.fromEntries(Object.entries(standard.dimensions ?? {}).map(([name, d]) => [name, d?.valueMm])));
  return {dir, standard, core, coreSource, dims, standardSha256: jsonDigest(standard), coreSha256};
}

const isBox = b => finite3(b?.min) && finite3(b?.max) && b.min.every((v, k) => v <= b.max[k]);
const inBox = (point, box, tolerance = 1e-6) => point.every((v, k) => v >= box.min[k] - tolerance && v <= box.max[k] + tolerance);
const boxText = box => '[' + box.min.map(mm).join(', ') + ']..[' + box.max.map(mm).join(', ') + ']';

// The frame origin rule (Plan 4): a box centred on the origin in the board plane (x, z), and at mid-height (y) for a
// part inserted from the side. Returns the offset of its centre and its distance from the origin.
export function originOffset(box, axis) {
  const centre = [0, 1, 2].map(k => (box.min[k] + box.max[k]) / 2);
  const offset = axisIndex(axis) === 1 ? [centre[0], 0, centre[2]] : centre;
  return {offset, distance: Math.hypot(...offset)};
}

const SINGLE_GRID = ['rows', 'cols', 'numbering', 'pitchMm', 'pin1Mm'];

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

// The contact layout, as contacts() returns it, with the envelope as its outlineMm: every populated position at its
// cell and counts that add up. The layout is one grid (rows, cols, numbering, pitchMm, pin1Mm) or a list of segments.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': must return an object'];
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
  if (!isBox(outlineMm)) fail('the envelope needs min <= max');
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

// Landmarks (spec §6.1): visibly asymmetric points, each {id, kind, localMm: [x, y, z], view, toleranceMm} in the
// standard frame. An id is its kind, or its kind and a colon and a name, such as missing_contact:14 or latch:left;
// a job model draws a key, latch, wall or notch landmark as the node landmarkNode(id), latch-left for latch:left.
export const LANDMARK_KINDS = ['missing_contact', 'contact', 'key', 'latch', 'polarizing_wall', 'notch'];
export const LANDMARK_VIEWS = ['top', 'rear'];
export const DEFAULT_LANDMARK_TOLERANCE_MM = 1;
export const landmarkNode = id => id.replaceAll(':', '-');

// The landmarks of one combination: those landmarks() declares, plus a missing_contact landmark at the cell of every
// gap in the contacts of a standard inserted from the top. toleranceMm defaults to half the contact pitch, or 1 mm.
function standardLandmarks(expected, declared, axis) {
  const segments = contactSegments(expected);
  const halfPitch = list => {
    const steps = list.flatMap(s => [s.colStepMm, s.rowStepMm]).map(step => Math.hypot(...step)).filter(v => v > 0);
    return steps.length ? steps.reduce((a, b) => Math.min(a, b)) / 2 : DEFAULT_LANDMARK_TOLERANCE_MM;
  };
  if (!Array.isArray(declared)) return {landmarks: [], issues: ['landmarks() must return an array']};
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
  if (expected.populated > 0 && axisIndex(axis) === 1) {
    for (const position of expected.missing ?? []) {
      const id = 'missing_contact:' + position, cell = contactCell(expected, position);
      if (ids.has(id) || !cell) continue;
      const segment = segments.find(s => position >= s.firstPosition && position < s.firstPosition + s.rows * s.cols);
      landmarks.push({id, kind: 'missing_contact', localMm: cell, view: 'top', toleranceMm: halfPitch([segment])});
    }
  }
  return {landmarks, issues};
}

// The interface of one combination of an outline-only standard: no contacts, so expected lists none and carries the
// sourced contactCount and outlineOnly: true; the envelope (expected.outlineMm) and the mating face are null unless
// core.mjs gives them from a source; the landmarks it declares. The envelope, when given, is centred on the origin
// and holds the mating face and the landmarks.
function outlineInterface(loaded, params) {
  const {standard, core, dims} = loaded, issues = [], axis = standard.insertionAxis;
  for (const name of ['contacts', 'buildCore']) if (typeof core[name] === 'function') issues.push('an outline-only standard models no contacts, so core.mjs exports no ' + name + '()');
  const call = name => {
    if (typeof core[name] !== 'function') return null;
    try {
      return core[name](dims, structuredClone(params));
    } catch (e) {
      issues.push(name + '() failed: ' + e.message);
      return null;
    }
  };
  const envelope = call('envelope'), matingFace = call('matingFace'), declared = call('landmarks') ?? [];
  if (issues.length) return {issues, landmarks: {landmarks: [], issues}};
  if (envelope !== null && !isBox(envelope)) issues.push('envelope() must return {min: [x, y, z], max: [x, y, z]} with min <= max');
  const k = isUnitAxis(axis) ? axisIndex(axis) : -1, box = isBox(envelope) ? envelope : null;
  if (matingFace !== null) {
    if (!isBox(matingFace) || k < 0 || Math.abs(matingFace.max[k] - matingFace.min[k]) > 1e-9) issues.push('matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis');
    else if (box && (!inBox(matingFace.min, box) || !inBox(matingFace.max, box))) issues.push('the mating face ' + boxText(matingFace) + ' mm lies outside the envelope ' + boxText(box) + ' mm');
  }
  if (box && k >= 0) {
    const {offset, distance} = originOffset(box, axis);
    if (distance > standard.toleranceMm) issues.push('the envelope is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  }
  const expected = {
    outlineOnly: true, contactCount: standard.outlineOnly?.contactCount ?? 0, positions: [], populated: 0, rows: 0, cols: 0, missing: [],
    numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: box ? {min: [...box.min], max: [...box.max]} : null
  };
  const landmarks = issues.length ? {landmarks: [], issues: []} : standardLandmarks(expected, declared, axis);
  issues.push(...landmarks.issues);
  for (const l of landmarks.landmarks) if (l.kind === 'contact' || l.kind === 'missing_contact') issues.push('landmark ' + l.id + ' is a ' + l.kind + ', but an outline-only standard models no contacts; declare a key, latch, polarizing_wall or notch, such as a pin-1 marker');
  if (box) for (const l of landmarks.landmarks) if (!inBox(l.localMm, box)) issues.push('landmark ' + l.id + ' lies outside the envelope');
  return {issues, expected, matingFace: issues.length ? null : matingFace, envelope: box, landmarks, outlineOnly: true};
}

// The interface of one param combination, all in the standard frame: expected (the contact layout with the envelope
// as outlineMm), the mating face, the envelope and the landmarks, with every way the functions break their contract.
export function standardInterface(loaded, params) {
  if (isOutlineOnly(loaded.standard)) return outlineInterface(loaded, params);
  const {standard, core, dims} = loaded, issues = [], axis = standard.insertionAxis;
  const call = (name, fallback) => {
    try {
      return core[name](dims, structuredClone(params));
    } catch (e) {
      issues.push(name + '() failed: ' + e.message);
      return fallback;
    }
  };
  const layout = call('contacts', null), envelope = call('envelope', null), matingFace = call('matingFace', null);
  const declared = typeof core.landmarks === 'function' ? call('landmarks', []) : [];
  if (issues.length) return {issues, landmarks: {landmarks: [], issues}};
  if (!isBox(envelope)) issues.push('envelope() must return {min: [x, y, z], max: [x, y, z]} with min <= max');
  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) issues.push('contacts() must return the contact layout');
  if (issues.length) return {issues, landmarks: {landmarks: [], issues}};
  const expected = {...layout, outlineMm: {min: [...envelope.min], max: [...envelope.max]}};
  issues.push(...validateExpected(expected, 'contacts()'));
  const k = isUnitAxis(axis) ? axisIndex(axis) : -1;
  if (!isBox(matingFace) || k < 0 || Math.abs(matingFace.max[k] - matingFace.min[k]) > 1e-9) issues.push('matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis');
  else if (!inBox(matingFace.min, envelope) || !inBox(matingFace.max, envelope)) issues.push('the mating face ' + boxText(matingFace) + ' mm lies outside the envelope ' + boxText(envelope) + ' mm');
  for (const p of Array.isArray(expected.positions) ? expected.positions : []) if (finite3(p?.mm) && !inBox(p.mm, envelope)) issues.push('contact ' + p.position + ' lies outside the envelope');
  const mount = standard.matingRole === 'mount';
  if (mount && expected.populated !== 0) issues.push('a mount has no contacts');
  if (!mount && !(expected.populated > 0)) issues.push('a connector standard models its contacts; contacts() lists none');
  if (k >= 0 && isBox(envelope)) {
    const {offset, distance} = originOffset(envelope, axis);
    if (distance > standard.toleranceMm) issues.push('the envelope is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  }
  const landmarks = issues.length ? {landmarks: [], issues: []} : standardLandmarks(expected, declared, axis);
  issues.push(...landmarks.issues);
  for (const l of landmarks.landmarks) if (!inBox(l.localMm, envelope)) issues.push('landmark ' + l.id + ' lies outside the envelope');
  return {issues, expected, matingFace, envelope, landmarks};
}

// ---- Conformance: a built model against the interface ----

// The issues of one model exported as a GLB and read back (geometry, in metres), against the interface of its
// standard (iface, from standardInterface) within toleranceMm, all in the standard frame:
//   contacts      the contact-tagged meshes sit at the standard's contact positions, none missing, none extra;
//   landmarks     no contact sits in a missing contact's place, and the node of each key, latch, wall or notch
//                 landmark (landmarkNode) is centred on it within its toleranceMm;
//   mating face   the node mating-face spans the standard's mating face in the face plane, and its outer side
//                 lies in that plane;
//   envelope      every vertex lies within the envelope;
//   origin        the model is centred on the frame origin (originOffset).
// An outline-only standard has no contacts, so a contact mesh is extra, and its mating face and envelope are checked
// only where it gives them; the origin, the landmarks and the housing features are always checked.
// core: the standard's own buildCore() output, which draws contacts only: the landmark nodes, the mating face and the
// origin are a job model's, so they are checked only where the core draws them.
export function conformanceIssues({geometry, iface, toleranceMm, axis, core = false}) {
  const issues = [], toMm = v => v.map(x => x * 1000);
  const centres = contactCentres(geometry).map(c => ({position: c.position, center: c.center && toMm(c.center)}));
  if (geometry.nodes.some(n => n.extras?.featureType === 'contact' && n.mesh === null)) issues.push('contacts: every contact-tagged node must be a mesh');
  issues.push(...measureContactGrid({centres, expected: iface.expected, toleranceMm}).issues.map(i => 'contacts: ' + i));
  const boxOf = nodes => {
    const b = bounds(nodes.flatMap(n => geometry.vertices(n)).map(toMm));
    return b && {min: b.min, max: b.max, center: b.center};
  };
  for (const landmark of iface.landmarks.landmarks) {
    const where = 'landmark ' + landmark.id + ': ';
    if (landmark.kind === 'missing_contact') {
      for (const c of centres) {
        if (!c.center) continue;
        const off = Math.hypot(...c.center.map((v, k) => v - landmark.localMm[k]));
        if (off <= landmark.toleranceMm) issues.push(where + 'contact ' + c.position + ' sits ' + mm(off) + ' mm from [' + landmark.localMm.map(mm).join(', ') + '] mm, where the standard leaves the position empty');
      }
      continue;
    }
    if (landmark.kind === 'contact') continue;
    const name = landmarkNode(landmark.id), node = geometry.byName.get(name);
    if (!node) {
      if (!core) issues.push(where + 'the model has no node ' + name + '; draw the ' + landmark.kind.replace('_', ' ') + ' as ' + name);
      continue;
    }
    const box = boxOf(geometry.subtree(node));
    const off = box ? Math.hypot(...box.center.map((v, k) => v - landmark.localMm[k])) : Infinity;
    if (off > landmark.toleranceMm) issues.push(where + 'node ' + name + ' is centred ' + (box ? mm(off) + ' mm' : 'nowhere (it has no vertices)') + ' from the standard position [' + landmark.localMm.map(mm).join(', ') + '] mm (tolerance ' + landmark.toleranceMm + ' mm)');
  }
  // An outline-only standard checks a mating face and an envelope only where a source gives them.
  const k = axisIndex(axis), sign = axis[k], face = iface.matingFace, faceNode = geometry.byName.get('mating-face');
  if (!face) {
    // No mating face to check.
  } else if (!faceNode) {
    if (!core) issues.push('mating face: the model has no node mating-face; draw the part whose outer side is the mating face as mating-face');
  } else {
    const box = boxOf(geometry.subtree(faceNode));
    if (!box) issues.push('mating face: node mating-face has no vertices');
    else {
      for (const j of [0, 1, 2].filter(j => j !== k)) {
        if (Math.abs(box.min[j] - face.min[j]) > toleranceMm || Math.abs(box.max[j] - face.max[j]) > toleranceMm) issues.push('mating face: node mating-face spans ' + AXES[j] + ' ' + mm(box.min[j]) + '..' + mm(box.max[j]) + ' mm, the standard face ' + mm(face.min[j]) + '..' + mm(face.max[j]) + ' mm (tolerance ' + toleranceMm + ' mm)');
      }
      const outer = sign > 0 ? box.max[k] : box.min[k];
      if (Math.abs(outer - face.min[k]) > toleranceMm) issues.push('mating face: the outer side of node mating-face lies at ' + AXES[k] + ' ' + mm(outer) + ' mm, the standard face at ' + mm(face.min[k]) + ' mm (tolerance ' + toleranceMm + ' mm)');
    }
  }
  const all = boxOf(geometry.nodes);
  if (!all) return [...issues, 'the model has no vertices'];
  if (iface.envelope) for (let j = 0; j < 3; j++) {
    const below = iface.envelope.min[j] - all.min[j], above = all.max[j] - iface.envelope.max[j];
    if (below > toleranceMm) issues.push('envelope: the model reaches ' + AXES[j] + ' ' + mm(all.min[j]) + ' mm, ' + mm(below) + ' mm beyond the envelope ' + mm(iface.envelope.min[j]) + '..' + mm(iface.envelope.max[j]) + ' mm (tolerance ' + toleranceMm + ' mm)');
    if (above > toleranceMm) issues.push('envelope: the model reaches ' + AXES[j] + ' ' + mm(all.max[j]) + ' mm, ' + mm(above) + ' mm beyond the envelope ' + mm(iface.envelope.min[j]) + '..' + mm(iface.envelope.max[j]) + ' mm (tolerance ' + toleranceMm + ' mm)');
  }
  if (!core) {
    const {offset, distance} = originOffset(all, axis);
    if (distance > toleranceMm) issues.push('origin: the model is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin (tolerance ' + toleranceMm + ' mm); put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  }
  return issues;
}

// ---- The self-test: the standard's conformance to itself ----

// For every combination: the interface functions keep their contract and are pure, the static pinout covers the
// contacts, and buildCore(), when there is one, is pure and conforms. Returns {status, issues, combos}.
export async function selfTest(loaded) {
  const {standard, core} = loaded, ref = standard.id + '@' + standard.version, issues = [], combos = [];
  let list;
  try {
    list = paramCombos(standard);
  } catch (e) {
    return {status: 'fail', issues: [ref + ': ' + e.message], combos};
  }
  for (const params of list) {
    const label = ref + ' ' + JSON.stringify(params) + ': ', iface = standardInterface(loaded, params);
    issues.push(...iface.issues.map(i => label + i));
    if (iface.issues.length) continue;
    if (canonicalJson(standardInterface(loaded, params)) !== canonicalJson(iface)) issues.push(label + 'the interface functions are not pure');
    const positions = iface.expected.positions.map(p => p.position).sort((a, b) => a - b);
    if (standard.pinout && canonicalJson(standard.pinout.map(p => p.pos).sort((a, b) => a - b)) !== canonicalJson(positions)) issues.push(label + 'the static pinout must cover exactly the populated positions');
    let glbSha256 = null;
    if (typeof core.buildCore === 'function') {
      try {
        const bytes = await exportGlb(core.buildCore(loaded.dims, structuredClone(params)));
        if (!(await exportGlb(core.buildCore(loaded.dims, structuredClone(params)))).equals(bytes)) issues.push(label + 'building the core twice gave different GLB bytes; buildCore() is not pure');
        issues.push(...conformanceIssues({geometry: readGeometry(bytes), iface, toleranceMm: standard.toleranceMm, axis: standard.insertionAxis, core: true}).map(i => label + 'buildCore(): ' + i));
        glbSha256 = hash(bytes);
      } catch (e) {
        issues.push(label + 'buildCore() failed: ' + e.message);
      }
    }
    combos.push({params, keying: statedKeying(standard, iface.expected), landmarks: iface.landmarks.landmarks.map(l => l.id), ...(glbSha256 ? {coreGlbSha256: glbSha256} : {})});
  }
  return {status: issues.length ? 'fail' : 'pass', issues, combos};
}

// ---- Versions in the library ----

const versionDir = (libraryRoot, ref) => {
  const {id, version} = parseStandardRef(ref);
  return libraryPaths(libraryRoot).standardDir(id, version);
};
const inVersion = (loaded, name) => path.join(loaded.dir, STANDARD_LAYOUT[name]);

async function editableStandard(libraryRoot, ref) {
  const dir = versionDir(libraryRoot, ref);
  if (!await exists(path.join(dir, STANDARD_LAYOUT.standard))) throw Error('Unknown standard ' + ref);
  if (await exists(path.join(dir, STANDARD_LAYOUT.release))) throw Error(ref + ' is released; released versions never change, so create a new version');
  return loadStandard(dir);
}

// ---- Renders ----

export const RENDER_MODES = CLOSEUP_MODES;
export const RENDER_VIEWPORT = [256, 256];

// standard_render: for every combination, a figure of the interface (buildCore's contacts, or markers at the contact
// positions, the envelope's edges, the mating face and the landmarks) in the close-up modes, written to
// renders/combo-<n>-<mode>.png and indexed in renders/renders.json.
export async function renderStandard({libraryRoot}, ref) {
  const loaded = await editableStandard(libraryRoot, ref), renders = [];
  await mkdir(inVersion(loaded, 'renders'), {recursive: true});
  for (const [index, params] of paramCombos(loaded.standard).entries()) {
    const iface = standardInterface(loaded, params);
    if (iface.issues.length) throw Error(ref + ' ' + JSON.stringify(params) + ': ' + iface.issues.join('; '));
    const coreObject = typeof loaded.core.buildCore === 'function' ? loaded.core.buildCore(loaded.dims, structuredClone(params)) : null;
    const geometry = readGeometry(await exportGlb(await standardFigure({core: coreObject, iface})));
    const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
    for (const view of interfaceViews({triangles, normal: loaded.standard.insertionAxis, viewport: RENDER_VIEWPORT})) {
      const file = STANDARD_LAYOUT.renders + '/combo-' + index + '-' + view.mode + '.png';
      await writeFile(path.join(loaded.dir, file), view.png);
      renders.push({params, mode: view.mode, file, sha256: hash(view.png), viewport: view.viewport, camera: view.camera, interfacePixels: view.interfacePixels});
    }
  }
  await save(inVersion(loaded, 'renderIndex'), {standardSha256: loaded.standardSha256, coreSha256: loaded.coreSha256, renders});
  return {standard: ref, file: STANDARD_LAYOUT.renderIndex, renders};
}

// Every combination has every mode, as PNGs of the recorded size and hash, for the current content.
export async function renderIssues(loaded) {
  let record;
  try {
    record = await json(inVersion(loaded, 'renderIndex'));
  } catch {
    return {issues: [STANDARD_LAYOUT.renderIndex + ' is missing; run standard_render'], files: new Set()};
  }
  const issues = [], files = new Set();
  if (record.standardSha256 !== loaded.standardSha256 || record.coreSha256 !== loaded.coreSha256) issues.push('The renders are stale; run standard_render again');
  let combos = [];
  try {
    combos = paramCombos(loaded.standard);
  } catch {}
  for (const params of combos) {
    for (const mode of RENDER_MODES) {
      const entry = (record.renders ?? []).find(r => r.mode === mode && canonicalJson(r.params) === canonicalJson(params));
      if (!entry) {
        issues.push('Missing ' + mode + ' render for ' + JSON.stringify(params));
        continue;
      }
      if (typeof entry.file !== 'string' || !entry.file.startsWith(STANDARD_LAYOUT.renders + '/') || !/^[\w.-]+\.png$/.test(entry.file.slice(STANDARD_LAYOUT.renders.length + 1))) {
        issues.push('A render path must be ' + STANDARD_LAYOUT.renders + '/<name>.png: ' + entry.file);
        continue;
      }
      let bytes;
      try {
        bytes = await readFile(path.join(loaded.dir, entry.file));
      } catch {
        issues.push('Missing render file ' + entry.file);
        continue;
      }
      const info = imageInfo(bytes);
      if (hash(bytes) !== entry.sha256) issues.push('Render hash differs: ' + entry.file);
      if (info?.format !== 'png') issues.push('Render is not a PNG: ' + entry.file);
      else if (info.width !== entry.viewport?.[0] || info.height !== entry.viewport?.[1]) issues.push('Render ' + entry.file + ' is ' + info.width + 'x' + info.height + ' but declares ' + entry.viewport);
      files.add(entry.file);
    }
  }
  return {issues, files};
}

// ---- Review ----

// The judgments of a standard: every dimension against its cited source, the contact layout and the polarization.
// An outline-only standard has no contact layout to judge: instead its contact count, against the source that gives
// it (a mount gives none), and its drawing search, which must show a reasonable attempt and evidently no public
// drawing (R-SEARCH-1). The polarization judges its declared landmarks on the renders.
export const standardJudgments = standard => [
  ...Object.keys(standard.dimensions ?? {}).map(name => 'dimension:' + name),
  ...(isOutlineOnly(standard) ? [...(standard.matingRole === 'mount' ? [] : ['contactCount']), 'drawingSearch'] : ['contactLayout']),
  'polarization'
];
// The judgments read from standard.json and its sources rather than from the renders.
const READ_JUDGMENTS = ['contactCount', 'drawingSearch'];
const readJudgment = judgment => judgment.startsWith('dimension:') || READ_JUDGMENTS.includes(judgment);
const rubricFeature = judgment => (judgment.startsWith('dimension:') ? 'dimension' : judgment);

// Whether a standard is keyed: a combination states a keying or has landmarks. A combination that breaks the
// interface contract counts as keyed, since it cannot be shown to be symmetric.
export function standardKeyed(loaded) {
  let combos;
  try {
    combos = paramCombos(loaded.standard);
  } catch {
    return true;
  }
  return combos.some(params => {
    const iface = standardInterface(loaded, params);
    if (iface.issues.length) return true;
    const keying = statedKeying(loaded.standard, iface.expected);
    return (keying !== null && keying !== 'none') || iface.landmarks.landmarks.length > 0;
  });
}

const notApplicableAllowed = (loaded, judgment) => {
  const mount = loaded.standard.matingRole === 'mount';
  if (judgment === 'contactLayout') return mount;
  if (judgment === 'polarization') return mount || !standardKeyed(loaded);
  return false;
};

// standard_review: append one stamped verdict for one judgment to an unreleased version's evidence/review.json. A
// dimension verdict cites the dimension's source, which the reviewer read the value from; a contactLayout or
// polarization verdict cites the current renders. Every verdict answers the review rubric items of its judgment. The
// reviewer is never the standard's author. A review made for other content is replaced.
export async function recordStandardVerdict({libraryRoot}, input) {
  const loaded = await editableStandard(libraryRoot, input.standard), {standard} = loaded;
  const judgments = standardJudgments(standard);
  if (!judgments.includes(input.judgment)) throw Error('judgment must be one of ' + judgments.join(', '));
  if (!['pass', 'fail', 'not_applicable'].includes(input.status)) throw Error('status must be pass, fail or not_applicable');
  if (input.status === 'not_applicable' && !notApplicableAllowed(loaded, input.judgment)) throw Error(input.judgment + ' cannot be not_applicable for ' + input.standard);
  if (input.reviewer === standard.author?.id || input.session === standard.author?.session) throw Error('The reviewer shares ' + (input.reviewer === standard.author?.id ? 'id ' + input.reviewer : 'session ' + input.session) + ' with the author of ' + input.standard + '; a standard is reviewed by a separate agent with its own session');
  // The source a dimension or an outline-only contact count gives, which its verdict cites.
  const dimension = input.judgment.startsWith('dimension:') ? standard.dimensions[input.judgment.slice('dimension:'.length)] : input.judgment === 'contactCount' ? standard.outlineOnly : null;
  const sourceIds = input.sourceIds ?? (dimension ? [dimension.source] : standard.sources);
  if (dimension && !sourceIds.includes(dimension.source)) throw Error('A ' + input.judgment + ' verdict cites ' + dimension.source + ', the source the ' + (input.judgment === 'contactCount' ? 'contact count' : 'dimension') + ' gives, at ' + dimension.locator);
  const sources = await librarySources({libraryRoot}, sourceIds);
  if (sources.issues.length) throw Error(sources.issues.join('; '));
  let renderFiles = [];
  if (!readJudgment(input.judgment)) {
    const renders = await renderIssues(loaded);
    if (renders.issues.length) throw Error('The renders are not current (' + renders.issues.join('; ') + '); run standard_render first');
    renderFiles = input.renderFiles ?? [...renders.files].sort();
    const unknown = renderFiles.filter(f => !renders.files.has(f));
    if (!renderFiles.length || unknown.length) throw Error('Cite current renders; not current: ' + (unknown.join(', ') || 'none given'));
  } else if (input.renderFiles !== undefined) throw Error('A ' + rubricFeature(input.judgment) + ' verdict is read from ' + (input.judgment === 'drawingSearch' ? 'the search record' : 'its source') + '; it cites no renders');
  const items = await loadRubric(), feature = rubricFeature(input.judgment);
  const rubric = rubricIssues(items, {target: 'standard', feature, keyed: standardKeyed(loaded), outlineOnly: isOutlineOnly(standard)}, input.rubric ?? {});
  if (rubric.length) throw Error(rubric.join('; '));
  const refused = refusingAnswers(items, input.rubric);
  if (input.status === 'pass' && refused.length) throw Error('Rubric item ' + refused.join(', ') + ' answers no, which fails the ' + input.judgment + ' judgment; record it as fail');
  const verdict = {
    status: input.status, reason: input.reason, reviewer: {type: 'agent', id: input.reviewer, session: input.session},
    sourceIds, ...(renderFiles.length ? {renderFiles} : {}), ...(input.rubric !== undefined ? {rubric: input.rubric} : {}), recordedAt: new Date().toISOString()
  };
  await mkdir(inVersion(loaded, 'evidence'), {recursive: true});
  const file = inVersion(loaded, 'review');
  return withFileLock(inVersion(loaded, 'reviewLock'), 'The review of ' + input.standard + ' is locked; retry', async () => {
    let review = null;
    try {
      review = await json(file);
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error(STANDARD_LAYOUT.review + ' is unreadable: ' + e.message);
    }
    const current = review?.standardSha256 === loaded.standardSha256 && review?.coreSha256 === loaded.coreSha256 && review?.judgments && typeof review.judgments === 'object';
    const next = current ? review : {standardSha256: loaded.standardSha256, coreSha256: loaded.coreSha256, judgments: {}};
    next.judgments[input.judgment] = [...(Array.isArray(next.judgments[input.judgment]) ? next.judgments[input.judgment] : []), verdict];
    await save(file, next);
    return {standard: input.standard, judgment: input.judgment, verdict, replacedStaleReview: review !== null && !current, pending: judgments.filter(name => effectiveVerdict(next.judgments[name])?.status === undefined)};
  });
}

// The review gate: every judgment stamped, current and passed (or justifiably not applicable), on current renders.
export async function reviewIssues(loaded, renderFiles) {
  let review;
  try {
    review = await json(inVersion(loaded, 'review'));
  } catch {
    return [STANDARD_LAYOUT.review + ' is missing; a separate reviewer records a verdict for every judgment with standard_review'];
  }
  const issues = [], items = await loadRubric();
  if (review.standardSha256 !== loaded.standardSha256 || review.coreSha256 !== loaded.coreSha256) issues.push('The review is stale: standard.json or core.mjs changed after it');
  for (const name of standardJudgments(loaded.standard)) {
    const value = review.judgments?.[name], stamps = verdictStampIssues(value, name);
    if (stamps.length) {
      issues.push(...stamps);
      continue;
    }
    const verdict = effectiveVerdict(value);
    if (verdict.status === 'fail') issues.push(name + ' failed (' + verdict.reviewer.type + ' ' + verdict.reviewer.id + '): ' + verdict.reason);
    else if (verdict.status === 'not_applicable' && !notApplicableAllowed(loaded, name)) issues.push(name + ' cannot be not_applicable for this standard');
    if ([verdict.reviewer.id, verdict.reviewer.session].some(v => v === loaded.standard.author?.id || v === loaded.standard.author?.session)) issues.push(name + ' was recorded by the standard\'s author; a separate reviewer records it');
    if (verdict.status === 'pass' && refusingAnswers(items, verdict.rubric).length) issues.push(name + ' passes while rubric item ' + refusingAnswers(items, verdict.rubric).join(', ') + ' answers no');
    if (!readJudgment(name) && (!Array.isArray(verdict.renderFiles) || !verdict.renderFiles.length || verdict.renderFiles.some(f => !renderFiles.has(f)))) issues.push(name + ': cite the current renders the verdict was made from');
  }
  return issues;
}

// ---- Sources and tiers ----

// The evidence rules for the dimension table: no dimension cites a reconstruction, each states at most the tier its
// source kind gives, and one citing a physical_measurement, a photo_measure record, lies within the record's
// distance and uncertainty. entries: the resolved library sources.
export async function dimensionSourceIssues(standard, entries, libraryRoot) {
  const issues = [];
  for (const [name, d] of Object.entries(standard.dimensions ?? {})) {
    const entry = entries.get(d?.source);
    if (!entry) continue;
    const refused = dimensionSourceIssue(entry.kind, d.source, 'dimension ' + name);
    if (refused) {
      issues.push(refused);
      continue;
    }
    const given = DIMENSION_SOURCE_TIERS[entry.kind];
    if (tierIndex(d.tier) > tierIndex(given)) issues.push('dimension ' + name + ' states ' + d.tier + ', above the ' + given + ' that ' + d.source + ', a ' + entry.kind + ', gives');
    if (entry.kind !== 'physical_measurement') continue;
    const {record, issues: malformed} = photoMeasureRecord(await librarySourceBytes(libraryRoot, entry));
    if (!record || malformed.length) issues.push('dimension ' + name + ' cites ' + d.source + ', a physical_measurement that is not a photo_measure record');
    else if (Math.abs(d.valueMm - record.distanceMm) > record.uncertaintyMm + 1e-9) issues.push('dimension ' + name + ' is ' + d.valueMm + ' mm, outside ' + d.source + ', which measures ' + record.distanceMm + ' ± ' + record.uncertaintyMm + ' mm');
  }
  return issues;
}

// ---- Release, deprecation and resolution ----

const gate = (id, issues) => ({id, status: issues.length ? 'fail' : 'pass', issues});
const releasedFiles = async dir => (await listFiles(dir)).filter(f => f !== STANDARD_LAYOUT.evidence && !f.startsWith(STANDARD_LAYOUT.evidence + '/'));

// standard_release: the schema, self-test, renders, review and sources gates; when all pass, evidence/release.json
// pins every file of the version, the review, the shapes/ files, the locked three.js and the library sources.
export async function releaseStandard({libraryRoot}, ref) {
  const loaded = await editableStandard(libraryRoot, ref);
  const schema = [...validateStandard(loaded.standard, parseStandardRef(ref)), ...codeIssues(loaded.coreSource, {file: STANDARD_LAYOUT.core, table: 'standard.json dimensions'})];
  const note = await readFile(inVersion(loaded, 'note'), 'utf8').catch(() => '');
  if (!note.trim()) schema.push(STANDARD_LAYOUT.note + ' is missing; say what the standard is, where its numbers come from, what varies between boards and how to model a job housing for it');
  const pins = await releasePins();
  schema.push(...installedThreeIssues(pins));
  const test = schema.length ? {issues: ['fix the schema first'], combos: []} : await selfTest(loaded);
  const renders = await renderIssues(loaded);
  const count = loaded.standard.outlineOnly?.source;
  const sources = await librarySources({libraryRoot}, [...new Set([...(loaded.standard.sources ?? []), ...Object.values(loaded.standard.dimensions ?? {}).map(d => d?.source), count])].filter(s => typeof s === 'string'));
  // No earlier model counts as evidence: the source of an outline-only contact count is never a reconstruction.
  const countIssues = typeof count === 'string' && sources.entries.get(count)?.kind === RECONSTRUCTION ? ['outlineOnly.contactCount cites ' + count + ', a reconstruction; no earlier model counts as evidence'] : [];
  const gates = [
    gate('schema', schema), gate('selfTest', test.issues), gate('renders', renders.issues), gate('review', await reviewIssues(loaded, renders.files)),
    gate('sources', [...sources.issues, ...await dimensionSourceIssues(loaded.standard, sources.entries, libraryRoot), ...countIssues])
  ];
  if (gates.some(g => g.status === 'fail')) return {released: false, standard: ref, gates, issues: gates.flatMap(g => g.issues)};
  const files = {};
  for (const file of await releasedFiles(loaded.dir)) files[file] = hash(await readFile(path.join(loaded.dir, file)));
  const record = {
    schemaVersion: '1.0', standard: ref, releasedAt: new Date().toISOString(), tier: standardTier(loaded.standard),
    standardSha256: loaded.standardSha256, coreSha256: loaded.coreSha256, reviewSha256: hash(await readFile(inVersion(loaded, 'review'))),
    files, shapes: pins.shapes, three: pins.three, combos: test.combos,
    sources: [...sources.entries].map(([id, entry]) => ({id, sha256: entry.sha256, license: entry.license}))
  };
  await save(inVersion(loaded, 'release'), record);
  return {released: true, standard: ref, gates, release: record};
}

// standard_deprecate: a released version found wrong. Every job model implementing it then fails its standards gate.
export async function deprecateStandard({libraryRoot}, ref, reason) {
  if (!words(reason)) throw Error('Explain why the version is deprecated');
  const dir = versionDir(libraryRoot, ref);
  if (!await exists(path.join(dir, STANDARD_LAYOUT.release))) throw Error('Only a released version can be deprecated; ' + ref + ' is not released');
  if (await exists(path.join(dir, STANDARD_LAYOUT.deprecation))) throw Error(ref + ' is already deprecated');
  await save(path.join(dir, STANDARD_LAYOUT.deprecation), {standard: ref, reason, deprecatedAt: new Date().toISOString()});
  return {deprecated: true, standard: ref, reason};
}

// What makes a released version unusable: a changed or added file, a changed review, a changed shapes/ file, three.js
// or library source. pinRoots ({shapes, repo}) replaces the shapes/ folder and the repository for tests.
export async function releaseRecordIssues(loaded, libraryRoot, pinRoots = {}) {
  let record;
  try {
    record = await json(inVersion(loaded, 'release'));
  } catch {
    return [STANDARD_LAYOUT.release + ' is missing or unreadable'];
  }
  const issues = [];
  if (record.standardSha256 !== loaded.standardSha256) issues.push('standard.json changed since release');
  const files = await releasedFiles(loaded.dir);
  for (const file of files) if (record.files?.[file] !== hash(await readFile(path.join(loaded.dir, file)))) issues.push(file + ' changed or was added since release');
  for (const file of Object.keys(record.files ?? {})) if (!files.includes(file)) issues.push(file + ' was removed since release');
  const review = await readFile(inVersion(loaded, 'review')).catch(() => null);
  if (!review || hash(review) !== record.reviewSha256) issues.push(STANDARD_LAYOUT.review + ' changed since release');
  const pins = await releasePins(pinRoots), recorded = Object.entries(record.shapes ?? {});
  const changed = recorded.filter(([f, d]) => pins.shapes[f] !== d).map(([f]) => f);
  if (!recorded.length || changed.length) issues.push('shapes changed since release (' + (changed.join(', ') || 'no shapes record') + '); release a new standard version');
  const three = record.three ?? {};
  if (three.version !== pins.three.version || three.integrity !== pins.three.integrity) issues.push('three.js ' + pins.three.version + ' (' + pins.three.integrity + ') in package-lock.json differs from ' + three.version + ' (' + three.integrity + ') used at release');
  if (pins.three.version) issues.push(...installedThreeIssues(pins));
  const entries = await librarySourceEntries(libraryRoot).catch(() => []);
  for (const s of record.sources ?? []) {
    const entry = entries.find(e => 'lib:' + e.id === s.id);
    if (!entry || entry.sha256 !== s.sha256 || entry.license !== s.license) issues.push('Library source ' + s.id + ' changed since release; release a new standard version');
  }
  return issues;
}

// A standard by reference, as a job model uses it: loaded, with whether it may ship. A draft (unreleased) standard
// can be built for inspection; only a released, undeprecated and intact one is usable. Released versions are trusted
// through their release record, so a schema rule added later never makes an existing release unusable.
export async function resolveStandard({libraryRoot}, ref) {
  const {id, version} = parseStandardRef(ref), dir = libraryPaths(libraryRoot).standardDir(id, version);
  if (!await exists(path.join(dir, STANDARD_LAYOUT.standard))) throw Error('Unknown standard ' + ref + '; it is not in library/standards/');
  const loaded = await loadStandard(dir);
  const released = await exists(inVersion(loaded, 'release'));
  const issues = [];
  let intact = false;
  if (!released) issues.push(...validateStandard(loaded.standard, {id, version}).map(i => ref + ': ' + i), ref + ' is not released; only released standards can ship (standard_render, standard_review by a separate reviewer, standard_release)');
  else {
    issues.push(...(await releaseRecordIssues(loaded, libraryRoot)).map(i => ref + ': ' + i));
    intact = !issues.length;
    const deprecation = await json(inVersion(loaded, 'deprecation')).catch(() => null);
    if (deprecation) issues.push(ref + ' is deprecated: ' + deprecation.reason + '; implement a newer version');
  }
  // An intact release keeps its hash when deprecated: the build manifest still pins the release a build used, so a
  // deprecation fails the standards gate only, and the rebuild gate and existing job releases stay current.
  const releaseSha256 = intact ? hash(await readFile(inVersion(loaded, 'release'))) : null;
  return {...loaded, ref, released, usable: issues.length === 0, issues, releaseSha256, tier: standardTier(loaded.standard), toleranceMm: loaded.standard.toleranceMm ?? DEFAULT_TOLERANCE_MM};
}

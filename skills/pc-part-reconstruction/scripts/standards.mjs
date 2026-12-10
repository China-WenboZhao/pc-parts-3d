// Library standards: the interface of one connector or mount type, at library/standards/<id>/<version>/.
// standard.json holds the sourced dimension table, the params and the insertion axis; core.mjs the pure functions of
// (dims, params) giving the contacts, the mating face, the envelope, the landmarks, optionally buildCore() (the
// contacts) and housing() (the maker drawing's housing, with no colours); standard.md says how to use it.
// standard_check runs the schema, the lint, the self-test and the renders; standard_freeze pins every file once a
// reviewer passed it. core.mjs loads three.js through '#shapes/...' only when a tool loads the standard.
import {readFile, readdir, access, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, jsonDigest, canonicalJson, readJsonOr, save, words} from './files.mjs';
import {librarySources} from './sources.mjs';
import {interfaceViews} from './render.mjs';
import {readGeometry, contactCentres, bounds, measureContactGrid, DEFAULT_TOLERANCE_MM} from './glb.mjs';
import {genders, roles} from './asset-contract.mjs';
import {STANDARD_LAYOUT, libraryPaths} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {statedKeying} from '../generators/shared/keying.mjs';
import {contactCell, contactSegments, contactTotal} from '../generators/shared/layout.mjs';

// glb-export.mjs and standard-figure.mjs load three.js, so they are imported on first use.
let exportModule = null, figureModule = null;
export const exportGlb = async object => (await (exportModule ??= import('../generators/shared/glb-export.mjs'))).exportGlb(object);
const figure = async input => (await (figureModule ??= import('../generators/shared/standard-figure.mjs'))).standardFigure(input);
const groupOf = async (name, children) => (await import('#shapes/geometry.mjs')).group(name, children);

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const exists = file => access(file).then(() => true, () => false);
const mm = v => String(Number(v.toFixed(3)) || 0);
const AXES = 'xyz';

// ---- Code rules for core.mjs and model.mjs ----

export const SHAPE_IMPORTS = ['#shapes/geometry.mjs', '#shapes/profile.mjs'];
const IMPORT_SPECIFIERS = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
export const forbiddenImports = (text, file) => [...text.matchAll(IMPORT_SPECIFIERS)].map(m => m[1] ?? m[2]).filter(spec => !SHAPE_IMPORTS.includes(spec)).map(spec => file + ' imports \'' + spec + '\'; it may import only ' + SHAPE_IMPORTS.join(' and '));
export function purityIssues(text, file) {
  const forbidden = [[/\bimport\s*\(/, 'dynamic import'], [/\brequire\s*\(/, 'require'], [/\bprocess\b/, 'process'], [/\bDate\b/, 'Date'], [/Math\.random/, 'Math.random'], [/\bfetch\s*\(/, 'fetch'], [/\bglobalThis\b/, 'globalThis'], [/\bperformance\b/, 'performance']];
  return forbidden.filter(([pattern]) => pattern.test(text)).map(([, what]) => file + ' must be pure; it uses ' + what);
}

// The literal lint: core.mjs and model.mjs may write only these numbers (-1 is the unary minus on 1); every other
// number is a dimension with its source. A regular-expression literal is refused, as it hides code from the scan,
// and so is a '#rrggbb' colour string: colours come from the job's component.json, each with its photo.
export const ALLOWED_LITERALS = [0, 1, 2, 0.5];
const NUMBER = /^(?:0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/;
const KEYWORDS = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
const COLOUR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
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
    const start = i, at = line;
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
export const codeIssues = (text, where) => [...forbiddenImports(text, where.file), ...purityIssues(text, where.file), ...literalIssues(text, where)];

// ---- standard.json ----

export function parseStandardRef(ref) {
  const match = /^([a-z0-9][a-z0-9-]*)@([1-9]\d*)$/.exec(typeof ref === 'string' ? ref : '');
  if (!match) throw Error('A standard reference looks like id@1, such as sata-7pin@1: ' + ref);
  return {id: match[1], version: match[2]};
}
export const NUMBERINGS = ['row_major', 'column_major', 'zigzag'];
export const PIN_DIRECTIONS = ['input', 'output', 'reference', 'bidirectional'];
export const MAX_PARAM_COMBOS = 256;
const DIMENSION_NAME = /^[a-z][A-Za-z0-9]*$/;
const UNIT_AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const isUnitAxis = axis => UNIT_AXES.some(u => Array.isArray(axis) && axis.length === 3 && u.every((v, k) => v === axis[k]));
export const axisIndex = axis => axis.findIndex(v => v !== 0);
export const isOutlineOnly = standard => standard?.outlineOnly !== undefined;

// Params are counts and names only: {enum: [integers or names]} or {type: 'integer', min, max}.
function paramSpecIssues(params) {
  if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) return ['params must be an object'];
  return Object.entries(params ?? {}).flatMap(([name, spec]) => {
    const enumOk = Array.isArray(spec?.enum) && spec.enum.length > 0 && new Set(spec.enum).size === spec.enum.length && spec.enum.every(v => Number.isInteger(v) || words(v));
    const intOk = spec?.type === 'integer' && Number.isInteger(spec.min) && Number.isInteger(spec.max) && spec.min <= spec.max;
    return [...(/px$/i.test(name) ? ['param ' + name + ' is in photo pixels; params are counts and names'] : []), ...(!enumOk && !intOk ? ['param ' + name + ' must be {enum: [integers or names]} or {type: "integer", min, max}; a length belongs in the dimension table'] : [])];
  });
}
export function validateParams(declared, params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return ['params must be an object'];
  const issues = Object.keys(params).filter(key => !(key in (declared ?? {}))).map(key => 'unknown param ' + key);
  for (const [key, spec] of Object.entries(declared ?? {})) {
    const value = params[key];
    if (value === undefined) issues.push('missing param ' + key);
    else if (spec.enum && !spec.enum.includes(value)) issues.push('param ' + key + ' must be one of ' + spec.enum.join(', '));
    else if (spec.type === 'integer' && (!Number.isInteger(value) || value < spec.min || value > spec.max)) issues.push('param ' + key + ' must be an integer from ' + spec.min + ' to ' + spec.max);
  }
  return issues;
}
// The combinations the self-test and the renders cover: standard.combos, else every enum combination.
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
  const names = Object.keys(declared).sort(), integers = names.filter(n => !declared[n].enum);
  if (integers.length) throw Error('integer params (' + integers.join(', ') + ') need an explicit combos list');
  let combos = [{}];
  for (const name of names) {
    combos = combos.flatMap(c => declared[name].enum.map(value => ({...c, [name]: value})));
    if (combos.length > MAX_PARAM_COMBOS) throw Error('more than ' + MAX_PARAM_COMBOS + ' param combinations; list combos explicitly');
  }
  return combos;
}

// An outline-only standard (no public drawing): the contact count a source gives, no contact geometry, and the
// record of the drawing search, which its review judges.
function outlineOnlyIssues(standard, sources) {
  const o = standard.outlineOnly;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['outlineOnly must be {contactCount, source, locator, drawingSearch}'];
  const issues = [];
  if (standard.matingRole === 'mount') {
    if (o.contactCount !== undefined) issues.push('a mount has no contacts; leave outlineOnly.contactCount out');
  } else {
    if (!Number.isInteger(o.contactCount) || o.contactCount < 1) issues.push('outlineOnly.contactCount must be the contact count a source gives');
    if (!sources.includes(o.source) || !words(o.locator)) issues.push('outlineOnly.source must be a lib: source listed in sources, with the locator of the count');
  }
  if (!Array.isArray(o.drawingSearch) || !o.drawingSearch.length) issues.push('outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}]');
  else o.drawingSearch.forEach((a, i) => {
    if (!words(a?.maker) || !words(a?.failed) || (a.url === undefined && !words(a.query))) issues.push('outlineOnly.drawingSearch[' + i + '] needs maker, url or query, and failed');
  });
  if (standard.pinout !== undefined) issues.push('an outline-only standard models no contacts, so it has no static pinout');
  return issues;
}

// Static standard.json rules. where = {id, version} from the directory.
export function validateStandard(standard, where) {
  if (!standard || typeof standard !== 'object' || Array.isArray(standard)) return ['standard.json must be an object'];
  const issues = [], outline = isOutlineOnly(standard), mount = standard.matingRole === 'mount';
  if (standard.id !== where.id || standard.version !== where.version) issues.push('standard.json id and version must match its directory ' + where.id + '@' + where.version);
  for (const key of ['title', 'family']) if (!words(standard[key])) issues.push(key + ' is required');
  if (!roles.has(standard.matingRole) || standard.matingRole === 'unknown') issues.push('matingRole must be a known role other than unknown');
  if (!genders.has(standard.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (standard.gender === 'unknown')) issues.push(mount ? 'a contactless mount has gender unknown' : 'a connector standard states its contact gender');
  if (typeof standard.pinoutRequired !== 'boolean') issues.push('pinoutRequired must be true or false');
  if (standard.pinout !== undefined && (!Array.isArray(standard.pinout) || !standard.pinout.length || new Set(standard.pinout.map(p => p?.pos)).size !== standard.pinout.length || standard.pinout.some(p => !Number.isInteger(p?.pos) || p.pos < 1 || !words(p.function) || !PIN_DIRECTIONS.includes(p.direction)))) issues.push('pinout must list unique positions from 1, each with a function and a direction (' + PIN_DIRECTIONS.join(', ') + ')');
  if (standard.keying !== undefined && standard.keying !== null && !words(standard.keying)) issues.push('keying must be a name or null');
  const sources = Array.isArray(standard.sources) ? standard.sources : [];
  if (!Array.isArray(standard.sources) || (!sources.length && !outline) || sources.some(s => typeof s !== 'string' || !s.startsWith('lib:')) || new Set(sources).size !== sources.length) issues.push('sources must list the lib: IDs the standard cites');
  const dimensions = Object.entries(standard.dimensions ?? {});
  if (!dimensions.length && !outline) issues.push('dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator}}');
  if (outline) issues.push(...outlineOnlyIssues(standard, sources));
  for (const [name, d] of dimensions) {
    if (!DIMENSION_NAME.test(name)) issues.push('dimension ' + name + ' must be camelCase, so core.mjs reads it as dims.' + name);
    if (!(d?.valueMm > 0) || !(d?.toleranceMm >= 0) || !words(d?.locator) || !sources.includes(d?.source)) issues.push('dimension ' + name + ' needs valueMm > 0, toleranceMm >= 0, a source listed in sources and a locator');
  }
  issues.push(...paramSpecIssues(standard.params));
  if (!isUnitAxis(standard.insertionAxis)) issues.push('insertionAxis must be a unit axis, such as [0, 1, 0] for a part inserted from the top');
  if (!(standard.toleranceMm > 0)) issues.push('toleranceMm, the conformance tolerance of job models, must be positive');
  try {
    paramCombos(standard);
  } catch (e) {
    issues.push(e.message);
  }
  return issues;
}

// The quaternion [x, y, z, w] turning +Z, the mating frame's outward normal, onto the insertion axis.
export function frameQuaternion(axis) {
  if (axis[2] === -1) return [0, 1, 0, 0];
  const w = 1 + axis[2], length = Math.hypot(axis[1], axis[0], w);
  return [-axis[1] / length, axis[0] / length, 0, w / length];
}

// ---- Loading and the interface of one param combination ----

export async function loadStandard(dir) {
  const standard = await json(path.join(dir, STANDARD_LAYOUT.standard)).catch(e => Promise.reject(Error(STANDARD_LAYOUT.standard + ' of ' + dir + ' is missing or not JSON: ' + e.message)));
  const coreBytes = await readFile(path.join(dir, STANDARD_LAYOUT.core)).catch(() => Promise.reject(Error(STANDARD_LAYOUT.core + ' of ' + dir + ' is missing')));
  const coreSource = coreBytes.toString('utf8'), coreSha256 = hash(coreBytes);
  const forbidden = forbiddenImports(coreSource, STANDARD_LAYOUT.core);
  if (forbidden.length) throw Error(forbidden.join('; '));
  // The hash in the URL loads a changed core.mjs afresh; the resolve hook resolves '#shapes/...' from any library.
  registerResolveHooks();
  const core = await import(pathToFileURL(path.join(dir, STANDARD_LAYOUT.core)).href + '?sha256=' + coreSha256);
  if (!isOutlineOnly(standard)) for (const name of ['contacts', 'matingFace', 'envelope']) if (typeof core[name] !== 'function') throw Error(STANDARD_LAYOUT.core + ' of ' + dir + ' must export contacts, matingFace and envelope, each a function of (dims, params)');
  const dims = Object.freeze(Object.fromEntries(Object.entries(standard.dimensions ?? {}).map(([name, d]) => [name, d?.valueMm])));
  return {dir, standard, core, coreSource, dims, coreSha256, ref: standard.id + '@' + standard.version, toleranceMm: standard.toleranceMm ?? DEFAULT_TOLERANCE_MM};
}

const isBox = b => finite3(b?.min) && finite3(b?.max) && b.min.every((v, k) => v <= b.max[k]);
const inBox = (point, box, tolerance = 1e-6) => point.every((v, k) => v >= box.min[k] - tolerance && v <= box.max[k] + tolerance);
const boxText = box => '[' + box.min.map(mm).join(', ') + ']..[' + box.max.map(mm).join(', ') + ']';
// The frame origin rule: centred on the origin in the board plane, and at mid-height for a part inserted sideways.
export function originOffset(box, axis) {
  const centre = [0, 1, 2].map(k => (box.min[k] + box.max[k]) / 2), offset = axisIndex(axis) === 1 ? [centre[0], 0, centre[2]] : centre;
  return {offset, distance: Math.hypot(...offset)};
}

function segmentIssues(segments) {
  if (!Array.isArray(segments) || !segments.length) return ['segments must be a non-empty array'];
  const issues = [];
  let next = 1;
  segments.forEach((s, index) => {
    const where = 'segment ' + (index + 1);
    if (!Number.isInteger(s?.rows) || !Number.isInteger(s?.cols) || s.rows < 1 || s.cols < 1) issues.push(where + ' needs integer rows and cols of at least 1');
    if (!NUMBERINGS.includes(s?.numbering)) issues.push(where + ' numbering must be one of ' + NUMBERINGS.join(', '));
    if (!finite3(s?.pin1Mm) || !finite3(s?.colStepMm) || !finite3(s?.rowStepMm)) issues.push(where + ' needs pin1Mm, colStepMm and rowStepMm as [x, y, z]');
    if (s?.firstPosition !== next) issues.push(where + ' must start at position ' + next);
    next += (s?.rows * s?.cols) || 0;
  });
  return issues;
}

// The contact layout contacts() returns, with the envelope as outlineMm: one grid or a list of segments, every
// populated position at its cell, and counts that add up.
export function validateExpected(expected, label) {
  const issues = [], fail = message => issues.push(label + ': ' + message);
  if (!expected || typeof expected !== 'object') return [label + ': must return an object'];
  const {positions, populated, rows, cols, missing, numbering, pitchMm, pin1Mm, outlineMm, segments} = expected;
  if (segments !== undefined) {
    if (['rows', 'cols', 'numbering', 'pitchMm', 'pin1Mm'].some(key => expected[key] !== undefined)) fail('segments replace rows, cols, numbering, pitchMm and pin1Mm; use one form');
    segmentIssues(segments).forEach(fail);
  } else {
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0) fail('rows and cols must be non-negative integers');
    if (!NUMBERINGS.includes(numbering)) fail('numbering must be one of ' + NUMBERINGS.join(', '));
    if (!(pitchMm?.row >= 0) || !(pitchMm?.col >= 0)) fail('pitchMm needs finite row and col');
  }
  if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p?.position) || !finite3(p?.mm))) fail('positions must be [{position, mm: [x, y, z]}]');
  if (!Array.isArray(missing) || missing.some(p => !Number.isInteger(p)) || new Set(missing).size !== missing.length) fail('missing must be unique integers');
  if (!isBox(outlineMm)) fail('the envelope needs min <= max');
  if (issues.length) return issues;
  const total = contactTotal(expected), numbers = positions.map(p => p.position);
  if (populated !== positions.length) fail('populated ' + populated + ' differs from ' + positions.length + ' positions');
  if (new Set(numbers).size !== numbers.length) fail('duplicate positions');
  if (numbers.some(p => p < 1 || p > total || missing.includes(p)) || missing.some(p => p < 1 || p > total)) fail('positions and missing positions must be 1..' + total + ', apart');
  if (positions.length + missing.length !== total) fail('populated plus missing must equal the ' + total + ' layout positions');
  if (positions.length && segments === undefined && !finite3(pin1Mm)) fail('pin1Mm is required when contacts are populated');
  else for (const p of positions) {
    const cell = contactCell(expected, p.position);
    if (Math.hypot(...cell.map((v, k) => v - p.mm[k])) > 1e-6) fail('position ' + p.position + ' is not at its grid cell');
  }
  return issues;
}

// Landmarks: visibly asymmetric points {id, kind, localMm, view, toleranceMm}. An id is its kind, or kind:name; a
// model draws a key, latch, wall or notch landmark as the node landmarkNode(id).
export const LANDMARK_KINDS = ['missing_contact', 'contact', 'key', 'latch', 'polarizing_wall', 'notch'];
export const LANDMARK_VIEWS = ['top', 'rear'];
export const landmarkNode = id => id.replaceAll(':', '-');
// Those landmarks() declares, plus a missing_contact landmark at every gap of a top-inserted standard's contacts.
// toleranceMm defaults to half the contact pitch, or 1 mm.
function standardLandmarks(expected, declared, axis) {
  const segments = contactSegments(expected);
  const halfPitch = list => {
    const steps = list.flatMap(s => [s.colStepMm, s.rowStepMm]).map(step => Math.hypot(...step)).filter(v => v > 0);
    return steps.length ? Math.min(...steps) / 2 : 1;
  };
  if (!Array.isArray(declared)) return {landmarks: [], issues: ['landmarks() must return an array']};
  const issues = [], landmarks = [], ids = new Set();
  declared.forEach((l, index) => {
    const name = 'landmark ' + (typeof l?.id === 'string' ? l.id : index + 1), problems = [];
    if (!LANDMARK_KINDS.includes(l?.kind)) problems.push(name + ' kind must be one of ' + LANDMARK_KINDS.join(', '));
    else if (typeof l.id !== 'string' || !/^\S+$/.test(l.id) || !(l.id === l.kind || l.id.startsWith(l.kind + ':'))) problems.push(name + ' id must be ' + l.kind + ' or start with "' + l.kind + ':"');
    if (!finite3(l?.localMm)) problems.push(name + ' localMm must be [x, y, z] in mm');
    if (!LANDMARK_VIEWS.includes(l?.view)) problems.push(name + ' view must be ' + LANDMARK_VIEWS.join(' or '));
    if (l?.toleranceMm !== undefined && !(l.toleranceMm > 0)) problems.push(name + ' toleranceMm must be positive');
    if (!problems.length && ids.has(l.id)) problems.push(name + ' is declared twice');
    issues.push(...problems);
    if (problems.length) return;
    ids.add(l.id);
    landmarks.push({id: l.id, kind: l.kind, localMm: [...l.localMm], view: l.view, toleranceMm: l.toleranceMm ?? halfPitch(segments)});
  });
  if (expected.populated > 0 && axisIndex(axis) === 1) for (const position of expected.missing ?? []) {
    const id = 'missing_contact:' + position, cell = contactCell(expected, position);
    if (ids.has(id) || !cell) continue;
    landmarks.push({id, kind: 'missing_contact', localMm: cell, view: 'top', toleranceMm: halfPitch([segments.find(s => position >= s.firstPosition && position < s.firstPosition + s.rows * s.cols)])});
  }
  return {landmarks, issues};
}

// The interface of one param combination, in the standard frame: expected (the contact layout with the envelope as
// outlineMm), the mating face, the envelope and the landmarks, with every way the functions break their contract.
// An outline-only standard lists no contacts and gives an envelope and a mating face only where core.mjs does.
export function standardInterface(loaded, params) {
  const {standard, core, dims} = loaded, issues = [], axis = standard.insertionAxis, outline = isOutlineOnly(standard);
  const call = name => {
    if (typeof core[name] !== 'function') return null;
    try {
      return core[name](dims, structuredClone(params));
    } catch (e) {
      issues.push(name + '() failed: ' + e.message);
      return null;
    }
  };
  if (outline) for (const name of ['contacts', 'buildCore']) if (typeof core[name] === 'function') issues.push('an outline-only standard models no contacts, so core.mjs exports no ' + name + '()');
  const layout = outline ? null : call('contacts'), envelope = call('envelope'), matingFace = call('matingFace'), declared = call('landmarks') ?? [];
  if (issues.length) return {issues, landmarks: {landmarks: [], issues}};
  if (envelope !== null || !outline) if (!isBox(envelope)) issues.push('envelope() must return {min: [x, y, z], max: [x, y, z]} with min <= max');
  if (!outline && (!layout || typeof layout !== 'object' || Array.isArray(layout))) issues.push('contacts() must return the contact layout');
  if (issues.length) return {issues, landmarks: {landmarks: [], issues}};
  const box = isBox(envelope) ? envelope : null;
  const expected = outline
    ? {outlineOnly: true, contactCount: standard.outlineOnly?.contactCount ?? 0, positions: [], populated: 0, rows: 0, cols: 0, missing: [], numbering: 'row_major', pitchMm: {row: 0, col: 0}, pin1Mm: null, outlineMm: box && {min: [...box.min], max: [...box.max]}}
    : {...layout, outlineMm: {min: [...box.min], max: [...box.max]}};
  if (!outline) issues.push(...validateExpected(expected, 'contacts()'));
  const k = isUnitAxis(axis) ? axisIndex(axis) : -1;
  if (matingFace !== null || !outline) {
    if (!isBox(matingFace) || k < 0 || Math.abs(matingFace.max[k] - matingFace.min[k]) > 1e-9) issues.push('matingFace() must return a flat {min, max} box, its min and max equal along the insertion axis');
    else if (box && (!inBox(matingFace.min, box) || !inBox(matingFace.max, box))) issues.push('the mating face ' + boxText(matingFace) + ' mm lies outside the envelope ' + boxText(box) + ' mm');
  }
  if (box) for (const p of expected.positions) if (finite3(p?.mm) && !inBox(p.mm, box)) issues.push('contact ' + p.position + ' lies outside the envelope');
  const mount = standard.matingRole === 'mount';
  if (!outline && mount && expected.populated !== 0) issues.push('a mount has no contacts');
  if (!outline && !mount && !(expected.populated > 0)) issues.push('a connector standard models its contacts; contacts() lists none');
  if (k >= 0 && box) {
    const {offset, distance} = originOffset(box, axis);
    if (distance > standard.toleranceMm) issues.push('the envelope is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  }
  const landmarks = issues.length ? {landmarks: [], issues: []} : standardLandmarks(expected, declared, axis);
  issues.push(...landmarks.issues);
  for (const l of landmarks.landmarks) {
    if (outline && (l.kind === 'contact' || l.kind === 'missing_contact')) issues.push('landmark ' + l.id + ' is a ' + l.kind + ', but an outline-only standard models no contacts');
    if (box && !inBox(l.localMm, box)) issues.push('landmark ' + l.id + ' lies outside the envelope');
  }
  return {issues, expected, matingFace: issues.length ? null : matingFace, envelope: box, landmarks, ...(outline ? {outlineOnly: true} : {})};
}

// The keying a standard states for one interface, or null: a stated keying name or any landmark counts.
export const interfaceKeyed = (standard, iface) => {
  const keying = statedKeying(standard, iface.expected);
  return (keying !== null && keying !== 'none') || iface.landmarks.landmarks.length > 0;
};

// ---- Conformance: a built model against the interface ----

// The issues of a model read back from GLB (metres), against its interface within toleranceMm, in the standard
// frame: contacts at the standard's positions; no contact on a missing contact; each key, latch, wall or notch node
// centred on its landmark; the mating-face node spanning the face with its outer side in the face plane; every
// vertex inside the envelope; the model centred on the frame origin. core: buildCore() alone, which draws contacts
// only, so landmark nodes, the mating face and the origin are not asked of it. A default housing (block) is a model
// with no mating-face node to ask for.
export function conformanceIssues({geometry, iface, toleranceMm, axis, core = false, block = false}) {
  const issues = [], toMm = v => v.map(x => x * 1000);
  const centres = contactCentres(geometry).map(c => ({position: c.position, center: c.center && toMm(c.center)}));
  issues.push(...measureContactGrid({centres, expected: iface.expected, toleranceMm}).issues.map(i => 'contacts: ' + i));
  const boxOf = nodes => bounds(nodes.flatMap(n => geometry.vertices(n)).map(toMm));
  for (const landmark of iface.landmarks.landmarks) {
    const where = 'landmark ' + landmark.id + ': ';
    if (landmark.kind === 'missing_contact') {
      for (const c of centres) if (c.center && Math.hypot(...c.center.map((v, k) => v - landmark.localMm[k])) <= landmark.toleranceMm) issues.push(where + 'contact ' + c.position + ' sits where the standard leaves the position empty');
      continue;
    }
    if (landmark.kind === 'contact') continue;
    const node = geometry.byName.get(landmarkNode(landmark.id));
    if (!node) {
      if (!core) issues.push(where + 'the model has no node ' + landmarkNode(landmark.id) + '; draw the ' + landmark.kind.replace('_', ' ') + ' as ' + landmarkNode(landmark.id));
      continue;
    }
    const box = boxOf(geometry.subtree(node)), off = box ? Math.hypot(...box.center.map((v, k) => v - landmark.localMm[k])) : Infinity;
    if (off > landmark.toleranceMm) issues.push(where + 'node ' + landmarkNode(landmark.id) + ' is centred ' + (box ? mm(off) + ' mm' : 'nowhere') + ' from [' + landmark.localMm.map(mm).join(', ') + '] mm (tolerance ' + landmark.toleranceMm + ' mm)');
  }
  const k = axisIndex(axis), face = iface.matingFace, faceNode = geometry.byName.get('mating-face');
  if (face && !faceNode && !core && !block) issues.push('mating face: the model has no node mating-face; draw the part whose outer side is the mating face as mating-face');
  if (face && faceNode) {
    const box = boxOf(geometry.subtree(faceNode));
    if (!box) issues.push('mating face: node mating-face has no vertices');
    else {
      for (const j of [0, 1, 2].filter(j => j !== k)) if (Math.abs(box.min[j] - face.min[j]) > toleranceMm || Math.abs(box.max[j] - face.max[j]) > toleranceMm) issues.push('mating face: node mating-face spans ' + AXES[j] + ' ' + mm(box.min[j]) + '..' + mm(box.max[j]) + ' mm, the standard face ' + mm(face.min[j]) + '..' + mm(face.max[j]) + ' mm');
      const outer = axis[k] > 0 ? box.max[k] : box.min[k];
      if (Math.abs(outer - face.min[k]) > toleranceMm) issues.push('mating face: the outer side of node mating-face lies at ' + AXES[k] + ' ' + mm(outer) + ' mm, the standard face at ' + mm(face.min[k]) + ' mm');
    }
  }
  const all = boxOf(geometry.nodes);
  if (!all) return [...issues, 'the model has no vertices'];
  if (iface.envelope) for (let j = 0; j < 3; j++) {
    if (iface.envelope.min[j] - all.min[j] > toleranceMm || all.max[j] - iface.envelope.max[j] > toleranceMm) issues.push('envelope: the model spans ' + AXES[j] + ' ' + mm(all.min[j]) + '..' + mm(all.max[j]) + ' mm, beyond the envelope ' + mm(iface.envelope.min[j]) + '..' + mm(iface.envelope.max[j]) + ' mm (tolerance ' + toleranceMm + ' mm)');
  }
  if (!core) {
    const {offset, distance} = originOffset(all, axis);
    if (distance > toleranceMm) issues.push('origin: the model is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin');
  }
  return issues;
}

// ---- The self-test ----

// For every combination: the functions keep their contract and are pure, the static pinout covers the contacts,
// buildCore() is pure and conforms, and housing() with buildCore() conforms as a whole model.
export async function selfTest(loaded) {
  const {standard, core} = loaded, issues = [], combos = [];
  let list;
  try {
    list = paramCombos(standard);
  } catch (e) {
    return {status: 'fail', issues: [loaded.ref + ': ' + e.message], combos};
  }
  for (const params of list) {
    const label = loaded.ref + ' ' + JSON.stringify(params) + ': ', iface = standardInterface(loaded, params);
    issues.push(...iface.issues.map(i => label + i));
    if (iface.issues.length) continue;
    if (canonicalJson(standardInterface(loaded, params)) !== canonicalJson(iface)) issues.push(label + 'the interface functions are not pure');
    if (standard.pinout && canonicalJson(standard.pinout.map(p => p.pos).sort((a, b) => a - b)) !== canonicalJson(iface.expected.positions.map(p => p.position).sort((a, b) => a - b))) issues.push(label + 'the static pinout must cover exactly the populated positions');
    for (const [name, build, rules] of [['buildCore', () => core.buildCore(loaded.dims, structuredClone(params)), {core: true}], ['housing', async () => groupOf('housing-and-core', [core.housing(loaded.dims, structuredClone(params)), ...(core.buildCore ? [core.buildCore(loaded.dims, structuredClone(params))] : [])]), {}]]) {
      if (typeof core[name] !== 'function') continue;
      try {
        const bytes = await exportGlb(await build());
        if (!(await exportGlb(await build())).equals(bytes)) issues.push(label + name + '() is not pure: building twice gave different bytes');
        issues.push(...conformanceIssues({geometry: readGeometry(bytes), iface, toleranceMm: standard.toleranceMm, axis: standard.insertionAxis, ...rules}).map(i => label + name + '(): ' + i));
      } catch (e) {
        issues.push(label + name + '() failed: ' + e.message);
      }
    }
    combos.push({params, keying: statedKeying(standard, iface.expected), landmarks: iface.landmarks.landmarks.map(l => l.id)});
  }
  return {status: issues.length ? 'fail' : 'pass', issues, combos};
}

// ---- Files, review and freeze ----

export async function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of (await readdir(path.join(dir, prefix), {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...await listFiles(dir, relative));
    else out.push(relative);
  }
  return out;
}
export async function shapeHashes(dir) {
  const out = {};
  for (const file of (await listFiles(dir)).filter(f => f.endsWith('.mjs'))) out[file] = hash(await readFile(path.join(dir, file)));
  return out;
}
// The hash of every file of a version but its renders, its review and its freeze record: what a verdict judged.
export async function standardFiles(dir) {
  const files = {};
  for (const file of await listFiles(dir)) if (![STANDARD_LAYOUT.review, STANDARD_LAYOUT.freeze].includes(file) && !file.startsWith(STANDARD_LAYOUT.renders + '/') && !file.endsWith('.lock')) files[file] = hash(await readFile(path.join(dir, file)));
  return {files, filesSha256: jsonDigest(files)};
}
export const readStandardReview = async dir => (await readJsonOr(path.join(dir, STANDARD_LAYOUT.review), {verdicts: []})).verdicts;
// The standard's current verdict: the latest verdict on its current files, or null.
export async function standardVerdict(dir) {
  const {filesSha256} = await standardFiles(dir);
  return (await readStandardReview(dir)).filter(v => v.filesSha256 === filesSha256).at(-1) ?? null;
}

const versionDir = (libraryRoot, ref) => {
  const {id, version} = parseStandardRef(ref);
  return libraryPaths(libraryRoot).standardDir(id, version);
};

// A standard by reference, as a job uses it: loaded, with its schema issues and whether it is frozen. frozen is
// 'frozen' (intact), 'changed' (a file or a shapes/ module differs from freeze.json, which fails the job's
// standards check) or 'unfrozen'.
export async function resolveStandard({libraryRoot, shapesDir}, ref) {
  const dir = versionDir(libraryRoot, ref);
  if (!await exists(path.join(dir, STANDARD_LAYOUT.standard))) throw Error('Unknown standard ' + ref + '; it is not in library/standards/');
  const loaded = await loadStandard(dir), {id, version} = parseStandardRef(ref);
  const schemaIssues = [...validateStandard(loaded.standard, {id, version}), ...codeIssues(loaded.coreSource, {file: STANDARD_LAYOUT.core, table: 'standard.json dimensions'})];
  const freeze = await readJsonOr(path.join(dir, STANDARD_LAYOUT.freeze), null);
  let frozen = 'unfrozen';
  const freezeIssues = [];
  if (freeze) {
    const {files} = await standardFiles(dir), shapes = await shapeHashes(shapesDir);
    for (const file of new Set([...Object.keys(files), ...Object.keys(freeze.files ?? {})])) if (files[file] !== freeze.files?.[file]) freezeIssues.push(file + ' changed since standard_freeze');
    for (const file of new Set([...Object.keys(shapes), ...Object.keys(freeze.shapes ?? {})])) if (shapes[file] !== freeze.shapes?.[file]) freezeIssues.push('shapes/' + file + ' changed since standard_freeze');
    frozen = freezeIssues.length ? 'changed' : 'frozen';
  }
  return {...loaded, schemaIssues, frozen, freezeIssues};
}

// ---- Tools ----

export const RENDER_MODES = ['mating_face', 'oblique', 'geometry_only'];
export const RENDER_VIEWPORT = [256, 256];

// standard_check: the schema, the literal lint, the self-test and, when they pass, renders of every combination
// (buildCore's contacts or markers, the envelope, the mating face, the landmarks, and housing() when given) into
// renders/combo-<n>-<mode>.png for the reviewer.
export async function standardCheck({libraryRoot, shapesDir}, ref) {
  const loaded = await resolveStandard({libraryRoot, shapesDir}, ref);
  const test = loaded.schemaIssues.length ? {status: 'fail', issues: [], combos: []} : await selfTest(loaded);
  const issues = [...loaded.schemaIssues, ...test.issues];
  const sources = await librarySources(libraryRoot, [...new Set([...(loaded.standard.sources ?? []), ...Object.values(loaded.standard.dimensions ?? {}).map(d => d?.source)])].filter(words));
  issues.push(...sources.issues);
  if (!(await readFile(path.join(loaded.dir, STANDARD_LAYOUT.note), 'utf8').catch(() => '')).trim()) issues.push(STANDARD_LAYOUT.note + ' is missing: say what the standard is, where its numbers come from and how a job models its housing');
  const renders = [];
  if (!issues.length) {
    await mkdir(path.join(loaded.dir, STANDARD_LAYOUT.renders), {recursive: true});
    for (const [index, params] of paramCombos(loaded.standard).entries()) {
      const iface = standardInterface(loaded, params), {core, dims} = loaded;
      const parts = [...(core.housing ? [core.housing(dims, structuredClone(params))] : []), ...(core.buildCore ? [core.buildCore(dims, structuredClone(params))] : [])];
      const geometry = readGeometry(await exportGlb(await figure({core: parts.length ? await groupOf('model', parts) : null, iface})));
      const triangles = geometry.nodes.flatMap(n => geometry.triangles(n)).map(t => ({...t, vertices: t.vertices.map(v => v.map(x => x * 1000))}));
      for (const view of interfaceViews({triangles, normal: loaded.standard.insertionAxis, viewport: RENDER_VIEWPORT})) {
        const file = STANDARD_LAYOUT.renders + '/combo-' + index + '-' + view.mode + '.png';
        await writeFile(path.join(loaded.dir, file), view.png);
        renders.push(file);
      }
    }
  }
  const verdict = await standardVerdict(loaded.dir);
  return {standard: ref, passed: !issues.length, issues, combos: test.combos.length, outlineOnly: isOutlineOnly(loaded.standard), housing: typeof loaded.core.housing === 'function', renders, frozen: loaded.frozen, review: verdict ? verdict.verdict + ' by ' + verdict.by : 'none on the current files'};
}

// standard_freeze: once a reviewer passed the current files, pin them and the shapes/ modules in freeze.json. A job
// using the standard then fails its standards check if any of them changes; a fix is a new version.
export async function standardFreeze({libraryRoot, shapesDir}, ref) {
  const loaded = await resolveStandard({libraryRoot, shapesDir}, ref);
  if (loaded.frozen !== 'unfrozen') throw Error(ref + ' is already frozen' + (loaded.frozen === 'changed' ? ', and changed since: ' + loaded.freezeIssues.join('; ') + '; make a new version' : ''));
  const check = await standardCheck({libraryRoot, shapesDir}, ref);
  if (!check.passed) throw Error(ref + ' fails standard_check: ' + check.issues.slice(0, 5).join('; '));
  const verdict = await standardVerdict(loaded.dir);
  if (verdict?.verdict !== 'pass') throw Error(ref + ' needs a passing reviewer verdict on its current files (part_review target "standard ' + ref + '") before it is frozen');
  const {files, filesSha256} = await standardFiles(loaded.dir);
  const record = {standard: ref, filesSha256, files, shapes: await shapeHashes(shapesDir), review: {by: verdict.by, verdict: verdict.verdict}};
  await save(path.join(loaded.dir, STANDARD_LAYOUT.freeze), record);
  return {standard: ref, frozen: true, files: Object.keys(files), filesSha256};
}

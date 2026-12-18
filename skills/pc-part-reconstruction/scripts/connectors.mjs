// Connectors: the interface of one connector or mount type, in two places. The shared library,
// library/standards/<id>/<version>/, is read-only during a job; a type it lacks goes in the job,
// spec/connectors/<id>/<version>/, in the same format. Lookup is the job, then the library; an id in both is an error.
// standard.json holds the sourced dimension table, the params and the insertion axis; core.mjs the pure functions of
// (dims, params) giving the contacts, the mating face, the envelope, optionally buildCore() (the contacts) and
// housing() (the maker drawing's housing, with no colours). library_promote copies a job connector into the library
// between batches. core.mjs loads three.js through '#shapes/...' only when a tool loads the connector.
import {readFile, readdir, access, mkdir, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, json, readJsonOr, save, canonicalJson, words} from './files.mjs';
import {readJob, sourceAdd, sourceBytes, librarySourceEntries} from './sources.mjs';
import {readGeometry, contactCentres, bounds, measureContactGrid, DEFAULT_TOLERANCE_MM} from './glb.mjs';
import {genders, roles, contactless} from './asset-contract.mjs';
import {CONNECTOR_LAYOUT, LAYOUT, jobConnectorDir, libraryPaths, componentFile} from './paths.mjs';
import {registerResolveHooks} from './resolve-hooks.mjs';
import {contactCell, contactSegments, contactTotal} from '../generators/shared/layout.mjs';

// glb-export.mjs loads three.js, so it is imported on first use.
let exportModule = null;
export const exportGlb = async object => (await (exportModule ??= import('../generators/shared/glb-export.mjs'))).exportGlb(object);
const groupOf = async (name, children) => (await import('#shapes/geometry.mjs')).group(name, children);

const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const exists = file => access(file).then(() => true, () => false);
const mm = v => String(Number(v.toFixed(3)) || 0);
const AXES = 'xyz';

// ---- Code rules for core.mjs and model.mjs ----

export const SHAPE_IMPORTS = ['#shapes/geometry.mjs', '#shapes/profile.mjs'];
const IMPORT_SPECIFIERS = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
export function forbiddenImports(text, file) {
  // Blades are visual job geometry; standards continue to use the two connector shape modules.
  const allowed = path.basename(file) === 'model.mjs' ? [...SHAPE_IMPORTS, '#shapes/blade.mjs'] : SHAPE_IMPORTS;
  return [...text.matchAll(IMPORT_SPECIFIERS)].map(match => match[1] ?? match[2])
    .filter(spec => !allowed.includes(spec))
    .map(spec => file + " imports '" + spec + "'; it may import only " + allowed.join(' and '));
}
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
    if (COLOUR.test(value)) issues.push(file + ' line ' + at + ' writes the colour "' + value + '"; ' + (table === 'standard.json dimensions' ? 'a connector has no colours' : 'put it in component.json colors with the photo it was read from'));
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
// The finish lint of a library connector's core.mjs (where.library): no material(), hexMaterial(), metalness or
// roughness. A connector names each mesh's surface role with role(); the job gives the roles their colours and
// finishes. A job connector may still colour itself, so the jobs made before roles keep building.
const uncommented = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
export function finishIssues(text, file) {
  const code = uncommented(text);
  return [[/\b(?:hexMaterial|material)\s*\(/, 'material()'], [/\bmetalness\b/, 'metalness'], [/\broughness\b/, 'roughness']].filter(([pattern]) => pattern.test(code)).map(([, what]) => file + ' uses ' + what + '; a connector has no colours or finishes: give each mesh its surface role with role() from #shapes/geometry.mjs');
}
// A library connector's standard.json names no colour or finish either.
export const standardFinishIssues = standard => (/#[0-9a-f]{6}\b|"(?:colou?rs?|finish(?:es)?|metalness|roughness)":/i.test(JSON.stringify(standard)) ? ['standard.json gives a colour or finish; a connector has none: the job gives each surface role its finish'] : []);
export const codeIssues = (text, where) => [...forbiddenImports(text, where.file), ...purityIssues(text, where.file), ...literalIssues(text, where), ...(where.library ? finishIssues(text, where.file) : [])];

// ---- standard.json ----

export function parseRef(ref) {
  const match = /^([a-z0-9][a-z0-9-]*)@([1-9]\d*)$/.exec(typeof ref === 'string' ? ref : '');
  if (!match) throw Error('A connector reference looks like id@1, such as sata-7pin@1: ' + ref);
  return {id: match[1], version: match[2]};
}
export const NUMBERINGS = ['row_major', 'column_major', 'zigzag'];
export const PIN_DIRECTIONS = ['input', 'output', 'reference', 'bidirectional'];
export const MAX_PARAM_COMBOS = 256;
const DIMENSION_NAME = /^[a-z][A-Za-z0-9]*$/;
const UNIT_AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const isUnitAxis = axis => UNIT_AXES.some(u => Array.isArray(axis) && axis.length === 3 && u.every((v, k) => v === axis[k]));
export const axisIndex = axis => axis.findIndex(v => v !== 0);
// A relief (a heatsink, cover or shroud) is a board-specific job connector of kind relief: a contactless mount whose
// shape each job model gives (relief.mjs). It needs no core.mjs and, like an outline-only connector, has no contacts.
export const isRelief = standard => standard?.kind === 'relief';
export const isOutlineOnly = standard => standard?.outlineOnly !== undefined || isRelief(standard);

// Params are counts and names only: {enum: [integers or names]} or {type: 'integer', min, max}.
// A param spec: {enum: [integers or names]} or {type: "integer", min, max}, with list: true when an integer param
// may also be a list of distinct integers in the range (the missing positions of a header), and default, the value
// an omitted param takes.
const paramIssue = (spec, value) => {
  if (spec.enum) return spec.enum.includes(value) ? null : 'must be one of ' + spec.enum.join(', ');
  const one = v => Number.isInteger(v) && v >= spec.min && v <= spec.max;
  if (spec.list && Array.isArray(value)) return value.every(one) && new Set(value).size === value.length ? null : 'must be a list of distinct integers from ' + spec.min + ' to ' + spec.max;
  return one(value) ? null : 'must be an integer from ' + spec.min + ' to ' + spec.max + (spec.list ? ', or a list of them' : '');
};
function paramSpecIssues(params) {
  if (params !== undefined && (!params || typeof params !== 'object' || Array.isArray(params))) return ['params must be an object'];
  return Object.entries(params ?? {}).flatMap(([name, spec]) => {
    const enumOk = Array.isArray(spec?.enum) && spec.enum.length > 0 && new Set(spec.enum).size === spec.enum.length && spec.enum.every(v => Number.isInteger(v) || words(v)) && spec.list === undefined;
    const intOk = spec?.type === 'integer' && Number.isInteger(spec.min) && Number.isInteger(spec.max) && spec.min <= spec.max && [undefined, true].includes(spec.list);
    const defaultOk = !(enumOk || intOk) || spec.default === undefined || paramIssue(spec, spec.default) === null;
    return [
      ...(/px$/i.test(name) ? ['param ' + name + ' is in photo pixels; params are counts and names'] : []),
      ...(!enumOk && !intOk ? ['param ' + name + ' must be {enum: [integers or names]} or {type: "integer", min, max, list?: true}; a length belongs in the dimension table'] : []),
      ...(defaultOk ? [] : ['param ' + name + ' default ' + paramIssue(spec, spec.default)])
    ];
  });
}
// The params with each omitted one that has a default filled in.
export const withDefaults = (declared, params) => ({...Object.fromEntries(Object.entries(declared ?? {}).filter(([, s]) => s.default !== undefined).map(([k, s]) => [k, structuredClone(s.default)])), ...params});
export function validateParams(declared, params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return ['params must be an object'];
  const issues = Object.keys(params).filter(key => !(key in (declared ?? {}))).map(key => 'unknown param ' + key);
  for (const [key, spec] of Object.entries(declared ?? {})) {
    const value = params[key];
    if (value === undefined) {
      if (spec.default === undefined) issues.push('missing param ' + key);
    } else {
      const issue = paramIssue(spec, value);
      if (issue) issues.push('param ' + key + ' ' + issue);
    }
  }
  return issues;
}
// The combinations the self-test covers: standard.combos, else every enum combination.
export function paramCombos(standard) {
  const declared = standard.params ?? {};
  if (standard.combos !== undefined) {
    if (!Array.isArray(standard.combos) || !standard.combos.length) throw Error('combos must list at least one param combination');
    for (const params of standard.combos) {
      const issues = validateParams(declared, params);
      if (issues.length) throw Error('combos ' + JSON.stringify(params) + ': ' + issues.join('; '));
    }
    return standard.combos.map(p => withDefaults(declared, structuredClone(p)));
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

// An outline-only connector (no drawing gives the contacts): the contact count a source gives, no contact geometry,
// and the record of the drawing search.
function outlineOnlyIssues(standard, sources) {
  const o = standard.outlineOnly;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['outlineOnly must be {contactCount, source, locator, drawingSearch}'];
  const issues = [];
  if (contactless(standard.matingRole)) {
    if (o.contactCount !== undefined) issues.push('a ' + standard.matingRole + ' has no contacts; leave outlineOnly.contactCount out');
  } else {
    if (!Number.isInteger(o.contactCount) || o.contactCount < 1) issues.push('outlineOnly.contactCount must be the contact count a source gives');
    if (!sources.includes(o.source) || !words(o.locator)) issues.push('outlineOnly.source must be a source listed in sources, with the locator of the count');
  }
  if (!Array.isArray(o.drawingSearch) || !o.drawingSearch.length) issues.push('outlineOnly.drawingSearch must record the search for a drawing: [{maker, partNumber, url or query, failed}]');
  else o.drawingSearch.forEach((a, i) => {
    if (!words(a?.maker) || !words(a?.failed) || (a.url === undefined && !words(a.query))) issues.push('outlineOnly.drawingSearch[' + i + '] needs maker, url or query, and failed');
  });
  if (standard.pinout !== undefined) issues.push('an outline-only connector models no contacts, so it has no static pinout');
  return issues;
}

// Static standard.json rules. where = {id, version} from the directory. A library connector cites lib: sources only;
// a job connector may also cite the job's own sources, jobSources (their IDs).
export function validateStandard(standard, where, jobSources = null) {
  if (!standard || typeof standard !== 'object' || Array.isArray(standard)) return ['standard.json must be an object'];
  const issues = [], outline = isOutlineOnly(standard), mount = contactless(standard.matingRole);
  if (standard.id !== where.id || standard.version !== where.version) issues.push('standard.json id and version must match its directory ' + where.id + '@' + where.version);
  for (const key of ['title', 'family']) if (!words(standard[key])) issues.push(key + ' is required');
  if (!roles.has(standard.matingRole) || standard.matingRole === 'unknown') issues.push('matingRole must be a known role other than unknown');
  if (!genders.has(standard.gender)) issues.push('gender must be one of ' + [...genders].join(', '));
  else if (mount !== (standard.gender === 'unknown')) issues.push(mount ? 'a contactless ' + standard.matingRole + ' has gender unknown' : 'a connector states its contact gender');
  if (typeof standard.pinoutRequired !== 'boolean') issues.push('pinoutRequired must be true or false');
  if (standard.pinout !== undefined && (!Array.isArray(standard.pinout) || !standard.pinout.length || new Set(standard.pinout.map(p => p?.pos)).size !== standard.pinout.length || standard.pinout.some(p => !Number.isInteger(p?.pos) || p.pos < 1 || !words(p.function) || !PIN_DIRECTIONS.includes(p.direction)))) issues.push('pinout must list unique positions from 1, each with a function and a direction (' + PIN_DIRECTIONS.join(', ') + ')');
  if (standard.keying !== undefined && standard.keying !== null && !words(standard.keying)) issues.push('keying must be a name or null');
  // orientation: where the key, wall or latch sits relative to pin 1, in words, and keySide, the side of the
  // connector frame it is on (+x, -x, +z or -z), which the contact sheets mark.
  const o = standard.orientation;
  if (o !== undefined && (!words(o?.text) || (o.keySide !== undefined && !['+x', '-x', '+z', '-z'].includes(o.keySide)))) issues.push('orientation needs text saying where the key or wall sits relative to pin 1, and keySide, if given, one of +x, -x, +z, -z');
  const sources = Array.isArray(standard.sources) ? standard.sources : [];
  const citable = s => typeof s === 'string' && (s.startsWith('lib:') || (jobSources?.has(s) ?? false));
  if (!Array.isArray(standard.sources) || (!sources.length && !outline) || !sources.every(citable) || new Set(sources).size !== sources.length) issues.push('sources must list the ' + (jobSources ? 'job source IDs and lib: IDs' : 'lib: IDs') + ' the connector cites');
  const dimensions = Object.entries(standard.dimensions ?? {});
  if (standard.kind !== undefined && !isRelief(standard)) issues.push('kind may only be relief');
  if (isRelief(standard)) {
    if (!jobSources) issues.push('a relief is a board-specific part: it stays a job connector, never in the library');
    if (standard.matingRole !== 'mount') issues.push('a relief is a mount');
    for (const key of ['outlineOnly', 'pinout', 'params']) if (standard[key] !== undefined) issues.push('a relief has no ' + key + '; each job model gives its outline, base and height');
  } else if (!dimensions.length && !outline) issues.push('dimensions must hold the sourced dimension table, {<name>: {valueMm, toleranceMm, source, locator}}');
  if (outline && !isRelief(standard)) issues.push(...outlineOnlyIssues(standard, sources));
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

export async function loadConnector(dir) {
  const standard = await json(path.join(dir, CONNECTOR_LAYOUT.standard)).catch(e => Promise.reject(Error(CONNECTOR_LAYOUT.standard + ' of ' + dir + ' is missing or not JSON: ' + e.message)));
  const coreBytes = await readFile(path.join(dir, CONNECTOR_LAYOUT.core)).catch(() => (isRelief(standard) ? Buffer.from('// A relief: relief.mjs draws each job model\'s outline.\n') : Promise.reject(Error(CONNECTOR_LAYOUT.core + ' of ' + dir + ' is missing'))));
  const coreSource = coreBytes.toString('utf8'), coreSha256 = hash(coreBytes);
  const forbidden = forbiddenImports(coreSource, CONNECTOR_LAYOUT.core);
  if (forbidden.length) throw Error(forbidden.join('; '));
  // The hash in the URL loads a changed core.mjs afresh; the resolve hook resolves '#shapes/...' from any folder.
  registerResolveHooks();
  const core = await exists(path.join(dir, CONNECTOR_LAYOUT.core)) ? await import(pathToFileURL(path.join(dir, CONNECTOR_LAYOUT.core)).href + '?sha256=' + coreSha256) : {};
  if (!isOutlineOnly(standard)) for (const name of ['contacts', 'matingFace', 'envelope']) if (typeof core[name] !== 'function') throw Error(CONNECTOR_LAYOUT.core + ' of ' + dir + ' must export contacts, matingFace and envelope, each a function of (dims, params)');
  const dims = Object.freeze(Object.fromEntries(Object.entries(standard.dimensions ?? {}).map(([name, d]) => [name, d?.valueMm])));
  const standardSha256 = hash(await readFile(path.join(dir, CONNECTOR_LAYOUT.standard)));
  return {dir, standard, core, coreSource, dims, coreSha256, standardSha256, ref: standard.id + '@' + standard.version, toleranceMm: standard.toleranceMm ?? DEFAULT_TOLERANCE_MM};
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

// The interface of one param combination, in the connector frame: expected (the contact layout with the envelope as
// outlineMm), the mating face and the envelope, with every way the functions break their contract. An outline-only
// connector lists no contacts and gives an envelope and a mating face only where core.mjs does.
export function connectorInterface(loaded, params) {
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
  if (outline) for (const name of ['contacts', 'buildCore']) if (typeof core[name] === 'function') issues.push('an outline-only connector models no contacts, so core.mjs exports no ' + name + '()');
  const layout = outline ? null : call('contacts'), envelope = call('envelope'), matingFace = call('matingFace');
  if (issues.length) return {issues};
  if (envelope !== null || !outline) if (!isBox(envelope)) issues.push('envelope() must return {min: [x, y, z], max: [x, y, z]} with min <= max');
  if (!outline && (!layout || typeof layout !== 'object' || Array.isArray(layout))) issues.push('contacts() must return the contact layout');
  if (issues.length) return {issues};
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
  const mount = contactless(standard.matingRole);
  if (!outline && mount && expected.populated !== 0) issues.push('a ' + standard.matingRole + ' has no contacts');
  if (!outline && !mount && !(expected.populated > 0)) issues.push('a connector models its contacts; contacts() lists none');
  if (k >= 0 && box) {
    const {offset, distance} = originOffset(box, axis);
    if (distance > standard.toleranceMm) issues.push('the envelope is centred at [' + offset.map(mm).join(', ') + '] mm, ' + mm(distance) + ' mm off the frame origin; put the origin at the housing centre in the board plane, and at mid-height for a part inserted from the side');
  }
  return {issues, expected, matingFace: issues.length ? null : matingFace, envelope: box, ...(outline ? {outlineOnly: true} : {})};
}

// ---- Conformance: a built model against the interface ----

// The issues of a model read back from GLB (metres), against its interface within toleranceMm, in the connector
// frame: contacts at the connector's positions; the mating-face node spanning the face with its outer side in the
// face plane; every vertex inside the envelope; the model centred on the frame origin. core: buildCore() alone, which
// draws contacts only. block: a default housing, which has no mating-face node to ask for.
export function conformanceIssues({geometry, iface, toleranceMm, axis, core = false, block = false}) {
  const issues = [], toMm = v => v.map(x => x * 1000);
  const centres = contactCentres(geometry).map(c => ({position: c.position, center: c.center && toMm(c.center)}));
  issues.push(...measureContactGrid({centres, expected: iface.expected, toleranceMm}).issues.map(i => 'contacts: ' + i));
  const boxOf = nodes => bounds(nodes.flatMap(n => geometry.vertices(n)).map(toMm));
  const k = axisIndex(axis), face = iface.matingFace, faceNode = geometry.byName.get('mating-face');
  if (face && !faceNode && !core && !block) issues.push('mating face: the model has no node mating-face; draw the part whose outer side is the mating face as mating-face');
  if (face && faceNode) {
    const box = boxOf(geometry.subtree(faceNode));
    if (!box) issues.push('mating face: node mating-face has no vertices');
    else {
      for (const j of [0, 1, 2].filter(j => j !== k)) if (Math.abs(box.min[j] - face.min[j]) > toleranceMm || Math.abs(box.max[j] - face.max[j]) > toleranceMm) issues.push('mating face: node mating-face spans ' + AXES[j] + ' ' + mm(box.min[j]) + '..' + mm(box.max[j]) + ' mm, the connector face ' + mm(face.min[j]) + '..' + mm(face.max[j]) + ' mm');
      const outer = axis[k] > 0 ? box.max[k] : box.min[k];
      if (Math.abs(outer - face.min[k]) > toleranceMm) issues.push('mating face: the outer side of node mating-face lies at ' + AXES[k] + ' ' + mm(outer) + ' mm, the connector face at ' + mm(face.min[k]) + ' mm');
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

// ---- Visible contacts ----

const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// How far along d (a unit vector) the ray from o crosses triangle [a, b, c], or null where it misses (Moller-Trumbore).
export function rayDistance(o, d, [a, b, c]) {
  const e1 = vsub(b, a), e2 = vsub(c, a), p = vcross(d, e2), det = vdot(e1, p);
  if (Math.abs(det) < 1e-12) return null;
  const s = vsub(o, a), u = vdot(s, p) / det;
  if (u < 0 || u > 1) return null;
  const q = vcross(s, e1), v = vdot(d, q) / det;
  return v >= 0 && u + v <= 1 ? vdot(e2, q) / det : null;
}
// Whether the ray from o along d crosses triangle [a, b, c] ahead of o.
const rayHits = (o, d, triangle) => (rayDistance(o, d, triangle) ?? 0) > 1e-4;
// Which tagged contacts of a built connector can be seen from its mating side. A contact is visible when a ray from
// its outermost point along the insertion axis (the way the mate comes in), at its centre across the axis, leaves
// the model without crossing a triangle of any other mesh. A contact boxed in by its housing is hidden.
// {total, visible, hidden: [positions]}.
export function contactVisibility(geometry, axis) {
  const k = axisIndex(axis), toMm = v => v.map(x => x * 1000);
  const contacts = geometry.nodes.filter(n => n.extras.featureType === 'contact');
  const blockers = geometry.nodes.filter(n => n.extras.featureType !== 'contact').flatMap(n => geometry.triangles(n).map(t => t.vertices.map(toMm)));
  const hidden = [];
  for (const node of contacts) {
    const box = bounds(geometry.vertices(node).map(toMm));
    if (!box) continue;
    const start = [...box.center];
    start[k] = axis[k] > 0 ? box.max[k] : box.min[k];
    if (blockers.some(t => rayHits(start, axis, t))) hidden.push(node.extras.contactPosition);
  }
  return {total: contacts.length, visible: contacts.length - hidden.length, hidden};
}

// ---- The self-test ----

// For every combination: the functions keep their contract and are pure, the static pinout covers the contacts,
// buildCore() and housing() with buildCore() conform, and the housing leaves the contacts visible from the mating
// side (contactVisibility). check-library runs it on every library connector, and library_promote on the connector it
// copies. visibility: pass or fail for a connector with housing() and contacts, not_ported for one that draws only
// the default block, none for a contactless one.
export async function selfTest(loaded) {
  const {standard, core} = loaded, issues = [];
  let list, visibility = typeof core.housing === 'function' ? {status: 'pass', visible: Infinity, total: 0} : {status: 'none'};
  try {
    list = paramCombos(standard);
  } catch (e) {
    return {status: 'fail', issues: [loaded.ref + ': ' + e.message], combos: 0, visibility};
  }
  for (const params of list) {
    const label = loaded.ref + ' ' + JSON.stringify(params) + ': ', iface = connectorInterface(loaded, params);
    issues.push(...iface.issues.map(i => label + i));
    if (iface.issues.length) continue;
    if (canonicalJson(connectorInterface(loaded, params)) !== canonicalJson(iface)) issues.push(label + 'the interface functions are not pure');
    if (standard.pinout && canonicalJson(standard.pinout.map(p => p.pos).sort((a, b) => a - b)) !== canonicalJson(iface.expected.positions.map(p => p.position).sort((a, b) => a - b))) issues.push(label + 'the static pinout must cover exactly the populated positions');
    for (const [name, build, rules] of [['buildCore', () => core.buildCore(loaded.dims, structuredClone(params)), {core: true}], ['housing', async () => groupOf('housing-and-core', [core.housing(loaded.dims, structuredClone(params)), ...(core.buildCore ? [core.buildCore(loaded.dims, structuredClone(params))] : [])]), {}]]) {
      if (typeof core[name] !== 'function') continue;
      try {
        const bytes = await exportGlb(await build()), geometry = readGeometry(bytes);
        if (!(await exportGlb(await build())).equals(bytes)) issues.push(label + name + '() is not pure: building twice gave different bytes');
        issues.push(...conformanceIssues({geometry, iface, toleranceMm: standard.toleranceMm, axis: standard.insertionAxis, ...rules}).map(i => label + name + '(): ' + i));
        if (name === 'housing' && iface.expected.populated > 0) {
          const seen = contactVisibility(geometry, standard.insertionAxis);
          if (!seen.total) issues.push(label + 'housing() and buildCore() draw no tagged contact meshes; buildCore() draws each contact');
          else if (!seen.visible) issues.push(label + 'every contact lies inside the housing: none is visible from the mating side along ' + JSON.stringify(standard.insertionAxis));
          const worst = !visibility.total || seen.visible / Math.max(1, seen.total) < visibility.visible / visibility.total ? seen : visibility;
          visibility = {status: seen.visible && visibility.status !== 'fail' ? 'pass' : 'fail', visible: worst.visible, total: worst.total};
        }
      } catch (e) {
        issues.push(label + name + '() failed: ' + e.message);
      }
    }
  }
  if (visibility.status === 'none' && list.some(params => connectorInterface(loaded, params).expected?.populated > 0)) visibility = {status: 'not_ported', reason: 'no housing(): part_build draws its envelope as a block over default pins'};
  if (visibility.visible === Infinity) visibility = {status: 'none'};
  return {status: issues.length ? 'fail' : 'pass', issues, combos: list.length, visibility};
}

// ---- Resolution: the job, then the library ----

// The versions of a library connector id, as integers, ascending.
export async function libraryVersions(libraryRoot, id) {
  const names = await readdir(path.join(libraryPaths(libraryRoot).standards, id)).catch(() => []);
  return names.filter(n => /^[1-9]\d*$/.test(n)).map(Number).sort((a, b) => a - b);
}

// A connector by reference as a job uses it: from the job's spec/connectors/ when the job has the id, else from the
// library. An id in both places is an error. Returns the loaded connector with origin 'job' or 'library', its schema
// issues, and files: each file's path (job- or library-relative) and sha256, for the report's library digest.
export async function resolveConnector({libraryRoot}, ref, root, job) {
  const {id, version} = parseRef(ref), library = libraryPaths(libraryRoot);
  const inJob = root !== null && await exists(path.join(root, LAYOUT.connectors, id)), inLibrary = await exists(path.join(library.standards, id));
  if (inJob && inLibrary) throw Error(id + ' is both a job connector (' + LAYOUT.connectors + '/' + id + ') and a library connector (library/standards/' + id + '); use the library\'s, or give the job\'s another id');
  const relative = inJob ? jobConnectorDir(id, version) : 'standards/' + id + '/' + version, dir = inJob ? path.join(root, relative) : path.join(library.root, relative);
  if (!await exists(path.join(dir, CONNECTOR_LAYOUT.standard))) throw Error('Unknown connector ' + ref + ': neither ' + LAYOUT.connectors + '/' + id + '/' + version + ' nor library/standards/' + id + '/' + version + ' has a standard.json');
  const loaded = await loadConnector(dir);
  const schemaIssues = [...validateStandard(loaded.standard, {id, version}, inJob ? new Set(job.sources.map(s => s.id)) : null), ...codeIssues(loaded.coreSource, {file: CONNECTOR_LAYOUT.core, table: 'standard.json dimensions', library: !inJob}), ...(inJob ? [] : standardFinishIssues(loaded.standard))];
  const files = {[relative + '/' + CONNECTOR_LAYOUT.standard]: loaded.standardSha256, [relative + '/' + CONNECTOR_LAYOUT.core]: loaded.coreSha256};
  return {...loaded, origin: inJob ? 'job' : 'library', schemaIssues, files};
}

// ---- library_promote ----

const citedIds = standard => [...new Set([...(standard.sources ?? []), ...Object.values(standard.dimensions ?? {}).map(d => d?.source), standard.outlineOnly?.source].filter(words))];

// The jobs under jobsRoot whose job models implement an older version of id, with whether each is done: its latest
// review ships the model it was built from. [{job, uses, done}].
export async function jobsUsing(jobsRoot, id, below) {
  const found = [];
  for (const kind of await readdir(jobsRoot).catch(() => [])) for (const slug of await readdir(path.join(jobsRoot, kind)).catch(() => [])) {
    const root = path.join(jobsRoot, kind, slug), uses = new Set();
    for (const name of await readdir(path.join(root, LAYOUT.components)).catch(() => [])) {
      const ref = (await readJsonOr(path.join(root, componentFile(name, 'component')), {})).implements;
      const match = typeof ref === 'string' && /^(.+)@(\d+)$/.exec(ref);
      if (match && match[1] === id && Number(match[2]) < below) uses.add(ref);
    }
    if (!uses.size) continue;
    const latest = (await readJsonOr(path.join(root, LAYOUT.review), {reviews: []})).reviews.at(-1);
    found.push({job: path.relative(path.dirname(jobsRoot), root), uses: [...uses], done: latest?.verdict === 'ship'});
  }
  return found;
}

// library_promote {job, connector, as?}: copy a job connector into the library as a new id or a new version, run by
// one agent between batches. It checks the connector (schema, lint, self-test), imports the job sources it cites into
// library/sources through source_add (a source whose bytes the library already holds is cited as that entry) and
// rewrites those citations to lib:. It refuses an id@version the library already has, and lists the done jobs that
// use an older version of the id.
export async function libraryPromote(roots, {job: jobDir, connector, as}) {
  const root = path.resolve(jobDir), job = await readJob(root), from = parseRef(connector), to = parseRef(as ?? connector);
  const dir = path.join(root, jobConnectorDir(from.id, from.version)), target = libraryPaths(roots.libraryRoot).standardDir(to.id, to.version);
  if (!await exists(path.join(dir, CONNECTOR_LAYOUT.standard))) throw Error('The job has no connector ' + connector + ' in ' + LAYOUT.connectors + '/');
  if (await exists(target)) throw Error(to.id + '@' + to.version + ' already exists in the library; promote as a new version or a new id');
  const loaded = await loadConnector(dir);
  const issues = [...validateStandard(loaded.standard, from, new Set(job.sources.map(s => s.id))), ...codeIssues(loaded.coreSource, {file: CONNECTOR_LAYOUT.core, table: 'standard.json dimensions', library: true}), ...standardFinishIssues(loaded.standard)];
  if (!issues.length) issues.push(...(await selfTest(loaded)).issues);
  if (issues.length) throw Error(connector + ' is not ready for the library: ' + issues.slice(0, 5).join('; '));
  const slug = path.basename(root), index = await librarySourceEntries(roots.libraryRoot), citations = {}, imported = [];
  for (const id of citedIds(loaded.standard).filter(s => !s.startsWith('lib:'))) {
    const source = job.sources.find(s => s.id === id);
    await sourceBytes(root, source);
    const same = index.find(e => e.sha256 === source.sha256);
    if (same) citations[id] = 'lib:' + same.id;
    else {
      const added = await sourceAdd({library: true, id: (slug + '-' + id).toLowerCase(), file: path.join(root, source.file), ...(source.url ? {url: source.url} : {}), kind: source.kind, license: source.license, title: source.title ?? job.part.manufacturer + ' ' + job.part.model + ', ' + id, locator: source.locator ?? 'the whole document', sha256: source.sha256}, roots);
      citations[id] = added.source.id;
      imported.push(added.source.id);
    }
  }
  const cite = s => citations[s] ?? s, standard = structuredClone(loaded.standard);
  Object.assign(standard, {id: to.id, version: to.version, sources: [...new Set(standard.sources.map(cite))]});
  for (const d of Object.values(standard.dimensions ?? {})) d.source = cite(d.source);
  if (standard.outlineOnly?.source) standard.outlineOnly.source = cite(standard.outlineOnly.source);
  await mkdir(target, {recursive: true});
  try {
    await save(path.join(target, CONNECTOR_LAYOUT.standard), standard);
    await writeFile(path.join(target, CONNECTOR_LAYOUT.core), loaded.coreSource);
    const check = validateStandard(standard, to);
    if (check.length) throw Error(check.join('; '));
  } catch (e) {
    await rm(target, {recursive: true, force: true});
    throw e;
  }
  const ref = to.id + '@' + to.version, switched = [];
  // Promoted under its own id, the job switches to the library copy: its own copy goes, and each job model that
  // implemented it implements the library version, so the id is never in both places.
  if (to.id === from.id) {
    const models = path.join(root, LAYOUT.components);
    for (const name of await readdir(models).catch(() => [])) {
      const file = path.join(root, componentFile(name, 'component')), model = await json(file).catch(() => null);
      if (model?.implements !== connector) continue;
      await save(file, {...model, implements: ref});
      switched.push(name);
    }
    await rm(dir, {recursive: true, force: true});
    const idDir = path.dirname(dir);
    if (!(await readdir(idDir).catch(() => [])).length) await rm(idDir, {recursive: true, force: true});
  }
  return {
    connector: ref, from: connector, library: path.relative(roots.repoRoot, target), citations, imported,
    doneJobsOnOlderVersions: (await jobsUsing(roots.jobsRoot, to.id, Number(to.version))).filter(j => j.done),
    ...(to.id === from.id ? {switched, next: path.relative(roots.repoRoot, root) + ' now implements ' + ref + ' from the library (' + LAYOUT.connectors + '/' + from.id + '/' + from.version + ' removed' + (switched.length ? ', ' + switched.join(', ') + ' switched' : '') + '): part_build it'} : {})
  };
}

#!/usr/bin/env node
// The tools an agent drives, and the only CLI:
//   node agent-tools.mjs list
//   node agent-tools.mjs call TOOL --job JOB | --input REQUEST.json | --input -
// It prints {ok, tool, result}; a JSON array of inputs is a batch, run in order and stopped at the first failure,
// whose index it reports. Exit 0 on success, 1 on an error, 2 when a tool ran and reports passed: false.
// No module loads three.js on import; the connectors, models and generator load it when a tool needs them.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {isMain, json, resolveRoots} from './files.mjs';
import {partInit, sourceAdd, librarySourceEntries, librarySources} from './sources.mjs';
import {photoCrop, photoRegister} from './photo.mjs';
import {libraryPromote} from './connectors.mjs';
import {partBuild} from './build.mjs';
import {partRender, partReview, partStatus} from './review.mjs';
import {assessMating} from './asset-contract.mjs';
import {LAYOUT} from './paths.mjs';

const str = description => ({type: 'string', description});
const array = (description, items = {}) => ({type: 'array', description, items});
const job = str('Job directory, jobs/<kind>/<slug>: one exact part and revision');
const points = what => array(what + ': [{name, imagePx: [x, y], boardMm: [x, z], sourceId, locator}]', {type: 'object'});
const definitions = [
  ['part_init', 'Start a job: write job.json with the part, the generator and the author id', {job, kind: str('motherboard|memory|storage|gpu|fan|cooler|cpu|psu|case|cable'), manufacturer: str('Manufacturer'), name: str('Exact model name with its variant'), revision: str('Exact board revision, if known'), generator: str('Generator directory, such as motherboard'), author: str('The author agent id')}, ['job', 'kind', 'manufacturer', 'name', 'generator', 'author']],
  ['source_add', 'Fetch an HTTPS url, or import a local file (with url recorded when given), into the job\'s resources/ or, with library true, library/sources/ and its index; record its provenance and sha256. derivedFrom names the document a PNG page was rendered from', {job, library: {type: 'boolean', description: 'true to add to library/sources/'}, id: str('Source id'), url: str('HTTPS URL'), file: str('Local file, absolute or relative to the job or the current directory'), kind: str('manufacturer_manual|manufacturer_drawing|manufacturer_cad|manufacturer_photo|editorial_photo|field_photo|standard|...'), license: str('Optional redistribution terms: restricted|redistributable|unknown. Omit when undocumented.'), locator: str('Page, figure or gallery position'), title: str('Document title'), view: str('For a photo: front|rear_io|side'), derivedFrom: str('Source id of the document this file was made from'), sha256: str('Expected sha256')}, ['id', 'kind']],
  ['photo_crop', 'Write a gridded crop of a PNG photo or layout drawing to work/crops/ and record its box in evidence/crops.json; read pixel coordinates off its rulers', {job, sourceId: str('Photo source id'), boxPx: {type: 'array', description: '[x0, y0, x1, y1] full-image pixels', items: {type: 'integer'}, minItems: 4, maxItems: 4}, scale: {type: 'integer', description: 'Enlargement, at least enough for 480 px'}}, ['job', 'sourceId', 'boxPx']],
  ['photo_register', 'Fit the homography of a photo or layout drawing onto the top or rear plane from points whose board mm a cited source gives; checked automatically by the held-out residuals (leave-one-out over five or more points, or the checkPoints given): within the limit it is checked and what is placed on it is measured', {job, sourceId: str('Photo source id'), target: str('top|rear'), points: points('At least four points'), checkPoints: points('Optional held-out points')}, ['job', 'sourceId', 'target', 'points']],
  ['part_build', 'Build output/model.glb from part.json, the job models and the connectors (the job\'s, then the library\'s), run every check (sources, inventory, connectors, conformance, contacts, frames, manual, mating, outline, clearance, registration, kind-rules, format) and write output/report.json with the labels, the library digest, the unknowns and the known issues', {job}, ['job']],
  ['part_render', 'Render into work/renders/ the whole-part views, a comparison sheet per registered whole-part photo and pass (the photo beside the model drawn through its registration), a close-up of each component and the contact sheets (each instance\'s model beside the same region of its registered photo)', {job, interfaces: array('Instance ids; default every built one', {type: 'string'}), views: array('Whole-part views; default all', {type: 'string'})}, ['job']],
  ['part_review', 'Record one review round by the reviewer, covering the current model.glb and asset.json, verdict ship or fix, with the issues found and a decision on each comparison sheet. A new release has up to two rounds. The final round records ship with any remaining issues', {job, by: str('The reviewer\'s id; never the job author'), verdict: str('ship|fix'), issues: array('[{instance?, issue, severity: major|minor}]', {type: 'object'}), passes: array('[{sheet, decision: continue|refine, notes}], one per comparison sheet in work/renders/index.json', {type: 'object'})}, ['job', 'by', 'verdict']],
  ['part_status', 'The phase (init, sources, spec, build, review, done), what is missing or failing, notes, and what to do next', {job}, ['job']],
  ['library_sources', 'Check every shared reference once before a batch and list missing or changed source IDs', {}, []],
  ['library_promote', 'Between batches only: copy a job connector into the library as a new id or version, importing the job sources it cites into library/sources and citing them as lib:; refuses an existing id@version and lists the done jobs on an older version', {job, connector: str('The job connector, id@version, in spec/connectors/'), as: str('The library id@version; default the same')}, ['job', 'connector']],
  ['knowledge_query', 'Search the job\'s source-backed facts; returns their conditions and sources, never infers fit from names', {job, query: str('Case-insensitive text'), limit: {type: 'integer', description: '1 to 50', minimum: 1, maximum: 50}}, ['job', 'query']],
  ['mating_assess', 'Assess one interface of this job against one of another job: mechanical, electrical, firmware and clearance', {job, interfaceId: str('Interface id'), otherJob: str('The other job directory'), otherInterfaceId: str('Its interface id')}, ['job', 'interfaceId', 'otherJob', 'otherInterfaceId']]
];
export const toolDefinitions = definitions.map(([name, description, properties, required]) => ({name, description, inputSchema: {type: 'object', properties, required, additionalProperties: false}}));

function checkValue(key, value, p) {
  const fail = what => {
    throw Error(key + ' must be ' + what);
  };
  if (p.type === 'string' && (typeof value !== 'string' || !value.trim())) fail('a nonempty string');
  if (p.type === 'integer' && (!Number.isInteger(value) || value < (p.minimum ?? -Infinity) || value > (p.maximum ?? Infinity))) fail('an integer' + (p.minimum !== undefined ? ' from ' + p.minimum + ' to ' + p.maximum : ''));
  if (p.type === 'boolean' && typeof value !== 'boolean') fail('true or false');
  if (p.type === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) fail('a JSON object');
  if (p.type === 'array') {
    if (!Array.isArray(value) || value.length < (p.minItems ?? 0) || value.length > (p.maxItems ?? Infinity)) fail('an array' + (p.minItems ? ' of ' + p.minItems + ' items' : ''));
    if (p.items.type) value.forEach((v, i) => checkValue(key + '[' + i + ']', v, p.items));
  }
}
function validateInput(tool, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Tool input must be a JSON object');
  for (const key of tool.inputSchema.required) if (input[key] === undefined) throw Error('Missing required argument: ' + key);
  for (const [key, value] of Object.entries(input)) {
    if (!tool.inputSchema.properties[key]) throw Error('Unknown argument: ' + key);
    checkValue(key, value, tool.inputSchema.properties[key]);
  }
}

// context.roots replaces the library, jobs and generators roots, and context.fetch the network, for tests only.
export async function executeTool(name, input, context = {}) {
  const tool = toolDefinitions.find(t => t.name === name);
  if (!tool) throw Error('Unknown tool: ' + name);
  validateInput(tool, input);
  const roots = resolveRoots(context.roots), root = input.job === undefined ? null : path.resolve(input.job);
  const {job: _, ...args} = input;
  switch (name) {
    case 'part_init': return partInit(root, args, roots);
    case 'source_add': return sourceAdd(input, roots, context.fetch ?? fetch);
    case 'photo_crop': return photoCrop(root, args);
    case 'photo_register': return photoRegister(root, args);
    case 'part_build': return partBuild(root, roots);
    case 'part_render': return partRender(root, args);
    case 'part_review': return partReview(root, args);
    case 'part_status': return partStatus(root, roots);
    case 'library_sources': {
      const index = await librarySourceEntries(roots.libraryRoot);
      const {entries, issues} = await librarySources(roots.libraryRoot, index.map(s => 'lib:' + s.id));
      if (!index.length) issues.push('The shared source index is missing or empty');
      return {passed: !issues.length, total: index.length, verified: entries.size, issues};
    }
    case 'library_promote': return libraryPromote(roots, input);
    case 'knowledge_query': {
      const facts = (await json(path.join(root, LAYOUT.knowledge))).facts ?? [], needle = args.query.toLowerCase();
      const matching = facts.filter(f => JSON.stringify(f).toLowerCase().includes(needle));
      return {total: matching.length, facts: matching.slice(0, args.limit ?? 20), note: 'Keep each fact\'s sources, conditions and uncertainty; use mating_assess for pair claims'};
    }
    case 'mating_assess': {
      const asset = await json(path.join(root, LAYOUT.asset)), other = await json(path.join(path.resolve(args.otherJob), LAYOUT.asset));
      return assessMating(asset, args.interfaceId, other, args.otherInterfaceId);
    }
  }
}

// A batch: each input in order, stopping at the first failure. {results} or {results, error, index}.
export async function executeBatch(name, inputs, context = {}) {
  const results = [];
  for (const [index, input] of inputs.entries()) {
    try {
      results.push(await executeTool(name, input, context));
    } catch (e) {
      return {results, error: e.message, index};
    }
  }
  return {results};
}

if (isMain(import.meta.url)) {
  const [command, name, flag, value, ...extra] = process.argv.slice(2);
  try {
    if (command === 'list') console.log(JSON.stringify({tools: toolDefinitions}, null, 2));
    else if (command === 'call' && flag && value && !extra.length) {
      let input;
      if (flag === '--job') input = {job: value};
      else if (flag === '--input') {
        let raw = '';
        if (value === '-') for await (const chunk of process.stdin) raw += chunk;
        else raw = await readFile(value, 'utf8');
        input = JSON.parse(raw);
      } else throw Error('Use call TOOL --job JOB or call TOOL --input REQUEST.json (- for stdin)');
      if (Array.isArray(input)) {
        const batch = await executeBatch(name, input);
        if (batch.error !== undefined) {
          console.log(JSON.stringify({ok: false, tool: name, error: batch.error, index: batch.index, completed: batch.results.length}));
          process.exitCode = 1;
        } else {
          console.log(JSON.stringify({ok: true, tool: name, result: batch.results}, null, 2));
          if (batch.results.some(r => r?.passed === false)) process.exitCode = 2;
        }
      } else {
        const result = await executeTool(name, input);
        console.log(JSON.stringify({ok: true, tool: name, result}, null, 2));
        if (result?.passed === false) process.exitCode = 2;
      }
    } else throw Error('Use list, or call TOOL --job JOB / --input REQUEST.json');
  } catch (e) {
    console.log(JSON.stringify({ok: false, tool: name ?? null, error: e.message}));
    process.exitCode = 1;
  }
}

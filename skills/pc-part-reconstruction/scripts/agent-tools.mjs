#!/usr/bin/env node
// The tools an agent drives, and the only CLI:
//   node agent-tools.mjs list
//   node agent-tools.mjs call TOOL --job JOB | --input REQUEST.json | --input -
// It prints {ok, tool, result}; a JSON array of inputs is a batch, run in order and stopped at the first failure,
// whose index it reports. Exit 0 on success, 1 on an error, 2 when a tool ran and reports passed: false.
// No module loads three.js on import; the standards, models and generator load it when a tool needs them.
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {isMain, json, resolveRoots} from './files.mjs';
import {partInit, sourceAdd} from './sources.mjs';
import {photoCrop, photoMark, photoRegister} from './photo.mjs';
import {standardCheck, standardFreeze} from './standards.mjs';
import {partBuild, kindCheckSets} from './build.mjs';
import {partRender, partReview, partStatus, VERDICT_TARGETS} from './review.mjs';
import {assessMating} from './asset-contract.mjs';
import {LAYOUT} from './paths.mjs';

const str = description => ({type: 'string', description});
const array = (description, items = {}) => ({type: 'array', description, items});
const job = str('Job directory, jobs/<kind>/<slug>: one exact part and revision');
const standard = str('Library standard id@version, such as fan-header-4p@1');
const by = str('The agent id recording it; a reviewer is never the job author');
const definitions = [
  ['part_init', 'Start a job: write job.json with the part, the generator and the author id', {job, kind: str('motherboard|memory|gpu|fan|cooler|psu|case|cable'), manufacturer: str('Manufacturer'), name: str('Exact model name with its variant'), revision: str('Exact board revision, if known'), generator: str('Generator directory, such as motherboard'), author: str('The author agent id')}, ['job', 'kind', 'manufacturer', 'name', 'generator', 'author']],
  ['source_add', 'Fetch an HTTPS url, or import a local file (with url recorded when given), into the job\'s resources/ or, with library true, library/sources/ and its index; record url, kind, license and sha256. derivedFrom names the document a PNG page was rendered from', {job, library: {type: 'boolean', description: 'true to add to library/sources/'}, id: str('Source id'), url: str('HTTPS URL'), file: str('Local file, absolute or relative to the job or the current directory'), kind: str('manufacturer_manual|manufacturer_drawing|manufacturer_cad|manufacturer_photo|standard|...'), license: str('restricted|redistributable'), locator: str('Page, figure or gallery position'), title: str('Document title'), view: str('For a photo: front|rear_io|side'), derivedFrom: str('Source id of the document this file was made from'), sha256: str('Expected sha256')}, ['id', 'kind', 'license']],
  ['photo_crop', 'Write a gridded crop of a PNG photo or layout drawing to work/crops/ and record its box in evidence/crops.json', {job, sourceId: str('Photo source id'), boxPx: {type: 'array', description: '[x0, y0, x1, y1] full-image pixels', items: {type: 'integer'}, minItems: 4, maxItems: 4}, scale: {type: 'integer', description: 'Enlargement, at least enough for 480 px'}}, ['job', 'sourceId', 'boxPx']],
  ['photo_mark', 'Append a mark read off a crop to evidence/marks.json: purpose blind (the reviewer: imagePx [x, y] or hidden), placement (an instance\'s four housing corners) or look (two ends of a look dimension); on a registered photo it returns the board measurement', {job, sourceId: str('Photo source id'), crop: str('The crop file it was read off, work/crops/...'), purpose: str('blind|placement|look'), subject: str('Check-point subject, "<instance> <landmark id>", "<instance> housing", an instance id, or a look dimension name'), imagePx: array('Full-image pixels: [x, y] for blind, [[x, y] x 4] for placement, [[x, y] x 2] for look'), hidden: str('Blind only: why the subject cannot be seen'), by}, ['job', 'sourceId', 'crop', 'purpose', 'subject', 'by']],
  ['photo_register', 'Fit the homography of a photo onto the top or rear plane from points whose board mm a cited source gives; cross-checked against the reviewer\'s blind check-point marks (default: the kind rule\'s check points), else accepted unchecked', {job, sourceId: str('Photo source id'), target: str('top|rear'), points: array('[{name, imagePx, boardMm, sourceId, locator}], at least four', {type: 'object'}), checkPoints: array('[{name, boardMm}]; default the kind rule\'s', {type: 'object'})}, ['job', 'sourceId', 'target', 'points']],
  ['standard_check', 'Check a library standard: schema, literal lint, self-test, and renders for review into its renders/', {standard}, ['standard']],
  ['standard_freeze', 'Pin a reviewed standard: freeze.json with the hash of every file and of shapes/; needs a passing standard verdict on the current files', {standard}, ['standard']],
  ['part_build', 'Build output/model.glb from part.json and the job models (default housings where there is no model.mjs), run every check and write output/report.json with each interface\'s position and shape label, the checks and the unknowns', {job}, ['job']],
  ['part_render', 'Render close-ups, whole-part views and overlays on the registered photos into work/renders/', {job, interfaces: array('Instance ids; default every built one', {type: 'string'}), views: array('Whole-part views; default all', {type: 'string'})}, ['job']],
  ['part_review', 'Record one verdict, after the reviewer\'s blind marks are complete: target ' + VERDICT_TARGETS + '; a model verdict lists features [{name, kind, status}]', {job, by, target: str(VERDICT_TARGETS), verdict: str('pass|fail'), notes: str('What was checked against what'), features: array('[{name, kind: key|latch|polarizing_wall|notch|ramp|lever|clip|landmark|cosmetic, status: modelled|missing|seen_not_modelled}]', {type: 'object'})}, ['job', 'by', 'target', 'verdict', 'notes']],
  ['part_status', 'What is done, missing or failing, and what to do next; role reviewer lists the blind-mark subjects and the verdicts needed', {job, role: str('reviewer')}, ['job']],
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

// context.roots replaces the library and generators roots, and context.fetch the network, for tests only.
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
    case 'photo_mark': return photoMark(root, args);
    case 'photo_register': {
      const sets = await kindCheckSets(root, roots).catch(() => []);
      return photoRegister(root, {...args, kindSet: sets.find(s => s.view === args.target) ?? null});
    }
    case 'standard_check': return standardCheck(roots, input.standard);
    case 'standard_freeze': return standardFreeze(roots, input.standard);
    case 'part_build': return partBuild(root, roots);
    case 'part_render': return partRender(root, args);
    case 'part_review': return partReview(root, args, roots);
    case 'part_status': return partStatus(root, args, roots);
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

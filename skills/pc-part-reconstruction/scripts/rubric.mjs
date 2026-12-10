// The review rubric (spec §8.3): the questions a reviewer answers in every verdict they apply to, kept in
// references/review-rubric.json. part_review (targets instance and model) and standard_review (target standard)
// refuse a verdict that leaves an applicable item unanswered, and reviewer briefs are generated from the same file:
// node rubric.mjs <target> <feature>.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {isMain} from './job-files.mjs';

export const RUBRIC_FILE = fileURLToPath(new URL('../references/review-rubric.json', import.meta.url));
export const RUBRIC_TARGETS = ['instance', 'model', 'standard'];
// keyed: only for a part with landmarks or a stated keying. cited: only for a part whose dimensions cite sources at T2
// or better for their kind; it is answered once per source, {<sourceId>: "yes, ..." or "no, ..."}. contacts: only
// for a standard that models its contacts, never an outline-only one, which has no contact layout to judge.
export const APPLIES_WHEN = ['always', 'keyed', 'cited', 'contacts'];
const ITEM_ID = /^R-[A-Z]+-\d+$/;
// A per-source answer: yes or no first, then what the reviewer found.
const SOURCE_ANSWER = /^\s*(yes|no)\b\W*\w/i;

// The rubric items, each {id, target, feature, appliesWhen, question}, with unique IDs. Throws on a malformed file.
export async function loadRubric(file = RUBRIC_FILE) {
  let rubric;
  try {
    rubric = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    throw Error('The review rubric ' + file + ' cannot be read: ' + e.message);
  }
  if (!Array.isArray(rubric?.items)) throw Error('The review rubric needs an items list');
  const ids = new Set();
  rubric.items.forEach((item, index) => {
    const wellFormed = ITEM_ID.test(item?.id ?? '') && RUBRIC_TARGETS.includes(item.target) && typeof item.feature === 'string' && item.feature.trim() !== ''
      && APPLIES_WHEN.includes(item.appliesWhen) && typeof item.question === 'string' && item.question.trim() !== '';
    if (!wellFormed) throw Error('Rubric item ' + (index + 1) + ' needs id R-<NAME>-<n>, target ' + RUBRIC_TARGETS.join('|') + ', feature, appliesWhen ' + APPLIES_WHEN.join('|') + ' and a question');
    if (item.answer !== undefined && item.answer !== 'yes_no') throw Error('Rubric item ' + item.id + ' answer must be yes_no when given');
    if (ids.has(item.id)) throw Error('Rubric item ' + item.id + ' is listed twice');
    ids.add(item.id);
  });
  return rubric.items;
}

// The items a verdict must answer: those of its target and feature that apply. keyed: whether the judged part has
// landmarks or states a keying; sources: the IDs of the sources its dimensions cite at T2 or better; outlineOnly:
// whether the judged standard is outline-only, which models no contacts.
export function applicableItems(items, {target, feature, keyed, sources = [], outlineOnly = false}) {
  return items.filter(item => item.target === target && item.feature === feature && (item.appliesWhen === 'always' || (item.appliesWhen === 'keyed' && keyed) || (item.appliesWhen === 'cited' && sources.length > 0) || (item.appliesWhen === 'contacts' && !outlineOnly)));
}

// The items answered no whose answer is yes_no: such a no fails the verdict, so a pass is refused.
export function refusingAnswers(items, answers) {
  return items.filter(item => item.answer === 'yes_no' && typeof answers?.[item.id] === 'string' && /^\s*no\b/i.test(answers[item.id])).map(item => item.id);
}

// The refusals of a cited item's answer: one answer per source in sources, each starting yes or no.
function sourceAnswerIssues(item, answer, sources) {
  const form = 'rubric item ' + item.id + ' needs {<sourceId>: "yes, ..." or "no, ..."}, one answer for each source: ' + (sources.join(', ') || 'none is cited');
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return [form];
  const issues = [];
  for (const [id, text] of Object.entries(answer)) {
    if (!sources.includes(id)) issues.push('rubric item ' + item.id + ' answers ' + id + ', which no dimension of this part cites at T2 or better');
    else if (typeof text !== 'string' || !SOURCE_ANSWER.test(text)) issues.push('rubric item ' + item.id + ' answers ' + id + ' without yes or no and what the source is');
  }
  for (const id of sources) if (!Object.hasOwn(answer, id)) issues.push('rubric item ' + item.id + ': answer ' + id + ', yes or no, and say what it is');
  return issues;
}

// The refusals for a verdict's answers {<itemId>: <answer>}: every applicable item answered in words, a cited item
// once per source, and no answer to an item that is not in the rubric or belongs to another target or feature. An
// answer to a keyed item of the same feature, given for a symmetric part, is kept.
export function rubricIssues(items, verdict, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return ['rubric must be a JSON object'];
  const issues = [];
  for (const [id, answer] of Object.entries(answers)) {
    const item = items.find(i => i.id === id);
    if (!item) issues.push('rubric item ' + id + ' is not in the review rubric');
    else if (item.target !== verdict.target || item.feature !== verdict.feature) issues.push('rubric item ' + id + ' is for ' + item.target + ' ' + item.feature + ', not ' + verdict.target + ' ' + verdict.feature);
    else if (item.appliesWhen === 'cited') issues.push(...sourceAnswerIssues(item, answer, verdict.sources ?? []));
    else if (typeof answer !== 'string' || !answer.trim()) issues.push('rubric item ' + id + ' needs an answer in words');
    else if (item.answer === 'yes_no' && !SOURCE_ANSWER.test(answer)) issues.push('rubric item ' + id + ' needs an answer that starts with yes or no and says why');
  }
  for (const item of applicableItems(items, verdict)) if (!Object.hasOwn(answers, item.id)) issues.push('Answer rubric item ' + item.id + ': ' + item.question);
  return issues;
}

// The sources a verdict's answers say no for: each is not what its kind says, so it gives no tier.
export function refutedSources(items, answers) {
  const refuted = new Set();
  for (const item of items.filter(i => i.appliesWhen === 'cited')) {
    const answer = answers?.[item.id];
    if (answer && typeof answer === 'object') for (const [id, text] of Object.entries(answer)) if (typeof text === 'string' && /^\s*no\b/i.test(text)) refuted.add(id);
  }
  return [...refuted].sort();
}

const WHEN = {keyed: ' (only for a part with landmarks or a keying)', cited: ' (once for each source the brief lists for this part: {<sourceId>: "yes, ..." or "no, ..."})', contacts: ' (only for a standard that models its contacts, not an outline-only one)'};

// The rubric section of a reviewer brief for one target and feature, generated from the items.
export function rubricBrief(items, {target, feature}) {
  const own = items.filter(item => item.target === target && item.feature === feature);
  if (!own.length) return 'The review rubric has no items for ' + target + ' ' + feature + '.';
  return ['Answer each rubric item in rubric: {<itemId>: <answer>}:', ...own.map(item => '- ' + item.id + (WHEN[item.appliesWhen] ?? '') + (item.answer === 'yes_no' ? ' (start with yes or no; a no fails the verdict)' : '') + ': ' + item.question)].join('\n');
}

if (isMain(import.meta.url)) {
  const [target, feature] = process.argv.slice(2);
  if (!target || !feature) {
    console.error('Usage: node rubric.mjs <target> <feature>, for example: node rubric.mjs instance orientation');
    process.exitCode = 1;
  } else {
    try {
      console.log(rubricBrief(await loadRubric(), {target, feature}));
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  }
}

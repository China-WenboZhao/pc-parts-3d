// The job file and the sources. part_init writes job.json; source_add fetches, imports or attaches a file into the
// job's resources/ (or library/sources/ with its index) and records it with its url, kind, license and sha256. Only
// source_add writes those folders; the project hook blocks direct writes. No three.js.
import {isPartPhoto} from '../generators/shared/source-kinds.mjs';
import {readFile, writeFile, mkdir, realpath, stat, access} from 'node:fs/promises';
import path from 'node:path';
import {hash, json, save, withFileLock, confined, imageInfo, words} from './files.mjs';
import {LAYOUT, LIBRARY_LAYOUT, resourceFile, libraryPaths} from './paths.mjs';

export const JOB_SCHEMA = 'lite-1';
export const LICENSES = ['restricted', 'redistributable', 'unknown'];
export const SOURCE_ID = /^[a-z0-9][a-z0-9_-]*$/i;
// The kinds whose numbers count as drawn: a maker's drawing, CAD or a published standard.
export const DRAWING_KINDS = ['manufacturer_drawing', 'manufacturer_cad', 'standard'];
const MAX_SOURCE_BYTES = 100 * 1024 * 1024;
const exists = file => access(file).then(() => true, () => false);

export async function readJob(root) {
  try {
    return await json(path.join(root, LAYOUT.job));
  } catch (e) {
    throw Error(e.code === 'ENOENT' ? 'No ' + LAYOUT.job + ' in ' + root + '; start the job with part_init' : LAYOUT.job + ' is unreadable: ' + e.message);
  }
}

// Read, change and save job.json under the job lock.
export async function updateJob(root, change) {
  return withFileLock(path.join(root, LAYOUT.lock), 'The job ' + root + ' is locked by another tool; retry', async () => {
    const job = await readJob(root);
    const result = await change(job);
    await save(path.join(root, LAYOUT.job), job);
    return result;
  });
}

// part_init: a new job.json. The generator is a directory of generators/ with generate.mjs.
export async function partInit(root, {kind, manufacturer, name, revision = null, generator, author}, {generatorsRoot}) {
  if (await exists(path.join(root, LAYOUT.job))) throw Error(LAYOUT.job + ' already exists in ' + root + '; a job is started once');
  if (kind === 'battery') throw Error('Model the RTC battery and holder in the motherboard job.');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(generator) || !await exists(path.join(generatorsRoot, generator, 'generate.mjs'))) throw Error('generator must name a directory of ' + generatorsRoot + ' with generate.mjs, such as motherboard');
  const job = {schemaVersion: JOB_SCHEMA, part: {kind, manufacturer, model: name, revision}, generator, author, sources: []};
  await mkdir(root, {recursive: true});
  await save(path.join(root, LAYOUT.job), job);
  return {job: root, file: LAYOUT.job, part: job.part, generator, author, next: 'source_add the exact part\'s manual or drawing and its photos'};
}

// ---- Bytes ----

const CONTENT_TYPES = {'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'text/html': '.html', 'text/plain': '.txt', 'application/json': '.json', 'application/zip': '.zip', 'model/step': '.step'};
const EXTENSION = /^\.[a-z0-9]{1,7}$/;
export function sourceExtension(name, contentType = null, bytes = null) {
  const own = path.extname(String(name ?? '')).toLowerCase();
  if (EXTENSION.test(own)) return own;
  const typed = CONTENT_TYPES[String(contentType ?? '').split(';')[0].trim().toLowerCase()];
  if (typed) return typed;
  if (bytes?.subarray(0, 4).toString('latin1') === '%PDF') return '.pdf';
  const format = bytes && imageInfo(bytes)?.format;
  return format === 'png' ? '.png' : format === 'jpeg' ? '.jpg' : '.bin';
}

// A local file's bytes. A path through a hidden folder (such as ~/.ssh) is refused: it holds configuration, not sources.
async function localBytes(file) {
  const real = await realpath(path.resolve(file)).catch(e => Promise.reject(Error('Cannot read ' + file + ': ' + e.message)));
  const hidden = path.resolve(file).split(path.sep).concat(real.split(path.sep)).find(s => s.startsWith('.') && s !== '.' && s !== '..');
  if (hidden) throw Error('Refusing ' + file + ': its path passes through ' + hidden + ', a hidden folder');
  const info = await stat(real);
  if (!info.isFile()) throw Error(file + ' is not a regular file');
  if (info.size > MAX_SOURCE_BYTES || !info.size) throw Error(file + ' is empty or over 100 MiB');
  return {bytes: await readFile(real), name: path.basename(real)};
}

// An HTTPS download, following at most five HTTPS redirects.
export async function fetchBytes(given, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(given);
  } catch {
    throw Error('url must be an absolute HTTPS URL: ' + given);
  }
  let response;
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:') throw Error('url ' + url.href + ' is not HTTPS; source_add fetches only HTTPS');
    response = await fetchImpl(url, {signal: AbortSignal.timeout(45000), redirect: 'manual'});
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = response.headers.get('location');
    if (!next || hop >= 5) throw Error('url ' + given + ' redirects too often or without a Location');
    url = new URL(next, url);
  }
  if (!response.ok) throw Error('HTTP ' + response.status + ' for ' + given);
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.length;
    if (total > MAX_SOURCE_BYTES) throw Error('Source exceeds 100 MiB');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw Error('Empty download from ' + given);
  return {bytes, name: path.posix.basename(url.pathname), contentType: response.headers.get('content-type')};
}

async function writeOnce(file, bytes) {
  await mkdir(path.dirname(file), {recursive: true});
  try {
    await writeFile(file, bytes, {flag: 'wx'});
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    if (hash(await readFile(file)) !== hash(bytes)) throw Error(file + ' already exists with other bytes; source files are never overwritten');
  }
}

// ---- source_add ----

// {job or library, id, url or file, kind, license?, locator?, title?, view?, derivedFrom?, sha256?}. With file, the file
// is imported (a path inside the job, such as a rendered page in work/, is attached the same way; the job's own
// resources/<id>.<ext> is recorded in place) and url, when given, is recorded as where it came from. With url alone,
// it is fetched. sha256, when given, must match.
export async function sourceAdd(input, {libraryRoot}, fetchImpl = fetch) {
  if ((input.job === undefined) === (input.library !== true)) throw Error('Give job, a job directory, or library: true for library/sources/');
  if (!SOURCE_ID.test(input.id)) throw Error('id must be letters, digits, dashes and underscores: ' + input.id);
  const {license = 'unknown'} = input;
  if (!LICENSES.includes(license)) throw Error('license must be restricted, redistributable or unknown');
  if (input.file === undefined && input.url === undefined) throw Error('Give file, a local file, or url, an HTTPS URL to fetch');
  const root = input.job === undefined ? null : path.resolve(input.job);
  const got = input.file !== undefined ? await localBytes(root && !path.isAbsolute(input.file) && await exists(path.join(root, input.file)) ? path.join(root, input.file) : input.file) : await fetchBytes(input.url, fetchImpl);
  const {bytes} = got, sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('The bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  if (isPartPhoto(input) && !imageInfo(bytes)) throw Error(input.kind + ' must be PNG or JPEG bytes');
  const extension = sourceExtension(got.name, got.contentType, bytes);
  const record = {id: input.id, kind: input.kind, ...(input.title ? {title: input.title} : {}), url: input.url ?? null, locator: input.locator ?? null, ...(input.view ? {view: input.view} : {}), license, sha256, bytes: bytes.length};
  if (root === null) return addLibrarySource(libraryRoot, record, bytes, extension);
  return updateJob(root, async job => {
    if (job.sources.some(s => s.id === input.id)) throw Error('Source ' + input.id + ' already exists; sources are never replaced, so use a new id');
    if (input.derivedFrom !== undefined) {
      const parent = job.sources.find(s => s.id === input.derivedFrom);
      if (!parent || parent.derivedFrom) throw Error('derivedFrom must name the original document this file was made from, a source of this job');
      const parentLicense = parent.license ?? 'unknown';
      record.license = input.license ?? parentLicense;
      if (parentLicense === 'restricted' && record.license !== 'restricted') throw Error('A file made from ' + parent.id + ', which is restricted, is restricted too');
      if (record.license === 'redistributable' && parentLicense !== 'redistributable') throw Error('Redistribution is undocumented for the original source ' + parent.id);
      record.derivedFrom = {id: parent.id, sha256: parent.sha256};
    }
    record.file = resourceFile(input.id, extension);
    await writeOnce(await confined(root, record.file, false), bytes);
    job.sources.push(record);
    return {job: root, source: record};
  });
}

async function addLibrarySource(libraryRoot, record, bytes, extension) {
  if (!words(record.title) || !words(record.locator)) throw Error('A library source needs a title and a locator');
  const library = libraryPaths(libraryRoot);
  return withFileLock(library.sourceIndex + '.lock', 'The library source index is locked; retry', async () => {
    const sources = await librarySourceEntries(libraryRoot);
    const existing = sources.find(s => s.id === record.id);
    if (existing) {
      const file = library.sourceFile(existing.file);
      if (existing.sha256 !== record.sha256 || await exists(file)) {
        throw Error('Library source lib:' + record.id + ' already exists; library sources are permanent');
      }
      // A public checkout includes source receipts. Restore only the bytes the original receipt identifies.
      await writeOnce(file, bytes);
      return {library: library.root, source: {...existing, id: 'lib:' + existing.id}};
    }
    const entry = {...record, file: record.id + extension};
    await writeOnce(library.sourceFile(entry.file), bytes);
    await save(library.sourceIndex, {sources: [...sources, entry]});
    return {library: library.root, source: {...entry, id: 'lib:' + record.id}};
  });
}

// ---- Reading sources back ----

// A job source's bytes, refused when they no longer match its sha256.
export async function sourceBytes(root, source) {
  if (typeof source?.file !== 'string' || !source.file.startsWith(LAYOUT.resources + '/')) throw Error('Source ' + source?.id + ' must name its file in ' + LAYOUT.resources + '/');
  const bytes = await readFile(await confined(root, source.file)).catch(e => Promise.reject(Error('Source ' + source.id + ' has no bytes at ' + source.file + ' (' + e.code + ')')));
  if (hash(bytes) !== source.sha256) throw Error('Source ' + source.id + ' changed: ' + source.file + ' does not match its sha256');
  return bytes;
}

export async function librarySourceEntries(libraryRoot) {
  try {
    return (await json(libraryPaths(libraryRoot).sourceIndex)).sources ?? [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw Error('library/' + LIBRARY_LAYOUT.sourceIndex + ' is unreadable: ' + e.message);
  }
}

// The library sources by lib: ID, each checked against its sha256: {entries: Map, issues}.
export async function librarySources(libraryRoot, ids) {
  const entries = new Map(), issues = [], index = await librarySourceEntries(libraryRoot);
  for (const id of new Set(ids)) {
    const entry = typeof id === 'string' && id.startsWith('lib:') ? index.find(s => s.id === id.slice(4)) : null;
    if (!entry) {
      issues.push('library source ' + id + ' is not in library/' + LIBRARY_LAYOUT.sourceIndex);
      continue;
    }
    const bytes = await readFile(libraryPaths(libraryRoot).sourceFile(entry.file)).catch(() => null);
    if (!bytes) issues.push('library source ' + id + ' has no file ' + entry.file);
    else if (hash(bytes) !== entry.sha256) issues.push('library source ' + id + ' does not match its sha256');
    else entries.set(id, {...entry, id});
  }
  return {entries, issues};
}

// Source imports and licenses. Every job receipt in workflow.json names its bytes in the job, at
// resources/<id>.<ext> (paths.mjs), and records their sha256; source_fetch, source_attach and source_import write
// them, and every reader checks the bytes against the receipt before use. workflow.json's receipts are the one index.
// Library sources live beside library/sources/index.json, at library/sources/<id>.<ext>, which the index names; they
// are written by library_source_import and are permanent.
import {readFile, writeFile, mkdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json, save} from './job-files.mjs';
import {imageInfo} from './image-info.mjs';
import {appendLocked, receiptBinding} from './evidence-ledger.mjs';
import {licenseOf} from '../generators/shared/receipts.mjs';
import {repoRoot as defaultRepoRoot} from './roots.mjs';
import {LAYOUT, LIBRARY_LAYOUT, dimensionFile, libraryPaths, librarySourceFile, resourceFile} from './paths.mjs';
import {photoMeasureRecord} from './policies.mjs';

export const LICENSES = ['restricted', 'redistributable'];
// The largest source source_fetch downloads and source_import or library_source_import copies.
export const MAX_SOURCE_BYTES = 100 * 1024 * 1024;

// The most restrictive license among the inputs: redistributable only when every input is.
export const restrictiveLicense = sources => (sources.every(s => licenseOf(s) === 'redistributable') ? 'redistributable' : 'restricted');

// A receipt's license at release. A receipt whose bytes are also a library source takes the more restrictive of the
// two licenses, so a receipt loosened by hand cannot release restricted library bytes as redistributable.
// librarySources: entries of library/sources/index.json, {sha256, license}.
export function receiptLicense(receipt, librarySources = []) {
  const sameBytes = librarySources.filter(s => s?.sha256 === receipt?.sha256);
  return restrictiveLicense([receipt, ...sameBytes]);
}

// The entries of library/sources/index.json; none while the index does not exist. An index that cannot be read is
// refused, so library_source_import never rewrites it without its earlier entries.
export async function librarySourceEntries(libraryRoot) {
  let index;
  try {
    index = await json(libraryPaths(libraryRoot).sourceIndex);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw Error(inLibrary(LIBRARY_LAYOUT.sourceIndex) + ' is unreadable: ' + e.message);
  }
  return Array.isArray(index?.sources) ? index.sources : [];
}

export function licenseIssue(license) {
  return license === undefined || LICENSES.includes(license) ? null : 'license must be restricted or redistributable';
}

// The extension of a source file: the original file name's, else the content type's (for a fetch), else the one the
// bytes' signature gives (PDF, PNG, JPEG, WebP or an HTML page), else .bin. Always lowercase, with its dot.
const CONTENT_TYPES = {
  'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif',
  'image/svg+xml': '.svg', 'image/tiff': '.tif', 'text/html': '.html', 'application/xhtml+xml': '.html', 'text/plain': '.txt',
  'text/csv': '.csv', 'application/json': '.json', 'application/xml': '.xml', 'text/xml': '.xml', 'application/zip': '.zip',
  'model/step': '.step', 'application/step': '.step', 'model/gltf-binary': '.glb'
};
export const SOURCE_EXTENSION = /^\.[a-z0-9]{1,7}$/;
export function sourceExtension(name, contentType = null, bytes = null) {
  const own = path.extname(String(name ?? '')).toLowerCase();
  if (SOURCE_EXTENSION.test(own)) return own;
  const typed = CONTENT_TYPES[String(contentType ?? '').split(';')[0].trim().toLowerCase()];
  if (typed) return typed;
  if (bytes?.length) {
    if (bytes.subarray(0, 4).toString('latin1') === '%PDF') return '.pdf';
    const format = imageInfo(bytes)?.format;
    if (format === 'png') return '.png';
    if (format === 'jpeg') return '.jpg';
    if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
    if (/^\s*<(!doctype\s+html|html)[\s>]/i.test(bytes.subarray(0, 512).toString('utf8'))) return '.html';
  }
  return '.bin';
}

// Null when a receipt names its bytes where the source tools write them, resources/<id>.<ext>; else the problem.
export const receiptFileIssue = receipt => {
  const extension = typeof receipt?.file === 'string' ? path.posix.extname(receipt.file) : '';
  return SOURCE_EXTENSION.test(extension) && receipt.file === resourceFile(receipt.id, extension) ? null : 'Source ' + receipt?.id + ' must name its bytes at ' + resourceFile(receipt?.id, '.<ext>') + ', not ' + receipt?.file;
};

// The bytes a job receipt names, at its file in the job, which must still match the receipt's sha256.
export async function receiptBytes(root, receipt) {
  const misplaced = receiptFileIssue(receipt);
  if (misplaced) throw Error(misplaced);
  let bytes;
  try {
    bytes = await readFile(await confined(root, receipt.file));
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Source ' + receipt.id + ' has no bytes at ' + receipt.file);
    throw e;
  }
  if (hash(bytes) !== receipt.sha256) throw Error('Source ' + receipt.id + ' bytes changed since its receipt: ' + receipt.file + ' does not match its sha256');
  return bytes;
}

// A physical_measurement gives a dimension T1 (spec §2.2), so a job receipt of that kind must be a photo_measure record
// of this job, and a record may be no other kind. A record carries what photo_measure writes, which photoMeasureRecord
// checks: its name, the photo and the registration it was measured on, each with its sha256, the two ends in px and
// mm, the distance, its uncertainty, the mm per px, the note, the method and the author stamp; and its bytes are the
// job's own evidence/measurements/dimensions/<name>.json. bytes: the receipt's; when not given they are read from its
// file, for a physical_measurement or a .json file only. Returns {issue, record}: issue is why the receipt is
// refused, or null; record is the photo_measure record of a physical_measurement.
export async function measurementReceipt(root, receipt, bytes = null) {
  const measured = receipt?.kind === 'physical_measurement';
  if (!bytes && !measured && path.posix.extname(String(receipt?.file ?? '')) !== '.json') return {issue: null, record: null};
  try {
    bytes ??= await receiptBytes(root, receipt);
  } catch (e) {
    return {issue: e.message, record: null};
  }
  const {record, issues} = photoMeasureRecord(bytes), source = 'Source ' + receipt.id;
  if (!measured) return {issue: record ? source + ' is a photo_measure record; record it as kind physical_measurement, which gives T1, not as ' + receipt.kind : null, record: null};
  if (!record || issues.length) return {issue: source + ' is a physical_measurement, so it must be a photo_measure record, ' + LAYOUT.dimensions + '/<name>.json as photo_measure writes it' + (issues.length ? ': ' + issues.join('; ') : ''), record: null};
  const file = dimensionFile(record.name);
  const own = await confined(root, file).then(p => readFile(p), () => null);
  if (!own || hash(own) !== hash(bytes)) return {issue: source + ' is not this job\'s photo_measure record ' + file + '; measure it with photo_measure', record: null};
  return {issue: null, record};
}

// A library-relative path as messages name it, under library/.
const inLibrary = relative => 'library/' + relative;

// The bytes of a library source entry, at library/sources/<file>, which must match the entry's sha256.
export async function librarySourceBytes(libraryRoot, entry) {
  const name = entry?.file;
  if (typeof name !== 'string' || name !== entry.id + path.extname(name) || !SOURCE_EXTENSION.test(path.extname(name))) throw Error('its entry must name its file, ' + inLibrary(librarySourceFile(entry?.id + '.<ext>')) + ', beside ' + inLibrary(LIBRARY_LAYOUT.sourceIndex));
  let bytes;
  try {
    bytes = await readFile(libraryPaths(libraryRoot).sourceFile(name));
  } catch (e) {
    if (e.code === 'ENOENT') throw Error(inLibrary(librarySourceFile(name)) + ' is missing');
    throw e;
  }
  if (hash(bytes) !== entry.sha256) throw Error(inLibrary(librarySourceFile(name)) + ' does not match its sha256');
  return bytes;
}

// lib:<id> resolves through library/sources/index.json to the file it names, library/sources/<id>.<ext>, whose bytes
// have the entry's hash. Returns {entries: Map lib ID -> entry, issues}.
export async function librarySources({libraryRoot}, ids) {
  const entries = new Map(), issues = [];
  let index = {sources: []};
  try {
    index = await json(libraryPaths(libraryRoot).sourceIndex);
  } catch {
    if (ids.length) issues.push(inLibrary(LIBRARY_LAYOUT.sourceIndex) + ' is missing or unreadable');
  }
  for (const id of ids) {
    const entry = typeof id === 'string' && id.startsWith('lib:') ? (index.sources ?? []).find(s => s.id === id.slice(4)) : null;
    if (!entry) {
      issues.push('Library source ' + id + ' is not in ' + inLibrary(LIBRARY_LAYOUT.sourceIndex));
      continue;
    }
    if (!entry.kind || !entry.title || !entry.locator || !LICENSES.includes(entry.license)) {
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

// Write a source's bytes once. A file already holding the same bytes is kept, as when source_attach names the
// receipt's own file or an import was interrupted; a file with other bytes is refused, never overwritten.
async function writeSourceBytes(file, bytes, label) {
  await mkdir(path.dirname(file), {recursive: true});
  try {
    await writeFile(file, bytes, {flag: 'wx'});
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    if (hash(await readFile(file)) !== hash(bytes)) throw Error(label + ' already exists with other bytes; source files are never overwritten');
  }
}

// The first hidden name (starting with '.') on a resolved path, such as .ssh, .aws or .env, or null. For a path
// inside the repository only the names below its root count: the checkout itself may sit under a dot-directory, such
// as .claude/worktrees, and the names of the root's own path are not the file's.
function hiddenSegment(file, repoRoots) {
  const below = repoRoots.map(root => path.relative(root, file)).find(rel => rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
  return (below ?? file).split(path.sep).find(segment => segment.startsWith('.')) ?? null;
}

// Bytes of a local file to import, checked against the expected hash when one is given. Imports copy bytes into the
// committed repository, so only a regular file of at most MAX_SOURCE_BYTES is read, and never one whose path, or the
// path a symlink leads to, passes through a hidden file or directory, where credentials and configuration live.
async function importBytes(input, repoRoot = defaultRepoRoot) {
  if (typeof input.path !== 'string' || !input.path) throw Error('path must name a local file to import');
  const file = path.resolve(input.path);
  let real;
  try {
    real = await realpath(file);
  } catch (e) {
    throw Error('Cannot import ' + input.path + ': ' + e.message);
  }
  const repoRoots = [path.resolve(repoRoot)];
  try {
    repoRoots.push(await realpath(repoRoots[0]));
  } catch {}
  const hidden = hiddenSegment(file, repoRoots) ?? hiddenSegment(real, repoRoots);
  if (hidden) throw Error('Refusing to import ' + input.path + ': its path passes through ' + hidden + ', a hidden file or directory, which holds credentials or configuration rather than sources');
  const info = await stat(real);
  if (!info.isFile()) throw Error(input.path + ' is not a regular file; import one file at a time');
  if (info.size > MAX_SOURCE_BYTES) throw Error('Source exceeds 100 MiB limit');
  const bytes = await readFile(real);
  if (!bytes.length) throw Error('Empty source');
  const sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('Imported bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  return {bytes, sha256, name: path.basename(file)};
}

// The response of an HTTPS URL, given as given, the caller having checked that the URL itself is HTTPS. Redirects are
// followed by hand, at most five, so that every hop is checked for HTTPS before it is requested; the sixth is refused.
// source_fetch and library_source_import share it. fetchImpl replaces the global fetch for tests.
export async function fetchFollowingHttps(url, given, fetchImpl = fetch) {
  let response;
  for (let hop = 0; ; hop++) {
    response = await fetchImpl(url, {signal: AbortSignal.timeout(45000), redirect: 'manual'});
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = response.headers.get('location');
    if (!next || hop >= 5) throw Error('url ' + given + ' redirects too often or without a Location; give the final HTTPS URL');
    const target = new URL(next, url);
    if (target.protocol !== 'https:') throw Error('url ' + given + ' redirected to ' + target.href + ', which is not HTTPS');
    url = target;
  }
  if (response.type === 'opaqueredirect') throw Error('url ' + given + ' redirected without a readable Location; give the final HTTPS URL');
  return response;
}

// The body of a response, read as a stream so a body over MAX_SOURCE_BYTES is never held. Downloads are data: they
// are written into resources/ or library/sources/ and never run.
async function responseBytes(response) {
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.length;
    if (total > MAX_SOURCE_BYTES) throw Error('Source exceeds 100 MiB limit');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw Error('Empty source');
  return bytes;
}

// Bytes of an HTTPS URL for source_fetch and library_source_import (spec §7.4): HTTPS on every hop
// (fetchFollowingHttps), at most MAX_SOURCE_BYTES, and checked against the expected hash when one is given.
// fetchImpl replaces the global fetch for tests.
async function fetchBytes(input, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(input.url);
  } catch {
    throw Error('url must be an absolute HTTPS URL: ' + input.url);
  }
  if (url.protocol !== 'https:') throw Error('url ' + input.url + ' is not HTTPS; source_fetch and library_source_import fetch only HTTPS URLs');
  const response = await fetchFollowingHttps(url, input.url, fetchImpl);
  if (!response.ok) throw Error('Download HTTP ' + response.status + ' for ' + input.url);
  const bytes = await responseBytes(response);
  const sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('Fetched bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  return {bytes, sha256, name: path.posix.basename(url.pathname), contentType: response.headers.get('content-type')};
}

// A job source ID: letters, digits, underscores and dashes, starting with a letter or digit.
export const SOURCE_ID = /^[a-z0-9][a-z0-9_-]*$/i;

// Source IDs are permanent receipts: a new source never replaces an existing one.
export function assertNewSource(state, id) {
  if (state.sources.some(s => s.id === id)) throw Error('Source ID already exists; preserve provenance instead of overwriting');
}

// Refuse when the same bytes are already recorded with a more restrictive license.
function licenseLoosen(existingId, existingLicense, newLicense) {
  if (licenseOf({license: existingLicense}) === 'restricted' && newLicense === 'redistributable')
    throw Error('These bytes are already recorded as restricted (' + existingId + '); import them as restricted');
}

// The arguments every job source writer takes: an ID, a kind, a locator and, when given, a known license.
function checkJobSourceInput(input, label = 'id, kind and locator required') {
  if (!input.id || !SOURCE_ID.test(input.id) || !input.kind || !input.locator) throw Error(label);
  const problem = licenseIssue(input.license);
  if (problem) throw Error(problem);
}

// A new job receipt for bytes now at file, resources/<id>.<ext>.
const jobReceipt = (input, file, bytes, extra) => ({
  id: input.id, kind: input.kind, ...(input.title ? {title: input.title} : {}), file, url: input.url ?? null, locator: input.locator,
  view: input.view ?? null, sha256: hash(bytes), bytes: bytes.length, retrievedAt: new Date().toISOString(), ...extra
});

// Write the bytes to the receipt's file and record the receipt, both under the workflow lock, with its binding
// ({id, kind, sha256, license, file}, evidence-ledger.mjs receiptBinding) appended to the evidence ledger in the same
// write, so the audit catches a receipt changed by hand. The bytes were read unlocked, so the ID is re-checked
// against the on-disk state first; checkSameBytes refuses loosening the license of bytes another receipt records. A
// physical_measurement must be the job's photo_measure record, and a record no other kind (measurementReceipt).
// tool: the source tool that records it, named in the binding.
async function recordJobSource(root, receipt, bytes, tool, {checkSameBytes = false} = {}) {
  const {issue} = await measurementReceipt(root, receipt, bytes);
  if (issue) throw Error(issue);
  await appendLocked(root, async (entries, current) => {
    assertNewSource(current, receipt.id);
    if (checkSameBytes) {
      const existing = current.sources.find(s => s.sha256 === receipt.sha256);
      if (existing) licenseLoosen(existing.id, existing.license, receipt.license);
    }
    await writeSourceBytes(await confined(root, receipt.file, false), bytes, receipt.file);
    return {type: 'source', data: {...receiptBinding(receipt), tool}, mutate: state => state.sources.push(receipt)};
  });
  return receipt;
}

// source_fetch: download an HTTPS URL into resources/<id>.<ext>. The extension is the URL's file name's, else the
// response content type's. fetchImpl replaces the global fetch for tests.
export async function fetchJobSource(root, input, fetchImpl = fetch) {
  checkJobSourceInput(input, '--id, --kind and --locator required');
  assertNewSource(await json(await confined(root, LAYOUT.workflow)), input.id);
  const {bytes, name, contentType} = await fetchBytes(input, fetchImpl);
  const extension = sourceExtension(name, contentType, bytes);
  if (extension === '.pdf' && bytes.subarray(0, 4).toString('latin1') !== '%PDF') throw Error('PDF URL returned non-PDF bytes');
  if (input.kind === 'manufacturer_photo' && !(bytes.subarray(0, 4).toString('hex') === '89504e47' || bytes.subarray(0, 2).toString('hex') === 'ffd8' || bytes.subarray(8, 12).toString('latin1') === 'WEBP')) throw Error('Photo source did not return PNG/JPEG/WebP bytes');
  return recordJobSource(root, jobReceipt(input, resourceFile(input.id, extension), bytes, input.license ? {license: input.license} : {}), bytes, 'source_fetch');
}

// source_attach: copy a file already inside the job into resources/<id>.<ext>, the extension its name's. A file that
// is already the receipt's own file is hashed where it is.
// derivedFrom: the receipt ID of the document the file was rendered from, such as a manual page rendered to PNG. The
// receipt then records derivedFrom {id, sha256}, bound in the evidence ledger: the same kind as that document, and a
// license no looser. A manufacturer_manual or manufacturer_drawing page so attached as PNG is a layout drawing
// (photo.mjs isLayoutDrawing).
function derivedFromIssue(state, input, bytes) {
  const parent = (state.sources ?? []).find(s => s.id === input.derivedFrom);
  if (!parent) return 'derivedFrom must be the receipt ID of the document the file was rendered from; ' + input.derivedFrom + ' is not one';
  if (parent.derivedFrom != null) return 'derivedFrom must name the original document, not ' + parent.id + ', which is itself derived from ' + parent.derivedFrom.id;
  if (parent.kind !== input.kind) return 'A file rendered from ' + parent.id + ' keeps its kind, ' + parent.kind + ', not ' + input.kind;
  if (['manufacturer_manual', 'manufacturer_drawing'].includes(input.kind) && imageInfo(bytes)?.format !== 'png') return 'A manual or drawing page attached with derivedFrom is a layout drawing, so it must be PNG bytes, which photo_crop reads';
  if (licenseOf(parent) === 'restricted' && input.license === 'redistributable') return 'A file rendered from ' + parent.id + ', which is restricted, is restricted too';
  return null;
}

export async function attachJobSource(root, input) {
  checkJobSourceInput(input, '--id, --kind and --locator required');
  if (typeof input.file !== 'string' || !input.file) throw Error('file must name a job file to attach');
  const state = await json(await confined(root, LAYOUT.workflow));
  assertNewSource(state, input.id);
  const bytes = await readFile(await confined(root, input.file));
  const file = resourceFile(input.id, sourceExtension(input.file, null, bytes));
  let extra = input.license ? {license: input.license} : {};
  if (input.derivedFrom !== undefined) {
    const issue = derivedFromIssue(state, input, bytes);
    if (issue) throw Error(issue);
    const parent = state.sources.find(s => s.id === input.derivedFrom);
    extra = {license: input.license ?? licenseOf(parent), derivedFrom: {id: parent.id, sha256: parent.sha256}};
  }
  return recordJobSource(root, jobReceipt(input, file, bytes, extra), bytes, 'source_attach');
}

// source_import: copy a local file into resources/<id>.<ext>, the extension its name's, and record its receipt.
export async function importJobSource(root, input, {libraryRoot, repoRoot}) {
  checkJobSourceInput(input);
  assertNewSource(await json(await confined(root, LAYOUT.workflow)), input.id);
  const {bytes, sha256, name} = await importBytes(input, repoRoot);
  if (input.kind === 'manufacturer_photo' && !imageInfo(bytes)) throw Error('Photo sources must be PNG or JPEG bytes');
  // The same bytes in the library with a more restrictive license are refused.
  if (libraryRoot) {
    const libEntry = (await librarySourceEntries(libraryRoot)).find(s => s.sha256 === sha256);
    if (libEntry) licenseLoosen('lib:' + libEntry.id, libEntry.license, input.license);
  }
  const receipt = jobReceipt(input, resourceFile(input.id, sourceExtension(name, null, bytes)), bytes, {license: input.license ?? 'restricted', origin: input.origin ?? null});
  return recordJobSource(root, receipt, bytes, 'source_import', {checkSameBytes: true});
}

// Copy a local file, or fetch an HTTPS URL when no path is given (spec §7.4), into library/sources/<id>.<ext>, and add
// it to library/sources/index.json under a new, permanent ID. The extension is the file name's, else the content
// type's. A missing license counts as restricted. fetchImpl replaces the global fetch for tests. There is no library
// writer lock: run one library import at a time.
export async function importLibrarySource({libraryRoot, repoRoot, fetchImpl}, input) {
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Library source id must be lowercase letters, digits and dashes, without the lib: prefix');
  const license = input.license ?? 'restricted';
  if (!LICENSES.includes(license)) throw Error('license must be restricted or redistributable');
  if (input.path === undefined && input.url === undefined) throw Error('Give path, a local file to import, or url, an HTTPS URL to fetch');
  const library = libraryPaths(libraryRoot);
  const sources = await librarySourceEntries(libraryRoot);
  if (sources.some(s => s.id === input.id)) throw Error('Library source lib:' + input.id + ' already exists; library sources are permanent; use a new ID for new content');
  const {bytes, sha256, name, contentType} = input.path !== undefined ? await importBytes(input, repoRoot) : await fetchBytes(input, fetchImpl);
  // A physical_measurement gives a dimension T1, so it must be a photo_measure record, and a record no other kind.
  const measurement = photoMeasureRecord(bytes);
  if (input.kind === 'physical_measurement' && (!measurement.record || measurement.issues.length)) throw Error('A physical_measurement library source must be a photo_measure record, ' + LAYOUT.dimensions + '/<name>.json as photo_measure writes it' + (measurement.issues.length ? ': ' + measurement.issues.join('; ') : ''));
  if (input.kind !== 'physical_measurement' && measurement.record) throw Error('These bytes are a photo_measure record; import them as kind physical_measurement, which gives T1, not as ' + input.kind);
  const existingBySha = sources.find(s => s.sha256 === sha256);
  if (existingBySha) licenseLoosen('lib:' + existingBySha.id, existingBySha.license, license);
  const file = input.id + sourceExtension(name, contentType, bytes);
  await writeSourceBytes(library.sourceFile(file), bytes, inLibrary(librarySourceFile(file)));
  const entry = {
    id: input.id, kind: input.kind, title: input.title, locator: input.locator, license, sha256, bytes: bytes.length,
    ...(input.url ? {url: input.url} : {}), file, importedAt: new Date().toISOString()
  };
  await save(library.sourceIndex, {sources: [...sources, entry]});
  return {...entry, id: 'lib:' + input.id};
}

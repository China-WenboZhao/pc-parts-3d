// Source imports and licenses. A job receipt names a job file (source_fetch, source_attach) or an object in the
// content-addressed store (source_import). Store objects never change, so a store receipt is bound by the hash
// that workflow.json records, and the references gate checks that the object is still in the store.
// Library sources live in library/sources/index.json, with their bytes in the store; they are permanent.
import {readFile, mkdir, realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {confined, hash, json, save} from './job-files.mjs';
import {openStore} from './store.mjs';
import {imageInfo} from './image-info.mjs';
import {updateWorkflow} from './evidence-ledger.mjs';
import {isStoreReceipt, licenseOf} from '../../../generators/shared/receipts.mjs';
import {repoRoot as defaultRepoRoot} from './roots.mjs';
import {LAYOUT} from './paths.mjs';
import {photoMeasureRecord} from './policies.mjs';

export const LICENSES = ['restricted', 'redistributable'];
// The largest source source_fetch downloads and source_import or library_source_import copies.
export const MAX_SOURCE_BYTES = 100 * 1024 * 1024;

// A missing or unrecognised license counts as restricted.
export {licenseOf};

// The most restrictive license among the inputs: redistributable only when every input is.
export const restrictiveLicense = sources => (sources.every(s => licenseOf(s) === 'redistributable') ? 'redistributable' : 'restricted');

// A receipt's license at release. A store receipt whose bytes are also a library source takes the more restrictive
// of the two licenses, so a receipt loosened by hand cannot release restricted library bytes as redistributable.
// librarySources: entries of library/sources/index.json, {sha256, license}.
export function receiptLicense(receipt, librarySources = []) {
  const sameBytes = isStoreReceipt(receipt) ? librarySources.filter(s => s?.sha256 === receipt.sha256) : [];
  return restrictiveLicense([receipt, ...sameBytes]);
}

// The entries of library/sources/index.json; none while the index does not exist.
export async function librarySourceEntries(libraryRoot) {
  try {
    return (await json(path.join(libraryRoot, 'sources', 'index.json'))).sources ?? [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

export function licenseIssue(license) {
  return license === undefined || LICENSES.includes(license) ? null : 'license must be restricted or redistributable';
}

// The bytes a job receipt names: the store object for a store receipt, else the job file, which must still
// match the receipt's hash. The store verifies its objects' hashes on every read.
export async function receiptBytes(root, receipt, {storeRoot}) {
  if (isStoreReceipt(receipt)) return openStore(storeRoot).get(receipt.sha256);
  const bytes = await readFile(await confined(root, receipt.file));
  if (hash(bytes) !== receipt.sha256) throw Error('Source ' + receipt.id + ' bytes changed since its receipt');
  return bytes;
}

// The first hidden name (starting with '.') on a resolved path, such as .ssh, .aws or .env, or null. For a path
// inside the repository only the names below its root count: the checkout itself may sit under a dot-directory, such
// as .claude/worktrees, and the names of the root's own path are not the file's.
function hiddenSegment(file, repoRoots) {
  const below = repoRoots.map(root => path.relative(root, file)).find(rel => rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
  return (below ?? file).split(path.sep).find(segment => segment.startsWith('.')) ?? null;
}

// Bytes of a local file to import, checked against the expected hash when one is given. Imports copy bytes into the
// committed store, so only a regular file of at most MAX_SOURCE_BYTES is read, and never one whose path, or the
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
  return {bytes, sha256};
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

// Bytes of an HTTPS URL to import (spec §7.4): HTTPS on every hop (fetchFollowingHttps), at most MAX_SOURCE_BYTES,
// read as a stream so a larger body is never held, and checked against the expected hash when one is given. The
// bytes are data: they go into the store and are never run. fetchImpl replaces the global fetch for tests.
async function fetchBytes(input, fetchImpl = fetch) {
  let url;
  try {
    url = new URL(input.url);
  } catch {
    throw Error('url must be an absolute HTTPS URL: ' + input.url);
  }
  if (url.protocol !== 'https:') throw Error('url ' + input.url + ' is not HTTPS; library_source_import fetches only HTTPS URLs');
  const response = await fetchFollowingHttps(url, input.url, fetchImpl);
  if (!response.ok) throw Error('Download HTTP ' + response.status + ' for ' + input.url);
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.length;
    if (total > MAX_SOURCE_BYTES) throw Error('Source exceeds 100 MiB limit');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!bytes.length) throw Error('Empty source');
  const sha256 = hash(bytes);
  if (input.sha256 !== undefined && input.sha256 !== sha256) throw Error('Fetched bytes hash ' + sha256 + ', not the expected ' + input.sha256);
  return {bytes, sha256};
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

// Copy a local file into the store and record a store-backed receipt in the job's workflow.json.
export async function importJobSource(root, input, {storeRoot, libraryRoot, repoRoot}) {
  if (!input.id || !SOURCE_ID.test(input.id) || !input.kind || !input.locator) throw Error('id, kind and locator required');
  const problem = licenseIssue(input.license);
  if (problem) throw Error(problem);
  assertNewSource(await json(await confined(root, LAYOUT.workflow)), input.id);
  const {bytes, sha256} = await importBytes(input, repoRoot);
  if (input.kind === 'manufacturer_photo' && !imageInfo(bytes)) throw Error('Photo sources must be PNG or JPEG bytes');
  // Check library index for sha256 collision with a more restrictive license.
  if (libraryRoot) {
    const libEntry = (await librarySourceEntries(libraryRoot)).find(s => s.sha256 === sha256);
    if (libEntry) licenseLoosen('lib:' + libEntry.id, libEntry.license, input.license);
  }
  await openStore(storeRoot).put(bytes);
  const receipt = {
    id: input.id, kind: input.kind, file: null, store: true, url: input.url ?? null, locator: input.locator, view: input.view ?? null,
    sha256, bytes: bytes.length, retrievedAt: new Date().toISOString(), license: input.license ?? 'restricted', origin: input.origin ?? null
  };
  // The file was read unlocked; re-check the ID and sha256 against the on-disk state before saving the receipt.
  await updateWorkflow(root, current => {
    assertNewSource(current, input.id);
    const existing = current.sources.find(s => s.sha256 === sha256);
    if (existing) licenseLoosen(existing.id, existing.license, input.license);
    current.sources.push(receipt);
  });
  return receipt;
}

// Copy a local file into the store, or fetch an HTTPS URL when no path is given (spec §7.4), and add it to
// library/sources/index.json under a new, permanent ID. A missing license counts as restricted. fetchImpl replaces
// the global fetch for tests. There is no library writer lock: run one library import at a time.
export async function importLibrarySource({libraryRoot, storeRoot, repoRoot, fetchImpl}, input) {
  if (typeof input.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(input.id)) throw Error('Library source id must be lowercase letters, digits and dashes, without the lib: prefix');
  const license = input.license ?? 'restricted';
  if (!LICENSES.includes(license)) throw Error('license must be restricted or redistributable');
  if (input.path === undefined && input.url === undefined) throw Error('Give path, a local file to import, or url, an HTTPS URL to fetch');
  const indexFile = path.join(libraryRoot, 'sources', 'index.json');
  let index = {sources: []};
  try {
    index = await json(indexFile);
  } catch (e) {
    if (e.code !== 'ENOENT') throw Error('library/sources/index.json is unreadable: ' + e.message);
  }
  if (index.sources.some(s => s.id === input.id)) throw Error('Library source lib:' + input.id + ' already exists; library sources are permanent; use a new ID for new content');
  const {bytes, sha256} = input.path !== undefined ? await importBytes(input, repoRoot) : await fetchBytes(input, fetchImpl);
  // A physical_measurement gives a dimension T1, so it must be a photo_measure record, and a record no other kind.
  const measurement = photoMeasureRecord(bytes);
  if (input.kind === 'physical_measurement' && (!measurement.record || measurement.issues.length)) throw Error('A physical_measurement library source must be a photo_measure record, ' + LAYOUT.dimensions + '/<name>.json as photo_measure writes it' + (measurement.issues.length ? ': ' + measurement.issues.join('; ') : ''));
  if (input.kind !== 'physical_measurement' && measurement.record) throw Error('These bytes are a photo_measure record; import them as kind physical_measurement, which gives T1, not as ' + input.kind);
  const existingBySha = (index.sources ?? []).find(s => s.sha256 === sha256);
  if (existingBySha) licenseLoosen('lib:' + existingBySha.id, existingBySha.license, license);
  await openStore(storeRoot).put(bytes);
  const entry = {
    id: input.id, kind: input.kind, title: input.title, locator: input.locator, license, sha256, bytes: bytes.length,
    ...(input.url ? {url: input.url} : {}), importedAt: new Date().toISOString()
  };
  index.sources.push(entry);
  await mkdir(path.dirname(indexFile), {recursive: true});
  await save(indexFile, index);
  return {...entry, id: 'lib:' + input.id};
}

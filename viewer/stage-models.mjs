// Copy finished model bundles into an existing private viewer directory.
// Run from the repository root: node viewer/stage-models.mjs SITE jobs/KIND/SLUG [...]
import {mkdir, mkdtemp, readdir, readFile, realpath, rename, rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {confined, hash, json, readJsonOr, saveBytes} from '../skills/pc-part-reconstruction/scripts/files.mjs';
import {LAYOUT} from '../skills/pc-part-reconstruction/scripts/paths.mjs';
import {readAccessoryFiles} from '../skills/pc-part-reconstruction/scripts/accessory-files.mjs';
import {buildInputs} from '../skills/pc-part-reconstruction/scripts/build.mjs';

const bundle = [LAYOUT.glb, LAYOUT.asset, LAYOUT.model];

// A committed rebuild may change only one accessory. Compare bytes and membership, including
// stale or unexpected files, before deciding whether the existing preview needs replacement.
async function matches(root, files, directory = LAYOUT.output) {
  let entries;
  try {
    entries = await readdir(await confined(root, directory), {withFileTypes: true});
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
  const prefix = directory + '/';
  const expected = new Set([...files.keys()].filter(f => f.startsWith(prefix)).map(f => f.slice(prefix.length).split('/')[0]));
  if (entries.length !== expected.size) return false;
  for (const entry of entries) {
    if (!expected.has(entry.name)) return false;
    const file = prefix + entry.name;
    if (entry.isDirectory() && !files.has(file)) {
      if (!await matches(root, files, file)) return false;
    } else if (!entry.isFile() || !files.has(file) || !(await readFile(await confined(root, file))).equals(files.get(file))) return false;
  }
  return true;
}

export async function stageModel(repository, site, job, {namespace = 'jobs'} = {}) {
  if (!/^jobs\/[a-z0-9-]+\/[a-z0-9-]+$/.test(job)) throw Error('Expected jobs/KIND/SLUG, received ' + job);
  const source = await confined(repository, job);
  if (namespace !== 'jobs' && namespace !== 'models') throw Error('Expected jobs or models as the bundle directory');
  const prefix = namespace + job.slice('jobs'.length);
  const target = path.join(site, prefix);
  if (path.resolve(target) === path.resolve(source)) throw Error('Choose a separate preview directory');
  const [glb, asset, descriptor, history] = await Promise.all(
    [...bundle, LAYOUT.review].map(async file => readFile(await confined(source, file)))
  );
  const review = JSON.parse(history).reviews.at(-1);
  if (review?.verdict !== 'ship' || review.modelSha256 !== hash(glb)) throw Error(job + ' needs a shipped review of the current GLB');
  // Historical reviews signed only the GLB. Always require the matching contract when the receipt contains its hash.
  if (review.assetSha256 && review.assetSha256 !== hash(asset)) throw Error(job + ' has a different contract from its shipped review');
  const contract = JSON.parse(asset);
  if (JSON.parse(descriptor).glb !== LAYOUT.glb || !Array.isArray(contract.interfaces))
    throw Error(job + ' needs a viewer descriptor and an assembly contract');
  if (contract.accessories?.length && !review.assetSha256) throw Error(job + ' needs a shipped review of its accessory contract');
  const accessories = await readAccessoryFiles(source, contract);
  if (await readJsonOr(path.join(source, LAYOUT.job), null)) {
    const report = await json(path.join(source, LAYOUT.report));
    if (review.modelSha256 !== report.modelSha256 || (report.assetSha256 && report.assetSha256 !== hash(asset)) || report.inputs !== await buildInputs(source))
      throw Error(job + ' needs a current build and shipped review');
  }
  const files = new Map([...accessories, [LAYOUT.glb, glb], [LAYOUT.asset, asset], [LAYOUT.model, descriptor]]);
  await mkdir(site, {recursive: true});
  await mkdir(await confined(site, prefix, false), {recursive: true});
  if (await realpath(source) === await realpath(target)) throw Error('Choose a separate preview directory');
  const output = await confined(target, LAYOUT.output, false);
  if (await matches(target, files)) return;
  // Both renames are on the same filesystem. A reader sees either complete bundle or a brief
  // missing directory. A retry after interruption can always install a complete verified bundle.
  const staging = await mkdtemp(path.join(target, '.stage-')), previous = path.join(staging, 'previous');
  let moved = false;
  try {
    for (const [file, bytes] of files) await saveBytes(path.join(staging, file), bytes);
    try {
      await rename(output, previous);
      moved = true;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    try {
      await rename(path.join(staging, LAYOUT.output), output);
    } catch (e) {
      // A concurrent successful stage may already own output. Keep that complete bundle.
      if (moved) await rename(previous, output).catch(err => {
        if (!['EEXIST', 'ENOTEMPTY'].includes(err.code)) throw err;
      });
      throw e;
    }
  } finally {
    await rm(staging, {recursive: true, force: true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [site, ...jobs] = process.argv.slice(2);
  if (!site || !jobs.length) throw Error('Usage: node viewer/stage-models.mjs SITE jobs/KIND/SLUG [...]');
  for (const job of jobs) await stageModel(process.cwd(), site, job);
}

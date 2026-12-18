// Copy finished model bundles into an existing private viewer directory.
// Run from the repository root: node viewer/stage-models.mjs SITE jobs/KIND/SLUG [...]
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {hash, saveBytes} from '../skills/pc-part-reconstruction/scripts/files.mjs';
import {LAYOUT} from '../skills/pc-part-reconstruction/scripts/paths.mjs';

const bundle = [LAYOUT.glb, LAYOUT.asset, LAYOUT.model];

export async function stageModel(repository, site, job) {
  if (!/^jobs\/[a-z0-9-]+\/[a-z0-9-]+$/.test(job)) throw Error('Expected jobs/KIND/SLUG, received ' + job);
  const source = path.join(repository, job);
  const target = path.join(site, job);
  if (path.resolve(target) === path.resolve(source)) throw Error('Choose a separate preview directory');
  const [glb, asset, descriptor, history] = await Promise.all(
    [...bundle, LAYOUT.review].map(file => readFile(path.join(source, file)))
  );
  const review = JSON.parse(history).reviews.at(-1);
  if (review?.verdict !== 'ship' || review.modelSha256 !== hash(glb)) throw Error(job + ' needs a shipped review of the current GLB');
  // Historical reviews signed only the GLB. Always require the matching contract when the receipt contains its hash.
  if (review.assetSha256 && review.assetSha256 !== hash(asset)) throw Error(job + ' has a different contract from its shipped review');
  if (JSON.parse(descriptor).glb !== LAYOUT.glb || !Array.isArray(JSON.parse(asset).interfaces))
    throw Error(job + ' needs a viewer descriptor and an assembly contract');

  // Write the descriptor last. A gallery can index this job when all three writes finish.
  const contents = [glb, asset, descriptor];
  for (const [index, file] of bundle.entries()) {
    const destination = path.join(target, file);
    const existing = await readFile(destination).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!existing?.equals(contents[index])) await saveBytes(destination, contents[index]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [site, ...jobs] = process.argv.slice(2);
  if (!site || !jobs.length) throw Error('Usage: node viewer/stage-models.mjs SITE jobs/KIND/SLUG [...]');
  for (const job of jobs) await stageModel(process.cwd(), site, job);
}

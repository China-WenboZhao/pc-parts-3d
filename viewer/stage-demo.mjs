// Stage a local, self-contained demo from the selected reviewed jobs.
// Run from the workflow checkout: node viewer/stage-demo.mjs SITE
import {lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {confined, json, save, saveBytes} from '../skills/pc-part-reconstruction/scripts/files.mjs';
import {LAYOUT, viewFile} from '../skills/pc-part-reconstruction/scripts/paths.mjs';
import {stageModel} from './stage-models.mjs';

const workflow = fileURLToPath(new URL('../', import.meta.url));
const runtime = [
  'viewer/app.js',
  'viewer/model-index.js',
  'viewer/catalog-families.js',
  'viewer/catalog-families.css',
  'skills/pc-part-reconstruction/scripts/paths.mjs',
  'skills/pc-part-reconstruction/scripts/render.mjs',
  'node_modules/three/LICENSE',
  'node_modules/three/build/three.module.js',
  'node_modules/three/build/three.core.js',
  'node_modules/three/examples/jsm/controls/OrbitControls.js',
  'node_modules/three/examples/jsm/loaders/GLTFLoader.js',
  'node_modules/three/examples/jsm/utils/BufferGeometryUtils.js'
];
const categories = {
  case: 'Cases', cooler: 'Coolers', cpu: 'Processors', fan: 'Fans', gpu: 'Graphics cards',
  memory: 'Memory', motherboard: 'Motherboards', psu: 'Power supplies', storage: 'Storage'
};
const threeQuarter = viewFile('side', 'beauty');
const html = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function renderGallery(template, cards) {
  const filters = ['<button type="button" data-category="all" aria-pressed="true">All</button>'];
  const sections = [];
  for (const [kind, name] of Object.entries(categories)) {
    const variants = cards.filter(card => card.kind === kind);
    if (!variants.length) continue;
    filters.push('<button type="button" data-category="' + kind + '" aria-pressed="false">' + name + '</button>');
    const links = variants.map(({job, title, entry}) => {
      const issues = entry.major ? ' · ' + entry.major + ' open fit or interface finding' + (entry.major === 1 ? '' : 's') : '';
      return '<a class="card" href="viewer/index.html?job=' + job + '">' +
        '<img src="' + entry.thumbnail + '" loading="lazy" alt="">' +
        '<span><strong>' + html(title) + '</strong><small>Reviewed' + issues + '</small></span></a>';
    });
    sections.push('<section class="category" id="' + kind + '"><h2>' + name + '</h2><div class="cards">' +
      links.join('\n') + '</div></section>');
  }
  return template.replace('<!--filters-->', filters.join('\n')).replace('<!--categories-->', sections.join('\n'));
}

async function stageCard(repository, site, job) {
  await stageModel(repository, site, job, {namespace: 'models'});
  const root = await confined(repository, job);
  const {part} = await json(path.join(root, LAYOUT.job));
  const {reviews} = await json(path.join(root, LAYOUT.review));
  const review = reviews.at(-1);
  const index = await json(path.join(root, LAYOUT.renderIndex));
  if (index.modelSha256 !== review.modelSha256 || !index.views.includes(threeQuarter)) {
    throw Error(job + ' needs a three-quarter render of the reviewed GLB');
  }

  const [, kind, slug] = job.split('/');
  const thumbnail = 'previews/' + kind + '--' + slug + '-' + review.modelSha256.slice(0, 9) + '-side.png';
  await saveBytes(path.join(site, thumbnail), await readFile(await confined(root, threeQuarter)));
  const title = part.model.toLowerCase().startsWith(part.manufacturer.toLowerCase()) ? part.model : part.manufacturer + ' ' + part.model;
  return {
    job, title, kind,
    entry: {
      prefix: 'models/' + kind + '/' + slug,
      state: 'Reviewed',
      major: review.issues.filter(issue => issue.severity === 'major').length,
      thumbnail
    }
  };
}

async function directoryBytes(root) {
  let bytes = 0;
  for (const item of await readdir(root, {withFileTypes: true})) {
    const file = path.join(root, item.name);
    bytes += item.isDirectory() ? await directoryBytes(file) : (await stat(file)).size;
  }
  return bytes;
}

export async function stageDemo(repository, directory) {
  const target = path.resolve(directory);
  const root = await realpath(repository);
  if (target === root || target.startsWith(root + path.sep)) {
    throw Error('Choose a separate directory for the staged demo');
  }
  if (await lstat(target).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  })) throw Error('Choose a new output directory for the staged demo');

  const jobs = await json(path.join(workflow, 'viewer/demo-parts.json'));
  if (!jobs.length || jobs.length !== new Set(jobs).size) throw Error('Select distinct demo jobs');
  await mkdir(path.dirname(target), {recursive: true});
  const site = await mkdtemp(path.join(path.dirname(target), '.stage-demo-'));
  try {
    const cards = [];
    for (const job of jobs) cards.push(await stageCard(root, site, job));
    for (const file of runtime) await saveBytes(path.join(site, file), await readFile(path.join(workflow, file)));

    const viewer = await readFile(path.join(workflow, 'viewer/index.html'), 'utf8');
    await saveBytes(path.join(site, 'viewer/index.html'),
      viewer.replace('<html ', '<html data-catalog="current-rebuilds.json" '));
    const families = await json(path.join(workflow, 'viewer/product-families.json'));
    const published = new Set(jobs);
    await save(path.join(site, 'viewer/product-families.json'), families
      .map(family => ({...family, variants: family.variants.filter(variant => published.has(variant.job))}))
      .filter(family => family.variants.length > 1));
    await save(path.join(site, 'current-rebuilds.json'), Object.fromEntries(cards.map(card => [card.job, card.entry])));
    const template = await readFile(path.join(workflow, 'viewer/demo-index.html'), 'utf8');
    await saveBytes(path.join(site, 'index.html'), renderGallery(template, cards));
    await saveBytes(path.join(site, '.nojekyll'), '');
    const bytes = await directoryBytes(site);
    if (bytes > 1_000_000_000) throw Error('Staged demo exceeds the 1 GB GitHub Pages size limit');
    await rename(site, target);
    return {models: cards.length, bytes};
  } finally {
    await rm(site, {recursive: true, force: true});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [directory] = process.argv.slice(2);
  if (!directory) throw Error('Usage: node viewer/stage-demo.mjs SITE');
  const {models, bytes} = await stageDemo(process.cwd(), directory);
  console.log('Staged ' + models + ' reviewed models (' + (bytes / 1_000_000).toFixed(1) + ' MB) in ' + path.resolve(directory));
}

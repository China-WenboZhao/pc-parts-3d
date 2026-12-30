// Build a public gallery from selected reviewed jobs or a staged, hash-pinned local catalog.
// Run from the workflow checkout: node viewer/stage-demo.mjs SITE
import {lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {parseArgs} from 'node:util';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {confined, hash, json, readJsonOr, save, saveBytes} from '../skills/pc-part-reconstruction/scripts/files.mjs';
import {LAYOUT} from '../skills/pc-part-reconstruction/scripts/paths.mjs';
import {stageModel} from './stage-models.mjs';
import {readAccessoryFiles} from '../skills/pc-part-reconstruction/scripts/accessory-files.mjs';
import {publicModel} from '../skills/pc-part-reconstruction/generators/shared/glb-images.mjs';
import {readGeometry} from '../skills/pc-part-reconstruction/scripts/glb.mjs';
import {modelImages} from '../skills/pc-part-reconstruction/scripts/texture-color.mjs';
import {framing, inspectionViews, renderTriangles} from '../skills/pc-part-reconstruction/scripts/render.mjs';

const workflow = fileURLToPath(new URL('../', import.meta.url));
const runtime = [
  'THIRD_PARTY_NOTICES.md',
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
        '<span><strong>' + html(title) + '</strong><small>' + html(entry.state) + issues + '</small></span></a>';
    });
    sections.push('<section class="category" id="' + kind + '"><h2>' + name + '</h2><div class="cards">' +
      links.join('\n') + '</div></section>');
  }
  return template.replace('<!--filters-->', filters.join('\n')).replace('<!--categories-->', sections.join('\n'));
}

function renderReadme(cards, siteUrl) {
  const loose = cards.reduce((sum, card) => sum + card.accessories, 0);
  const categoryCount = new Set(cards.map(card => card.kind)).size;
  const lines = ['# PC Parts 3D Gallery', '',
    cards.length + ' products across ' + categoryCount + ' categories, with ' + loose + ' separately downloadable accessories.', ''];
  if (siteUrl) lines.push('Select a preview to open that product in the interactive viewer. [Open the gallery](' + siteUrl.href + ')', '');
  lines.push('The viewer loads models on demand. Choose **Download GLB** to save the part or an accessory for Blender. Models include textures with documented redistribution permission. Other surfaces use material colors, so some printed markings can appear plain.', '');
  for (const [kind, label] of Object.entries(categories)) {
    const rows = cards.filter(card => card.kind === kind);
    if (!rows.length) continue;
    lines.push('## ' + label, '', '<table>');
    for (let i = 0; i < rows.length; i += 3) {
      lines.push('<tr>');
      for (const {title, job, entry} of rows.slice(i, i + 3)) {
        const url = siteUrl ? new URL('viewer/index.html?job=' + job, siteUrl).href : entry.thumbnail;
        lines.push('<td><a href="' + html(url) + '"><img src="' + entry.thumbnail + '" width="210" alt=""><br>' + html(title) + '</a></td>');
      }
      lines.push('</tr>');
    }
    lines.push('</table>', '');
  }
  lines.push('## Run the interactive viewer locally', '', 'From the gallery repository’s root, start a local server.', '',
    '```sh', 'python3 -m http.server 8000 --bind 127.0.0.1', '```', '', 'Open the gallery at `http://127.0.0.1:8000/`.', '',
    '## Update the gallery', '', 'The product IDs in `selection.json` determine which models appear here. Stage the site and this README together from the selection, then push the result to the gallery’s `main` branch. [Publishing instructions](https://github.com/China-WenboZhao/pc-parts-3d/blob/main/PC_ASSET_WORKFLOW.md#stage-the-github-pages-demo)', '');
  return lines.join('\n');
}

function thumbnail(bytes, kind, descriptor) {
  const geometry = readGeometry(bytes), triangles = [];
  for (const node of geometry.nodes) {
    for (const triangle of geometry.triangles(node)) {
      triangle.vertices = triangle.vertices.map(vertex => vertex.map(coordinate => coordinate * 1000));
      triangles.push(triangle);
    }
  }
  const bounds = kind === 'fan' && descriptor.bodyBoundsMm;
  const points = [];
  if (bounds) {
    for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) points.push([x, y, z]);
    }
  } else {
    for (const triangle of triangles) points.push(...triangle.vertices);
  }
  const viewport = [400, 300], {direction, up} = inspectionViews(kind).find(view => view.id === 'side');
  const camera = framing(points, direction, up, viewport);
  return renderTriangles({triangles, camera, viewport, images: modelImages(geometry)}).png;
}

async function publicTextureHashes(repository, job, sources = []) {
  const allowed = new Set(), restricted = new Set();
  if (!sources.some(s => s.license === 'redistributable')) return allowed;
  // Older contracts list the job file and terms but omit its hash. Resolve those entries
  // only when the matching source receipt is available in the local workflow checkout.
  const receipts = new Map();
  if (sources.some(s => s.file && !s.sha256)) {
    const file = await confined(repository, job + '/' + LAYOUT.job, false);
    const local = await readJsonOr(file, null);
    for (const s of local?.sources ?? []) receipts.set(s.id, s);
  }
  for (const s of sources) {
    const receipt = receipts.get(s.id);
    const sha256 = s.sha256 ?? (receipt?.file === s.file && receipt?.license === s.license ? receipt?.sha256 : null);
    if (!sha256) continue;
    if (s.license === 'redistributable') allowed.add(sha256);
    if (s.license === 'restricted') restricted.add(sha256);
  }
  for (const digest of restricted) allowed.delete(digest);
  return allowed;
}

async function stageCard(repository, site, job, catalogRoot, receipt) {
  if (!/^jobs\/[a-z0-9-]+\/[a-z0-9-]+$/.test(job)) throw Error('Invalid job path ' + job);
  const [, kind, slug] = job.split('/');
  if (!Object.hasOwn(categories, kind)) throw Error('Unknown gallery category ' + kind);
  const prefix = 'models/' + kind + '/' + slug;
  const target = path.join(site, prefix);
  let source, state, major;
  if (catalogRoot) {
    source = await confined(catalogRoot, receipt.prefix);
    state = receipt.state;
    major = receipt.major;
    if (typeof state !== 'string' || !Number.isSafeInteger(major) || major < 0) throw Error('Invalid catalog status for ' + job);
  } else {
    await stageModel(repository, site, job, {namespace: 'models'});
    source = target;
    const review = (await json(await confined(repository, job + '/' + LAYOUT.review))).reviews.at(-1);
    state = 'Reviewed';
    major = review.issues.filter(issue => issue.severity === 'major').length;
  }
  const [glb, assetBytes, modelBytes] = await Promise.all([LAYOUT.glb, LAYOUT.asset, LAYOUT.model]
    .map(async file => readFile(await confined(source, file))));
  if (catalogRoot && (hash(glb) !== receipt.model || hash(assetBytes) !== receipt.asset)) throw Error('Catalog hash mismatch for ' + job);
  const asset = JSON.parse(assetBytes), descriptor = JSON.parse(modelBytes);
  if (descriptor.glb !== LAYOUT.glb || descriptor.generator?.id !== kind || !Array.isArray(asset.interfaces)) throw Error('Invalid bundle for ' + job);
  const accessories = await readAccessoryFiles(source, asset);
  const allowed = await publicTextureHashes(repository, job, asset.sources);
  const main = publicModel(glb, allowed);
  const modelHash = hash(main);
  const imagePath = 'previews/' + kind + '--' + slug + '.png';
  await saveBytes(path.join(site, imagePath), thumbnail(main, kind, descriptor));
  async function pack(file, bytes) {
    await saveBytes(path.join(target, file + '.gz'), gzipSync(bytes, {level: 6}));
    if (source === target) await rm(path.join(target, file));
  }
  await pack(LAYOUT.glb, main);
  for (const entry of asset.accessories ?? []) {
    const bytes = publicModel(accessories.get(entry.glb), allowed);
    entry.sha256 = hash(bytes);
    await pack(entry.glb, bytes);
  }
  await save(path.join(target, LAYOUT.model), {...descriptor, encoding: 'gzip'});
  const contract = JSON.stringify(asset, null, 2) + '\n';
  await saveBytes(path.join(target, LAYOUT.asset), contract);
  const {manufacturer, model} = asset.identity;
  const title = model.toLowerCase().startsWith(manufacturer.toLowerCase()) ? model : manufacturer + ' ' + model;
  return {job, title, kind, accessories: asset.accessories?.length ?? 0, entry: {prefix, model: modelHash, asset: hash(contract),
    state: state === 'Reviewed' ? 'Preview of reviewed model' : state, major, thumbnail: imagePath}};
}

async function directoryBytes(root) {
  let bytes = 0;
  for (const item of await readdir(root, {withFileTypes: true})) {
    const file = path.join(root, item.name);
    bytes += item.isDirectory() ? await directoryBytes(file) : (await stat(file)).size;
  }
  return bytes;
}

export async function stageDemo(repository, directory, {catalogDirectory, selectionFile, siteUrl, onProgress} = {}) {
  const target = path.resolve(directory);
  const root = await realpath(repository);
  if (target === root || target.startsWith(root + path.sep)) {
    throw Error('Choose a separate directory for the staged demo');
  }
  if (await lstat(target).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  })) throw Error('Choose a new output directory for the staged demo');

  const catalogRoot = catalogDirectory && await realpath(catalogDirectory);
  const catalog = catalogRoot && await json(await confined(catalogRoot, 'current-rebuilds.json'));
  const jobs = await json(selectionFile ?? path.join(workflow, 'viewer/demo-parts.json'));
  if (!Array.isArray(jobs) || !jobs.length || jobs.some(job => typeof job !== 'string' || !/^jobs\/[a-z0-9-]+\/[a-z0-9-]+$/.test(job)) ||
      jobs.length !== new Set(jobs).size) throw Error('The gallery selection must list distinct jobs/KIND/SLUG identifiers');
  if (catalog) for (const job of jobs) {
    if (!Object.hasOwn(catalog, job)) throw Error('Selected model is missing from the source catalog: ' + job);
  }
  const publicUrl = siteUrl && new URL(siteUrl);
  if (publicUrl) {
    if (publicUrl.protocol !== 'https:' || publicUrl.search || publicUrl.hash || publicUrl.username || publicUrl.password) {
      throw Error('Use the public HTTPS gallery root for --site-url');
    }
    if (!publicUrl.pathname.endsWith('/')) publicUrl.pathname += '/';
  }
  await mkdir(path.dirname(target), {recursive: true});
  const site = await mkdtemp(path.join(path.dirname(target), '.stage-demo-'));
  try {
    const cards = [];
    for (const job of jobs) {
      cards.push(await stageCard(root, site, job, catalogRoot, catalog?.[job]));
      onProgress?.(cards.length, jobs.length, job);
    }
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
    await save(path.join(site, 'selection.json'), jobs);
    const template = await readFile(path.join(workflow, 'viewer/demo-index.html'), 'utf8');
    await saveBytes(path.join(site, 'index.html'), renderGallery(template, cards));
    await saveBytes(path.join(site, 'README.md'), renderReadme(cards, publicUrl));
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
  const {positionals, values} = parseArgs({allowPositionals: true, options: {catalog: {type: 'string'}, selection: {type: 'string'}, 'site-url': {type: 'string'}}});
  if (positionals.length !== 1) throw Error('Usage: node viewer/stage-demo.mjs SITE [--catalog EXISTING_SITE] [--selection SELECTION.json] [--site-url HTTPS_URL]');
  const [directory] = positionals;
  const {models, bytes} = await stageDemo(process.cwd(), directory, {catalogDirectory: values.catalog, selectionFile: values.selection, siteUrl: values['site-url'],
    onProgress: (n, total, job) => console.log(n + '/' + total + ' ' + job)});
  console.log('Staged ' + models + ' models (' + (bytes / 1_000_000).toFixed(1) + ' MB) in ' + path.resolve(directory));
}

// Enable product family cards on an existing static preview catalog.
// Run from the repository root: node viewer/stage-catalog-families.mjs SITE
import {readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {confined, saveBytes} from '../skills/pc-part-reconstruction/scripts/files.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const stylesheet = '<link rel="stylesheet" href="/viewer/catalog-families.css">';
const script = '<script type="module" src="/viewer/catalog-families.js"></script>';

export async function stageCatalogFamilies(directory) {
  const site = await realpath(directory);
  if (site === await realpath(repository)) throw Error('Choose a separate preview directory');

  const pages = [];
  for (const name of ['index.html', 'regenerated.html']) {
    const file = await confined(site, name, false);
    const current = await readFile(file, 'utf8').catch(error => {
      if (name === 'regenerated.html' && error.code === 'ENOENT') return null;
      throw error;
    });
    if (current === null) continue;
    if (!current.includes('</head>') || !current.includes('</body>')) throw Error(name + ' is missing its head or body');
    let next = current;
    if (!current.includes(stylesheet)) next = next.replace('</head>', stylesheet + '\n</head>');
    if (!current.includes(script)) next = next.replace('</body>', script + '\n</body>');
    if (next !== current) pages.push({file, next});
  }

  for (const name of ['catalog-families.js', 'catalog-families.css', 'product-families.json']) {
    const file = 'viewer/' + name;
    await saveBytes(await confined(site, file, false), await readFile(new URL(name, import.meta.url)));
  }
  for (const {file, next} of pages) await saveBytes(file, next);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [site] = process.argv.slice(2);
  if (!site) throw Error('Usage: node viewer/stage-catalog-families.mjs SITE');
  await stageCatalogFamilies(site);
}

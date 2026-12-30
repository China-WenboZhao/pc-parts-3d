// Viewer tests: the loopback-only file server, the page's module graph and the interface panel data.
// Every model here is generated from synthetic standards and job models.
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, mkdir, writeFile, readFile, symlink, access, rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {HOST, DEFAULT_PORT, startViewer} from '../../../viewer/serve.mjs';
import {stageModel} from '../../../viewer/stage-models.mjs';
import {stageDemo} from '../../../viewer/stage-demo.mjs';
import {hash, save} from './files.mjs';
import {jobPath, href, indexInterfaces, interfaceAt, describeInterface} from '../../../viewer/model-index.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createLibrary, createJob, register, call, editJson, copyJob} from './test-fixture.mjs';
import {readGeometry, contactCentres} from './glb.mjs';
import {LAYOUT} from './paths.mjs';
import {STUDIO, studioEquirect, studioRadiance} from './render.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}
const repository = fileURLToPath(new URL('../../../', import.meta.url));
const viewerFile = name => path.join(repository, 'viewer', name);
const exists = file => access(file).then(() => true, () => false);

// A raw request with a 5-second timeout: the target goes on the wire unchanged, so '..' and percent escapes
// reach the server as written.
const request = (port, target, {method = 'GET', headers = {}} = {}) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('request timeout: ' + target)), 5000);
  const req = http.request({host: HOST, port, path: target, method, headers, agent: false}, res => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => { clearTimeout(timer); resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}); });
    res.on('error', e => { clearTimeout(timer); reject(e); });
  });
  req.on('error', e => { clearTimeout(timer); reject(e); }).end();
});
const withViewer = async (options, fn) => {
  const server = await startViewer({port: 0, ...options});
  try {
    return await fn(server.address().port, server);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
};

// The synthetic board, built by part_build in the OS temp folder: its model.glb and model.json. GLTFLoader in Node
// cannot decode an embedded image, so the test loader skips the photo textures.
const roots = await createLibrary(), built = await createJob(roots);
await register(roots.roots, built);
await call(roots.roots, 'part_build', {job: built});
const files = Object.fromEntries(await Promise.all([LAYOUT.glb, LAYOUT.model].map(async name => [name, await readFile(path.join(built, name))])));
// The served URL of a file in the synthetic job, by its job-relative path.
const JOB = 'jobs/motherboard/synthetic-board';
const jobUrl = relative => '/' + JOB + '/' + relative;

// A served root with a job, a hidden directory, an in-root symlink, two symlinks that leave the root,
// an x.html fixture for the script-capable-type test, and a g -> .git symlink for the dot-rule test.
// secret.txt sits next to the root, where '/../secret.txt' would land without the containment check.
// Its node_modules/ holds SYNTHETIC files: three/, the one package served, beside another package, a file in
// node_modules/ itself, a node_modules nested inside three/, and symlinks that lead from three/ or the root into
// the other package.
const base = await mkdtemp(path.join(tmpdir(), 'viewer-check-'));
const root = path.join(base, 'root'), outside = path.join(base, 'outside');
const job = path.join(root, ...JOB.split('/'));
await mkdir(path.join(job, LAYOUT.output), {recursive: true});
await mkdir(path.join(root, '.git'));
await mkdir(outside);
for (const name of [LAYOUT.glb, LAYOUT.model]) await writeFile(path.join(job, name), files[name]);
await writeFile(path.join(base, 'secret.txt'), 'SYNTHETIC secret next to the root');
await writeFile(path.join(outside, 'secret.txt'), 'SYNTHETIC secret outside the root');
await writeFile(path.join(root, '.git', 'config'), '[core]\n');
await writeFile(path.join(root, 'jobs', '.hidden'), 'hidden');
await symlink(path.join(job, LAYOUT.model), path.join(root, 'inside-link.json'));
await symlink(path.join(outside, 'secret.txt'), path.join(root, 'outside-link.txt'));
await symlink(outside, path.join(root, 'outside-dir'));
await writeFile(path.join(root, 'x.html'), '<p>SYNTHETIC</p>');
await symlink(path.join(root, '.git'), path.join(root, 'g'));
const modules = path.join(root, 'node_modules');
await mkdir(path.join(modules, 'three', 'build'), {recursive: true});
await mkdir(path.join(modules, 'three', 'node_modules', 'nested'), {recursive: true});
await mkdir(path.join(modules, 'other'), {recursive: true});
await writeFile(path.join(modules, 'three', 'build', 'three.module.js'), '// SYNTHETIC three.js stand-in\n');
await writeFile(path.join(modules, 'three', 'node_modules', 'nested', 'index.js'), '// SYNTHETIC secret nested package\n');
await writeFile(path.join(modules, 'other', 'index.js'), '// SYNTHETIC secret other package\n');
await writeFile(path.join(modules, 'other', 'package.json'), '{"name": "SYNTHETIC secret other package"}\n');
await writeFile(path.join(modules, 'README.txt'), 'SYNTHETIC secret in node_modules itself\n');
await symlink(path.join(modules, 'other', 'index.js'), path.join(modules, 'three', 'escape.js'));
await symlink(path.join(modules, 'other'), path.join(modules, 'three', 'other-dir'));
await symlink(path.join(modules, 'other', 'index.js'), path.join(root, 'package-link.js'));

try {
await test('Only explicitly selected jobs reach the public bundles, catalog, website and README', async () => {
  const input = path.join(base, 'catalog'), site = path.join(base, 'public-site');
  const prefix = JOB.replace('jobs/', 'models/'), source = path.join(input, prefix);
  await mkdir(path.join(source, LAYOUT.output), {recursive: true});
  const asset = await readFile(path.join(built, LAYOUT.asset));
  for (const [file, data] of Object.entries({...files, [LAYOUT.asset]: asset})) await writeFile(path.join(source, file), data);
  const entry = {prefix, model: hash(files[LAYOUT.glb]), asset: hash(asset), state: 'Preview', major: 0};
  const other = 'jobs/motherboard/local-only';
  await save(path.join(input, 'current-rebuilds.json'), {[JOB]: entry, [other]: {...entry, prefix: 'absent'}});
  const selectionFile = path.join(base, 'selection.json');
  await save(selectionFile, [JOB]);
  const options = {catalogDirectory: input, selectionFile, siteUrl: 'https://example.org/gallery'};
  const result = await stageDemo(repository, site, options);
  assert.equal(result.models, 1);
  assert.deepEqual(JSON.parse(await readFile(path.join(site, 'selection.json'))), [JOB]);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(site, 'current-rebuilds.json')))), [JOB]);
  const readme = await readFile(path.join(site, 'README.md'), 'utf8'), page = await readFile(path.join(site, 'index.html'), 'utf8');
  assert.ok(readme.includes('https://example.org/gallery/viewer/index.html?job=' + JOB));
  assert.ok(page.includes('viewer/index.html?job=' + JOB));
  assert.ok(!readme.includes(other) && !page.includes(other));
  const front = await readFile(path.join(built, 'resources/front.png'));
  const download = directory => readFile(path.join(directory, prefix, LAYOUT.glb + '.gz')).then(gunzipSync);
  const contract = JSON.parse(asset);
  const frontReceipt = contract.sources.find(s => s.id === 'front');
  assert.equal(frontReceipt.sha256, hash(front));
  assert.ok(contract.sources.every(s => !Object.hasOwn(s, 'license')));
  assert.deepEqual(await download(site), files[LAYOUT.glb]);
  assert.ok((await download(site)).includes(front));
  assert.equal(await exists(path.join(site, 'models/motherboard/local-only')), false);

  // Archived photo receipts must produce the same gallery model and preview as a current build.
  delete frontReceipt.sha256;
  frontReceipt.license = 'restricted';
  await save(path.join(source, LAYOUT.asset), contract);
  entry.asset = hash(await readFile(path.join(source, LAYOUT.asset)));
  await save(path.join(input, 'current-rebuilds.json'), {[JOB]: entry});
  const legacy = path.join(base, 'legacy-catalog');
  await stageDemo(root, legacy, options);
  assert.deepEqual(await download(legacy), files[LAYOUT.glb]);
  const legacyAsset = JSON.parse(await readFile(path.join(legacy, prefix, LAYOUT.asset)));
  assert.ok(legacyAsset.sources.every(s => !Object.hasOwn(s, 'license')));
  const preview = 'previews/motherboard--synthetic-board.png';
  assert.deepEqual(await readFile(path.join(site, preview)), await readFile(path.join(legacy, preview)));
});
await test('A static preview repairs missing bundle files, including in an existing job directory', async () => {
  const site = path.join(base, 'preview');
  const preview = path.join(site, JOB);
  const asset = await readFile(path.join(built, LAYOUT.asset));
  await writeFile(path.join(job, LAYOUT.asset), asset);
  const review = {verdict: 'ship', modelSha256: hash(files[LAYOUT.glb])};
  await save(path.join(job, LAYOUT.review), {reviews: [review]});
  await mkdir(path.join(preview, LAYOUT.output), {recursive: true});
  await writeFile(path.join(preview, LAYOUT.glb), files[LAYOUT.glb]);
  await stageModel(root, site, JOB);
  assert.deepEqual(await readFile(path.join(preview, LAYOUT.model)), files[LAYOUT.model]);
  assert.deepEqual(await readFile(path.join(preview, LAYOUT.asset)), asset);
  await save(path.join(job, LAYOUT.review), {reviews: [{...review, assetSha256: hash(asset)}]});
  const demo = path.join(base, 'models-preview');
  await stageModel(root, demo, JOB, {namespace: 'models'});
  assert.equal(await exists(path.join(demo, 'jobs')), false);
  assert.deepEqual(await readFile(path.join(demo, JOB.replace('jobs/', 'models/'), LAYOUT.glb)), files[LAYOUT.glb]);
  await writeFile(path.join(preview, LAYOUT.asset), '{}');
  await stageModel(root, site, JOB);
  assert.deepEqual(await readFile(path.join(preview, LAYOUT.asset)), asset);
  await writeFile(path.join(job, LAYOUT.asset), '{}');
  await assert.rejects(stageModel(root, site, JOB), /different contract/);
  assert.deepEqual(await readFile(path.join(preview, LAYOUT.asset)), asset);
});

await test('Static accessory bundles verify every signed file before switching and remove outdated downloads', async () => {
  const fixture = await copyJob(built, 'shipped-kit'), id = 'jobs/motherboard/shipped-kit';
  const repository = path.resolve(fixture, '../../..'), site = path.join(base, 'kit-preview'), target = path.join(site, id);
  await editJson(path.join(fixture, LAYOUT.part), p => {
    p.instances.find(i => i.id === 'FAN1').photoTop = true;
    p.accessories = [{id: 'fan-kit', label: 'Fan kit', members: ['FAN1']}];
  });
  await call(roots.roots, 'part_build', {job: fixture});
  const contractFile = path.join(fixture, LAYOUT.asset), reviewFile = path.join(fixture, LAYOUT.review);
  const asset = await readFile(contractFile), glb = await readFile(path.join(fixture, LAYOUT.glb)), [kit] = JSON.parse(asset).accessories;
  const childFile = path.join(fixture, kit.glb), child = await readFile(childFile);
  const review = {verdict: 'ship', modelSha256: hash(glb), issues: []};
  const sign = bytes => save(reviewFile, {reviews: [{...review, assetSha256: hash(bytes)}]});
  const stage = () => stageModel(repository, site, id);
  await save(reviewFile, {reviews: [review]});
  await assert.rejects(stage(), /shipped review of its accessory contract/);
  await sign(asset);
  await stage();
  const publicSite = path.join(base, 'public-kit'), selectionFile = path.join(base, 'kit-selection.json');
  await save(selectionFile, [id]);
  await stageDemo(repository, publicSite, {selectionFile});
  const publicRoot = path.join(publicSite, id.replace('jobs/', 'models/'));
  const publicChild = gunzipSync(await readFile(path.join(publicRoot, kit.glb + '.gz')));
  const publicAsset = JSON.parse(await readFile(path.join(publicRoot, LAYOUT.asset)));
  assert.equal(publicAsset.accessories[0].sha256, hash(publicChild));
  assert.deepEqual(publicChild, child);
  assert.ok(publicChild.includes(await readFile(path.join(fixture, 'resources/front.png'))));
  await withViewer({root: site}, async port => {
    const response = await request(port, '/' + id + '/' + kit.glb);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, child);
    assert.match(response.headers['content-type'], /model\/gltf-binary/);
    assert.ok(readGeometry(response.body).byName.has('interface:FAN1'));
    assert.equal(readGeometry((await request(port, '/' + id + '/' + LAYOUT.glb)).body).byName.has('interface:FAN1'), false);
  });
  const stagedChild = path.join(target, kit.glb);
  await rm(stagedChild);
  await stage();
  assert.deepEqual(await readFile(stagedChild), child);
  await writeFile(childFile, Buffer.from('unreviewed'));
  await assert.rejects(stage(), /differs from its assembly contract/);
  await rm(childFile);
  await assert.rejects(stage(), {code: 'ENOENT'});
  assert.deepEqual(await readFile(stagedChild), child);
  await writeFile(childFile, child);
  const tampered = JSON.parse(asset);
  tampered.accessories[0].glb = 'output/../job.json';
  await save(contractFile, tampered);
  await sign(await readFile(contractFile));
  await assert.rejects(stage(), /invalid accessory GLB path/);
  assert.deepEqual(await readFile(path.join(target, LAYOUT.asset)), asset);
  await writeFile(contractFile, asset);
  await sign(asset);
  await editJson(path.join(fixture, LAYOUT.part), p => {delete p.accessories;});
  await assert.rejects(stage(), /current build/);
  await call(roots.roots, 'part_build', {job: fixture});
  await save(reviewFile, {reviews: [{verdict: 'ship', modelSha256: hash(await readFile(path.join(fixture, LAYOUT.glb))), assetSha256: hash(await readFile(contractFile))}]});
  await stage();
  await withViewer({root: site}, async port => {
    assert.equal((await request(port, '/' + id + '/' + kit.glb)).status, 404);
  });
});

await test('The viewer listens on 127.0.0.1 only, ignores a host option and has no wildcard bind in its source', async () => {
  assert.equal(HOST, '127.0.0.1');
  assert.equal(DEFAULT_PORT, 5181);
  await withViewer({host: '192.0.2.1'}, async (port, server) => {
    assert.equal(server.address().address, '127.0.0.1');
    assert.equal(server.address().family, 'IPv4');
    assert.ok(port > 0);
  });
  const source = await readFile(viewerFile('serve.mjs'), 'utf8');
  assert.doesNotMatch(source, /0\.0\.0\.0|::|--host|process\.env/);
  assert.match(source, /\.listen\(port, HOST, resolve\)/);
  await assert.rejects(startViewer({port: 70000}), /Port must be an integer from 0 to 65535/);
});

await test('node viewer/serve.mjs <port> prints a loopback URL', async () => {
  const child = spawn(process.execPath, [viewerFile('serve.mjs'), '0'], {stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const line = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error('serve.mjs startup timeout')); }, 5000);
      let text = '';
      child.stdout.on('data', chunk => {
        text += chunk;
        if (text.includes('\n')) { clearTimeout(timer); resolve(text.split('\n')[0]); }
      });
      child.once('exit', code => { clearTimeout(timer); reject(Error('serve.mjs exited with ' + code)); });
    });
    assert.match(line, /^Viewer listening on http:\/\/127\.0\.0\.1:\d+\/viewer\/\?job=<repository-relative job path>$/);
    const port = Number(line.match(/:(\d+)\//)[1]);
    assert.equal((await request(port, '/viewer/')).status, 200);
  } finally {
    child.kill();
  }
});

await test('The page, its scripts and three.js from node_modules/three are served from the repository, and HEAD has no body', async () => {
  await withViewer({}, async port => {
    // '/' and '/?job=...' redirect to /viewer/ keeping the query string.
    for (const [target, loc] of [['/', '/viewer/'], ['/?job=' + JOB, '/viewer/?job=' + JOB]]) {
      const redir = await request(port, target);
      assert.equal(redir.status, 302, target);
      assert.equal(redir.headers.location, loc, target);
    }
    for (const target of ['/viewer/', '/viewer/index.html', '/viewer/?job=' + JOB]) {
      const page = await request(port, target);
      assert.equal(page.status, 200, target);
      assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
      assert.match(page.body.toString('utf8'), /<script type="importmap">/);
    }
    for (const target of ['/viewer/app.js', '/viewer/model-index.js', '/skills/pc-part-reconstruction/scripts/paths.mjs', '/skills/pc-part-reconstruction/scripts/render.mjs', '/node_modules/three/build/three.module.js', '/node_modules/three/build/three.core.js', '/node_modules/three/examples/jsm/loaders/GLTFLoader.js']) {
      const script = await request(port, target);
      assert.equal(script.status, 200, target);
      assert.equal(script.headers['content-type'], 'text/javascript; charset=utf-8');
      assert.equal(script.headers['x-content-type-options'], 'nosniff');
      assert.equal(script.headers['cross-origin-resource-policy'], 'same-origin');
    }
    const head = await request(port, '/viewer/index.html', {method: 'HEAD'});
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(head.body.length, 0);
  });
});

await test('A job output/model.json and its GLB are served byte for byte, and so is a symlink that stays inside the root', async () => {
  await withViewer({root}, async port => {
    const glb = await request(port, jobUrl(LAYOUT.glb));
    assert.equal(glb.status, 200);
    assert.equal(glb.headers['content-type'], 'model/gltf-binary');
    assert.ok(glb.body.equals(files[LAYOUT.glb]));
    const descriptor = await request(port, jobUrl(LAYOUT.model));
    assert.equal(descriptor.headers['content-type'], 'application/json; charset=utf-8');
    // The viewer loads the job's LAYOUT.glb and refuses a model.json that names another file.
    assert.equal(JSON.parse(descriptor.body.toString('utf8')).glb, LAYOUT.glb);
    assert.deepEqual([LAYOUT.model, LAYOUT.glb], ['output/model.json', 'output/model.glb']);
    assert.ok((await request(port, '/inside-link.json')).body.equals(files[LAYOUT.model]));
    // Other .html files are served as text/plain to prevent same-origin script injection.
    const htm = await request(port, '/x.html');
    assert.equal(htm.status, 200);
    assert.equal(htm.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(htm.headers['x-content-type-options'], 'nosniff');
    assert.equal(htm.headers['cross-origin-resource-policy'], 'same-origin');
  });
});

await test('Traversal, encoded traversal, dot segments, bad escapes, directories and symlinks out of the root get 404', async () => {
  await withViewer({root}, async port => {
    const targets = ['/../secret.txt', '/jobs/../../secret.txt', '/%2e%2e/secret.txt', '/jobs/%2E%2E/%2e%2e/secret.txt', '/jobs/..%2f..%2fsecret.txt', '/%2fsecret.txt', '/jobs%5c..%5c..%5csecret.txt',
      '/.git/config', '/jobs/.hidden', '/.' + jobUrl(LAYOUT.model), '/outside-link.txt', '/outside-dir/secret.txt', '/jobs/%E0%A4%A', '/jobs/%00', '/jobs/', '/jobs/missing.glb',
      '/jobs%2f.hidden', '/jobs%2f..%2f.git/config', '/g/config'];
    for (const target of targets) {
      const response = await request(port, target);
      assert.equal(response.status, 404, target);
      assert.ok(!response.body.toString('utf8').includes('SYNTHETIC secret'), target);
    }
  });
});

await test('From node_modules/ only node_modules/three/ is served: another package, the folder itself, a nested node_modules and symlinks into another package get 404', async () => {
  await withViewer({root}, async port => {
    const served = await request(port, '/node_modules/three/build/three.module.js');
    assert.equal(served.status, 200);
    assert.equal(served.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(served.body.toString('utf8'), '// SYNTHETIC three.js stand-in\n');
    const targets = ['/node_modules/other/index.js', '/node_modules/other/package.json', '/node_modules/README.txt', '/node_modules/', '/node_modules/three',
      '/node_modules/three/node_modules/nested/index.js', '/node_modules/three/escape.js', '/node_modules/three/other-dir/index.js', '/package-link.js',
      '/node_modules/three/%2e%2e/other/index.js', '/node_modules/three/..%2fother%2findex.js', '/node_modules%2fother%2findex.js', '/NODE_MODULES/other/index.js',
      '/node_modules/THREE/build/three.module.js', '/jobs/node_modules/three/build/three.module.js'];
    for (const target of targets) {
      for (const method of ['GET', 'HEAD']) {
        const response = await request(port, target, {method});
        assert.equal(response.status, 404, method + ' ' + target);
        assert.ok(!response.body.toString('utf8').includes('SYNTHETIC secret'), target);
      }
    }
  });
  // The repository itself serves its installed three.js and nothing else under node_modules/.
  await withViewer({}, async port => {
    assert.equal((await request(port, '/node_modules/three/package.json')).status, 200);
    for (const target of ['/node_modules/.package-lock.json', '/node_modules/', '/node_modules/other/package.json']) assert.equal((await request(port, target)).status, 404, target);
  });
});

await test('Only GET and HEAD are allowed, and a foreign Host header is refused', async () => {
  await withViewer({root}, async port => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const response = await request(port, jobUrl(LAYOUT.model), {method});
      assert.equal(response.status, 405, method);
      assert.equal(response.headers.allow, 'GET, HEAD');
    }
    assert.equal((await request(port, jobUrl(LAYOUT.model), {headers: {Host: 'attacker.example:' + port}})).status, 403);
    assert.equal((await request(port, jobUrl(LAYOUT.model), {headers: {Host: '127.0.0.1:' + (port + 1)}})).status, 403);
    assert.equal((await request(port, jobUrl(LAYOUT.model), {headers: {Host: 'localhost:' + port}})).status, 200);
  });
});

await test('The import map resolves every module the page loads to a file under node_modules/three or the repository, with one three.js instance', async () => {
  const page = await readFile(viewerFile('index.html'), 'utf8');
  const importMap = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const imports = Object.fromEntries(Object.entries(importMap).map(([name, url]) =>
    [name, new URL(url, 'http://viewer.test/viewer/index.html').pathname]));
  for (const url of Object.values(importMap)) {
    assert.ok(new URL(url, 'http://viewer.test/demo/viewer/index.html').pathname.startsWith('/demo/node_modules/three/'));
  }
  assert.deepEqual(imports, {three: '/node_modules/three/build/three.module.js', 'three/addons/': '/node_modules/three/examples/jsm/'});
  // The URLs are the files the package's exports map gives Node for 'three' and 'three/addons/...'.
  assert.equal(fileURLToPath(import.meta.resolve('three')), path.join(repository, imports.three));
  assert.equal(fileURLToPath(import.meta.resolve('three/addons/loaders/GLTFLoader.js')), path.join(repository, imports['three/addons/'], 'loaders/GLTFLoader.js'));
  assert.match(page, /<script type="module" src="\.\/app\.js"><\/script>/);
  const resolve = (specifier, fromUrl) => {
    if (specifier === 'three') return imports.three;
    if (specifier.startsWith('three/addons/')) return imports['three/addons/'] + specifier.slice('three/addons/'.length);
    return new URL(specifier, 'http://viewer.test' + fromUrl).pathname;
  };
  const seen = new Set();
  const visit = async url => {
    if (seen.has(url)) return;
    seen.add(url);
    const file = path.join(repository, url);
    assert.ok(await exists(file), url);
    if (url === imports.three) return;
    for (const [, specifier] of (await readFile(file, 'utf8')).matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/gm)) await visit(resolve(specifier, url));
  };
  await visit('/viewer/app.js');
  assert.ok(['/viewer/model-index.js', '/skills/pc-part-reconstruction/scripts/paths.mjs', '/skills/pc-part-reconstruction/scripts/render.mjs', '/node_modules/three/examples/jsm/controls/OrbitControls.js', '/node_modules/three/examples/jsm/loaders/GLTFLoader.js', '/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js'].every(url => seen.has(url)));
  // Every module the page loads is one the server serves: under node_modules/ only three/.
  assert.deepEqual([...seen].filter(url => url.startsWith('/node_modules/') && !url.startsWith('/node_modules/three/')), []);
  assert.deepEqual([...seen].filter(url => url.endsWith('three.module.js')), [imports.three]);
});

await test("The page lights its scene with part_render's studio: the environment from the camera, Neutral tone mapping, metal edges in the base colour", async () => {
  const source = await readFile(viewerFile('app.js'), 'utf8'), patched = 'material.specularF90 = 1.0;';
  for (const needle of ['THREE.NeutralToneMapping', 'studioEquirect()', 'scene.environmentRotation.set(', "replaceAll('" + patched + "'"]) assert.ok(source.includes(needle), needle);
  assert.doesNotMatch(source, /Light\(|RoomEnvironment|ACESFilmic/);
  // The installed three.js still has the line the page replaces.
  assert.ok(THREE.ShaderChunk.lights_physical_fragment.includes(patched));
  // The map, in three.js's equirectangular layout, is the studio in camera space: 1 toward the camera, back behind it;
  // a diffuse face's cosine-weighted irradiance from it is the studioRadiance part_render shades with.
  const {width, height, data} = studioEquirect(), view = [0, 0, 1];
  const texel = d => data[(Math.floor((Math.asin(d[1]) / Math.PI + 0.5) * height) * width + Math.floor((Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5) * width)) * 4];
  assert.ok(Math.abs(texel([0, 0, 1]) - 1) < 0.02 && Math.abs(texel([0, 0, -1]) - STUDIO.back) < 0.02, 'front ' + texel([0, 0, 1]) + ', back ' + texel([0, 0, -1]));
  for (const normal of [[0, 0, 1], [0, 1, 0], [1, 0, 0], [-0.6, 0.48, 0.64], [0, -0.6, 0.8]]) {
    let sum = 0, weight = 0;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
      const lat = ((j + 0.5) / height - 0.5) * Math.PI, lon = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      const d = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)], c = Math.max(0, d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2]) * Math.cos(lat);
      sum += data[(j * width + i) * 4] * c;
      weight += c;
    }
    assert.ok(Math.abs(sum / weight - studioRadiance(normal, view, STUDIO.toward, 1)) < 0.01, 'irradiance at ' + normal);
  }
});

await test('The interface panel lists each interface with its contacts, matching the GLB the gates measure', async () => {
  const bytes = files[LAYOUT.glb];
  const loader = new GLTFLoader().register(() => ({name: 'node-skips-textures', loadTexture: () => Promise.resolve(null)}));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const interfaces = indexInterfaces(gltf.scene);
  assert.deepEqual([...interfaces.keys()].sort(), ['FAN1', 'JHDR1', 'MH_A', 'MH_C', 'REAR1', 'SOC1', 'TPM1']);
  const header = describeInterface('JHDR1', interfaces.get('JHDR1'));
  assert.deepEqual({...header, contacts: undefined}, {id: 'JHDR1', component: 'pin-header-2x5', matingRole: 'board_header', contactCount: 10, contacts: undefined});
  const measured = contactCentres(readGeometry(bytes), 'JHDR1').sort((a, b) => a.position - b.position);
  assert.deepEqual(header.contacts.map(c => c.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  header.contacts.forEach((c, i) => c.centreMm.forEach((v, axis) => assert.ok(Math.abs(v - measured[i].center[axis] * 1000) < 1e-6, 'JHDR1 contact ' + c.position)));
  assert.equal(describeInterface('FAN1', interfaces.get('FAN1')).contactCount, 4);
  assert.deepEqual(describeInterface('MH_A', interfaces.get('MH_A')), {id: 'MH_A', component: 'mount-pad', matingRole: 'mount', contactCount: 0, contacts: []});
  assert.equal(interfaceAt(interfaces.get('JHDR1').contacts[3], interfaces), 'JHDR1');
  assert.equal(interfaceAt(gltf.scene, interfaces), null);
});

await test('Viewer job paths are repository-relative, and their URLs are percent-encoded per segment', async () => {
  assert.equal(jobPath(JOB + '/'), JOB);
  for (const value of ['', ' ', '/etc/passwd', '../secret', 'jobs/../secret', 'jobs/./x', 'jobs/.git', 'jobs//x', 'C:\\jobs', 'http://example.com/x', 'a\\b', null, 42]) assert.equal(jobPath(value), null, String(value));
  assert.equal(href('jobs/a b/model#1.glb'), '/jobs/a%20b/model%231.glb');
  assert.equal(new URL(href('models/fan/demo/output/model.glb').slice(1), 'https://viewer.test/demo/').pathname,
    '/demo/models/fan/demo/output/model.glb');
});

console.log(passed + ' viewer tests passed; every model is generated from synthetic standards and job models.');

} finally {
  await Promise.allSettled([
    rm(base, {recursive: true, force: true}),
    rm(roots.root, {recursive: true, force: true}),
  ]);
}

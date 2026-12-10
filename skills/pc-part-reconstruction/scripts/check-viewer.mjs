// Viewer tests: the loopback-only file server, the page's module graph and the interface panel data.
// Every model here is generated from synthetic standards and job models.
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, mkdir, writeFile, readFile, symlink, access, rm} from 'node:fs/promises';
import {spawn, execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {HOST, DEFAULT_PORT, startViewer} from '../../../viewer/serve.mjs';
import {jobPath, href, indexInterfaces, interfaceAt, describeInterface} from '../../../viewer/model-index.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createLibrary, fixtureComponents, syntheticPart, tempRoot, SYNTHETIC_RECEIPTS} from './test-library-fixture.mjs';
import {generate} from '../generators/motherboard/generate.mjs';
import {readGeometry, contactCentres} from './glb-reader.mjs';
import {LAYOUT} from './paths.mjs';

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

const roots = await createLibrary();
const files = await generate({part: syntheticPart(), partSha256: 'f'.repeat(64), layout: LAYOUT, sources: SYNTHETIC_RECEIPTS, components: await fixtureComponents(roots)});
// The served URL of a file in the demo job, by its job-relative path.
const jobUrl = relative => '/demo/motherboard/synthetic-board/' + relative;

// A served root with a job, a hidden directory, an in-root symlink, two symlinks that leave the root,
// an x.html fixture for the script-capable-type test, and a g -> .git symlink for the dot-rule test.
// secret.txt sits next to the root, where '/../secret.txt' would land without the containment check.
// Its node_modules/ holds SYNTHETIC files: three/, the one package served, beside another package, a file in
// node_modules/ itself, a node_modules nested inside three/, and symlinks that lead from three/ or the root into
// the other package.
const base = await mkdtemp(path.join(tmpdir(), 'viewer-check-'));
const root = path.join(base, 'root'), outside = path.join(base, 'outside');
const job = path.join(root, 'demo', 'motherboard', 'synthetic-board');
await mkdir(path.join(job, LAYOUT.output), {recursive: true});
await mkdir(path.join(root, '.git'));
await mkdir(outside);
for (const name of [LAYOUT.glb, LAYOUT.model]) await writeFile(path.join(job, name), files[name]);
await writeFile(path.join(base, 'secret.txt'), 'SYNTHETIC secret next to the root');
await writeFile(path.join(outside, 'secret.txt'), 'SYNTHETIC secret outside the root');
await writeFile(path.join(root, '.git', 'config'), '[core]\n');
await writeFile(path.join(root, 'demo', '.hidden'), 'hidden');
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
    for (const [target, loc] of [['/', '/viewer/'], ['/?job=demo/motherboard/synthetic-board', '/viewer/?job=demo/motherboard/synthetic-board']]) {
      const redir = await request(port, target);
      assert.equal(redir.status, 302, target);
      assert.equal(redir.headers.location, loc, target);
    }
    for (const target of ['/viewer/', '/viewer/index.html', '/viewer/?job=demo/motherboard/synthetic-board']) {
      const page = await request(port, target);
      assert.equal(page.status, 200, target);
      assert.equal(page.headers['content-type'], 'text/html; charset=utf-8');
      assert.match(page.body.toString('utf8'), /<script type="importmap">/);
    }
    for (const target of ['/viewer/app.js', '/viewer/model-index.js', '/skills/pc-part-reconstruction/scripts/paths.mjs', '/node_modules/three/build/three.module.js', '/node_modules/three/build/three.core.js', '/node_modules/three/examples/jsm/loaders/GLTFLoader.js']) {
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
    const targets = ['/../secret.txt', '/demo/../../secret.txt', '/%2e%2e/secret.txt', '/demo/%2E%2E/%2e%2e/secret.txt', '/demo/..%2f..%2fsecret.txt', '/%2fsecret.txt', '/demo%5c..%5c..%5csecret.txt',
      '/.git/config', '/demo/.hidden', '/.' + jobUrl(LAYOUT.model), '/outside-link.txt', '/outside-dir/secret.txt', '/demo/%E0%A4%A', '/demo/%00', '/demo/', '/demo/missing.glb',
      '/demo%2f.hidden', '/demo%2f..%2f.git/config', '/g/config'];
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
      '/node_modules/THREE/build/three.module.js', '/demo/node_modules/three/build/three.module.js'];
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
  const imports = JSON.parse(page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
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
  assert.ok(['/viewer/model-index.js', '/skills/pc-part-reconstruction/scripts/paths.mjs', '/node_modules/three/examples/jsm/controls/OrbitControls.js', '/node_modules/three/examples/jsm/environments/RoomEnvironment.js', '/node_modules/three/examples/jsm/loaders/GLTFLoader.js', '/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js'].every(url => seen.has(url)));
  // Every module the page loads is one the server serves: under node_modules/ only three/.
  assert.deepEqual([...seen].filter(url => url.startsWith('/node_modules/') && !url.startsWith('/node_modules/three/')), []);
  assert.deepEqual([...seen].filter(url => url.endsWith('three.module.js')), [imports.three]);
});

await test('The interface panel lists each interface with its contacts, matching the GLB the gates measure', async () => {
  const bytes = files[LAYOUT.glb];
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const interfaces = indexInterfaces(gltf.scene);
  assert.deepEqual([...interfaces.keys()], ['FAN1', 'JHDR1', 'MH1', 'MH2']);
  const header = describeInterface('JHDR1', interfaces.get('JHDR1'));
  assert.deepEqual({...header, contacts: undefined}, {id: 'JHDR1', component: 'pin-header-2x5', matingRole: 'board_header', contactCount: 10, contacts: undefined});
  const measured = contactCentres(readGeometry(bytes), 'JHDR1').sort((a, b) => a.position - b.position);
  assert.deepEqual(header.contacts.map(c => c.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  header.contacts.forEach((c, i) => c.centreMm.forEach((v, axis) => assert.ok(Math.abs(v - measured[i].center[axis] * 1000) < 1e-6, 'JHDR1 contact ' + c.position)));
  assert.equal(describeInterface('FAN1', interfaces.get('FAN1')).contactCount, 4);
  assert.deepEqual(describeInterface('MH1', interfaces.get('MH1')), {id: 'MH1', component: 'mount-pad', matingRole: 'mount', contactCount: 0, contacts: []});
  assert.equal(interfaceAt(interfaces.get('JHDR1').contacts[3], interfaces), 'JHDR1');
  assert.equal(interfaceAt(gltf.scene, interfaces), null);
});

await test('Viewer job paths are repository-relative, and their URLs are percent-encoded per segment', async () => {
  assert.equal(jobPath('demo/motherboard/synthetic-board/'), 'demo/motherboard/synthetic-board');
  for (const value of ['', ' ', '/etc/passwd', '../secret', 'demo/../secret', 'demo/./x', 'demo/.git', 'demo//x', 'C:\\jobs', 'http://example.com/x', 'a\\b', null, 42]) assert.equal(jobPath(value), null, String(value));
  assert.equal(href('demo/a b/model#1.glb'), '/demo/a%20b/model%231.glb');
});

await test('The demo command releases a synthetic job that the viewer serves, and it never overwrites one', async () => {
  // In the repository's tmp/, so the demo job's models resolve '#kernel/1/...' and three.js.
  const demoRoot = await tempRoot('viewer-demo-');
  const script = path.join(repository, 'skills', 'pc-part-reconstruction', 'scripts', 'demo-library-job.mjs');
  const out = execFileSync(process.execPath, [script, demoRoot], {encoding: 'utf8'});
  assert.match(out, /^Released SYNTHETIC demo job demo\/motherboard\/synthetic-board with interfaces JHDR1, FAN1, MH1, MH2$/m);
  assert.match(out, /^View it: node viewer\/serve\.mjs 5181, then open http:\/\/127\.0\.0\.1:5181\/viewer\/\?job=demo\/motherboard\/synthetic-board$/m);
  await withViewer({root: demoRoot}, async port => {
    const descriptor = JSON.parse((await request(port, jobUrl(LAYOUT.model))).body.toString('utf8'));
    const glb = await request(port, href('demo/motherboard/synthetic-board/' + descriptor.glb));
    assert.equal(glb.status, 200);
    const gltf = await new GLTFLoader().parseAsync(glb.body.buffer.slice(glb.body.byteOffset, glb.body.byteOffset + glb.body.byteLength), '');
    assert.deepEqual([...indexInterfaces(gltf.scene).keys()], ['FAN1', 'JHDR1', 'MH1', 'MH2']);
  });
  let status = 0, stderr = '';
  try {
    execFileSync(process.execPath, [script, demoRoot], {encoding: 'utf8', stdio: 'pipe'});
  } catch (e) {
    status = e.status;
    stderr = e.stderr;
  }
  assert.equal(status, 1);
  assert.match(stderr, /^demo\/motherboard\/synthetic-board already exists under .+; remove that directory to regenerate it$/m);
});

console.log(passed + ' viewer tests passed; every model is generated from synthetic standards and job models.');

} finally {
  await Promise.allSettled([
    rm(base, {recursive: true, force: true}),
    rm(roots.root, {recursive: true, force: true}),
  ]);
}

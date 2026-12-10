#!/usr/bin/env node
// Local viewer server: serves repository files to a browser on this machine only.
// Policy: listens on 127.0.0.1 (hard-coded, no host option), GET and HEAD only, and serves only regular files
// whose real path is inside the repository root with no dot-prefixed path segment. From node_modules/ it serves
// only node_modules/three/, the three.js the page's import map names. Everything else gets 404.
// DNS-rebinding guard: refuses foreign Host headers and connections not on the loopback socket.
// Script-capable types (HTML, SVG) are served as text/plain except viewer/index.html.
// Usage: node viewer/serve.mjs [port], default 5181, then open http://127.0.0.1:<port>/viewer/?job=<job path>
import http from 'node:http';
import {realpath, open} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 5181;
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

// Script-capable types are served as text/plain so a downloaded reference page on the same origin cannot
// run scripts. viewer/index.html is the one exception: it is served as text/html (checked by realpath).
const MIME = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.html': 'text/plain; charset=utf-8', '.htm': 'text/plain; charset=utf-8', '.svg': 'text/plain; charset=utf-8'
};
const VIEWER_INDEX = path.join('viewer', 'index.html');

// Security headers on every response.
const SECURITY = {'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin'};

// The decoded path segments of a raw request target, or null when it must not be served.
// Encoded slashes (%2f), backslashes (%5c) and NULs decoded inside a segment are refused here so they
// never reach the filesystem. Dot-prefixed segments (.., ., .git, .claude) are also refused.
function segmentsOf(target) {
  if (typeof target !== 'string' || !target.startsWith('/')) return null;
  const segments = [];
  for (const part of target.split(/[?#]/)[0].split('/').slice(1)) {
    let segment;
    try {
      segment = decodeURIComponent(part);
    } catch {
      return null;
    }
    if (segment.startsWith('.') || /[\\/\0]/.test(segment)) return null;
    segments.push(segment);
  }
  return segments;
}

// The one package served from node_modules/: three.js, for the import map. A path with any other node_modules
// segment (the folder itself, another package, or a node_modules nested anywhere) is refused. It is checked on the
// requested segments and again on the resolved real path, so a symlink cannot lead into another package. The
// node_modules name is compared without case, for case-insensitive file systems; the package name must match exactly.
const SERVED_PACKAGE = 'three';
function packageAllowed(segments) {
  const found = segments.flatMap((segment, index) => (segment.toLowerCase() === 'node_modules' ? [index] : []));
  if (!found.length) return true;
  return found.length === 1 && found[0] === 0 && segments[1] === SERVED_PACKAGE && segments.length > 2;
}

// An HTTP server for files under root. Tests pass their own root; the command line serves the repository.
export async function createViewerServer({root = repositoryRoot} = {}) {
  const realRoot = await realpath(root);
  const server = http.createServer(async (req, res) => {
    const refuse = (status, headers = {}) => {
      res.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8', ...SECURITY, ...headers});
      res.end(req.method === 'HEAD' ? undefined : String(status));
    };
    // Socket backstop: refuse connections not arriving on the loopback address, however the server was bound.
    // Node may report the IPv4-mapped form for a dual-stack socket; strip that prefix before comparing.
    const local = (req.socket.localAddress ?? '').replace(/^:{2}ffff:/i, '');
    if (local !== HOST) return refuse(403);
    const port = server.address()?.port;
    if (req.headers.host !== HOST + ':' + port && req.headers.host !== 'localhost:' + port) return refuse(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405, {Allow: 'GET, HEAD'});
    const segments = segmentsOf(req.url);
    if (!segments || !packageAllowed(segments)) return refuse(404);
    const relative = segments.join('/');
    // '/' redirects to '/viewer/', preserving any query string so ?job= and ?interface= survive.
    if (relative === '') {
      const rawQuery = req.url.includes('?') ? '?' + req.url.slice(req.url.indexOf('?') + 1) : '';
      res.writeHead(302, {'Location': '/viewer/' + rawQuery, ...SECURITY});
      return res.end();
    }
    const wanted = relative === 'viewer/' ? VIEWER_INDEX : relative;
    // Dot rule on the resolved path: an in-root symlink to a dot directory (e.g. g -> .git) would otherwise
    // expose it, since realpath resolves the symlink before we check the segments of the resulting path.
    let file, handle, rel;
    try {
      file = await realpath(path.join(realRoot, wanted));
      if (!file.startsWith(realRoot + path.sep)) return refuse(404);
      rel = path.relative(realRoot, file);
      if (rel.split(path.sep).some(s => s.startsWith('.'))) return refuse(404);
      if (!packageAllowed(rel.split(path.sep))) return refuse(404);
      handle = await open(file);
      const st = await handle.stat();
      if (!st.isFile()) { await handle.close(); return refuse(404); }
    } catch {
      if (handle) await handle.close().catch(() => {});
      return refuse(404);
    }
    const isViewerIndex = rel === VIEWER_INDEX;
    const mime = isViewerIndex ? 'text/html; charset=utf-8' : (MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
    res.writeHead(200, {'Content-Type': mime, 'Cache-Control': 'no-cache', ...SECURITY});
    if (req.method === 'HEAD') { await handle.close(); return res.end(); }
    const stream = handle.createReadStream();
    stream.on('close', () => handle.close().catch(() => {}));
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
  return server;
}

// Listen on 127.0.0.1 only. Port 0 picks a free port, which tests use.
export async function startViewer({port = DEFAULT_PORT, root} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Port must be an integer from 0 to 65535');
  const server = await createViewerServer({root});
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, HOST, resolve));
  return server;
}

const isMain = process.argv[1] && (await realpath(process.argv[1]).catch(() => null)) === (await realpath(fileURLToPath(import.meta.url)));
if (isMain) {
  const server = await startViewer({port: process.argv[2] === undefined ? DEFAULT_PORT : Number(process.argv[2])});
  const {address, port} = server.address();
  console.log('Viewer listening on http://' + address + ':' + port + '/viewer/?job=<repository-relative job path>');
}

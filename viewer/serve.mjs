#!/usr/bin/env node
// Local viewer server: serves repository files to a browser on this machine only.
// Policy: listens on 127.0.0.1 (hard-coded, no host option), GET and HEAD only, and serves only regular files
// whose real path is inside the repository root. Everything else gets 404. It also refuses foreign Host
// headers (DNS rebinding) and any path segment that starts with a dot (.., ., .git, .claude).
// Usage: node viewer/serve.mjs [port], default 5181, then open http://127.0.0.1:<port>/viewer/?job=<job path>
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 5181;
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'
};

// The decoded path segments of a raw request target, or null when it must not be served.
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

// An HTTP server for files under root. Tests pass their own root; the command line serves the repository.
export async function createViewerServer({root = repositoryRoot} = {}) {
  const realRoot = await realpath(root);
  const server = http.createServer(async (req, res) => {
    const refuse = (status, headers = {}) => {
      res.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8', ...headers});
      res.end(req.method === 'HEAD' ? undefined : String(status));
    };
    const port = server.address()?.port;
    if (req.headers.host !== HOST + ':' + port && req.headers.host !== 'localhost:' + port) return refuse(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405, {Allow: 'GET, HEAD'});
    const segments = segmentsOf(req.url);
    if (!segments) return refuse(404);
    const relative = segments.join('/');
    const wanted = relative === '' || relative === 'viewer/' ? 'viewer/index.html' : relative;
    let file;
    try {
      file = await realpath(path.join(realRoot, wanted));
      if (!file.startsWith(realRoot + path.sep) || !(await stat(file)).isFile()) return refuse(404);
    } catch {
      return refuse(404);
    }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'});
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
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

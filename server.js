// The public demo of Shipkeep. No dependency: Node's HTTP server, the files of public/ read once at
// start, and a status route that says which container answered.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

/** Checks release.json, so that a mistake fails the build's health check and never goes live. */
export function parseRelease(text) {
  const release = JSON.parse(text);
  const { number, title } = release;
  if (!Number.isInteger(number) || number < 1) throw new Error('release.json: number must be 1 or more');
  if (typeof title !== 'string' || !title.trim() || title.length > 80)
    throw new Error('release.json: title must be 1 to 80 characters');
  return { number, title: title.trim() };
}

/** Every file of public/, read once: an address can name nothing else. */
async function publicFiles(directory) {
  const files = new Map();
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const type = TYPES[extname(path)];
    if (!type) throw new Error(`public/${relative(directory, path)}: no content type for this file`);
    const body = await readFile(path);
    const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 22)}"`;
    files.set(`/${relative(directory, path).split(sep).join('/')}`, { body, type, etag });
  }
  files.set('/', files.get('/index.html'));
  return files;
}

export async function createApp({ root = new URL('.', import.meta.url), now = Date.now } = {}) {
  const release = parseRelease(await readFile(new URL('release.json', root), 'utf8'));
  const files = await publicFiles(fileURLToPath(new URL('public/', root)));
  const startedAt = now();
  const instance = hostname().slice(0, 12);
  let served = 0;
  let stopping = false;

  const server = createServer((request, response) => {
    const send = (status, headers = {}, body) => {
      response.writeHead(status, { ...HEADERS, ...headers });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const json = (status, value) =>
      send(
        status,
        { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        JSON.stringify(value),
      );

    if (request.method !== 'GET' && request.method !== 'HEAD')
      return send(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain' }, 'Method not allowed\n');
    const path = (request.url ?? '/').split('?', 1)[0];

    if (path === '/health') return json(stopping ? 503 : 200, { status: stopping ? 'stopping' : 'ok' });
    if (path === '/api/status') {
      served += 1;
      return json(200, {
        instance,
        release,
        uptimeSeconds: Math.max(0, Math.floor((now() - startedAt) / 1000)),
        served,
        memoryBytes: process.memoryUsage().rss,
      });
    }

    const file = files.get(path);
    if (!file) return send(404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found\n');
    const caching = /\.(woff2|webp|png|ico)$/.test(path) ? 'public, max-age=604800' : 'no-cache';
    if (request.headers['if-none-match'] === file.etag)
      return send(304, { ETag: file.etag, 'Cache-Control': caching });
    return send(200, { 'Content-Type': file.type, 'Cache-Control': caching, ETag: file.etag }, file.body);
  });

  return {
    server,
    release,
    /** Stops taking traffic, then lets the requests under way finish. */
    stop: () =>
      new Promise((resolve) => {
        stopping = true;
        server.close(() => resolve());
        server.closeIdleConnections();
      }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  const app = await createApp();
  app.server.listen(port, () => console.log(`release ${app.release.number} listening on ${port}`));
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => {
      console.log(`${signal}: finishing the requests under way`);
      app.stop().then(() => process.exit(0));
    });
}

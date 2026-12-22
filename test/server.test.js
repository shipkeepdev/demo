import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';

import { createApp, parseRelease } from '../server.js';

let app;
let base;
before(async () => {
  app = await createApp();
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => app.stop());

test('serves the page with a strict content policy', async () => {
  const response = await fetch(`${base}/?from=mail`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  const page = await response.text();
  assert.match(page, /sponsored by <a href="https:\/\/enzonic\.com" rel="noopener"><img src="\/enzonic\.svg"[^>]*>Enzonic<\/a>/);
  // The policy refuses inline code and styles: the page has none.
  assert.doesNotMatch(page, /<style|style="|<script(?![^>]*\ssrc=)|\son[a-z]+="/i);
});

test('says which container answered, and counts what it served', async () => {
  const first = await (await fetch(`${base}/api/status`)).json();
  const second = await (await fetch(`${base}/api/status`)).json();
  assert.deepEqual(first.release, app.release);
  assert.equal(second.served, first.served + 1);
  assert.equal(second.instance, first.instance);
  assert.ok(first.memoryBytes > 0);
});

test('serves every file the page and its styles ask for', async () => {
  const page = await (await fetch(base)).text();
  const asked = [...page.matchAll(/(?:href|src)="(\/[^"#]*)"/g)].map(([, path]) => path);
  for (const [, path] of (await (await fetch(`${base}/demo.css`)).text()).matchAll(/url\((\/[^)]+)\)/g))
    asked.push(path);
  // The scene's pictures are asked by its script.
  asked.push('/ship/outline.webp', ...['dusk', 'day'].flatMap((theme) => ['', '-cargo', '-sky'].map((part) => `/ship/${theme}${part}.webp`)));
  assert.ok(asked.length > 10);
  for (const path of new Set(asked)) assert.equal((await fetch(base + path)).status, 200, path);
});

test('answers 304 to a known file, 404 to any other path, 405 to a write', async () => {
  const { headers } = await fetch(`${base}/demo.css`);
  const again = await fetch(`${base}/demo.css`, { headers: { 'If-None-Match': headers.get('etag') } });
  assert.equal(again.status, 304);
  for (const path of ['/release.json', '/../server.js', '/%2e%2e/server.js', '/public/app.js', '/nope'])
    assert.equal((await fetch(base + path)).status, 404, path);
  assert.equal((await fetch(base, { method: 'POST', body: 'x' })).status, 405);
});

test('gives the log of releases, the last one being this one', async () => {
  const log = await (await fetch(`${base}/api/log`)).json();
  assert.equal(log.at(-1).number, app.release.number);
  assert.equal(log.at(-1).title, app.release.title);
});

test('refuses a release file that would show nonsense', () => {
  const one = { number: 1, title: ' One ', date: '2026-12-21' };
  const file = (...log) => JSON.stringify({ log });
  assert.deepEqual(parseRelease(file(one, { ...one, number: 2, title: 'Two' })).release, { number: 2, title: 'Two' });
  for (const text of [
    '{}',
    'no',
    file(),
    file({ ...one, number: 2 }),
    file(one, one),
    file({ ...one, title: ' ' }),
    file({ ...one, title: 'x'.repeat(81) }),
    file({ ...one, date: 'yesterday' }),
    file({ ...one, date: '2026-13-41' }),
  ])
    assert.throws(() => parseRelease(text), text);
});

test('stops: the health check fails first, and no connection is taken any more', async () => {
  const other = await createApp();
  other.server.listen(0, '127.0.0.1');
  await once(other.server, 'listening');
  const url = `http://127.0.0.1:${other.server.address().port}`;
  assert.equal((await fetch(`${url}/health`)).status, 200);
  await other.stop();
  await assert.rejects(fetch(`${url}/health`));
});

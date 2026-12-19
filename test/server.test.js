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
  assert.match(page, /sponsored by <a href="https:\/\/enzonic\.com" rel="noopener">Enzonic<\/a>/);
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
  for (const sheet of ['/site.css', '/demo.css'])
    for (const [, path] of (await (await fetch(base + sheet)).text()).matchAll(/url\((\/[^)]+)\)/g))
      // The landing page's service logos are in its stylesheet, and on no element of this page.
      if (!path.startsWith('/logos/')) asked.push(path);
  assert.ok(asked.length > 10);
  for (const path of new Set(asked)) assert.equal((await fetch(base + path)).status, 200, path);
});

test('answers 304 to a known file, 404 to any other path, 405 to a write', async () => {
  const { headers } = await fetch(`${base}/site.css`);
  const again = await fetch(`${base}/site.css`, { headers: { 'If-None-Match': headers.get('etag') } });
  assert.equal(again.status, 304);
  for (const path of ['/release.json', '/../server.js', '/%2e%2e/server.js', '/public/app.js', '/nope'])
    assert.equal((await fetch(base + path)).status, 404, path);
  assert.equal((await fetch(base, { method: 'POST', body: 'x' })).status, 405);
});

test('refuses a release file that would show nonsense', () => {
  assert.deepEqual(parseRelease('{"number":2,"title":" Two "}'), { number: 2, title: 'Two' });
  for (const text of ['{}', '{"number":0,"title":"x"}', '{"number":1,"title":" "}', `{"number":1,"title":"${'x'.repeat(81)}"}`, 'no'])
    assert.throws(() => parseRelease(text));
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

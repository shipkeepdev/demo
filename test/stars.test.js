import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp, starReader } from '../server.js';

test('the counter only reads Shipkeep, shares a cold lookup and refreshes after ten minutes', async () => {
  let calls = 0;
  let ms = 0;
  const stars = starReader(async (url, options) => {
    assert.equal(url, 'https://api.github.com/repos/shipkeepdev/shipkeep');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal);
    return Response.json({ stargazers_count: calls++ });
  }, () => ms);
  assert.deepEqual(await Promise.all([stars(), stars(), stars()]), [0, 0, 0]);
  ms = 599999;
  assert.equal(await stars(), 0);
  ms++;
  assert.equal(await stars(), 1);
  assert.equal(calls, 2);
});

test('a failed refresh hides the number, backs off and recovers', async () => {
  let ms = 0;
  let calls = 0;
  const stars = starReader(async () => {
    calls++;
    if (calls === 1) throw new Error('offline');
    if (calls === 2) return new Response('rate limited', { status: 403 });
    return Response.json({ stargazers_count: 73 });
  }, () => ms);
  assert.equal(await stars(), null);
  assert.equal(await stars(), null);
  assert.equal(calls, 1);
  ms += 60000;
  assert.equal(await stars(), null);
  ms += 60000;
  assert.equal(await stars(), 73);
  for (const value of [-1, '55', 1.5, null, undefined]) {
    assert.equal(await starReader(async () => Response.json({ stargazers_count: value }), Date.now)(), null);
  }
});

test('the public route returns only the count and never delays health or changes request totals', async (t) => {
  const app = await createApp({ fetchRepository: async () => Response.json({ stargazers_count: 12, other: 33 }) });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.stop());
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const response = await fetch(base + '/api/stars?owner=other');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { stars: 12 });
  assert.equal((await (await fetch(base + '/api/status')).json()).served, 1);
  assert.equal((await fetch(base + '/health')).status, 200);
  assert.equal((await fetch(base + '/api/stars', { method: 'POST' })).status, 405);
  const html = await (await fetch(base)).text();
  assert.match(html, /class="star-link" href="https:\/\/github.com\/shipkeepdev\/shipkeep"/);
  assert.match(html, /id="star-invite" hidden/);
});

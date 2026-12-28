import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localService } from './fake.mjs';

const ID = 'ab'.repeat(16), URL_ = `https://share.test/api/share/${ID}`;
const mine = { Authorization: `Bearer ${'1'.repeat(64)}` }, other = { Authorization: `Bearer ${'2'.repeat(64)}` };
const from = (n: number) => ({ ...mine, 'X-Real-IP': `10.0.0.${n}` });
const A = 'A'.repeat(60), B = 'B'.repeat(60);

test('the same address shows the newest text, and only its owner can change it', async () => {
  const s = localService();
  assert.equal((await s.fetch(URL_)).status, 404);
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: A })).status, 401);
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: A, headers: mine })).status, 204);
  assert.equal(await (await s.fetch(URL_)).text(), A);
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: B, headers: other })).status, 403);
  assert.equal((await s.fetch(URL_, { method: 'DELETE', headers: other })).status, 204);
  assert.equal(await (await s.fetch(URL_)).text(), A);
  await s.fetch(URL_, { method: 'PUT', body: B, headers: mine });
  assert.equal(await (await s.fetch(URL_)).text(), B);
});

test('stopping erases the text at once, and it cannot come back', async () => {
  const s = localService();
  await s.fetch(URL_, { method: 'PUT', body: A, headers: mine });
  await s.fetch(URL_, { method: 'DELETE', headers: mine });
  assert.equal((await s.fetch(URL_)).status, 410);
  assert.ok(!s.kept.get(`share:${ID}`)!.fields.has('body'));
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: B, headers: mine })).status, 410);
  assert.ok(!s.kept.get(`share:${ID}`)!.fields.has('body'));
});

test('the token itself is not stored', async () => {
  const s = localService();
  await s.fetch(URL_, { method: 'PUT', body: A, headers: mine });
  assert.ok(![...s.kept.get(`share:${ID}`)!.fields.values()].join().includes('1'.repeat(64)));
});

test('calendars are forgotten after 90 days without an update', async () => {
  const s = localService();
  await s.fetch(URL_, { method: 'PUT', body: A, headers: mine });
  s.later(60);
  await s.fetch(URL_, { method: 'PUT', body: B, headers: mine });
  s.later(89);
  assert.equal((await s.fetch(URL_)).status, 200);
  s.later(2);
  assert.equal((await s.fetch(URL_)).status, 404);
});

test('other addresses, methods and contents are refused', async () => {
  const s = localService();
  assert.equal((await s.fetch('https://share.test/api/share/')).status, 404);
  assert.equal((await s.fetch('https://share.test/api/share/xyz')).status, 404);
  assert.equal((await s.fetch(URL_, { method: 'POST', body: A, headers: mine })).status, 405);
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: '<script>'.repeat(9), headers: mine })).status, 400);
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: 'A'.repeat(20_000), headers: mine })).status, 413);
  assert.equal((await s.fetch(URL_, { method: 'OPTIONS' })).status, 204);
});

test('many changes from one place in a minute are slowed down, without stopping others', async () => {
  const s = localService(), answers = new Set<number>();
  for (let i = 0; i < 70; i++) answers.add((await s.fetch(URL_, { method: 'PUT', body: A, headers: from(1) })).status);
  assert.ok(answers.has(429));
  assert.equal((await s.fetch(URL_, { method: 'PUT', body: A, headers: from(2) })).status, 204);
  assert.equal((await s.fetch(URL_)).status, 200);
});

test('without a store it says it is unavailable, not that the calendar is gone', async () => {
  const s = localService(), url = process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_URL;
  assert.equal((await s.fetch(URL_)).status, 503);
  process.env.KV_REST_API_URL = url;
});

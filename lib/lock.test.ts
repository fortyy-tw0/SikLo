import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awayTooLong, clearWrong, GRACE_MS, LOCK_KEY, readLock, removeLock, setBiometric, setLock, tryCode, waitAfter, waitLeft } from './lock';

function store() {
  const d = new Map<string, string>();
  return { d, get: async (k: string) => d.get(k) ?? null, set: async (k: string, v: string) => void d.set(k, v), remove: async (k: string) => void d.delete(k) };
}
const T = Date.parse('2026-12-26T12:00:00Z');

test('only the right code opens it, and the code itself is not stored', async () => {
  const s = store();
  await setLock(s, '493817');
  assert.equal((await tryCode(s, '493816', T)).ok, false);
  assert.equal((await tryCode(s, '493817', T)).ok, true);
  assert.doesNotMatch(s.d.get(LOCK_KEY)!, /493817/);
});

test('five wrong codes start a wait that even the right code must sit out', async () => {
  const s = store();
  await setLock(s, '493817');
  for (let i = 0; i < 4; i++) assert.equal((await tryCode(s, '000000', T)).wait, 0);
  assert.equal((await tryCode(s, '000000', T)).wait, 30_000);
  assert.deepEqual(await tryCode(s, '493817', T + 10_000), { ok: false, wait: 20_000 });
  assert.equal((await tryCode(s, '493817', T + 30_000)).ok, true);
  assert.equal((await readLock(s))!.wrong, 0);
});

test('waits grow and stop at an hour', () => {
  assert.deepEqual([4, 5, 6, 7, 8, 9, 50].map((n) => waitAfter(n) / 1000), [0, 30, 60, 300, 900, 3600, 3600]);
});

test('closing the app while a code is checked still counts the try', async () => {
  const s = store();
  await setLock(s, '493817');
  const set = s.set;
  let writes = 0;
  s.set = async (k, v) => { if (++writes > 1) throw new Error('closed'); await set(k, v); };
  await tryCode(s, '493817', T).catch(() => undefined);
  assert.equal((await readLock(s))!.wrong, 1);
});

test('turning the clock back does not lengthen a wait past its limit', async () => {
  const s = store();
  await setLock(s, '493817');
  for (let i = 0; i < 5; i++) await tryCode(s, '000000', T);
  const earlier = T - 365 * 86_400_000;
  assert.equal(await waitLeft(s, earlier), 30_000);
  assert.equal(await waitLeft(s, earlier + 30_000), 0);
});

test('a damaged lock keeps the app shut instead of opening it', async () => {
  const s = store();
  for (const bad of ['{', 'null', '{}', '{"v":1,"salt":"zz","hash":"00","wrong":0,"until":0}']) {
    s.d.set(LOCK_KEY, bad);
    await assert.rejects(readLock(s));
    await assert.rejects(tryCode(s, '493817', T));
  }
});

test('fingerprint choice and removal', async () => {
  const s = store();
  assert.equal(await readLock(s), null);
  await setLock(s, '493817');
  await setBiometric(s, true);
  await tryCode(s, '000000', T);
  await clearWrong(s);
  assert.deepEqual([(await readLock(s))!.biometric, (await readLock(s))!.wrong], [true, 0]);
  await removeLock(s);
  assert.equal(await readLock(s), null);
});

test('asks again after a minute away, or when the clock went backwards', () => {
  assert.equal(awayTooLong(T, T + GRACE_MS - 1), false);
  assert.equal(awayTooLong(T, T + GRACE_MS), true);
  assert.equal(awayTooLong(T, T - 1), true);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyIn, copyOut, markChange } from './mirror';

function stores() {
  const f = new Map<string, string>(), d = new Map<string, string>();
  return {
    f, d,
    fast: { getItem: (k: string) => f.get(k) ?? null, setItem: (k: string, v: string) => void f.set(k, v), removeItem: (k: string) => void f.delete(k) },
    durable: { get: async (k: string) => d.get(k) ?? null, set: async (k: string, v: string) => void d.set(k, v), remove: async (k: string) => void d.delete(k) },
  };
}
const save = async (s: ReturnType<typeof stores>, value: string | null) => {
  if (value === null) s.f.delete('siklo-profile'); else s.f.set('siklo-profile', value);
  markChange(s.fast);
  await copyOut(s.fast, s.durable);
};
/** What a web view does when it is closed before it has written to disk. */
const closedTooSoon = (s: ReturnType<typeof stores>, before: Map<string, string>) => { s.f.clear(); before.forEach((v, k) => s.f.set(k, v)); };

test('deleted records do not come back when the app is closed at once', async () => {
  const s = stores();
  await save(s, 'records');
  const onDisk = new Map(s.f);
  await save(s, null);
  closedTooSoon(s, onDisk);
  await copyIn(s.fast, s.durable);
  assert.equal(s.fast.getItem('siklo-profile'), null);
});

test('a new entry is not lost when the app is closed at once', async () => {
  const s = stores();
  await save(s, 'old');
  const onDisk = new Map(s.f);
  await save(s, 'new');
  closedTooSoon(s, onDisk);
  await copyIn(s.fast, s.durable);
  assert.equal(s.fast.getItem('siklo-profile'), 'new');
});

test('records come back after the web view storage is cleared', async () => {
  const s = stores();
  await save(s, 'records');
  s.f.clear();
  await copyIn(s.fast, s.durable);
  assert.equal(s.fast.getItem('siklo-profile'), 'records');
});

test('an unfinished copy never replaces newer records', async () => {
  const s = stores();
  await save(s, 'old');
  s.f.set('siklo-profile', 'new');
  markChange(s.fast);                       // the copy to preferences then failed
  await copyIn(s.fast, s.durable);
  assert.equal(s.fast.getItem('siklo-profile'), 'new');
});

test('the first launch after installing changes nothing', async () => {
  const s = stores();
  s.f.set('siklo-profile', 'records');
  await copyIn(s.fast, s.durable);
  assert.equal(s.fast.getItem('siklo-profile'), 'records');
});

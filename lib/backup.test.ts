import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackupError, describeBackup, openBackup, readHead, seal, sealBackup, toBase64, type BackupProblem, type Records } from './backup';
import type { Bytes } from './secret';

const FEW = 1000;   // rounds, to keep the checks quick
const MADE = '2026-12-26T12:00:00.000Z';
const records = (): Records => ({
  profile: {
    version: 1, saved_at: MADE,
    profile: { name: 'Señora 🌸', dob: '2005-05-04', cycle_type: 'regular', diagnosed: null, concern_note: '', contraception: null, contraception_note: '', life_stage: null, life_stage_note: '' },
    periods: [{ start_date: '2026-12-01', end_date: '2026-12-05', kind: 'period', end_state: 'ended', flow_level: null }],
  },
  tracking: { entries: { '2026-12-02': { flow: 'heavy', moods: ['Low'], symptoms: ['Cramps'], note: 'stayed home' } }, intimacy: {}, ovulation: null, reported: [], dismissed: [] },
});
const refused = (problem: BackupProblem) => (e: unknown) => e instanceof BackupError && e.problem === problem;
const text = (b: Uint8Array) => new TextDecoder().decode(b);

test('a backup comes back exactly, with only its own password', async () => {
  const file = await sealBackup(records(), 'purple kettle seven', MADE, FEW);
  assert.deepEqual(await openBackup(file, 'purple kettle seven'), { made: MADE, ...records() });
  await assert.rejects(openBackup(file, 'purple kettle eight'), refused('password'));
});

test('nothing recorded can be read in the file', async () => {
  const file = text(await sealBackup(records(), 'purple kettle seven', MADE, FEW));
  for (const word of ['Señora', '2026-12', 'Cramps', 'stayed home', 'purple']) assert.ok(!file.includes(word), word);
});

test('two backups of the same records share no key material', async () => {
  const [a, b] = [readHead(await sealBackup(records(), 'same password', MADE, FEW)), readHead(await sealBackup(records(), 'same password', MADE, FEW))];
  assert.notDeepEqual(a.salt, b.salt);
  assert.notDeepEqual(a.nonce, b.nonce);
});

test('real backups use the full number of rounds', async () => {
  assert.equal(readHead(await sealBackup(records(), 'purple kettle seven')).rounds, 600_000);
});

test('a changed or cut file is refused', async () => {
  const file = await sealBackup(records(), 'purple kettle seven', MADE, FEW);
  const changed = file.slice(); changed[changed.length - 3] ^= 1;
  await assert.rejects(openBackup(changed, 'purple kettle seven'), refused('password'));
  await assert.rejects(openBackup(file.slice(0, -20), 'purple kettle seven'), refused('password'));
});

test('other files are refused before a password is asked for', () => {
  const bytes = (s: string) => new TextEncoder().encode(s) as Bytes;
  for (const s of ['', 'hello', '{"magic":"OTHER"}\n', 'null\n', '{"magic":"SIKLOBACKUP","version":1,"kdf":"scrypt"}\nx',
    `{"magic":"SIKLOBACKUP","version":2,"kdf":"pbkdf2-sha256","rounds":9e12,"salt":"00","nonce":"${'00'.repeat(12)}"}\nx`]) {
    assert.throws(() => readHead(bytes(s)), refused('not_backup'), s);
  }
  assert.throws(() => readHead(bytes('{"magic":"SIKLOBACKUP","version":3}\nx')), refused('newer'));
});

test('records that SikLo could not show are refused', async () => {
  const broken: ((r: any) => void)[] = [
    (r) => { r.profile.version = 9; },
    (r) => { r.profile.periods = null; },
    (r) => { r.profile.periods[0].start_date = '2026-02-31'; },
    (r) => { r.tracking.entries = { yesterday: {} }; },
    (r) => { r.tracking = 'x'; },
  ];
  for (const b of broken) {
    const r = records(); b(r);
    await assert.rejects(openBackup(await seal({ made: MADE, ...r }, 'purple kettle seven', FEW), 'purple kettle seven'), refused('records'));
    await assert.rejects(sealBackup(r, 'purple kettle seven', MADE, FEW), refused('records'));
  }
});

test('says what is inside', () => {
  assert.equal(describeBackup(records()), '1 period date and 1 day of logs');
  assert.equal(describeBackup({ ...records(), tracking: null }), '1 period date and 0 days of logs');
});

test('years of logs survive the trip to the save window', () => {
  const big = Uint8Array.from({ length: 300_001 }, (_, i) => i % 251) as Bytes;
  assert.deepEqual(new Uint8Array(Buffer.from(toBase64(big), 'base64')), new Uint8Array(big));
});

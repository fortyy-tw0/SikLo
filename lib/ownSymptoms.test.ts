import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanSymptom, MAX_SYMPTOM, ownSymptoms } from './tracking';

const e = (...symptoms: string[]) => ({ moods: [], symptoms, note: '' });

test('own symptoms are offered again, newest first, without the listed ones', () => {
  assert.deepEqual(ownSymptoms({ '2026-11-01': e('Cramps', 'Itchy skin'), '2026-11-03': e('Leg pain', 'Itchy skin', 'Logged earlier') }), ['Leg pain', 'Itchy skin']);
});
test('a typed symptom is tidied, and matched to one already there', () => {
  const known = ['Cramps', 'Leg pain'];
  assert.equal(cleanSymptom('  itchy   skin ', known), 'Itchy skin');
  assert.equal(cleanSymptom('LEG PAIN', known), 'Leg pain');
  assert.equal(cleanSymptom('   ', known), '');
  assert.ok(cleanSymptom('x'.repeat(99), known).length <= MAX_SYMPTOM);
});

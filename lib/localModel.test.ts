import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, type Answer } from './assistant';
import { CONTEXT_TOKENS, deviceCanRunModel, looksLikeModel, mayReword, MODEL, modelStatus, notesFor, promptFor, reword, saveFromFile, SYSTEM } from './localModel';

test('nothing is loaded or fetched until someone asks for it', () => {
  assert.equal(modelStatus(), 'absent');
  assert.equal(deviceCanRunModel(), false);   // no browser storage here
});

test('without a model the engine answer is kept', async () => {
  assert.equal(await reword('why do i get cramps', answerQuestion('why do i get cramps', {})), null);
});

test('safety, medicine and pregnancy replies never reach the model', () => {
  for (const q of ['i want to die', 'severe pelvic pain', 'am i pregnant', 'how much ibuprofen should i take', 'do i have pcos', 'hello', 'who won the world cup']) {
    assert.equal(mayReword(answerQuestion(q, {})), false, q);
  }
  assert.equal(mayReword(answerQuestion('why do i get cramps', {})), true);
});

test('a different file is refused before anything is copied', async () => {
  assert.equal((await saveFromFile(new File(['x'], MODEL.file))).ok, false);
  assert.equal(looksLikeModel(new TextEncoder().encode('GGUF...')), true);
  assert.equal(looksLikeModel(new TextEncoder().encode('<html>')), false);
});

test('the prompt always fits the context window with room to reply', () => {
  const long: Pick<Answer, 'text' | 'personal'> = { text: 'A sentence about cramps that goes on a little. '.repeat(400), personal: ['x'.repeat(500)] };
  const chars = SYSTEM.length + promptFor('q'.repeat(400), notesFor(long)).length;
  assert.ok(chars / 3 + 180 < CONTEXT_TOKENS, `${chars} characters`);   // about 4 characters a token in English; 3 is cautious
});

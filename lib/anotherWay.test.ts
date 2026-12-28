import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerQuestion } from './assistant';
import { refusal } from './grounding';
import { ANOTHER_WAY } from './library/anotherWay';
import { ARTICLES } from './library/articles';

test('every topic has another wording that stays inside the original', () => {
  // A phrase the original also uses, such as a medicine to avoid, is not something new
  const wrong = ARTICLES.map((a) => [a.id, refusal(ANOTHER_WAY[a.id] ?? '', a.title, [a.text]), refusal(a.text, a.title, [a.text])]).filter(([, why, same]) => why && why !== same);
  assert.deepEqual(wrong, []);
  for (const a of ARTICLES) assert.notEqual(ANOTHER_WAY[a.id], a.text, a.id);
});

test('a health answer comes with its other wording, and records and safety replies do not', () => {
  assert.equal(answerQuestion('why do i get cramps').other, ANOTHER_WAY.cramps);
  for (const q of ['i want to die', 'severe pelvic pain', 'am i pregnant', 'how much ibuprofen should i take', 'hello', 'who won the world cup', 'when is my next period'])
    assert.equal(answerQuestion(q).other, undefined, q);
});

test('asking for it in simpler words says the last topic again', () => {
  const first = answerQuestion('why do i get cramps');
  for (const q of ['say it another way', 'Can you explain that in simple words?', 'simpler please', "i don't understand"]) {
    const again = answerQuestion(q, { thread: first.thread });
    assert.equal(again.text, ANOTHER_WAY.cramps, q);
    assert.equal(again.thread.article, 'cramps');
  }
  assert.notEqual(answerQuestion('say it another way').text, ANOTHER_WAY.cramps);
});

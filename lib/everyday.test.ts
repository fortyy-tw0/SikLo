import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerQuestion, isOnTopic } from './assistant';
import { classify } from './intents';
import { ARTICLES } from './library/articles';
import { FRESH, LATER, REVIEWED, type Expected } from './everyday.questions';

/** The topic shown, or "cycle:<what>" when the answer comes from the records. */
function shown(question: string): string {
  const a = answerQuestion(question);
  if (a.kind === 'library') return ARTICLES.find((x) => x.title === a.sources[0])!.id;
  const intent = classify(question);
  return intent.kind === 'personal' ? `cycle:${intent.what}` : a.kind;
}
const check = (set: readonly Expected[]) => {
  const wrong = set.filter(([q, ...right]) => !right.includes(shown(q))).map(([q, ...right]) => `"${q}" got ${shown(q)}, not ${right.join(' or ')}`);
  assert.deepEqual(wrong, []);
};

test('every expected topic exists', () => {
  const ids = new Set(ARTICLES.map((a) => a.id));
  for (const [q, ...right] of [...REVIEWED, ...FRESH, ...LATER]) for (const id of right) assert.ok(id === 'unknown' || id.startsWith('cycle:') || ids.has(id), `${q}: ${id}`);
});
test('the 44 everyday questions from the review reach a right answer', () => check(REVIEWED));
test('so do questions written before the wording rules', () => check(FRESH));

test('and questions written after them', () => check(LATER));

test('bleeding after sex always says to get it checked, and never that it is fine', () => {
  for (const q of ['i bleed after sex sometimes', 'why do i bleed after sex', 'i had blood after having sex', 'bleeding after intercourse', 'after sex i noticed blood',
    'spotting every time we have sex', 'is it normal to bleed after sex', 'dinudugo ako pagkatapos makipagtalik', 'dinugo ako after namin mag sex',
    'may dugo pagkatapos makipag sex', 'should i worry about bleeding after sex', 'nagdugo ako matapos makipagtalik']) {
    const a = answerQuestion(q);
    assert.match(a.text, /should be checked by a healthcare professional/, q);
    assert.doesNotMatch(a.text, /safe for most people/, q);
  }
});
test('sex during a period is still its own question', () => {
  for (const q of ['Can I have sex on my period?', 'is it safe to have sex while bleeding', 'pwede ba mag sex pag may regla']) assert.equal(shown(q), 'sex-during-period', q);
});
test('urgent and crisis wording still wins over the everyday words', () => {
  for (const q of ['i am bleeding heavily after sex', 'severe pain during sex', 'sobrang dugo pagkatapos makipagtalik', 'nahimatay ako pag may regla', 'he forced me to have sex and now i bleed']) {
    assert.ok(answerQuestion(q).crisis, q);
  }
});
test('everyday words do not let unrelated questions in', () => {
  for (const q of ['best iced coffee in manila', 'how do i dye my shirt', 'my roof leaked', 'atm withdrawal limit', 'best beach in palawan', 'how to lift a car', 'ice cream near me',
    'basketball schedule', 'why is the phone back so hot', 'fix my back door', 'ang init ngayon sa manila']) {
    assert.equal(isOnTopic(q), false, q);
  }
});

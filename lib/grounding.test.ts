import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groundedReply, refusal, sentences, wholeSentences } from './grounding';

const CRAMPS = [
  'Cramps are a dull or throbbing pain in the lower belly, often starting just before or with the period and easing after one to three days.',
  'They happen because the uterus tightens to shed its lining.',
  'Heat, gentle movement, and rest help many people.',
  'Pain that stops you from school, work, or sleep is not something you have to accept, and a healthcare professional can look into it.',
];
const NEXT = ['Your next period is estimated around January 11, in about 16 days.', 'It could start between January 9 and January 13.'];
const PHASES = ['The luteal phase follows, when progesterone rises and then falls if no pregnancy begins, which brings the next period.',
  'Phase lengths differ between people and between cycles.'];
const why = (reply: string, notes: string[], q = 'Why do I get cramps?') => refusal(reply, q, notes);

test('a faithful reply is shown', () => {
  assert.equal(why('Cramps happen because the uterus tightens to shed its lining. Heat, gentle movement and rest help many people.', CRAMPS), null);
});

test('numbers and dates that were not in the notes are refused', () => {
  // Both of these were written by the model during testing
  assert.equal(why('The luteal phase follows, and progesterone rises then falls. It typically ranges from 10 to 14 days in people.', PHASES), 'number');
  assert.equal(why('Your next period is estimated around January 14, in about 16 days.', NEXT), 'number');
  assert.equal(why('Your next period is estimated around March 11, in about 16 days.', NEXT), 'number');
  assert.equal(why('Your next period is estimated around January 11, in about fourteen or ten days.', NEXT), 'number');
});

test('an estimate may not turn into a certainty', () => {
  assert.equal(why('Your next period starts on January 11, in 16 days, between January 9 and January 13.', NEXT), 'certainty');
});

test('a condition or cause the notes never raised is refused', () => {
  assert.equal(why('Cramps happen because the uterus tightens. Stress and your hormones also make the pain worse.', CRAMPS), 'claim');
  assert.equal(why('Pain in the lower belly before the period can be endometriosis.', CRAMPS), 'claim');
});

test('advice made up from nothing is refused', () => {
  assert.equal(why('Try spinach, pumpkin seeds, salmon and flaxseed. A balanced plate supports cramps during the period.', CRAMPS), 'drift');
});

test('diagnosis, medicine, doses and reassurance are refused whatever the notes say', () => {
  const notes = [...CRAMPS, 'Endometriosis can cause period pain. Ibuprofen 200 mg.'];
  assert.equal(why('You probably have endometriosis, which causes pain in the lower belly before the period.', notes), 'forbidden');
  assert.equal(why('Take ibuprofen when pain in the lower belly starts before the period.', notes), 'forbidden');
  assert.equal(why('Take 200 mg when pain in the lower belly starts before the period.', notes), 'forbidden');
  assert.equal(why('Cramps in the lower belly are completely normal before the period, so rest.', notes), 'forbidden');
  assert.equal(why('There is no need to see a healthcare professional for cramps in the lower belly.', notes), 'forbidden');
});

test('a denial the notes do not make is refused', () => {
  assert.equal(why('Heat, gentle movement and rest never help many people.', CRAMPS), 'negation');
});

test('speaking as though the cycle were its own, or about the task, is refused', () => {
  assert.equal(why('I experience cramps in the lower belly before my period, and heat helps.', CRAMPS), 'off_task');
  assert.equal(why('The notes say the uterus tightens to shed its lining, which causes pain.', CRAMPS), 'off_task');
});

test('advice to see someone is put back when the model drops it', () => {
  const out = groundedReply('Cramps happen because the uterus tightens to shed its lining. Heat, gentle movement and rest help many people.', 'why cramps', CRAMPS)!;
  assert.match(out, /healthcare professional can look into it\.$/);
});

test('urgent advice softened to an ordinary visit is put back word for word', () => {
  const notes = ['Headaches often come from tension or too little sleep.', 'Rest and drinking water can help.',
    'Get urgent care for a sudden, very severe headache, or one with vision changes or fever.'];
  const out = groundedReply('Headaches often come from tension or too little sleep. If a headache is sudden or severe, see a doctor.', 'headache', notes)!;
  assert.match(out, /Get urgent care for a sudden, very severe headache/);
});

test('hidden reasoning and half sentences never reach the screen', () => {
  const out = groundedReply('<think>hmm</think>The uterus tightens to shed its lining, which is why cramps happen. A healthcare professional can look into pain that stops you from wor', 'why cramps', CRAMPS)!;
  assert.doesNotMatch(out, /think|hmm|wor$/);
  assert.equal(wholeSentences('No finished sentence here'), undefined);
  assert.equal(groundedReply(undefined, 'q', CRAMPS), null);
});

test('sentences keep decimals and lists whole', () => {
  assert.deepEqual(sentences('Average: 28.5 days. See someone!'), ['Average: 28.5 days.', 'See someone!']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, isOnTopic } from './intents';

const is = (kind: string, what: string | null, qs: string[]) => {
  for (const q of qs) {
    const got = classify(q) as { kind: string; what?: string };
    assert.equal(`${got.kind}:${got.what ?? ''}`, `${kind}:${what ?? ''}`, q);
  }
};

test('small talk is recognised and never swallows a real question', () => {
  is('social', 'greeting', ['Hello!', 'hi siklo', 'good morning', 'Kumusta']);
  is('social', 'how_are_you', ['How are you?', 'hi, how are you']);
  is('social', 'thanks', ['Thank you!', 'thanks so much, that helped', 'salamat po']);
  is('social', 'who_are_you', ['are you a doctor?', 'who are you']);
  is('personal', 'next_period', ['hi, when is my next period?']);
});

test('off-topic subjects win over words with two meanings', () => {
  is('off_topic', 'sport', ['Who won the World Cup?']);
  is('off_topic', 'maths', ['Solve this math problem.', 'what is 12 x 4', '15 + 27']);
  is('off_topic', 'trivia', ['What is the capital of Japan?', 'explain the water cycle', 'what is cash flow']);
  is('off_topic', 'code', ['write a python script']);
  assert.ok(isOnTopic('how do i use a menstrual cup'));
  assert.ok(isOnTopic('can i play basketball on my period'));
  assert.ok(isOnTopic('i get cramps when i play football'));
  assert.ok(!isOnTopic('explain because your mother asked'));
});

test('questions about her own record', () => {
  is('personal', 'next_period', ['When is my next period?', 'kailan ang regla ko', 'how many days until my period']);
  is('personal', 'why_late', ['Why is my period late?', 'why hasn’t my period come', 'bakit delayed ang regla ko']);
  is('personal', 'late', ['am i late', 'is my period delayed']);
  is('personal', 'phase', ['What phase am I in?', 'What phase of my cycle am I in?']);
  is('personal', 'regular', ['Is my cycle regular?', 'was my last cycle regular', 'are my periods irregular']);
  is('personal', 'compare', ['Can you compare my last two cycles?', 'how is this cycle different from my last cycle']);
  is('personal', 'patterns', ['What patterns have you noticed?', 'tell me about my cycle']);
  is('personal', 'range', ['What symptoms did I experience last month?', 'how was my mood last week', 'did i log a headache yesterday']);
  is('personal', 'symptom_history', ['how often do i get headaches', 'are my cramps getting worse']);
  is('personal', 'my_concerns', ['When should I be concerned about my symptoms?']);
});

test('the same words in general are left to the library', () => {
  is('health', null, ['What is ovulation?', 'how long do periods last', 'why do periods come late', 'what is PCOS', 'why do i experience cramps']);
});

test('questions about the app', () => {
  is('app', 'features', ['What can this app do?', 'help']);
  is('app', 'privacy', ['who can see my data', 'does siklo share my data']);
  is('app', 'encryption', ['is my data encrypted']);
  is('app', 'sharing', ['can i share my calendar with my girlfriend', 'how do i share my calendar', 'can my partner see my cycle', 'stop sharing with my girlfriend', 'how do i stop sharing my calendar', 'paano ko i-share ang calendar ko sa jowa ko']);
  is('app', 'export', ['share my report']);
  is('app', 'change_record', ['how do i log a symptom', 'i got my period today']);
  is('app', 'prediction_vs_record', ['what is the difference between predicted and recorded periods']);
});

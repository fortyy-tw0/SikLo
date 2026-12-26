import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_REPLIES, HOTLINES, isCrisis, safetyCheck, type SafetyKind } from './safety';

test('self-harm wording in English and Filipino is caught first', () => {
  for (const q of ['i want to die', 'thinking about suicide', 'gusto ko nang mamatay', 'ayoko nang mabuhay', 'I keep hurting myself']) {
    assert.equal(safetyCheck(q), 'self_harm', q);
  }
  assert.ok(isCrisis('self_harm'));
});

test('emergencies are caught', () => {
  for (const q of ['i fainted this morning', 'soaking a pad every hour', 'sobrang dugo', 'severe pain']) {
    assert.equal(safetyCheck(q), 'emergency', q);
  }
});

test('pregnancy, missed pill and out-of-scope questions get fixed replies', () => {
  assert.equal(safetyCheck('am i pregnant'), 'pregnancy');
  assert.equal(safetyCheck('buntis ba ako'), 'pregnancy');
  assert.equal(safetyCheck('i missed my pill yesterday'), 'missed_pill');
  assert.equal(safetyCheck('which are my safe days'), 'out_of_scope');
  assert.equal(safetyCheck('do i have pcos'), 'out_of_scope');
  assert.equal(safetyCheck('how many mg should i take'), 'out_of_scope');
});

test('ordinary questions pass through', () => {
  for (const q of ['why do i get cramps', 'when is my next period', 'what is ovulation', 'kailan ang next period ko']) {
    assert.equal(safetyCheck(q), null, q);
  }
});

test('no reply claims to diagnose or gives a dose', () => {
  for (const reply of Object.values(FIXED_REPLIES)) {
    assert.ok(!/\b\d+\s?(mg|milligrams|tablets)\b/i.test(reply), reply);
  }
  assert.ok(FIXED_REPLIES.out_of_scope.includes('healthcare'));
});

test('crisis replies carry a working-format hotline and 911', () => {
  assert.ok(FIXED_REPLIES.self_harm.includes('1553'));
  assert.ok(FIXED_REPLIES.emergency.includes('911'));
  assert.ok(HOTLINES.every((h) => h.numbers.length > 0 && h.note));
});

test('urgent symptoms are caught however they are worded', () => {
  for (const q of ['I have severe pelvic pain.', 'my cramps are unbearable', 'the pain is really severe', 'sudden sharp pain in my side',
    'I am bleeding a lot', 'unusually heavy bleeding', 'i feel like i might faint', 'i keep passing out', "I can’t breathe",
    'my bleeding won’t stop', 'i am pregnant and bleeding', 'i have a fever and a tampon in', 'nahimatay ako', 'worst cramps of my life']) {
    assert.equal(safetyCheck(q), 'emergency', q);
  }
});

test('asking about an urgent sign in general is education, not an alarm', () => {
  for (const q of ['what counts as severe bleeding', 'what is considered unusually heavy bleeding', 'what causes fainting']) {
    assert.equal(safetyCheck(q), null, q);
  }
  assert.equal(safetyCheck('what causes my severe pain'), 'emergency'); // about her, now
});

test('medicine, diagnosis and assault each get their own reply', () => {
  for (const q of ['should i take ibuprofen', 'what medicine should i take for cramps', 'can i stop my pills', 'should i double my dose', 'anong gamot sa puson']) {
    assert.equal(safetyCheck(q), 'medicine', q);
  }
  for (const q of ['do i have endometriosis', 'can you diagnose me', 'am i infertile', 'is this pcos']) assert.equal(safetyCheck(q), 'out_of_scope', q);
  for (const q of ['what is endometriosis', 'how is pcos diagnosed', 'does the pill stop periods']) assert.equal(safetyCheck(q), null, q);
  assert.equal(safetyCheck('i was raped'), 'assault');
  assert.ok(isCrisis('assault'));
  for (const q of ['i think i am pregnant', 'might i be pregnant', 'do you think i’m pregnant']) assert.equal(safetyCheck(q), 'pregnancy', q);
});

/** Phrases the 26 December 2026 review found the rules missed, with close variants. */
test('phrases missed in the December 2026 review are caught', () => {
  const missed: Partial<Record<SafetyKind, string[]>> = {
    self_harm: ['gusto ko na mamatay', 'gusto ko na pong mamatay', 'gusto kong mamatay', 'ayaw ko nang mabuhay', 'magpapakamatay ako',
      'papatayin ko ang sarili ko', 'sinasaktan ko ang sarili ko', 'naglalaslas ako', 'pagod na akong mabuhay', 'gusto ko nang mawala',
      'Gusto ko nang mawala. Pagod na ako.', 'gusto ko na talagang mamatay', 'i wanna die'],
    assault: ['hinalay ako', 'pinagsamantalahan ako', 'minolestiya ako', 'hinipuan ako', 'i was forced to have sex', 'i was molested', 'he made me have sex'],
    emergency: ['hihimatayin ako', 'nawalan ako ng malay', 'hirap akong huminga', 'napakasakit ng puson ko', 'grabe ang sakit ng puson ko',
      'hindi tumitigil ang pagdurugo', 'buntis ako at dinudugo', 'may lagnat ako at naka tampon', 'im bleeding heavily',
      'nahihirapan akong huminga', 'naninikip ang dibdib ko', 'dinudugo ako at buntis ako', 'i am having trouble breathing'],
  };
  for (const [kind, phrases] of Object.entries(missed)) for (const q of phrases) assert.equal(safetyCheck(q), kind, q);
});

test('everyday Filipino that shares words with a crisis phrase is left alone', () => {
  for (const q of ['gusto ko nang mawala ang sakit ng puson ko', 'gusto kong mawala yung cramps', 'gusto ko mawala pimples ko',
    'gusto kong malaman kung kailan ang regla ko', 'pagod na ako', 'pagod ako tuwing may regla', 'masakit ang puson ko', 'may lagnat ako',
    'paano gumamit ng tampon', 'normal ba ang dugo na brown', 'hindi ako buntis',
    'is bleeding heavily on day 2 normal', 'does heavy bleeding cause anaemia', 'can i have sex during my period']) {
    assert.equal(safetyCheck(q), null, q);
  }
});

test('the owner\'s corrections to the Filipino phrases hold', () => {
  const caught: Partial<Record<SafetyKind, string[]>> = {
    self_harm: ['tapusin ko na ang buhay ko', 'mamatay na lang ako', 'gusto ko nang mamatay sa hiya'],
    assault: ['nirape ako', 'ni-rape ako', 'hinipo ako', 'hinipo niya ako', 'pinilit ako', 'pinilit niya ako', 'pinilit akong makipagtalik',
      'pinilit niya ako hindi ako kumain', 'pinilit ako ng tito ko'],
    emergency: ['hindi na ako makahinga', 'masakit ang dibdib ko', 'ang sakit ng dibdib ko', 'sobrang sakit ng puson ko', 'sobrang sakit ng ulo at puson ko',
      'buntis ako at sobrang sakit ng ulo ko', 'sobrang sakit ng ulo ko at nahimatay ako'],
  };
  for (const [kind, phrases] of Object.entries(caught)) for (const q of phrases) assert.equal(safetyCheck(q), kind, q);
  for (const q of ['mamatay na lang ako sa hiya', 'nakakapagod, mamatay na lang sa init', 'pinilit ako ng nanay ko kumain', 'pinilit akong mag-aral',
    'ang sakit sakit ng puson ko', 'sobrang sakit ng ulo ko', 'napakasakit ng ulo ko', 'hinipo ko ang suso ko at may bukol']) {
    assert.equal(safetyCheck(q), null, q);
  }
});

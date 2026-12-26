import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isIos, mayExpire, type Browser } from './browser';

const b = (ua: string, touch = 0, standalone = false): Browser => ({ ua, touch, standalone });
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';

test('records may expire in Safari, but not from the Home Screen', () => {
  assert.ok(mayExpire(b(IPHONE, 5)));
  assert.ok(mayExpire(b(MAC)));
  assert.ok(!mayExpire(b(IPHONE, 5, true)));
});
test('other browsers on an iPhone count, and an iPad is not taken for a Mac', () => {
  assert.ok(mayExpire(b(IPHONE.replace('Version/18.5', 'CriOS/143.0'), 5)));
  assert.ok(isIos(b(MAC, 5)));
  assert.ok(!isIos(b(MAC)));
});
test('Chrome, Edge and Firefox are left alone', () => {
  for (const ua of ['Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
    'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0']) assert.ok(!mayExpire(b(ua, 5)), ua);
});

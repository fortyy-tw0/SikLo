// The other person in the phone tests, with SikLo's own code and made-up dates counted from
// today, on the sharing service of this computer (share-service/local.mjs).
//   node shared-calendar.mjs start    shares a calendar and prints LINK=... and CODE=...
//   node shared-calendar.mjs change   the same link now has an earlier estimate
//   node shared-calendar.mjs stop     stops sharing it
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const { outputFiles } = await esbuild.build({
  stdin: { contents: "export * from './lib/share.ts'; export { widgetPlan } from './lib/shareWords.ts';", resolveDir: process.cwd() },
  define: { SHARE_SERVICE: '"http://localhost:8787"' }, bundle: true, format: 'esm', platform: 'node', write: false,
});
const { addressOf, linkText, lock, makeKey, newLink, newToken, widgetPlan } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const KEPT = '/tmp/shared-calendar.json', CODE = 'ABCD2345', step = process.argv[2];
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let me;
if (step === 'start') {
  // An iPhone keyboard turns two typed hyphens into a dash. People paste, the test types.
  do me = { ...newLink(), token: newToken() }; while (linkText(me).includes('--'));
  me.key = await makeKey(me, CODE);
  writeFileSync(KEPT, JSON.stringify(me));
} else me = JSON.parse(readFileSync(KEPT, 'utf8'));

const headers = { Authorization: `Bearer ${me.token}` };
const likely = step === 'change' ? 5 : 10;
const shared = {
  from: 'Sam', as: 'partner', made: new Date().toISOString(), start: day(-18), days: 5, usual: 5,
  next: { from: day(likely - 3), likely: day(likely), to: day(likely + 3) }, phase: true, fertile: null, widget: true,
};
const r = await fetch(addressOf(me.id), step === 'stop' ? { method: 'DELETE', headers }
  : { method: 'PUT', headers, body: await lock({ shared, plan: widgetPlan(shared, day(0)) }, me.id, me.key) });
if (r.status !== 204) throw new Error(`The service answered ${r.status}`);
if (step === 'start') console.log(`LINK=${linkText(me)}\nCODE=${CODE}`);

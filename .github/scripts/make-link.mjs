// Prints a shared-calendar link and its code for the phone tests, made by SikLo's own code
// with made-up dates counted from today: LINK=... and CODE=... on two lines.
import * as esbuild from 'esbuild';

const { outputFiles } = await esbuild.build({ entryPoints: ['lib/share.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { makeLink, newId } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const shared = {
  from: 'Sam', as: 'partner', made: new Date().toISOString(), start: day(-18), days: 5, usual: 5,
  next: { from: day(7), likely: day(10), to: day(13) }, phase: true, fertile: null, widget: true,
};
const code = 'ABCD2345';
let link;
// An iPhone keyboard turns two typed hyphens into a dash. People paste, the test types.
do link = await makeLink(shared, newId(), code); while (link.includes('--'));
console.log(`LINK=${link}\nCODE=${code}`);

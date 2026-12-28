/**
 * The web app's entry point: registers every screen and starts the router.
 * To add a screen: create pages/<path>/page.html + page.ts, add its id to
 * ScreenId in router.ts, and register it here.
 */
import ask from '../pages/ask/page';
import calendar from '../pages/calendar/page';
import home from '../pages/home/page';
import insights from '../pages/insights/page';
import index from '../pages/index/page';
import profile from '../pages/profile/page';
import shared, { expectLink } from '../pages/shared/page';
import birthday from '../pages/setup/birthday/page';
import context from '../pages/setup/context/page';
import cycle from '../pages/setup/cycle/page';
import dates from '../pages/setup/dates/page';
import name from '../pages/setup/name/page';
import { isNative } from './native';
import { navigate, register, start } from './router';
import { received } from './shareStore';
import { load } from './store';
import { applyTheme } from './theme';

// Setup runs: name -> birthday -> cycle -> context -> dates -> Today
register('index', index);
register('name', name);
register('birthday', birthday);
register('cycle', cycle);
register('context', context);
register('dates', dates);
register('home', home);
register('ask', ask);
register('calendar', calendar);
register('insights', insights);
register('profile', profile);
register('shared', shared);

// Someone who has set up goes straight to Today
async function open(): Promise<void> {
  if (isNative()) {
    const app = await import('./nativeApp');
    // If the phone's copy cannot be read, the app still opens with what it has
    await app.restore().catch(() => undefined);
    applyTheme();
    app.start();
    await app.guard();   // nothing is drawn until the app lock, if there is one, is open
  }
  if (!isNative()) void import('./webRecords').then((w) => w.start());
  // Earlier versions could keep a 1.1 GB language model here, which nothing uses any more
  if (!isNative()) void navigator.storage?.getDirectory?.().then((d) => d.removeEntry('cache', { recursive: true })).catch(() => undefined);
  void import('./shareSync').then((s) => s.keepInStep());
  const link = arrived();
  if (link) history.replaceState(null, '', '/');   // a link opens its calendar, whatever was open before
  start(link ? 'shared' : load() ? 'home' : received().length ? 'shared' : 'index');
  window.addEventListener('hashchange', () => { if (arrived()) navigate('shared', 'forward'); });
}
/** Opened from a link someone sent: its secret is after the "#", and leave the address bar at once. */
function arrived(): boolean {
  if (!location.hash.startsWith('#share=')) return false;
  expectLink(location.hash);
  return true;
}
void open();

// Opens without a connection on later visits. The phone apps carry their files already.
if ('serviceWorker' in navigator && !isNative()) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => undefined); });
}

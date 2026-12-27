/** Reminders in the Android and iPhone apps: asks permission and hands reminders.ts's plan to the phone. */
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { estimateUnsuitable } from './context';
import { buildCycleView } from './cycleView';
import { byId, todayIso } from './dom';
import { DEFAULT_TIME, isTime, readReminders, REMINDERS_KEY, remindersFor, type ReminderSettings } from './reminders';
import { announceSave } from './saved';
import { load } from './store';
import { toast } from './toast';
import { loadTracking } from './tracking';

const settings = () => readReminders(localStorage.getItem(REMINDERS_KEY));

// One at a time, so two quick changes cannot leave both sets of reminders behind
let last: Promise<void> = Promise.resolve();
/** Replaces everything scheduled with what the records call for now. */
export const refresh = (): Promise<void> => (last = last.then(schedule).catch(() => undefined));

async function schedule(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
  const s = settings(), saved = load();
  if (!saved || (!s.period && !s.daily)) return;
  const today = todayIso(), tracking = loadTracking();
  const view = buildCycleView(saved.periods, today, tracking.ovulation, { estimate: !estimateUnsuitable(saved.profile.life_stage) });
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const plan = remindersFor(s, view, today, time, !!tracking.entries[today]);
  if (plan.length) {
    await LocalNotifications.schedule({
      // No offset in the text, so it is read as the phone's own time
      // Not exact: a few minutes late is fine, and asking for exact would open a settings screen on Android
      notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, isExactNotification: false, schedule: { at: new Date(`${r.date}T${r.time}:00`), allowWhileIdle: true } })),
    });
  }
}

/** On opening the app, and each time it comes back. */
export function keepReminders(): void {
  void refresh();
  void App.addListener('appStateChange', ({ isActive }) => { if (!isActive) void refresh(); });
}

async function allowed(): Promise<boolean> {
  try {
    const has = (await LocalNotifications.checkPermissions()).display;
    return has === 'granted' || (has !== 'denied' && (await LocalNotifications.requestPermissions()).display === 'granted');
  } catch {
    return false;
  }
}

/** Fills Profile's "Reminders" section. */
export function mountReminders(signal: AbortSignal): void {
  const time = byId<HTMLInputElement>('dailyTime');
  const render = () => {
    const s = settings();
    byId('periodRemindState').textContent = s.period ? 'On' : 'Off';
    byId('dailyState').textContent = s.daily ? 'On' : 'Off';
    byId('dailyTimeRow').hidden = !s.daily;
    if (s.daily) time.value = s.daily;
  };
  const save = async (change: Partial<ReminderSettings>, turningOn: boolean) => {
    if (turningOn && !await allowed()) { toast('Notifications are off for SikLo. You can allow them in your phone\u2019s settings.', 5000); return; }
    try { localStorage.setItem(REMINDERS_KEY, JSON.stringify({ ...settings(), ...change })); } catch { toast('That could not be saved. Try again.', 4000); return; }
    announceSave();
    if (!signal.aborted) render();   // before scheduling, which the phone can take a while over
    await refresh();
  };
  byId('periodRemind').addEventListener('click', () => { const on = !settings().period; void save({ period: on }, on); });
  byId('dailyRemind').addEventListener('click', () => { const on = !settings().daily; void save({ daily: on ? DEFAULT_TIME : null }, on); });
  time.addEventListener('change', () => { if (isTime(time.value)) void save({ daily: time.value }, false); });
  byId('reminders').hidden = false;
  render();
}

# SikLo

**Your cycle. Your device. Your data.**

SikLo is a private menstrual cycle tracker, built for women who want to understand their
body without handing their health history to a company. There is no sign-up, email or
password. What you record stays on your device unless you choose to share it.

Use it at **https://siklo-ph.vercel.app/**

## Why track your period

Periods respond to hormones, food, stress, sleep, weight and illness, so a change can say
something about your health.

- **You notice changes sooner,** such as cycles outside 21 to 35 days, periods longer than
  seven days, or bleeding between periods.
- **Check-ups go better.** "My last cycles were 31, 36, 29 and 38 days" tells a doctor more
  than "it's been irregular lately".
- **You know your own pattern,** instead of assuming a 28-day cycle that many people don't have.

## What it does

| | |
| --- | --- |
| **Today** | Your cycle day and phase, what is coming up, and a quick log for the day |
| **Calendar** | What you recorded, kept apart from what is only estimated |
| **Ask SikLo** | Answers about your records and periods in general, in English, Filipino or Taglish |
| **Insights** | Patterns in your logs, and what is worth raising at a check-up |
| **Profile** | Your dates and settings, reminders, sharing, backup, and deleting everything |

**Logging.** Period dates, flow, mood, pain, symptoms (in your own words too), temperature, notes
and intercourse. Everything is optional.

**Estimates.** SikLo shows a range of days for your next period, how sure it is, and why. It
waits for three complete cycles, or for you to confirm ovulation in the current one, so it
doesn't guess. Estimates are off during pregnancy and postpartum recovery.

**Ask SikLo.** Dates and averages are calculated from your records, and general answers come
from a health library built into the app. "Say it another way" gives a plainer version. There
is no online AI, and chats are not saved.

**Pill and pregnancy-test reminders.** Enter the time you already take your pill, then mark it as
taken or skipped. After two hours without an answer it shows as missed, and you can correct it
later. You can take a break between packs, and see the last 30 days. For a pregnancy test,
choose a day and it stays on Today until it is done.

**Notifications.** The phone apps can also remind you before your period, once a day to log, for
your pill and for a test. All are off until you turn them on. Their words don't mention your
period, a pill or a test, unless you write your own for the pill. The website can't send
notifications, so a pill or test shows on Today instead.

**Sharing.** Share your calendar with a partner, a parent, a friend or anyone you trust. You choose
what they see, send one link, and tell them a code. The link stays up to date, and you can stop
at any time. Symptoms, moods, notes, intercourse, pill and test records, and past cycles are
never shared.

**Works offline.** After the first visit, only sharing needs the internet.

## What it won't do

- Diagnose a condition, or tell you whether you are pregnant.
- Recommend a medicine or a dose.
- Tell you which days are "safe" from pregnancy. Its estimates are not birth control.
- Send your records anywhere by itself.

If a message sounds like a crisis, Ask SikLo stops and points to real help in the Philippines:
the NCMH Crisis Hotline (1553, 0919-057-1553 or 0917-899-8727) or 911.

> **SikLo is not a healthcare professional.** For anything about your own body, see a doctor,
> midwife or nurse. Its 103 health topics were written by the team, and **no medical
> professional has reviewed them yet.**

## Getting started

Open the link, tap **Get started**, and answer five short steps. You can skip what you don't
want to answer, and nothing is saved until you tap **Save**. To stop using SikLo, open Profile
and tap **Delete my data**.

The phone apps are not in the app stores yet. To try one, see
[docs/phone-apps.md](docs/phone-apps.md) for Android or
[docs/iphone-test.md](docs/iphone-test.md) for iPhone.

## Privacy and security

**Your records**
- They are kept on your device and are **not encrypted by SikLo**, so use a screen lock. Anyone
  who can unlock your device can open SikLo, unless the app lock is on.
- The phone apps have an optional **app lock**: a six-number code, with fingerprint or face if you
  want. It keeps people out of the app, but doesn't encrypt what is stored. A forgotten code
  can't be recovered, only erased together with the records.
- Without a backup, losing the device can mean losing your records. Android leaves them out of
  its cloud backup, and an iPhone's own backup includes them.
- **Safari deletes a website's records** after seven days of Safari use without a visit. On an
  iPhone, SikLo shows how to add it to the Home Screen, which avoids this.

**Backup files**
- SikLo can save an encrypted backup file that only your password can open (AES-256-GCM, with the
  key from PBKDF2-SHA-256 and 600,000 rounds). SikLo never uploads the file and can't recover a
  lost password.
- Your sharing settings are saved in it too, so sharing continues on a new phone. A backup made on
  the website opens in the phone app, and the other way around.

**Shared calendars**
- A calendar is encrypted on your device before it is sent. The key comes from the link and the
  code, and the sharing service gets neither, so it can't read the dates.
- The service can see that some calendar was updated or opened, and when. It stores no names or
  accounts. Its host, Vercel, sees the internet address of each visit, as with any website.
- Stopping erases it from the service at once. A calendar without an update for 90 days is erased too.

**Reminders**
- The phone schedules them itself, so nothing leaves the device. They can come a few minutes late.
- Pill reminders are set 30 days ahead and renewed when you use the app, so they stop if you don't
  open SikLo for a month.

## For developers

SikLo is written in TypeScript without a framework, built with esbuild and hosted on Vercel. You
need Node 22 or newer, or Node 24 for the phone apps.

```bash
npm install
npm run dev            # http://localhost:8000
npm run build          # production build into dist/
npm run typecheck
npm test
```

| Folder | What is in it |
| --- | --- |
| `pages/` | One folder for each screen |
| `lib/` | The rules and shared code, with their tests. `lib/backend/` has the cycle prediction engine |
| `backend/` | The health library, and the Python tool that builds it into the app |
| `api/`, `share-service/` | The sharing service, and its tests |
| `android/`, `ios/` | The phone apps, which wrap the same screens with Capacitor |
| `docs/` | Guides for the phone apps, and how Ask SikLo was tested |

### The health library

Each health topic is a Markdown file in `backend/articles/`. A Python tool checks the topics and
turns them into files that ship inside the app, which is why Ask SikLo works offline. No Python
or database runs while someone uses SikLo. The check refuses a topic that gives a dose, sounds
like a diagnosis, or suggests there are "safe days" from pregnancy.

To add or change a topic, edit three places: its file in `backend/articles/`, its Filipino version in
`backend/filipino.md`, and its plainer wording in `backend/another_way.md`. Then run:

```bash
npm run knowledge        # rebuild the library (needs Python 3)
npm run knowledge:test   # check it (needs pytest)
```

More is in [backend/README.md](backend/README.md).

### The phone apps

```bash
npm run app:android    # builds, then opens Android Studio
npm run app:ios        # builds, then opens Xcode (Mac only)
```

Run it again after changing anything in `pages/` or `lib/`. GitHub also builds both apps for each
pull request and tries them on an Android emulator and an iPhone simulator. The full guide is
[docs/phone-apps.md](docs/phone-apps.md).

## Branches

- `main`: the whole app, including the health library in the `backend/` folder
- `backend`: where the original backend was built. This is not the `backend/` folder. The parts the
  app uses, and the full history of that work, are now in `main`

## Who made it

We created SikLo together, as a team:

- **Sofia** ([@fortyy-tw0](https://github.com/fortyy-tw0)) — backend
- **Zhi** ([@suzhiboozi](https://github.com/suzhiboozi)) — backend
- **dstinnee** ([@dstinnee](https://github.com/dstinnee)) — frontend

## Licence

No licence has been chosen yet.

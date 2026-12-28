# SikLo on Android and iPhone

One set of screens (`pages/` and `lib/`) makes the website and both phone apps.
Capacitor puts those screens inside a real app. You change a screen once.

## 1. Set up your computer

You need [Node 24](https://nodejs.org) for everything.

| To run | Install | Works on |
| --- | --- | --- |
| Android | Android Studio, then in its Device Manager create a Pixel phone | Windows, Mac, Linux |
| iPhone | Xcode from the App Store | Mac only |

No Mac? Every pull request runs the app on an iPhone simulator on GitHub: open the
**Actions** tab, choose the latest **Simulators** run, and download the
screenshots at the bottom. The same page has `siklo-debug.apk`, which you can
install on an Android phone.

To try it on a real iPhone without a Mac, follow [iphone-test.md](iphone-test.md).

## 2. Run it

```bash
npm ci
```

```bash
npm run app:android
```

```bash
npm run app:ios
```

Each of the last two builds the app and opens Android Studio or Xcode. Pick a
phone at the top and press the Run button.

After changing a screen, run the same command again. If your change does not
show up, this step was probably skipped.

## 3. Keep it smooth

- **Test on a real, cheap Android phone.** Simulators hide slowness. 3 to 4 GB of
  memory is a fair target.
- **Answer first, work later.** Show the result of a tap at once and save after.
- **Move only `transform` and `opacity` in animations.** Changing width, height or
  position makes the phone redo the whole layout.
- **Do not add a library for something small.** The phone app is under 1 MB of
  screens and code, which is why it opens quickly.
- **Never depend on the internet.** Only shared calendars use it. The page may contact
  nothing but the sharing service, so anything loaded from another website will simply fail.
- **Try the keyboard, Back, dark mode and large text** after changing a screen.
- **Close the app right after saving and open it again.** The record must be there.

Measured on GitHub's Android 15 emulator, which is slower than most phones:
the app window opens in about 1.4 seconds and uses about 90 MB of memory. The first
screen can take a moment longer to appear in it.

## 4. Before people rely on it

1. **Medical review.** None of the 103 health topics has been reviewed by a
   professional. Do this first.
2. **Try the app lock and backup on real phones:** fingerprint or face, saving a
   backup to a few places, and restoring it on a second phone.
3. **Try the reminders on real phones,** with the app closed and after a restart. Some
   Android brands stop apps in the background and may hold them back.
4. **Try the shared-calendar widget on real phones,** the morning after placing it too: it
   should change its words after midnight, and within some hours after the other person
   changes their dates. The phone decides exactly when. On an iPhone the app and its widget share a folder, the
   app group `group.ph.siklo.app`, which has to be turned on for both in Xcode's Signing page.
   An app signed without it works, but its widget stays empty.
   A shared link opens the website. Opening the app instead needs the final signing keys, so
   until then people paste the message into the app.
5. **Encrypted storage.** The app lock keeps people out of the app, but SikLo does not
   encrypt the records stored on the phone yet. Backup files are encrypted.
6. **Try it with real phones and real people,** including TalkBack and VoiceOver.

## 5. Put it in the stores

1. Choose the final app ID. It is `ph.siklo.app` now and **cannot change after the
   first release**. It is set in `capacitor.config.json`, `android/app/build.gradle`
   and Xcode's Signing page.
2. Create accounts: Google Play Console (one-time fee) and the Apple Developer
   Program (yearly fee).
3. **Android:** Android Studio, Build, Generate Signed App Bundle. Keep the signing
   key and its password somewhere safe and **never in this repository**, which is
   public.
4. **iPhone:** in Xcode choose your team under Signing, then Product, Archive.
5. Both stores ask what you collect. Records stay on the device, except a calendar the
   person chooses to share: its dates and the names they typed are sent, locked so that the
   service cannot read them. Read how each store wants end-to-end encrypted data declared
   before answering. Both also need a privacy policy page and have extra rules for health apps.
6. Release to a small test group first: Play internal testing and TestFlight.

## 6. The language model on phones

The phone apps leave it out. Ask SikLo's answers do not need it. In a phone's web
view a 1.1 GB model would be slow and could make the app close.

If you want it later, run it with a native library such as llama.cpp, which can use
the phone's graphics chip, and keep the checks in `lib/grounding.ts` between it and
the reader. Treat that as its own project, for phones with 6 GB of memory or more.

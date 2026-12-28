#!/usr/bin/env bash
# Runs inside the emulator step: install, go offline, use the app, keep the evidence.
set -uo pipefail
mkdir -p out && ROOT=$PWD
APK=$ROOT/android/app/build/outputs/apk/debug/app-debug.apk
cp "$APK" out/siklo-debug.apk
adb install -r "$APK" || exit 1
adb shell cmd connectivity airplane-mode enable
sleep 3
{ echo "airplane mode: $(adb shell settings get global airplane_mode_on)"
  adb shell ping -c 1 -W 3 8.8.8.8 2>&1 | tail -2; } | tee out/offline.txt
# On a slow runner the emulator's own home screen can freeze, and Android then covers the app with
# "Pixel Launcher isn't responding". Keep those boxes away; the check below still catches SikLo freezing.
adb shell settings put global hide_error_dialogs 1
# A new emulator is busy for a while after it says it has started
adb shell am start -W -n ph.siklo.app/.MainActivity >/dev/null; sleep 30
adb shell am force-stop com.google.android.apps.nexuslauncher # closes a box that was already up
adb logcat -c
(cd out && maestro test --debug-output debug "$ROOT/.maestro/siklo.yaml"); RESULT=$?
# Only when the driver itself never got going, which says nothing about the app
if [ $RESULT != 0 ] && ! find out/debug -name '01-welcome.png' | grep -q .; then
  echo 'The screen driver did not start. Trying once more.'
  (cd out && maestro test --debug-output debug "$ROOT/.maestro/siklo.yaml"); RESULT=$?
fi
if [ $RESULT = 0 ]; then
  # Still in airplane mode: this only reaches the sharing service on this computer
  adb reverse tcp:8787 tcp:8787
  node share-service/local.mjs > out/service.txt & SERVICE=$!
  sleep 2
  node .github/scripts/shared-calendar.mjs start > out/link.txt && . out/link.txt &&
  (cd out && maestro test --debug-output debug -e LINK="$LINK" -e CODE="$CODE" "$ROOT/.maestro/sharing.yaml") &&
  node .github/scripts/shared-calendar.mjs change &&
  # What Android sends the widget after midnight. Only the system or root can.
  adb root && sleep 3 && adb wait-for-device && adb reverse tcp:8787 tcp:8787 &&
  adb shell am broadcast -n ph.siklo.app/.PartnerWidget -a ph.siklo.app.NEW_DAY &&
  (cd out && maestro test --debug-output debug "$ROOT/.maestro/sharing-changed.yaml") &&
  node .github/scripts/shared-calendar.mjs stop &&
  (cd out && maestro test --debug-output debug "$ROOT/.maestro/sharing-stopped.yaml"); RESULT=$?
  kill $SERVICE
fi
adb exec-out screencap -p > out/last-screen.png
[ $RESULT = 0 ] || maestro hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|hintText)" : "[^"]+"' | sort -u > out/on-screen.txt
if adb logcat -d -v brief | grep -E 'ANR in ph\.siklo\.app|Process: ph\.siklo\.app'; then
  echo 'SikLo froze or crashed during the test.'; RESULT=1
fi
adb logcat -d -v brief '*:E' | grep -iE 'siklo|chromium|AndroidRuntime' > out/errors.txt
for i in 1 2 3 4 5; do
  adb shell am force-stop ph.siklo.app; sleep 1
  adb shell am start -W -n ph.siklo.app/.MainActivity | grep TotalTime
done | tee out/launch-times.txt
sleep 3
adb shell dumpsys meminfo ph.siklo.app | grep -E 'TOTAL PSS|TOTAL:' | tee out/memory.txt
exit $RESULT

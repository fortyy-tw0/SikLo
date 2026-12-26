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
adb logcat -c
(cd out && maestro test --debug-output debug "$ROOT/.maestro/siklo.yaml"); RESULT=$?
adb exec-out screencap -p > out/last-screen.png
[ $RESULT = 0 ] || maestro hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|hintText)" : "[^"]+"' | sort -u > out/on-screen.txt
adb logcat -d -v brief '*:E' | grep -iE 'siklo|chromium|AndroidRuntime' > out/errors.txt
for i in 1 2 3 4 5; do
  adb shell am force-stop ph.siklo.app; sleep 1
  adb shell am start -W -n ph.siklo.app/.MainActivity | grep TotalTime
done | tee out/launch-times.txt
sleep 3
adb shell dumpsys meminfo ph.siklo.app | grep -E 'TOTAL PSS|TOTAL:' | tee out/memory.txt
exit $RESULT

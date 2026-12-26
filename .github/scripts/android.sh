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
if [ $RESULT != 0 ]; then
  see() { echo "--- $1"; adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb shell cat /sdcard/u.xml | grep -oE 'text="[^"]{1,40}[^>]*class="[^"]*"|bounds="[^"]*"' | paste - - | grep -E 'Insights|Today|Send|WebView|Ask' ; adb shell cat /sdcard/u.xml | grep -oE 'class="android.webkit.WebView"[^>]*bounds="[^"]*"' | sed 's/.*bounds/webview bounds/'; }
  adb shell am force-stop ph.siklo.app; adb shell am start -W -n ph.siklo.app/.MainActivity >/dev/null; sleep 5
  see today
  W=$(adb shell wm size | grep -oE '[0-9]+x' | tr -d x); H=$(adb shell wm size | grep -oE 'x[0-9]+' | tr -d x)
  adb shell input tap $((W/2)) $((H*90/100)); sleep 2; see ask-before-typing
  adb shell input tap $((W/3)) $((H*85/100)); sleep 3; see ask-keyboard
  adb shell input keyevent 4; sleep 3; see ask-after-keyboard
fi >> out/on-screen.txt 2>&1
for i in 1 2 3 4 5; do
  adb shell am force-stop ph.siklo.app; sleep 1
  adb shell am start -W -n ph.siklo.app/.MainActivity | grep TotalTime
done | tee out/launch-times.txt
sleep 3
adb shell dumpsys meminfo ph.siklo.app | grep -E 'TOTAL PSS|TOTAL:' | tee out/memory.txt
exit $RESULT

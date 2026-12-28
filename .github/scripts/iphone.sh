#!/usr/bin/env bash
# Starts an iPhone simulator, installs the app, uses it, keeps the evidence.
set -uo pipefail
mkdir -p out && ROOT=$PWD
ID=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]
runs=sorted((r for r in d if "iOS" in r and d[r]), key=lambda r:[int(x) for x in r.split("iOS-")[1].split("-")])
phones=[(r,x) for r in reversed(runs) for x in d[r] if x["name"].startswith("iPhone")]
r,x=phones[0]; print(r.split(".")[-1],x["name"],file=sys.stderr); print(x["udid"])' 2> out/device.txt)
cat out/device.txt
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b
xcrun simctl install "$ID" build/ios/Build/Products/Debug-iphonesimulator/App.app || exit 1
# A new simulator is busy for a while after it says it has started, and can miss the first taps
xcrun simctl launch "$ID" ph.siklo.app; sleep 30
export MAESTRO_DRIVER_STARTUP_TIMEOUT=180000
(cd out && maestro --device "$ID" test --debug-output debug "$ROOT/.maestro/siklo.yaml"); RESULT=$?
if [ $RESULT = 0 ]; then
  # What the widget has, in the folder it shares with the app
  GROUP=$(xcrun simctl get_app_container "$ID" ph.siklo.app group.ph.siklo.app)
  widget() {
    [ -f "$GROUP/widget.json" ] && python3 -c 'import json,sys; print((json.load(open(sys.argv[1])).get("plan") or {"days":[{"t":"nothing"}]})["days"][0]["t"])' "$GROUP/widget.json" || echo nothing
  }
  expect() { sleep 2; echo "The widget has: $(widget)" | tee -a out/widget.txt; [ "$(widget)" = "$1" ]; }
  node share-service/local.mjs > out/service.txt & SERVICE=$!
  sleep 2
  node .github/scripts/shared-calendar.mjs start > out/link.txt && . out/link.txt &&
  (cd out && maestro --device "$ID" test --debug-output debug -e LINK="$LINK" -e CODE="$CODE" "$ROOT/.maestro/sharing.yaml") &&
  expect 'Period in about 10 days' &&
  node .github/scripts/shared-calendar.mjs change &&
  (cd out && maestro --device "$ID" test --debug-output debug "$ROOT/.maestro/sharing-changed.yaml") &&
  expect 'Period in about 5 days' &&
  xcrun simctl io "$ID" screenshot out/39b-iphone.png &&
  node .github/scripts/shared-calendar.mjs stop &&
  (cd out && maestro --device "$ID" test --debug-output debug "$ROOT/.maestro/sharing-stopped.yaml") &&
  expect nothing; RESULT=$?
  kill $SERVICE
fi
xcrun simctl io "$ID" screenshot out/last-screen.png
[ $RESULT = 0 ] || maestro --device "$ID" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|hintText)" : "[^"]+"' | sort -u > out/on-screen.txt
exit $RESULT

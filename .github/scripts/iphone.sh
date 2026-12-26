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
xcrun simctl io "$ID" screenshot out/last-screen.png
[ $RESULT = 0 ] || maestro --device "$ID" hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|hintText)" : "[^"]+"' | sort -u > out/on-screen.txt
exit $RESULT

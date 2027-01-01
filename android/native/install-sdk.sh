#!/bin/bash
set -euo pipefail
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
R=/opt/homebrew/share/android-commandlinetools; A=("$R/cmdline-tools/latest/bin/android" --no-metrics "--sdk=$R")
"${A[@]}" sdk install platforms/android-36 build-tools/36.0.0 platform-tools ndk/27.2.12479018 emulator system-images/android-35/google_apis/arm64-v8a
for d in platforms/android-36 build-tools/36.0.0 platform-tools ndk/27.2.12479018 emulator system-images/android-35/google_apis/arm64-v8a; do test -d "$R/$d" || { echo "MISSING $d"; exit 1; }; done
echo SDK_OK; du -sh "$R"

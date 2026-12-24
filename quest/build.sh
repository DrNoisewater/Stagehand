#!/usr/bin/env bash
# Builds the Quest app: quest/build/Stagehand-Quest.apk. GitHub runs this (.github/workflows/quest.yml); it needs an
# x86_64 Linux machine with Node, CMake, Ninja, ImageMagick, curl and unzip, some 10 GB of disk, and a good quarter of an hour.
#
# What runs our VR code on the headset without a browser is webxr-to-native (MIT), taken at one exact commit. Its setup
# downloads the Android tools (and accepts their licence), V8, OpenXR and the rest into quest/toolkit/, nowhere else.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
kit="$here/toolkit"
commit=ae6166c970307994c510eb0a60089c523e2f7b18

if [ "$(git -C "$kit" rev-parse HEAD 2>/dev/null || true)" != "$commit" ] || [ ! -d "$kit/.git" ]; then
  rm -rf "$kit"
  git init -q "$kit"
  git -C "$kit" fetch -q --depth 1 https://github.com/Srile/webxr-to-native.git "$commit"
  git -C "$kit" checkout -q FETCH_HEAD
fi
# the machine's own Java 17, where GitHub's has it: the toolkit then doesn't download one (its address started refusing
# GitHub's machines on 2026-12-24)
if [ -n "${JAVA_HOME_17_X64:-}" ] && [ -x "$JAVA_HOME_17_X64/bin/javac" ] && [ ! -e "$kit/tools/sdk/jdk" ]; then
  mkdir -p "$kit/tools/sdk"
  ln -s "$JAVA_HOME_17_X64" "$kit/tools/sdk/jdk"
fi
(cd "$kit" && npm ci --no-audit --no-fund)
# a download site can be busy ("too many requests"): wait and go on, what's already there is kept
for wait in 30 90 180 0; do
  if (cd "$kit" && bash tools/setup.sh); then break; fi
  [ "$wait" != 0 ] || exit 1
  echo "Not all of the tools came down: again in $wait seconds"
  sleep "$wait"
done

node "$here/stage.js"

# Android wants every app signed. A key made for this one build is enough: when Stagehand puts a newer app on, it takes
# the old one off first if it has to (src/main/services/questapp.js), and nothing secret has to be kept anywhere.
source "$kit/tools/env.sh"
# (the toolkit sizes the icon with ImageMagick by its newer name; Ubuntu's still goes by the old one)
if ! command -v magick >/dev/null; then
  mkdir -p "$here/build/bin"
  ln -sf "$(command -v convert)" "$here/build/bin/magick"
  export PATH="$here/build/bin:$PATH"
fi
key="$here/build/key.jks"
KEYSTORE_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')"
export KEYSTORE_PASS KEYSTORE_ALIAS=stagehand
"$JAVA_HOME/bin/keytool" -genkeypair -keystore "$key" -storepass:env KEYSTORE_PASS -keypass:env KEYSTORE_PASS \
  -alias "$KEYSTORE_ALIAS" -keyalg RSA -keysize 2048 -validity 10950 -dname "CN=Stagehand"
apk="$here/build/Stagehand-Quest.apk"
node "$kit/tools/pack.mjs" "$here/build/host.json" --release --keystore "$key" --out "$apk"
rm -f "$key"

# it is what Stagehand expects to put on the headset
tools="$ANDROID_HOME/build-tools/34.0.0"
"$tools/apksigner" verify "$apk"
"$tools/aapt" dump badging "$apk" | grep -E "^package: name='app\.stagehand\.quest'"
ls -la "$apk"

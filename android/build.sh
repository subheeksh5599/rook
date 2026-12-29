#!/bin/sh
# Builds the signed release app and copies it to landing/rook.apk.
# Uses the JDK and Android SDK in ~/.local/android-tools unless JAVA_HOME and ANDROID_HOME are set.
set -e
cd "$(dirname "$0")"
tools="$HOME/.local/android-tools"
export JAVA_HOME="${JAVA_HOME:-$tools/jdk/Contents/Home}" ANDROID_HOME="${ANDROID_HOME:-$tools/sdk}"
if [ -d "$tools" ]; then export GRADLE_USER_HOME="$tools/gradle-home" ANDROID_USER_HOME="$tools/user"; fi
if [ ! -f "$HOME/.rook-android/keystore.properties" ]; then echo "No signing key in ~/.rook-android" >&2; exit 1; fi
./gradlew --no-daemon --quiet :app:assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../landing/rook.apk
ls -l ../landing/rook.apk
shasum -a 256 ../landing/rook.apk

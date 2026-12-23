#!/usr/bin/env bash
# Builds one app into a signed, installable APK.
# Usage: tools/build.sh [versionCode] [versionName]
set -euo pipefail
APP=renew; VC=${1:-1}; VN=${2:-1.0}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
CACHE=${CACHE:-$HOME/.cache/mitchapps-build}
OUT=$ROOT/dist; mkdir -p "$CACHE" "$OUT"
case $APP in renew) PKG=com.mitchapps.renew; NAME=Renew;; *) echo "this repo builds renew"; exit 1;; esac

# 1. tools: apktool (aapt2 inside), dx, apksig from Maven Central; Android 14 classes from Robolectric
if [ ! -d "$CACHE/lib" ]; then (cd "$ROOT/tools" && mvn -q dependency:copy-dependencies -DoutputDirectory="$CACHE/lib"); fi
AA=$CACHE/android-all-14.jar
if [ ! -f "$AA" ]; then curl -sSf -o "$AA" https://repo.maven.apache.org/maven2/org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar; fi
CP=$(ls "$CACHE"/lib/*.jar | tr '\n' ':')
if [ ! -f "$CACHE/signer/Signer.class" ]; then javac -cp "$CP" -d "$CACHE/signer" "$ROOT/tools/Signer.java"; fi

# 2. stage an apktool project
W=$(mktemp -d /tmp/build-$APP-XXXX); D=$W/apk
mkdir -p "$D/res" "$D/assets/www"
sed "s/{{PKG}}/$PKG/g" "$ROOT/shell/AndroidManifest.template.xml" > "$D/AndroidManifest.xml"
cp -r "$ROOT/shell/res/." "$D/res/"; cp -r "$ROOT/$APP/res/." "$D/res/"
python3 "$ROOT/tools/gen_icons.py" "$APP" "$D/res" >/dev/null
cp -r "$ROOT/shell/web/." "$D/assets/www/"; cp -r "$ROOT/$APP/www/." "$D/assets/www/"
cat > "$D/apktool.yml" <<YML
version: 3.0.3
apkFileName: $APP.apk
usesFramework:
  ids:
  - 1
sdkInfo:
  minSdkVersion: 24
  targetSdkVersion: 35
versionInfo:
  versionCode: $VC
  versionName: '$VN'
resourcesInfo:
  packageId: 127
  packageName: $PKG
doNotCompress:
- resources.arsc
- woff2
- png
YML

# 3. Java -> dex
javac -Xlint:-options --release 8 -cp "$AA" -d "$W/classes" $(find "$ROOT/shell/java" -name '*.java')
java -cp "$CACHE/lib/dalvik-dx-16.0.1.jar" com.android.dx.command.Main --dex --min-sdk-version=24 --output="$D/classes.dex" "$W/classes"

# 4. package and sign
java -cp "$CP" brut.apktool.Main b -f "$D" -o "$W/unsigned.apk"
python3 "$ROOT/tools/zipalign.py" "$W/unsigned.apk" "$W/aligned.apk"
source "$ROOT/signing/keystore.properties"
java --add-exports java.base/sun.security.x509=ALL-UNNAMED --add-exports java.base/sun.security.pkcs=ALL-UNNAMED --add-exports java.base/sun.security.util=ALL-UNNAMED --add-opens java.base/sun.security.x509=ALL-UNNAMED --add-opens java.base/sun.security.pkcs=ALL-UNNAMED --add-opens java.base/sun.security.util=ALL-UNNAMED -cp "$CP:$CACHE/signer" Signer "$W/aligned.apk" "$OUT/$NAME-$VN.apk" "$ROOT/signing/$storeFile" "$storePassword" "$keyAlias"
rm -rf "$W"
echo "Built $OUT/$NAME-$VN.apk"

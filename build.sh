#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")"
sdk=${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT}
api=$sdk/platforms/android-35/android.jar
jar=deps/chaquopy_java-16.1.0.jar
out=$(mktemp -d "$PWD/build.XXXXXX")
echo "$out"
sha256sum -c deps/SHA256SUMS
for js in assets/*.js;do node --check "$js";done
cc=${CC:-gcc}
"$cc" -fPIC -shared -O3 -ffreestanding -ffp-contract=off -nostdlib -Wl,-soname,libspatial.so,-z,max-page-size=16384,-z,defs -o "$out/libspatial.so" native/nearest.c
aapt2 compile --dir res -o "$out/res.zip"
aapt2 link -I "$sdk/platforms/android-33/android.jar" --manifest AndroidManifest.xml -A assets -o "$out/base.apk" "$out/res.zip"
mkdir "$out/classes"
javac -encoding UTF-8 --release 8 -classpath "$api:$jar" -d "$out/classes" src/*.java
jar cf "$out/app.jar" -C "$out/classes" .
java -Xmx384m -cp "$sdk/build-tools/35.0.0/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$api" --output "$out" "$out/app.jar" "$jar"
python3 -B package_android.py "$out"
zipalign -p 4 "$out/base.apk" "$out/aligned.apk"
zipalign -c -p 4 "$out/aligned.apk"
echo "Unsigned package: $out/aligned.apk"

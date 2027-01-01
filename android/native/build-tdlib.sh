#!/bin/bash
# Builds TDLib (Java interface) for arm64 phones: OpenSSL -> generated sources -> libtdjni.so
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; TD="$HERE/../td"; SDK=/opt/homebrew/share/android-commandlinetools
NDK="$SDK/ndk/27.2.12479018"; SSL_VER=3.5.4; API=31; J=8
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
cd "$HERE"
if [ ! -f ssl/lib/libssl.a ]; then
  curl -fsSL -o ssl.tgz "https://github.com/openssl/openssl/releases/download/openssl-$SSL_VER/openssl-$SSL_VER.tar.gz"
  curl -fsSL -o ssl.sha "https://github.com/openssl/openssl/releases/download/openssl-$SSL_VER/openssl-$SSL_VER.tar.gz.sha256"
  [ "$(shasum -a 256 ssl.tgz | cut -d' ' -f1)" = "$(grep -oE '[0-9a-f]{64}' ssl.sha | head -1)" ] || { echo "OpenSSL checksum mismatch"; exit 1; }
  mkdir -p ssl-src && tar xzf ssl.tgz -C ssl-src --strip-components 1
  (cd ssl-src && export ANDROID_NDK_ROOT="$NDK" PATH="$NDK/toolchains/llvm/prebuilt/darwin-x86_64/bin:$PATH"
   ./Configure android-arm64 no-shared no-tests no-apps no-docs -D__ANDROID_API__=$API --prefix="$HERE/ssl" --libdir=lib >/dev/null
   make -s -j$J build_libs >/dev/null 2>&1 && make -s install_dev >/dev/null)
fi
echo "openssl ok"
cmake -S "$TD/example/android" -B gen -DTD_GENERATE_SOURCE_FILES=ON -DOPENSSL_ROOT_DIR=/opt/homebrew/opt/openssl@3 -DCMAKE_BUILD_TYPE=Release >gen.log 2>&1
cmake --build gen -j$J >>gen.log 2>&1
cmake --build gen -j$J --target tl_generate_java >>gen.log 2>&1
echo "sources ok"
cmake -S "$TD/example/android" -B arm64 -GNinja -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" -DOPENSSL_ROOT_DIR="$HERE/ssl" \
  -DCMAKE_BUILD_TYPE=RelWithDebInfo -DANDROID_ABI=arm64-v8a -DANDROID_STL=c++_static -DANDROID_PLATFORM=android-$API \
  -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON -DTD_ENABLE_PCH:BOOL=ON >arm64.log 2>&1
cmake --build arm64 -j$J --target tdjni >>arm64.log 2>&1
ls -la arm64/libtdjni.so

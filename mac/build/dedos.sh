#!/bin/sh
# Builds the small trackpad helper (src/dedos.mm). Needs Xcode's command line tools and Node's headers.
cd "$(dirname "$0")/.." || exit 1
INC=${NODE_INCLUDE:-$(dirname "$(dirname "$(command -v node)")")/include/node}
clang++ -std=c++17 -fobjc-arc -O2 -arch arm64 -mmacosx-version-min=12.0 -bundle -undefined dynamic_lookup -framework AppKit -I"$INC" src/dedos.mm -o vendor/dedos.node

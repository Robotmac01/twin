#!/usr/bin/env bash
# Builds the recorder that goes into every copy.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
(cd guest && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o ../build/twin-guest .)

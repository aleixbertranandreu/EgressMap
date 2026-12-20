#!/usr/bin/env bash
# Build, formally verify (AnTT proofs), test, and install the x86-64 O3 Rattle binary.
set -euo pipefail
cd "$(dirname "$0")"

export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
RATTLE_ROOT="${RATTLE_ROOT:-$HOME/tools/rattle}"

if [ ! -x "$RATTLE_ROOT/rattle/build/rattle" ]; then
  echo "error: Rattle compiler not found at $RATTLE_ROOT/rattle/build/rattle" >&2
  echo "Run: (cd $RATTLE_ROOT/rattle && ./bootstrap.sh)" >&2
  exit 1
fi

OVERRIDE="--override_module=rattle=$RATTLE_ROOT/rattle"

echo "==> Formally verifying egressmap_core (AnTT proofs)..."
bazel build "$OVERRIDE" //core:egressmap_core

echo "==> Running proved Rattle unit tests..."
bazel test "$OVERRIDE" //core:egressmap_core_test

echo "==> Building O3 x86-64 binary egressmap_verified..."
bazel build "$OVERRIDE" //cli:egressmap_verified

mkdir -p bin
install -m 755 bazel-bin/cli/egressmap_verified bin/egressmap_verified
echo "==> Installed verified binary: $(pwd)/bin/egressmap_verified"
ls -lh bin/egressmap_verified

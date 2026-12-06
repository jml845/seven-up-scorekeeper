#!/usr/bin/env bash
set -euo pipefail
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
browser=$(command -v chromium || command -v google-chrome-stable)
result=$($browser --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=10100 --dump-dom "file://$repo_dir/tests/cast-animation-primer-recovery-harness.html" 2>/dev/null | grep -o 'data-recovery="[^"]*"')
test "$result" = 'data-recovery="passed"'
echo "Cast primer recovery, normal-speed fallback, stale callback, bounded queue, first-frame/concurrency runtime passed: $result"

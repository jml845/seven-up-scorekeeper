#!/usr/bin/env bash
set -euo pipefail
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
browser=$(command -v google-chrome-stable || command -v chromium)
result=$($browser --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=35000 --dump-dom "file://$repo_dir/tests/cast-video-test-harness.html" 2>/dev/null | grep -o 'data-video-test="[^"]*"')
test "$result" = 'data-video-test="passed"'
echo "Plain/styled test sequencing, CSS, single decoder, cancellation, rejection, bounded timeout and latest-score restoration passed: $result"

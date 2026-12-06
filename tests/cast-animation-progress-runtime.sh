#!/usr/bin/env bash
set -euo pipefail
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
browser=$(command -v google-chrome-stable || command -v chromium)
result=$($browser --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=24000 --dump-dom "file://$repo_dir/tests/cast-animation-progress-harness.html" 2>/dev/null | grep -o 'data-progress="[^"]*"')
test "$result" = 'data-progress="passed"'
echo "Missing-frame-callback playback-progress guard runtime passed: $result"

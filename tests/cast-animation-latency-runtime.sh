#!/usr/bin/env bash
set -euo pipefail
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
browser=$(command -v chromium || command -v google-chrome-stable)
result=$($browser --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=1800 --dump-dom "file://$repo_dir/tests/cast-animation-latency-harness.html" 2>/dev/null)
printf '%s' "$result" | python3 -c 'import sys,re,html,json; m=re.search(r"data-latency=\"([^\"]*)",sys.stdin.read()); d=json.loads(html.unescape(m[1])); assert d["early"] and d["primers"]==1 and d["posters"]==2 and d["distinct"] and d["predecoded"] and d["videos"]==0,d; print("Early warm-up and per-player predecoded poster handoff passed:",d)'

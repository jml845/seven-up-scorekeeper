#!/usr/bin/env bash
set -euo pipefail
repo_dir=$(cd "$(dirname "$0")/.." && pwd)
browser=$(command -v chromium || command -v google-chrome-stable)
result=$($browser --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=1800 --dump-dom "file://$repo_dir/tests/cast-animation-persistent-harness.html" 2>/dev/null)
printf '%s' "$result" | python3 -c 'import sys,re,html,json; m=re.search(r"data-persistent=\"([^\"]*)",sys.stdin.read()); d=json.loads(html.unescape(m[1])); assert d["detached"]==0 and d["identity"]==0 and d["effects"]==6 and d["posters"] and d["final"],d; print("Persistent playback, live score/rank updates and ending-artwork regression passed:",d)'

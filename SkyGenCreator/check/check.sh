#!/bin/sh
# Type-check every pack script against the REAL @minecraft/server 2.11.0-beta typings (the pack runs on
# the beta API since chat tags; the world needs the Beta APIs experiment).
# Usage: sh check.sh [path-filter]      e.g.  sh check.sh scripts/we/
# Plain-JS shape noise is filtered out; what is left is API misuse (wrong method, wrong args, missing export).
# Output files are per-process so several builders can run this at the same time.
cd "$(dirname "$0")"
out="tsc_out.$$.txt"
node_modules/.bin/tsc -p tsconfig.json > "$out" 2>&1
codes="2882|2339|2305|2307|2304|2554|2555|2345|2322|2551|2552|2724|2614|2459|2349|2351|2769|2353|2561|2739|2740|2741|1[0-9]{3}"
total=$(grep -c "error TS" "$out")
api=$(grep -E "error TS($codes)" "$out" | grep -F "${1:-}")
n=$(printf "%s" "$api" | grep -c "error TS")
echo "tsc: $total total diagnostics, $n API-relevant${1:+ matching '$1'}"
printf "%s\n" "$api" | head -80
rm -f "$out"

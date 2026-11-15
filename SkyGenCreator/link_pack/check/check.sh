#!/bin/sh
# Type-check the link pack's scripts against the REAL typings of the 1.26.52 BDS:
# @minecraft/server 2.11.0-beta, @minecraft/server-net 1.0.0-beta, @minecraft/server-admin 1.0.0-beta
# (pinned in package.json; first-time setup here: npm install --legacy-peer-deps).
# lib is ES2022 only - no DOM - so a TextEncoder / fetch / setTimeout the engine does not have is an error.
# Usage: sh link_pack/check/check.sh [path-filter]
# Plain-JS shape noise is filtered out; what is left is API misuse (wrong method, wrong args, missing export).
cd "$(dirname "$0")"
out="tsc_out.$$.txt"
node_modules/.bin/tsc -p tsconfig.json > "$out" 2>&1
codes="2882|2339|2305|2307|2304|2554|2555|2345|2322|2551|2552|2724|2614|2459|2349|2351|2769|2353|2561|2739|2740|2741|2367|1[0-9]{3}"
total=$(grep -c "error TS" "$out")
api=$(grep -E "error TS($codes)" "$out" | grep -F "${1:-}")
n=$(printf "%s" "$api" | grep -c "error TS")
echo "tsc: $total total diagnostics, $n API-relevant${1:+ matching '$1'}"
printf "%s\n" "$api" | head -80
rm -f "$out"
[ "$n" -eq 0 ]

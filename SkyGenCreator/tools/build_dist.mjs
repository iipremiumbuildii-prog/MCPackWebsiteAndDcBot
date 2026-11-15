#!/usr/bin/env node
// Size-optimised build of the packs: BP/ + RP/ -> dist/BP + dist/RP (fresh each run), with source
// maps and a build report in dist_meta/ (never shipped). The source stays human-readable.
//
//   node tools/build_dist.mjs              build
//   node tools/build_dist.mjs --dry-run    report only (what would be minified/excluded), write nothing
//   node tools/build_dist.mjs --no-maps    skip source maps
//
// Then: node tools/verify_dist.mjs  (must pass before anything is installed from dist/).
// The implementation and its dev dependencies (terser, acorn, jsonc-parser) live in tools/build/;
// first-time setup there: cd tools/build && npm install
await import("./build/build.mjs");

#!/usr/bin/env node
// Verifies the output of tools/build_dist.mjs before anything is installed from dist/:
//  (a) every dist script parses as an ES2022 module (acorn + node --check); exports, imports and
//      import order identical to the source
//  (b) boot_smoke.mjs and every harness/tests/*.test.mjs run against the unminified snapshot and
//      against the minified dist (via tools/build/dist-loader.mjs, no harness file changed) - the
//      results must match exactly
//  (c) every dist JSON parses strictly and is the same data as the (lenient) source; .lang keeps
//      every entry in order
//  (d) every PNG decodes to identical pixels (tools/img.mjs decodePNG + png_opt decodeRgba), in a
//      colour type the game loads (png_cache ALLOWED_TYPES), no extra chunks, never larger
//  (e) file list: only the build report's intended exclusions are missing
//  (f) raw and zipped sizes before/after, per pack and for the .mcaddon
//
//   node tools/verify_dist.mjs [--skip-tests] [--require-fresh] [--tests boot core ...]
// Exit code 0 = PASS. Implementation: tools/build/verify.mjs.
await import("./build/verify.mjs");

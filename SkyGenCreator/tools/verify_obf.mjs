#!/usr/bin/env node
// Verifies the output of tools/build_obf.mjs (dist_obf/) against the frozen source snapshot it was
// built from, like tools/verify_dist.mjs does for dist/:
//  (a) every obfuscated script parses as an ES2022 module and passes node --check; exports, imports,
//      import() count and import order identical to the source; no eval / Function / .constructor()
//      call and no browser global; no syntax the source never used beyond the obfuscator's ES1/ES2015
//      runtime helpers; every script really obfuscated and carrying the author banner
//  (b) boot_smoke.mjs and every harness/tests/*.test.mjs run against the source snapshot and against
//      the obfuscated scripts (tools/build/obf-register.mjs, no harness file changed) - results must match
//  (c) every other file is the byte copy of dist the build recorded, JSON/.lang/PNG equal the source
//  (e) file list: same names as dist; (f) sizes source / dist / dist_obf, raw and zipped
//
//   node tools/verify_obf.mjs [--skip-tests] [--require-fresh] [--tests boot credits ...]
// Exit code 0 = PASS. Implementation: tools/build/verify_obf.mjs.
await import("./build/verify_obf.mjs");

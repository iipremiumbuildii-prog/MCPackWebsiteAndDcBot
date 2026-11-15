#!/usr/bin/env node
// Obfuscated copy of the pack for sharing: dist/ -> dist_obf/ -> verify -> SkyGenCreator_obfuscated.mcaddon.
// The behaviour-pack scripts are scrambled with javascript-obfuscator (offline); every other file is
// the normal dist build's. Loads everywhere a normal pack does (it is obfuscated, not encrypted).
//
//   node tools/build_obf.mjs                 obfuscate, verify (full harness), write the .mcaddon on PASS
//   node tools/build_obf.mjs --require-fresh also fail if BP/RP changed since the normal build
//   node tools/build_obf.mjs --light         names + strings scrambled, no dead-code injection
//   node tools/build_obf.mjs --no-banner     no "made by" comment at the top of each script
//   node tools/build_obf.mjs --no-addon      obfuscate + verify, no archive
//   node tools/build_obf.mjs --skip-tests | --no-verify | --no-7z   (quicker; not for sharing)
//
// Needs a finished normal build first: node install.mjs (or node tools/build_dist.mjs). Never installs
// anything and never touches dist/, BP/, RP/ or SkyGenCreator.mcaddon. Verify alone: node tools/verify_obf.mjs
// Implementation: tools/build/obf_build.mjs, obfuscate.mjs, verify_obf.mjs, obf_tests.mjs, obf-loader.mjs.
await import("./build/obf_build.mjs");

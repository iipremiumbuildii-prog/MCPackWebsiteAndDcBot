#!/usr/bin/env node
// PREMIUM SKYGEN server setup. Read-only by default:
//   node scripts/setup-server.mjs              plan: show the server and what would be added
//   node scripts/setup-server.mjs --apply      do it (bot needs Administrator)
//   node scripts/setup-server.mjs --demo       plan against a fake copy of the server (no token needed)
//   node scripts/setup-server.mjs --help       all options
import { main } from '../src/setup/run.js';

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    process.stderr.write(`Setup crashed: ${err?.message ?? err}\n`);
    process.exitCode = 1;
  },
);

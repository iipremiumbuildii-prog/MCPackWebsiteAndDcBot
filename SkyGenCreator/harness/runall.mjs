#!/usr/bin/env node
// Runs every harness/tests/*.test.mjs, each in its own fresh Node process (so module-level state -
// the mock's players, tick counter, registered commands - never leaks between files). Prints a
// pass/fail table and exits non-zero if anything failed.
//
// Usage:
//   node harness/runall.mjs                 run every test file
//   node harness/runall.mjs core boot        run just these files (name without .test.mjs)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = path.join(HERE, "..");
const TESTS_DIR = path.join(HERE, "tests");

const wanted = process.argv.slice(2);
let files = readdirSync(TESTS_DIR)
    .filter((f) => f.endsWith(".test.mjs"))
    .sort();
if (wanted.length) {
    files = files.filter((f) => wanted.includes(f.replace(/\.test\.mjs$/, "")));
}

const results = [];
for (const file of files) {
    // Plain relative paths with cwd: ROOT - Node's ESM URL handling gets confused by absolute
    // Windows paths (C:\...) passed as CLI/--import args in some configurations.
    const res = spawnSync(process.execPath, ["--import", "./harness/register.mjs", `harness/tests/${file}`], {
        encoding: "utf8",
        cwd: ROOT,
    });
    const output = (res.stdout ?? "") + (res.stderr ?? "");
    const pass = res.status === 0;
    results.push({ file, pass, output });
    console.log(`\n=== ${file} ${pass ? "PASS" : "FAIL"} ===`);
    console.log(output.trimEnd());
}

console.log("\n--- summary ---------------------------------------------------------------");
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.file}`);
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} test files passed.`);
process.exit(failed.length ? 1 : 0);

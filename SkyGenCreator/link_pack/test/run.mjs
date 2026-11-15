#!/usr/bin/env node
// Runs every link_pack/test/*.test.mjs in its own Node process (module state - the fake system's
// tick clock, the fake variables - never leaks between files) and prints a summary.
//   node link_pack/test/run.mjs              all files
//   node link_pack/test/run.mjs crypto e2e   just these (name without .test.mjs)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = path.join(HERE, "..", "..");
const wanted = process.argv.slice(2);
const files = readdirSync(HERE)
    .filter((f) => f.endsWith(".test.mjs"))
    .filter((f) => !wanted.length || wanted.includes(f.replace(/\.test\.mjs$/, "")))
    .sort();

let failed = 0;
let tests = 0;
let passes = 0;
for (const file of files) {
    // Relative paths with cwd = project root: Node's ESM handling of absolute C:\ paths in --import
    // is unreliable on Windows.
    const res = spawnSync(process.execPath, ["--import", "./link_pack/test/register.mjs", "--test-reporter=spec", `link_pack/test/${file}`], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 120000,
    });
    const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    const pass = res.status === 0;
    const t = /tests (\d+)/.exec(out);
    const p = /pass (\d+)/.exec(out);
    tests += t ? Number(t[1]) : 0;
    passes += p ? Number(p[1]) : 0;
    if (!pass) failed++;
    console.log(`\n=== ${file} ${pass ? "PASS" : "FAIL"} ===`);
    console.log(out.trimEnd());
}
console.log(`\nlink_pack tests: ${files.length - failed}/${files.length} files passed, ${passes}/${tests} tests passed`);
process.exit(failed ? 1 : 0);

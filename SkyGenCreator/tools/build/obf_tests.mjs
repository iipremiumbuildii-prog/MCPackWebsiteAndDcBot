// Harness step of verify_obf: boot_smoke.mjs and every harness/tests/*.test.mjs, run twice -
//   snapshot  node --import ./harness/register.mjs --import ./tools/build/obf-register.mjs, SKYGEN_OBF_FROM=snapshot
//             (the frozen, unminified source bytes the normal build read)
//   obf       same, SKYGEN_OBF_FROM=obf (dist_obf: terser + javascript-obfuscator)
// Results must match exactly: exit status, every ok / not ok verdict and everything else printed
// (the comparison rules are lib_tests.mjs's, shared with verify_dist). Wall time per side is
// measured as a rough runtime-cost indicator (both sides share the same worker pool).
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { ROOT } from "./lib_fs.mjs";
import { hardText as distHardText, normalize as distNormalize, verdicts as distVerdicts } from "./lib_tests.mjs";

const ARGS = ["--import", "./harness/register.mjs", "--import", "./tools/build/obf-register.mjs"];
const TIMEOUT_MS = 300_000;

// Loader notes and the two tree prefixes are location, not behaviour - removed before comparing.
const pre = (text) =>
    text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .filter((l) => !l.startsWith("[obf-loader]"))
        .join("\n")
        .replace(/dist_obf_meta[\\/]src[\\/]BP[\\/]scripts/g, "BP/scripts")
        .replace(/dist_obf[\\/]BP[\\/]scripts/g, "BP/scripts");
export const normalize = (t) => distNormalize(pre(t));
export const hardText = (t) => distHardText(pre(t));
export const verdicts = (t) => distVerdicts(pre(t));

function runOne(file, from) {
    return new Promise((resolve) => {
        const env = { ...process.env, SKYGEN_OBF_FROM: from };
        delete env.NODE_OPTIONS;
        delete env.SKYGEN_SCRIPTS_FROM;
        const t0 = process.hrtime.bigint();
        const child = spawn(process.execPath, [...ARGS, file], { cwd: ROOT, env });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
        child.on("close", (code, signal) => {
            clearTimeout(timer);
            resolve({ status: signal ? `killed:${signal}` : code, out, err, ms: Number(process.hrtime.bigint() - t0) / 1e6 });
        });
    });
}

function firstDiff(a, b) {
    const x = a.split("\n");
    const y = b.split("\n");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        if (x[i] === y[i]) continue;
        const p = x[i] ?? "(end)";
        const q = y[i] ?? "(end)";
        let at = 0;
        while (at < p.length && p[at] === q[at]) at++;
        const cut = (t) => (at > 60 ? "..." : "") + t.slice(Math.max(0, at - 60), at + 80) + (t.length > at + 80 ? "..." : "");
        return `line ${i + 1}, column ${at + 1}:\n      snapshot: ${cut(p)}\n      obf:      ${cut(q)}`;
    }
    return "";
}

export async function runObfSuite({ only = [], log = console.log } = {}) {
    let files = readdirSync(join(ROOT, "harness", "tests")).filter((f) => f.endsWith(".test.mjs")).sort();
    if (only.length) files = files.filter((f) => only.includes(f.replace(/\.test\.mjs$/, "")));
    const jobs = ["boot_smoke.mjs", ...files.map((f) => `harness/tests/${f}`)].map((file) => ({ file, results: {} }));
    const queue = [];
    for (const j of jobs) for (const from of ["snapshot", "obf"]) queue.push({ j, from });
    const width = Math.max(2, Math.min(8, availableParallelism() - 1));
    await Promise.all(
        Array.from({ length: width }, async () => {
            while (queue.length) {
                const { j, from } = queue.shift();
                j.results[from] = await runOne(j.file, from);
            }
        }),
    );

    const rows = [];
    for (const { file, results } of jobs) {
        const s = results.snapshot;
        const o = results.obf;
        const sText = normalize(s.out + s.err);
        const oText = normalize(o.out + o.err);
        const statusMatch = s.status === o.status;
        const verdictMatch = JSON.stringify(verdicts(s.out)) === JSON.stringify(verdicts(o.out));
        let hardMatch = hardText(s.out + s.err) === hardText(o.out + o.err);
        let unstable = [];
        if (statusMatch && verdictMatch && !hardMatch) {
            // Same retry as verify_dist: lines that differ between two runs of the SAME code are
            // wall-clock noise and are masked; anything else stays a mismatch.
            const once = async (from) => {
                const r = await runOne(file, from);
                return hardText(r.out + r.err);
            };
            const sRuns = [hardText(s.out + s.err), await once("snapshot"), await once("snapshot")].map((t) => t.split("\n"));
            const oRuns = [hardText(o.out + o.err), await once("obf"), await once("obf")].map((t) => t.split("\n"));
            const n = sRuns[0].length;
            if ([...sRuns, ...oRuns].every((r) => r.length === n)) {
                const noisy = new Set();
                for (let i = 0; i < n; i++) {
                    if (new Set(sRuns.map((r) => r[i])).size > 1 || new Set(oRuns.map((r) => r[i])).size > 1) noisy.add(i);
                }
                hardMatch = sRuns[0].every((line, i) => noisy.has(i) || line === oRuns[0][i]);
                unstable = [...noisy].map((i) => sRuns[0][i].trim());
            }
        }
        const outputMatch = sText === oText;
        rows.push({
            file,
            snapshot: s.status,
            obf: o.status,
            match: statusMatch && verdictMatch && hardMatch,
            outputMatch,
            diff: hardMatch ? (outputMatch ? "" : firstDiff(sText, oText)) : firstDiff(hardText(s.out + s.err), hardText(o.out + o.err)),
            fallback: [...new Set((o.err.match(/^\[obf-loader\].*$/gm) ?? []).map((x) => x.trim()))],
            unstable,
            failing: verdicts(s.out).filter((v) => v.startsWith("not ok")),
            passed: verdicts(s.out).filter((v) => v.startsWith("ok - ")).length,
            msSnapshot: s.ms,
            msObf: o.ms,
        });
    }
    const st = (v) => (v === 0 ? "pass" : v === 1 ? "FAIL" : String(v));
    log(`\n  ${"file".padEnd(44)}${"snap".padEnd(7)}${"obf".padEnd(7)}${"ms snap".padStart(9)}${"ms obf".padStart(9)}  result`);
    for (const r of rows) {
        const verdict = !r.match ? "MISMATCH" : r.outputMatch ? "same" : r.unstable.length ? `same (${r.unstable.length} line(s) vary run-to-run - ignored)` : "same (failure detail text differs)";
        log(`  ${r.file.replace("harness/tests/", "").padEnd(44)}${st(r.snapshot).padEnd(7)}${st(r.obf).padEnd(7)}${r.msSnapshot.toFixed(0).padStart(9)}${r.msObf.toFixed(0).padStart(9)}  ${verdict}`);
    }
    return rows;
}

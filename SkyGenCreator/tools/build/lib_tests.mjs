// Runs the harness three ways and compares them (verify_dist step b):
//   live      node --import ./harness/register.mjs <file>                    (BP/scripts as it is NOW)
//   snapshot  + --import ./tools/build/dist-register.mjs, SKYGEN_SCRIPTS_FROM=snapshot
//             (the exact, unminified source bytes the build read)
//   dist      + --import ./tools/build/dist-register.mjs, SKYGEN_SCRIPTS_FROM=dist (the minified pack)
// snapshot vs dist is the real check - same input, before/after minification, run side by side.
// live vs snapshot only shows whether BP/scripts moved on since the build.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { ROOT } from "./lib_fs.mjs";

const MODES = {
    live: { args: ["--import", "./harness/register.mjs"], from: undefined },
    snapshot: { args: ["--import", "./harness/register.mjs", "--import", "./tools/build/dist-register.mjs"], from: "snapshot" },
    dist: { args: ["--import", "./harness/register.mjs", "--import", "./tools/build/dist-register.mjs"], from: "dist" },
};
const TIMEOUT_MS = 180_000;

function runOne(file, mode) {
    return new Promise((resolve) => {
        const env = { ...process.env };
        delete env.NODE_OPTIONS;
        if (MODES[mode].from) env.SKYGEN_SCRIPTS_FROM = MODES[mode].from;
        else delete env.SKYGEN_SCRIPTS_FROM;
        const child = spawn(process.execPath, [...MODES[mode].args, file], { cwd: ROOT, env });
        let out = "";
        let err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
        child.on("close", (code, signal) => {
            clearTimeout(timer);
            resolve({ status: signal ? `killed:${signal}` : code, out, err });
        });
    });
}

// What a run's output means, independent of where the scripts were loaded from, of minified line
// numbers/identifiers in stack frames and of wall-clock timings (perf lines print "0.0287 ms").
export function normalize(text) {
    return text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .filter((l) => !l.startsWith("[dist-loader]") && !/^\s*at\s/.test(l))
        .map((l) =>
            l
                .replace(/dist_meta[\\/]src[\\/]BP[\\/]scripts/g, "BP/scripts")
                .replace(/dist[\\/]BP[\\/]scripts/g, "BP/scripts")
                .replace(/(\.js(?:\?[^:\s)]*)?):\d+(?::\d+)?/g, "$1:L")
                .replace(/\d+(?:\.\d+)?(\s*)ms\b/g, "N$1ms"),
        )
        .join("\n")
        .trimEnd();
}

// normalize() minus the indented detail under each "not ok - x" line (lib.mjs prints the error
// there; a minified run names mangled locals in e.g. "TypeError: e.foo is not a function"). What
// is left - every verdict, every note, everything a test prints - must match exactly.
export function hardText(text) {
    const out = [];
    let inFailure = false;
    for (const l of normalize(text).split("\n")) {
        if (/^not ok - /.test(l)) inFailure = true;
        else if (!/^ {4}/.test(l)) inFailure = false;
        if (inFailure && /^ {4}/.test(l)) continue;
        out.push(l);
    }
    return out.join("\n");
}

// The verdict lines: "ok - x", "not ok - x", "N/M passed".
export function verdicts(text) {
    return normalize(text)
        .split("\n")
        .filter((l) => /^(ok|not ok) - /.test(l) || /^\d+\/\d+ passed$/.test(l.trim()))
        .map((l) => l.trim());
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
        return `line ${i + 1}, column ${at + 1}:\n      snapshot: ${cut(p)}\n      dist:     ${cut(q)}`;
    }
    return "";
}

export async function runSuite({ only = [], log = console.log } = {}) {
    let files = readdirSync(join(ROOT, "harness", "tests")).filter((f) => f.endsWith(".test.mjs")).sort();
    if (only.length) files = files.filter((f) => only.includes(f.replace(/\.test\.mjs$/, "")));
    const jobs = [
        ...["boot_smoke.mjs", ...files.map((f) => `harness/tests/${f}`)].map((file) => ({ file, results: {} })),
    ];
    const queue = [];
    for (const j of jobs) for (const mode of ["snapshot", "dist", "live"]) queue.push({ j, mode });
    const width = Math.max(2, Math.min(8, availableParallelism() - 1));
    await Promise.all(
        Array.from({ length: width }, async () => {
            while (queue.length) {
                const { j, mode } = queue.shift();
                j.results[mode] = await runOne(j.file, mode);
            }
        }),
    );

    const rows = [];
    for (const { file, results } of jobs) {
        const s = results.snapshot;
        const d = results.dist;
        const l = results.live;
        const sText = normalize(s.out + s.err);
        const dText = normalize(d.out + d.err);
        const statusMatch = s.status === d.status;
        const verdictMatch = JSON.stringify(verdicts(s.out)) === JSON.stringify(verdicts(d.out));
        // Verdicts alone are too weak (a test can pass while printing different numbers - see the
        // mutation check in install_patch.md), so everything printed must match too, except the
        // error detail of a test that fails in BOTH runs.
        let hardMatch = hardText(s.out + s.err) === hardText(d.out + d.err);
        let unstable = [];
        if (statusMatch && verdictMatch && !hardMatch) {
            // Some tests print wall-clock-driven counts (scenario.floating's animated name-tag
            // writes vary run to run on the SAME code). Re-run both sides twice; a line that differs
            // between runs of the same side is noise and is masked, anything else is a real mismatch.
            const once = async (mode) => {
                const r = await runOne(file, mode);
                return hardText(r.out + r.err);
            };
            const again = async (mode) => [await once(mode), await once(mode)];
            const sRuns = [hardText(s.out + s.err), ...(await again("snapshot"))].map((t) => t.split("\n"));
            const dRuns = [hardText(d.out + d.err), ...(await again("dist"))].map((t) => t.split("\n"));
            const n = sRuns[0].length;
            if ([...sRuns, ...dRuns].every((r) => r.length === n)) {
                const noisy = new Set();
                for (let i = 0; i < n; i++) {
                    if (new Set(sRuns.map((r) => r[i])).size > 1 || new Set(dRuns.map((r) => r[i])).size > 1) noisy.add(i);
                }
                hardMatch = sRuns[0].every((line, i) => noisy.has(i) || line === dRuns[0][i]);
                unstable = [...noisy].map((i) => sRuns[0][i].trim());
            }
        }
        const outputMatch = sText === dText;
        const match = statusMatch && verdictMatch && hardMatch;
        const fallback = [...new Set((d.err.match(/^\[dist-loader\].*$/gm) ?? []).map((x) => x.trim()))];
        rows.push({
            file,
            live: l.status,
            snapshot: s.status,
            dist: d.status,
            match,
            outputMatch,
            liveMatchesSnapshot: normalize(l.out + l.err) === sText,
            diff: hardMatch ? (outputMatch ? "" : firstDiff(sText, dText)) : firstDiff(hardText(s.out + s.err), hardText(d.out + d.err)),
            fallback,
            unstable,
            failing: verdicts(s.out).filter((v) => v.startsWith("not ok")),
        });
    }
    const st = (v) => (v === 0 ? "pass" : v === 1 ? "FAIL" : String(v));
    log(`\n  ${"file".padEnd(44)}${"live".padEnd(7)}${"snap".padEnd(7)}${"dist".padEnd(7)}result`);
    for (const r of rows) {
        const verdict = !r.match
            ? "MISMATCH"
            : r.outputMatch
              ? "same"
              : r.unstable.length
                ? `same (${r.unstable.length} line(s) vary run-to-run on identical code - ignored)`
                : "same (failure detail text differs, see below)";
        log(`  ${r.file.replace("harness/tests/", "").padEnd(44)}${st(r.live).padEnd(7)}${st(r.snapshot).padEnd(7)}${st(r.dist).padEnd(7)}${verdict}`);
    }
    return rows;
}

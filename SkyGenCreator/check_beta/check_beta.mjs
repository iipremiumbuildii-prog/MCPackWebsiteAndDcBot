// Type-check every main-pack script against the BETA typings (@minecraft/server 2.11.0-beta.1.26.51-stable
// + @minecraft/server-ui 2.3.0-beta.1.26.51-stable, unpacked into check_beta/node_modules), with the same
// API-relevant filter as check/check.sh. Uses check/'s TypeScript - nothing is installed here.
// Usage (from ROOT):  node check_beta/check_beta.mjs [path-filter] [--all]
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TSC = join(HERE, "..", "check", "node_modules", "typescript", "bin", "tsc");
const res = spawnSync(process.execPath, [TSC, "-p", join(HERE, "tsconfig.json")], { encoding: "utf8", cwd: HERE });
const lines = ((res.stdout ?? "") + (res.stderr ?? "")).split(/\r?\n/).filter((l) => l.includes("error TS"));
const API = /error TS(2882|2339|2305|2307|2304|2554|2555|2345|2322|2551|2552|2724|2614|2459|2349|2351|2769|2353|2561|2739|2740|2741|1\d{3}):/;
const filter = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "";
const api = lines.filter((l) => API.test(l) && l.includes(filter));
console.log(`tsc (beta typings): ${lines.length} total diagnostics, ${api.length} API-relevant${filter ? ` matching '${filter}'` : ""}`);
for (const l of process.argv.includes("--all") ? lines : api.slice(0, 200)) console.log(l);

// Node module hook for verify_obf (same design as dist-loader.mjs): every module URL under
// ROOT/BP/scripts/ is redirected to the same relative path (query such as ?sgreload=2 kept) under
//   SKYGEN_OBF_FROM=obf       ROOT/dist_obf/BP/scripts/            (the obfuscated pack - default)
//   SKYGEN_OBF_FROM=snapshot  ROOT/dist_obf_meta/src/BP/scripts/   (frozen copy of the exact source
//                                                                  bytes the normal build read)
// It rewrites the RESULT of the next resolver, so harness/loader.mjs's mocks, ?sgreload= propagation
// and index.js stubs all still apply, and harness/loader.mjs's load hook reads the moved file. A
// module missing from the target falls back to BP/scripts and says so once on stderr.
//
// Use (from ROOT):
//   node --import ./harness/register.mjs --import ./tools/build/obf-register.mjs harness/tests/boot.test.mjs
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT_URL = new URL("../../", import.meta.url).href;
const SOURCE = `${ROOT_URL}BP/scripts/`;
const TARGETS = { obf: `${ROOT_URL}dist_obf/BP/scripts/`, snapshot: `${ROOT_URL}dist_obf_meta/src/BP/scripts/` };
let target = TARGETS.obf;
const fold = (u) => (process.platform === "win32" ? u.toLowerCase() : u);
const announced = new Set();

export function initialize(data) {
    const from = data?.from ?? "obf";
    if (!TARGETS[from]) throw new Error(`SKYGEN_OBF_FROM must be one of ${Object.keys(TARGETS).join(", ")}, not "${from}"`);
    target = TARGETS[from];
}

export async function resolve(specifier, context, nextResolve) {
    const r = await nextResolve(specifier, context);
    if (!r?.url || !fold(r.url).startsWith(fold(SOURCE))) return r;
    const rest = r.url.slice(SOURCE.length);
    const moved = target + rest;
    if (existsSync(fileURLToPath(moved.split("?")[0]))) return { ...r, url: moved };
    const file = rest.split("?")[0];
    if (!announced.has(file)) {
        announced.add(file);
        process.stderr.write(`[obf-loader] ${file} is not in ${target.slice(ROOT_URL.length)} - using BP/scripts/${file}\n`);
    }
    return r;
}

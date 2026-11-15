// Node module hook: run the harness against the BUILT scripts instead of BP/scripts, without
// touching any harness file. Every module URL under ROOT/BP/scripts/ is redirected to the same
// relative path (query such as ?sgreload=2 kept) under
//   SKYGEN_SCRIPTS_FROM=dist      ROOT/dist/BP/scripts/        (default - the minified pack)
//   SKYGEN_SCRIPTS_FROM=snapshot  ROOT/dist_meta/src/BP/scripts/  (the exact source bytes that build read)
// It works on the RESULT of the next resolver, so it composes with harness/loader.mjs in either
// registration order (mocks, the ?sgreload= propagation and the missing-index.js stubs all still
// apply). A module missing from the target (an excluded file a test imports directly) falls back
// to the source file and says so once on stderr.
//
// Use (from ROOT):
//   node --import ./harness/register.mjs --import ./tools/build/dist-register.mjs harness/tests/boot.test.mjs
//   NODE_OPTIONS=--import=./tools/build/dist-register.mjs node harness/runall.mjs
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT_URL = new URL("../../", import.meta.url).href;
const SOURCE = `${ROOT_URL}BP/scripts/`;
const TARGETS = { dist: `${ROOT_URL}dist/BP/scripts/`, snapshot: `${ROOT_URL}dist_meta/src/BP/scripts/` };
let target = TARGETS.dist;
const fold = (u) => (process.platform === "win32" ? u.toLowerCase() : u);
const announced = new Set();

export function initialize(data) {
    const from = data?.from ?? "dist";
    if (!TARGETS[from]) throw new Error(`SKYGEN_SCRIPTS_FROM must be one of ${Object.keys(TARGETS).join(", ")}, not "${from}"`);
    target = TARGETS[from];
}

export async function resolve(specifier, context, nextResolve) {
    const r = await nextResolve(specifier, context);
    if (!r?.url || !fold(r.url).startsWith(fold(SOURCE))) return r;
    const rest = r.url.slice(SOURCE.length); // "core/ui.js" or "main.js?sgreload=2"
    const moved = target + rest;
    if (existsSync(fileURLToPath(moved.split("?")[0]))) return { ...r, url: moved };
    const file = rest.split("?")[0];
    if (!announced.has(file)) {
        announced.add(file);
        process.stderr.write(`[dist-loader] ${file} is not in ${target.slice(ROOT_URL.length)} - using BP/scripts/${file}\n`);
    }
    return r;
}

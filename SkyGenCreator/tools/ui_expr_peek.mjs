// Read-only: print binding expressions from the installed game's vanilla UI files that match a
// pattern, so an RP binding can copy syntax the real game already parses.
//   node tools/ui_expr_peek.mjs "<regex>" [max]
import { readArchive } from "./brarchive.mjs";

const archive = "C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5101.0_x64__8wekyb3d8bbwe/data/resource_packs/vanilla/__brarchive/ui.brarchive";
const entries = readArchive(archive);
const re = new RegExp(process.argv[2] ?? " and ");
const max = Number(process.argv[3] ?? 25);
// The archived files are minified onto one line, so pull the expression strings out directly.
const EXPR = /"(?:source_property_name|requires)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
let shown = 0;
for (const [name, body] of entries) {
    for (const m of body.toString("utf8").matchAll(EXPR)) {
        if (!re.test(m[1])) continue;
        console.log(`${name}: ${m[1]}`);
        if (++shown >= max) process.exit(0);
    }
}
console.log(`(${shown} match(es))`);

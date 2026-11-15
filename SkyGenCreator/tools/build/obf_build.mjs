// Obfuscated build, start to finish. Entry point: tools/build_obf.mjs.
//   1. dist/ (the normal, verified build) -> dist_obf/ + dist_obf_meta/   (obfuscate.mjs)
//   2. node tools/verify_obf.mjs - static checks + the whole harness, source vs obfuscated
//   3. only on PASS: SkyGenCreator_obfuscated.mcaddon next to SkyGenCreator.mcaddon, written with
//      install.mjs's writer (pack_opt: same folder names, best deflate per entry, read back and
//      compared before it is written).
// Never installs anything, never touches dist/, dist_meta/, BP/, RP/ or SkyGenCreator.mcaddon.
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { ROOT, kb, pct } from "./lib_fs.mjs";
import { OBF, OBF_ADDON, OBF_OPTS, OBF_OPTS_LIGHT, buildObf } from "./obfuscate.mjs";
import { buildMcaddon } from "./pack_opt.mjs";

const has = (f) => process.argv.includes(f);
const LIGHT = has("--light");
if (/SkyGenCreator\.mcaddon$/i.test(OBF_ADDON)) throw new Error("build_obf must never write install.mjs's SkyGenCreator.mcaddon");

// A failed run must not leave an older obfuscated archive looking current.
if (existsSync(OBF_ADDON)) rmSync(OBF_ADDON);

console.log(`obfuscating dist/BP/scripts -> dist_obf/ (${LIGHT ? "--light: names + strings scrambled, no dead code" : "full settings"}) ...`);
let r;
try {
    r = buildObf({ opts: LIGHT ? OBF_OPTS_LIGHT : OBF_OPTS, banner: !has("--no-banner") });
} catch (e) {
    console.error(`build_obf: ${e.message}`);
    process.exit(1);
}
const s = r.sizes;
console.log(`dist_obf written to ${OBF}: ${r.scripts} scripts obfuscated in ${(r.ms / 1000).toFixed(1)} s, from the normal build of ${r.fromBuild}`);
console.log(`author banner: ${r.banner ?? "(none - BP manifest has no metadata.authors)"}`);
console.log(`BP scripts raw   ${kb(s.dist.scripts)} -> ${kb(s.obf.scripts)} (${pct(s.dist.scripts, s.obf.scripts)})`);
console.log(`.mcaddon zipped  ${kb(s.dist.zipped.mcaddon)} -> ${kb(s.obf.zipped.mcaddon)} (${pct(s.dist.zipped.mcaddon, s.obf.zipped.mcaddon)})  (zlib 9; the archive below adds 7-Zip)`);

if (!has("--no-verify")) {
    const vargs = ["tools/verify_obf.mjs", ...["--skip-tests", "--require-fresh"].filter(has)];
    const v = spawnSync(process.execPath, vargs, { cwd: ROOT, stdio: "inherit" });
    if (v.status !== 0) {
        console.error(`\nbuild_obf: node ${vargs.join(" ")} exited ${v.status ?? v.signal} - ${OBF_ADDON} was NOT written`);
        process.exit(1);
    }
}
if (has("--no-addon")) process.exit(0);
if (has("--no-verify") || has("--skip-tests")) console.log("\nWARNING: this archive was built WITHOUT the full harness check - do not share it");
const { stats } = buildMcaddon(OBF, { out: OBF_ADDON, sevenZip: !has("--no-7z") });
console.log(`\nbuilt ${OBF_ADDON} (${stats.entries} files, ${kb(stats.bytes)}; ${stats.note}) - NOT installed`);

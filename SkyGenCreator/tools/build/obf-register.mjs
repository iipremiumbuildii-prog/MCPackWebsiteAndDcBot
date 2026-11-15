// Usage (from ROOT), alongside the harness's own register.mjs:
//   node --import ./harness/register.mjs --import ./tools/build/obf-register.mjs <script>
// Redirects BP/scripts imports to dist_obf/BP/scripts (or, with SKYGEN_OBF_FROM=snapshot, to the
// frozen source snapshot in dist_obf_meta/src). See obf-loader.mjs.
import { register } from "node:module";

register("./obf-loader.mjs", import.meta.url, { data: { from: process.env.SKYGEN_OBF_FROM || "obf" } });

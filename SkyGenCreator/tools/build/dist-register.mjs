// Usage (from ROOT), alongside the harness's own register.mjs:
//   node --import ./harness/register.mjs --import ./tools/build/dist-register.mjs <script>
// Redirects BP/scripts imports to dist/BP/scripts (or, with SKYGEN_SCRIPTS_FROM=snapshot, to the
// build's source snapshot). See dist-loader.mjs.
import { register } from "node:module";

register("./dist-loader.mjs", import.meta.url, { data: { from: process.env.SKYGEN_SCRIPTS_FROM || "dist" } });

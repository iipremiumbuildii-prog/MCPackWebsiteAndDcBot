// tools/review/fixart_mutate.mjs - plants the regressions verify_genblocks must catch (the End Gateway gen with
// the End Portal Frame's top and light 1, a stone block with the metal sound). Rerun make_genblocks.mjs after!
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const tex = ROOT + "RP/textures/blocks/sg_gen/";
copyFileSync(tex + "end_portal_frame_top.png", tex + "end_gateway_top.png");
const bf = ROOT + "BP/blocks/genblocks/end_gateway.json";
const b = JSON.parse(readFileSync(bf, "utf8"));
b["minecraft:block"].components["minecraft:light_emission"] = 1;
writeFileSync(bf, JSON.stringify(b, null, 2) + "\n");
const sf = ROOT + "RP/blocks.json";
const s = JSON.parse(readFileSync(sf, "utf8"));
s["sg:genblock_bricks"].sound = "metal";
writeFileSync(sf, JSON.stringify(s, null, 2) + "\n");
console.log("planted: end_gateway top = end_portal_frame's, end_gateway light 1, bricks sound metal");

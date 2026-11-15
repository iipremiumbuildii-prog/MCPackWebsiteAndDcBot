// tools/bosses_new/colossus_muzzle.mjs - where the Seedstone Colossus's fireballs leave its body: the `maw` locator
// (front edge of the chest furnace maw) in the throw animation's HOLD pose, at the client entity's scale, as an offset
// from the entity's feet in blocks: { right, up, forward } in the boss's own frame (forward = the way its body faces).
// BP/scripts/bosses/colossus_shots.js carries these numbers as MUZZLE; harness/tests/scenario.bosses_new_shots.test.mjs
// recomputes them from the real geometry, animation and client entity files and fails if they drift apart (say the
// art changes the chest, or anim_colossus.mjs the throw pose). Run: node tools/bosses_new/colossus_muzzle.mjs
//
// Frames: colossus_render_lib.mjs works in Blockbench space (north = -Z = the model's front, east = +X = its right);
// in the world a mob's model is that space turned to its body yaw, so right = +X, up = +Y, forward = -Z here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { locatorPos, samplePose, Sc } from "./colossus_render_lib.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const js = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));

export const MUZZLE_LOCATOR = "maw";
/** Seconds into the throw animation that stand for its hold (past the 0.4 s opening, before the 3.6 s end). */
export const HOLD_AT = 1.0;

/** The muzzle in blocks, from the files on disk (or the given parsed ones). Idle breathing (+-2 deg) is left out. */
export function measureMuzzle(files = {}) {
    const geo = files.geo ?? js("RP/models/entity/bosses_new/colossus.geo.json")["minecraft:geometry"].find((g) => g.description.identifier === "geometry.sg_colossus");
    const anims = files.anims ?? js("RP/animations/bosses_new/colossus.animation.json").animations;
    const client = files.client ?? js("RP/entity/bosses_new/colossus.entity.json")["minecraft:client_entity"];
    const scale = Number(client.description.scripts?.scale ?? 1);
    const pose = samplePose([{ anim: anims["animation.sg_colossus.throw"], t: HOLD_AT }]);
    const p = locatorPos(geo, MUZZLE_LOCATOR, pose, Sc(scale, scale, scale));
    if (!p) throw new Error(`geometry.sg_colossus has no "${MUZZLE_LOCATOR}" locator`);
    return { right: p[0] / 16, up: p[1] / 16, forward: -p[2] / 16, scale };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const m = measureMuzzle();
    const r = (v) => Math.round(v * 1000) / 1000;
    console.log(`muzzle (locator "${MUZZLE_LOCATOR}", throw hold pose at ${HOLD_AT} s, scale ${m.scale}):`);
    console.log(`  { right: ${r(m.right)}, up: ${r(m.up)}, forward: ${r(m.forward)} } blocks from the feet`);
}

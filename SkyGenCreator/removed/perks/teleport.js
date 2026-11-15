// perks/teleport.js — /back and /rtp. Both hand off to world/warps.js's requestTeleport() so they
// get the same warm-up, combat/night block and void-landing rescue as /warp and /home.
import { command } from "../core/cmd.js";
import { err, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { getBackLocation, getSpawn, requestTeleport } from "../world/warps.js";
import { checkPerk, perkConfig, setPerkConfig, startPerkCooldown } from "./config.js";

// ---------------------------------------------------------------------------------------------
// /back
// ---------------------------------------------------------------------------------------------

command({ name: "back", description: "Return to where you last died or teleported from" }, (ctx) => {
    const check = checkPerk(ctx.player, "back");
    if (!check.ok) return ctx.fail(check.error);
    const dest = getBackLocation(ctx.player);
    if (!dest) return ctx.fail("You have nowhere to go back to yet.");
    startPerkCooldown(ctx.player, "back");
    requestTeleport(ctx.player, dest, "where you were");
});

// ---------------------------------------------------------------------------------------------
// /rtp — void worlds have no generated terrain, so a random spot only counts if
// dimension.getTopmostBlock() actually finds solid, non-liquid ground there.
// ---------------------------------------------------------------------------------------------

export function findLandingSpot(dimension, center, radius, maxAttempts) {
    for (let i = 0; i < maxAttempts; i++) {
        const x = Math.round(center.x + (Math.random() * 2 - 1) * radius);
        const z = Math.round(center.z + (Math.random() * 2 - 1) * radius);
        let top;
        try {
            top = dimension.getTopmostBlock({ x, z });
        } catch {
            continue; // outside the height range or the chunk is not loaded - try another spot
        }
        if (!top || top.isAir || top.isLiquid) continue;
        return { x: top.location.x + 0.5, y: top.location.y + 1, z: top.location.z + 0.5 };
    }
    return undefined;
}

command({ name: "rtp", description: "Teleport to a random spot" }, (ctx) => {
    const check = checkPerk(ctx.player, "rtp");
    if (!check.ok) return ctx.fail(check.error);
    const cfg = perkConfig("rtp");
    const spawn = getSpawn();
    const center = spawn && spawn.dim === ctx.player.dimension.id ? spawn.pos : ctx.player.location;
    const spot = findLandingSpot(ctx.player.dimension, center, cfg.radius, cfg.maxAttempts);
    if (!spot) return ctx.fail(`Could not find anywhere solid to land within ${cfg.radius} blocks after ${cfg.maxAttempts} tries.`);
    startPerkCooldown(ctx.player, "rtp");
    requestTeleport(ctx.player, { dim: ctx.player.dimension.id, pos: spot, rot: ctx.player.getRotation() }, "a random spot");
});

// Its own admin screen (not the generic perks/config.js editPerk()) because it has two extra
// fields the other five perks do not: the search radius and how many tries before giving up.
export async function openRtpAdmin(player, back) {
    const cfg = perkConfig("rtp");
    const res = await modal(player, {
        title: "Random Teleport (RTP)",
        fields: [
            { key: "enabled", type: "toggle", label: "Enabled\n§7Off by default - meant for void worlds once an admin has checked the radius.", value: cfg.enabled },
            { key: "ranks", type: "text", label: "Allowed rank ids, comma separated (blank = everyone)", value: cfg.ranks.join(", ") },
            { key: "cooldown", type: "text", label: "Cooldown seconds (0 = none)", value: String(cfg.cooldown) },
            { key: "radius", type: "text", label: "Search radius from spawn (blocks)", value: String(cfg.radius) },
            { key: "maxAttempts", type: "slider", label: "Attempts before giving up", min: 5, max: 50, value: cfg.maxAttempts },
        ],
    });
    if (!res) return back();
    const cooldown = parseAmount(res.cooldown);
    const radius = parseAmount(res.radius);
    if (!Number.isFinite(cooldown) || cooldown < 0) return err(player, "Cooldown must be a number.");
    if (!Number.isFinite(radius) || radius < 10) return err(player, "Radius must be at least 10 blocks.");
    setPerkConfig("rtp", {
        enabled: !!res.enabled,
        ranks: res.ranks.split(",").map((r) => r.trim()).filter(Boolean),
        cooldown,
        radius,
        maxAttempts: res.maxAttempts,
    });
    ok(player, "RTP settings saved.");
    return back();
}

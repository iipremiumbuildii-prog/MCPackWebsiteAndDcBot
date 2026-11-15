// koth/afk_admin.js - the AFK Zones & Rewards admin screens: zones (made like hills, from the Zone
// Wand or "around me"), the everyone-list, the rebirth multiplier and cap, the bonus tiers and the
// daily limit, the lucky roll (afk_power_admin.js) and where /afk goes. Every change re-checks
// requireAdmin() when it is applied.
import { requireAdmin } from "../core/perm.js";
import { describeRewards } from "../core/rewards.js";
import { editRewards } from "../core/rewards_ui.js";
import { confirm, err, menu, modal, ok } from "../core/ui.js";
import { requestTeleport } from "../world/warps.js";
import { AFK_INTERVAL_LIMITS, afkIntervalSeconds, afkMultiplier, multText } from "./afk.js";
import { afkDestination } from "./afk_cmd.js";
import { powerCfg } from "./afk_power.js";
import { openAfkDestination, openPowerAdmin } from "./afk_power_admin.js";
import { cleanName, destOf, pickArea, protectArea, SAFE_RULES, sizeText, unprotect, useUpWand, whereText } from "./area.js";
import { addAfkZone, AFK_DEFAULTS, afkCfg, clock, findAfkZoneByName, getAfkZone, listAfkZones, overlapName, removeAfkZone, secs, setAfkCfg } from "./store.js";

const MAX_TIERS = 10;

function tierLine(t) {
    return `Rebirth ${t.level}+: ${t.rewards.length ? describeRewards(t.rewards) : "§8nothing yet"}`;
}

function limitText(cfg) {
    const cap = Math.max(0, Math.floor(Number(cfg.dailyCap) || 0));
    return cap > 0 ? `§f${cap}§7 AFK rewards per player per day` : "§fno daily limit";
}

export function openAfkAdmin(player, back) {
    const again = () => openAfkAdmin(player, back);
    const cfg = afkCfg();
    const zones = listAfkZones();
    const perPct = Math.round((Number(cfg.perLevel) || 0) * 100);
    const body = [
        `§7Stand in an AFK zone for §f${clock(afkIntervalSeconds(cfg))}§7 to get: ${describeRewards(cfg.rewards)}`,
        `§7Money is multiplied by rebirth: §f+${perPct}%§7 per level, at most §f${multText(Math.max(1, Number(cfg.maxMult) || 1))}` +
            `§7 (Rebirth 3 = §f${multText(afkMultiplier(3, cfg))}§7).`,
        `§7Bonus tiers: ${cfg.tiers.map(tierLine).join("§7; ")}`,
        `§7Daily limit: ${limitText(cfg)}§7.`,
        `§7Lucky roll: ${powerCfg(cfg).enabled ? "§aon§7 - one extra prize a payout, better odds with a higher power score" : "§coff"}§7.`,
        `§7/afk goes to: ${afkDestination() ? `§f${afkDestination().name}` : "§cno AFK zone yet - /afk is refused"}§7.`,
        "§8AFK zones are safe zones: no PvP, no damage, no building.",
    ].join("\n");
    return menu(player, {
        title: "AFK Zones & Rewards",
        body,
        buttons: [
            { text: "§aNew AFK zone", icon: "textures/ui/color_plus", run: () => newZone(player, again) },
            { text: "Settings\n§8time, bonus and limits", icon: "textures/ui/gear", run: () => openAfkSettings(player, again) },
            {
                text: "Rewards (everyone)\n§8money grows with rebirth",
                icon: "textures/items/gold_ingot",
                run: () =>
                    editRewards(player, {
                        title: "AFK Rewards",
                        rewards: () => afkCfg().rewards,
                        save: (list) => setAfkCfg({ rewards: list }),
                        back: again,
                    }),
            },
            { text: "Rebirth bonus tiers\n§8extra rewards by rebirth", icon: "textures/items/nether_star", run: () => openTiers(player, again) },
            { text: "Lucky roll\n§7power odds, money, keys", icon: "textures/items/emerald", run: () => openPowerAdmin(player, again) },
            zones.length > 1 && { text: "/afk goes to\n§7pick the AFK zone", icon: "textures/ui/flyingascend", run: () => openAfkDestination(player, again) },
            ...zones.map((z) => ({ text: `${z.name}\n§r§8${whereText(z).replace(" in the ", ", ")}`, icon: "textures/ui/timer", run: () => openZone(player, z.id, again) })),
        ],
        back,
    });
}

// --- zones ----------------------------------------------------------------------------------------

function newZone(player, back) {
    return pickArea(player, { what: "AFK zone", radius: [2, 30, 5], back, done: (area) => zoneForm(player, area, back) });
}

async function zoneForm(player, area, back) {
    const res = await modal(player, {
        title: "New AFK Zone",
        fields: [{ key: "name", type: "text", label: `AFK zone name §7(${sizeText(area)} blocks)`, placeholder: "AFK Room" }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const made = createAfkZone(player, area, res.name);
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(player, `AFK zone "${made.zone.name}" is live. It is also a safe protected zone "${made.zone.zone}" (no PvP, no damage, no building).`);
    return openZone(player, made.zone.id, back);
}

/** Make an AFK zone (and its safe protected zone) from a picked area. */
export function createAfkZone(player, area, rawName) {
    const name = cleanName(rawName);
    if (!name) return { ok: false, error: "Give the AFK zone a name." };
    if (findAfkZoneByName(name)) return { ok: false, error: `There is already an AFK zone called "${name}".` };
    const box = { dim: area.dimension.id, min: { ...area.min }, max: { ...area.max } };
    const clash = overlapName(box);
    if (clash) return { ok: false, error: `That area overlaps ${clash}. Pick another spot.` };
    const zone = protectArea("afk", name, area, SAFE_RULES);
    if (!zone.ok) return { ok: false, error: zone.error };
    useUpWand(player, area);
    return { ok: true, zone: addAfkZone({ name, ...box, zone: zone.name }) };
}

function openZone(player, id, back) {
    const z = getAfkZone(id);
    if (!z) {
        err(player, "That AFK zone no longer exists.");
        return back();
    }
    return menu(player, {
        title: z.name,
        body: `§7Where: §f${whereText(z)}§7 (${sizeText(z)} blocks)\n§7Protected zone: §f${z.zone ?? "none"}§7 (no PvP, no damage)`,
        buttons: [
            { text: "Teleport there", icon: "textures/ui/worldsIcon", run: () => requestTeleport(player, destOf(z), z.name) },
            { text: "§cDelete this AFK zone", run: () => deleteZone(player, id, back) },
        ],
        back,
    });
}

async function deleteZone(player, id, back) {
    const z = getAfkZone(id);
    if (!z) return back();
    const yes = await confirm(player, "Delete AFK Zone", `§7Delete the AFK zone "${z.name}" and its protected zone "${z.zone ?? "-"}"?`, "Delete");
    if (!yes) return openZone(player, id, back);
    if (!requireAdmin(player)) return undefined;
    const gone = removeAfkZone(id);
    if (gone) {
        unprotect(gone.zone);
        ok(player, `AFK zone "${gone.name}" deleted.`);
    }
    return back();
}

// --- settings -------------------------------------------------------------------------------------

async function openAfkSettings(player, back) {
    const cfg = afkCfg();
    const res = await modal(player, {
        title: "AFK Settings",
        fields: [
            {
                key: "minutes",
                type: "slider",
                label: "Minutes a player must stand in an AFK zone for one reward (leaving resets it)",
                min: 1,
                max: 60,
                value: Math.max(1, Math.round(afkIntervalSeconds(cfg) / 60)),
            },
            {
                key: "perLevel",
                type: "slider",
                label: "Extra money per rebirth level, in % (50 = Rebirth 3 gets x2.5)",
                min: 0,
                max: 200,
                step: 5,
                value: secs(Math.round((Number(cfg.perLevel) || 0) * 100), 50, 0, 200),
            },
            { key: "maxMult", type: "text", label: "Highest multiplier anyone can reach (e.g. 5)", value: String(cfg.maxMult) },
            { key: "dailyCap", type: "slider", label: "AFK rewards per player per day (0 = no limit)", min: 0, max: 288, value: secs(cfg.dailyCap, 0, 0, 288) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const maxMult = parseFloat(String(res.maxMult).replace(",", ".").replace(/^x/i, ""));
    if (!Number.isFinite(maxMult) || maxMult < 1 || maxMult > 100) {
        err(player, "The highest multiplier must be a number from 1 to 100.");
        return back();
    }
    setAfkCfg({
        intervalSeconds: secs(res.minutes * 60, AFK_DEFAULTS.intervalSeconds, AFK_INTERVAL_LIMITS[0], AFK_INTERVAL_LIMITS[1]),
        perLevel: secs(res.perLevel, 50, 0, 200) / 100,
        maxMult: Math.round(maxMult * 100) / 100,
        dailyCap: secs(res.dailyCap, 0, 0, 288),
    });
    ok(player, "AFK settings saved.");
    return back();
}

// --- bonus tiers ----------------------------------------------------------------------------------

function saveTiers(tiers) {
    setAfkCfg({ tiers: [...tiers].sort((a, b) => a.level - b.level) });
}

function openTiers(player, back) {
    const again = () => openTiers(player, back);
    const tiers = afkCfg().tiers;
    return menu(player, {
        title: "Rebirth Bonus Tiers",
        body:
            "§7A tier's rewards are ADDED to the normal AFK reward for every player at that rebirth level or higher " +
            "(a Rebirth 5 player gets the R1+, R3+ and R5+ extras). Tap a tier to fill it.",
        buttons: [
            ...tiers.map((t, i) => ({ text: `Rebirth ${t.level}+\n§r§8${t.rewards.length ? `${t.rewards.length} reward(s)` : "nothing yet"}`, run: () => openTier(player, i, again) })),
            tiers.length < MAX_TIERS && { text: "§aAdd a tier", icon: "textures/ui/color_plus", run: () => addTier(player, again) },
        ],
        back,
    });
}

function openTier(player, i, back) {
    const t = afkCfg().tiers[i];
    if (!t) return back();
    const again = () => openTier(player, i, back);
    return menu(player, {
        title: `Rebirth ${t.level}+`,
        body: `§7Extra AFK rewards for Rebirth ${t.level} and up: ${t.rewards.length ? describeRewards(t.rewards) : "§8nothing yet"}`,
        buttons: [
            {
                text: "Rewards",
                icon: "textures/items/gold_ingot",
                run: () =>
                    editRewards(player, {
                        title: `Rebirth ${t.level}+ bonus`,
                        rewards: () => afkCfg().tiers[i]?.rewards ?? [],
                        save(list) {
                            const tiers = afkCfg().tiers;
                            if (!tiers[i]) return;
                            tiers[i].rewards = list;
                            setAfkCfg({ tiers }); // not re-sorted here: the index must keep pointing at this tier
                        },
                        back: again,
                    }),
            },
            { text: "Change the rebirth level", icon: "textures/items/nether_star", run: () => changeLevel(player, i, back) },
            { text: "§cDelete this tier", run: () => deleteTier(player, i, back) },
        ],
        back,
    });
}

async function changeLevel(player, i, back) {
    const t = afkCfg().tiers[i];
    if (!t) return back();
    const res = await modal(player, {
        title: "Rebirth level",
        fields: [{ key: "level", type: "slider", label: "Unlocked from this rebirth (prestige) level", min: 1, max: 100, value: Math.min(100, t.level) }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const tiers = afkCfg().tiers;
    if (!tiers[i]) return back();
    tiers[i].level = secs(res.level, t.level, 1, 100);
    saveTiers(tiers);
    ok(player, `That tier now starts at Rebirth ${tiers[i].level}.`);
    return back();
}

async function addTier(player, back) {
    const res = await modal(player, {
        title: "New bonus tier",
        fields: [{ key: "level", type: "slider", label: "Unlocked from this rebirth (prestige) level", min: 1, max: 100, value: 10 }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const tiers = afkCfg().tiers;
    if (tiers.length >= MAX_TIERS) return back();
    tiers.push({ level: secs(res.level, 10, 1, 100), rewards: [] });
    saveTiers(tiers);
    ok(player, "Tier added - tap it to give it rewards.");
    return back();
}

async function deleteTier(player, i, back) {
    const t = afkCfg().tiers[i];
    if (!t) return back();
    if (!(await confirm(player, "Delete tier", `§7Delete the Rebirth ${t.level}+ bonus tier?`, "Delete"))) return back();
    if (!requireAdmin(player)) return undefined;
    const tiers = afkCfg().tiers;
    tiers.splice(i, 1);
    // An empty list would read back as the three default slots; keep one empty slot instead.
    saveTiers(tiers.length ? tiers : [{ level: 1, rewards: [] }]);
    ok(player, "Tier deleted.");
    return back();
}

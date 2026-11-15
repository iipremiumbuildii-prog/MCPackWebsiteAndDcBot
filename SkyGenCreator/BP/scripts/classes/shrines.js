// classes/shrines.js - the Ancient Shrines. An admin taps any block with the Shrine Tool and picks a
// class: that block (stored by position) becomes the class's shrine. Anyone who uses the block gets
// the class's page - name, title, lore, stats, abilities - and can Swear the Oath. Switching from
// another class asks first and costs classCfg().switchCost (the old class keeps its progress).
// A paid class needs the player tag "classes:<id>" (/classgive, a store plugin running it from the
// console, or a Discord store class package - unlock_reward.js); without it the page shows
// classCfg().paidText instead of the oath.
// My Class (menu.js) joins and switches with the same rules: oathFlow / swearOath / classPage here.
// The first time a player finds a class's shrine it gives a one-time bonus (claimFirstFind).
// Shrine blocks cannot be broken by non-admins, explosions leave them standing (initShrines), and
// they give off a few particles while someone is near. An admin removes a shrine with the Shrine Tool
// (tap it: Remove this shrine), from Admin > Classes & PvP > Classes > Shrines, or by breaking its block
// (the shrine goes with the block - it used to stay listed, particles and all, with no block left to tap). NOT covered: pistons, and endermen picking up
// a shrine block - an admin re-places the block (or removes the shrine) if that happens.
import { ItemTypes, system, world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { every, onBreakBefore, onInteractBefore, PRIORITY, safe, warnThrottled } from "../core/events.js";
import { canAfford, fmtMoney, takeMoney } from "../core/money.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, info, menu, ok } from "../core/ui.js";
import { floorVec, posKey, prettyId } from "../core/util.js";
import { CLASSES, classById } from "./data.js";
import { dustStack as forgeDustStack } from "./forge.js";
import { DUST_ID, forgeText } from "./forge_data.js";
import { staffSpellsText } from "./gear_pieces.js";
import { giveStack, SHRINE_TOOL_ID } from "./items.js";
import { openMyClass } from "./menu.js";
import { priceLine } from "./prices.js";
import { relicLine } from "./relics_data.js";
import { SHRINE_FINDS_KEY } from "./reset.js";
import { addClassXp, emitClassEvent, getClassId, joinClass, stateOf } from "./state.js";
import { classZoneOf } from "./zones.js";

export const PAID_TAG = (id) => `classes:${id}`;
const DEFAULT_CFG = {
    switchCost: 10000,
    paidText: "The {class} is a supporter class. Unlock it from the server store, then return here and swear the oath.",
    particles: true,
    firstFindXp: 200, // first find of your OWN class's shrine: class XP
    firstFindDust: 2, // first find of any other class's shrine (or while classless): that class's Upgrade Dust
};
const cfgStore = new Store("class_cfg", () => ({}));
const shrineStore = new Store("class_shrines", () => ({ list: [] })); // [{ id, dim, x, y, z, block }]
const pendingStore = new Store("class_pending", () => ({})); // lower-case name -> [class ids] (/classgive offline)

export function classCfg() {
    return { ...DEFAULT_CFG, ...cfgStore.data };
}

export function setClassCfg(key, value) {
    cfgStore.data[key] = value;
    cfgStore.save();
}

// --- shrine storage -------------------------------------------------------------------------------------

export function listShrines() {
    return shrineStore.data.list.filter((s) => classById(s.id));
}

export function shrineAt(dimId, pos) {
    const key = posKey(dimId, floorVec(pos));
    return shrineStore.data.list.find((s) => posKey(s.dim, s) === key);
}

/** Make the block at pos the shrine of classId (a shrine already there changes class). */
export function placeShrine(dimId, pos, classId, block = "") {
    if (!classById(classId)) return undefined;
    const p = floorVec(pos);
    const old = shrineAt(dimId, p);
    if (old) {
        old.id = classId;
        old.block = block || old.block;
    } else shrineStore.data.list.push({ id: classId, dim: dimId, x: p.x, y: p.y, z: p.z, block });
    shrineStore.save();
    return shrineAt(dimId, p);
}

/** Remove a shrine (matched by its dimension and block, so a stale copy of the record works too). */
export function removeShrine(shrine) {
    if (!shrine) return false;
    const key = posKey(shrine.dim, floorVec(shrine));
    const list = shrineStore.data.list;
    const i = list.findIndex((s) => posKey(s.dim, s) === key);
    if (i < 0) return false;
    list.splice(i, 1);
    shrineStore.save();
    return true;
}

// --- the page a player sees -----------------------------------------------------------------------------

const ROMAN = ["I", "II", "III"];

export function statLines(c) {
    return (c.stats ?? []).map((s) => `§f${prettyId(s.effect)} ${ROMAN[s.amplifier] ?? s.amplifier + 1}`);
}

function abilityLine(a, note) {
    const kind = a.kind === "passive" ? "passive" : `active, ${a.cooldown ?? "?"}s`;
    return `§e${a.name}§7 (${kind})${note ? ` §8${note}` : ""}\n§7${a.desc ?? ""}`;
}

/** Everything the shrine page says about a class. */
export function classPage(c) {
    const actives = c.abilities.filter((a) => a.kind === "active");
    const passive = c.abilities.find((a) => a.kind === "passive");
    const parts = [
        `§l${c.color}${c.name}§r §7${c.title}${c.role ? ` §8- ${c.role}` : ""}`,
        c.shrine?.name ? `§o§7${c.shrine.name}§r` : "",
        ...(c.lore ?? []).map((p) => `§f${p}`),
        `§6Stats while sworn:§r\n${statLines(c).join("\n") || "§7none"}`,
        `§6Abilities:§r\n${[
            actives[0] && abilityLine(actives[0], "from the oath"),
            actives[1] && abilityLine(actives[1], "after Act I"),
            passive && abilityLine(passive, "after Act II"),
        ]
            .filter(Boolean)
            .join("\n")}`,
        c.weapon ? `§6Weapon:§r ${c.weapon.name}§r §8after Act II${relicLine(c)}` : "",
        staffSpellsText(c),
        forgeText(c),
        zoneText(c),
        c.freeWill ? "§dFree Will:§7 choose your 2 actives and passive from every class's pool." : "",
    ];
    return parts.filter(Boolean).join("\n\n");
}

/** The class page's zone line: whether an admin has set up this class's members-only zone (zones.js). */
export function zoneText(c) {
    const z = classZoneOf(c.id);
    // Only a box keeps others out (zones.js); a teleport point alone is not a members-only area.
    if (z?.box && z?.tp) return `§6Class Zone:§7 yes - a ${c.name}-only area; members teleport there from My Class.`;
    if (z?.box) return `§6Class Zone:§7 yes - a ${c.name}-only area (no teleport point yet).`;
    if (z?.tp) return "§6Class Zone:§7 a teleport point for members (no members-only area marked yet).";
    return "§6Class Zone:§7 not set up on this server yet.";
}

export function paidLocked(player, c) {
    return !!c.paid && !player.hasTag(PAID_TAG(c.id));
}

/** What swearing a new oath costs this player now: classCfg().switchCost, 0 while classless. */
export function switchCost(player) {
    return getClassId(player) ? Math.max(0, Number(classCfg().switchCost) || 0) : 0;
}

/**
 * The oath itself, after any confirm. Checks the paid tag and charges the switch cost.
 * { ok, error?, cost? }
 */
export function swearOath(player, classId) {
    const c = classById(classId);
    if (!c) return { ok: false, error: "That class no longer exists." };
    const cur = getClassId(player);
    if (cur === classId) return { ok: false, error: `You are already sworn to the ${c.name}.` };
    if (paidLocked(player, c)) return { ok: false, error: classCfg().paidText.replace(/\{class\}/g, c.name) };
    const cost = switchCost(player);
    if (cost > 0 && !takeMoney(player, cost)) return { ok: false, error: `Switching class costs ${fmtMoney(cost)}.` };
    joinClass(player, classId);
    world.sendMessage(`§8[§bSkyGen§8]§r §f${player.name}§7 swore the oath of the ${c.color}${c.name}§7.`);
    return { ok: true, cost };
}

/** The line under a class page (shrine or My Class): sworn, locked, the switch cost, or how to join. */
export function oathStatus(player, c) {
    const cur = getClassId(player);
    if (cur === c.id) return "§aYou are sworn to this class.";
    if (paidLocked(player, c)) return priceLine(c);
    const old = classById(cur);
    if (old) return `§7You are a ${old.color}${old.name}§7. Switching costs §f${fmtMoney(switchCost(player))}§7; your ${old.name} progress is kept.`;
    return "§7Swear the oath to join. You can switch later, for a price.";
}

export function openShrine(player, shrine) {
    const c = classById(shrine.id);
    if (!c) return undefined;
    emitClassEvent(player, "visit_shrine", { id: c.id });
    const bonus = claimFirstFind(player, c);
    const cur = getClassId(player);
    const locked = paidLocked(player, c);
    return menu(player, {
        title: `${c.color}${c.shrine?.name ?? c.name}`,
        body: `${classPage(c)}\n\n${oathStatus(player, c)}${bonus ? `\n\n${bonus}` : ""}`,
        buttons: [
            cur === c.id && { text: "§lMy Class", icon: "textures/items/book_writable", run: () => openMyClass(player) },
            cur !== c.id && !locked && { text: "§l§aSwear the Oath", icon: "textures/items/nether_star", run: () => oathFlow(player, c) },
        ],
        closeText: "Close",
    });
}

/**
 * Swear c's oath after the confirms: a switch always asks (and checks the cost first); `ask` also
 * asks a classless player (My Class's Join - the shrine's oath needs no second tap). True when sworn.
 */
export async function oathFlow(player, c, ask = false) {
    const refuse = (say, text) => {
        say(player, text);
        return false;
    };
    const cur = getClassId(player);
    const cost = switchCost(player);
    if (cur) {
        const old = classById(cur);
        if (cost > 0 && !canAfford(player, cost)) return refuse(err, `Switching class costs ${fmtMoney(cost)}.`);
        const body =
            `§7Leave the ${old.color}${old.name}§7 for the ${c.color}${c.name}§7${cost > 0 ? ` for §f${fmtMoney(cost)}§7` : ""}?\n\n` +
            `§7Your ${old.name} progress (level §f${stateOf(player, cur).level}§7) is kept: swear its oath again, at its shrine or from My Class, to go back.`;
        if (!(await confirm(player, "Switch Class?", body, "Swear", "Cancel"))) return refuse(info, "You keep your oath.");
    } else if (ask) {
        const later = Math.max(0, Number(classCfg().switchCost) || 0);
        const body =
            `§7Swear the oath of the ${c.color}${c.name}§7, ${c.title}?\n\n` +
            `§7Your first class is free. ${later > 0 ? `Switching later costs §f${fmtMoney(later)}§7` : "Switching later is free"}, and every class keeps its progress.`;
        if (!(await confirm(player, "Join Class?", body, "Join", "Cancel"))) return refuse(info, "You stay classless for now.");
    }
    const res = swearOath(player, c.id);
    if (!res.ok) return refuse(err, res.error);
    ok(player, `You are now a ${c.color}${c.name}§a, ${c.title}.${ask ? "" : " Open §fMy Class§a in the menu."}`);
    return true;
}

// --- the first-find bonus ---------------------------------------------------------------------------
// The first time a player finds one of a class's shrines: classCfg().firstFindXp class XP when it is
// their own class, otherwise classCfg().firstFindDust of that class's Upgrade Dust (sg:dust_<id>, the
// Class Forge's currency). Once per player per class, whichever of its shrines. The finds are kept on
// the player (core/db.js, SHRINE_FINDS_KEY, cleared by the classes /reset part). While the dust item is
// missing from the game nothing is recorded, so the gift waits for a later visit.

function finds(player) {
    const list = getPlayerData(player, SHRINE_FINDS_KEY, []);
    return Array.isArray(list) ? list : [];
}

/** True once this player has had the first-find bonus of classId's shrine. */
export function shrineFound(player, classId) {
    return finds(player).includes(classId);
}

// forge.js dustStack, so shrine dust carries the same lore as boss-drop dust and the two stack together.
function dustStack(classId, amount) {
    if (!ItemTypes.get(DUST_ID(classId))) return undefined;
    try {
        return forgeDustStack(classId, amount);
    } catch (e) {
        warnThrottled("classes.shrine.dust", e); // listed but refused by the engine
        return undefined;
    }
}

/** Hand out c's first-find bonus if this player has not had it. The line for the shrine page, or "". */
export function claimFirstFind(player, c) {
    if (!c || shrineFound(player, c.id)) return "";
    const cfg = classCfg();
    let gift;
    if (getClassId(player) === c.id) {
        const xp = Math.max(0, Math.floor(Number(cfg.firstFindXp) || 0));
        if (xp > 0) addClassXp(player, xp);
        gift = `+${xp} class XP`;
    } else {
        const n = Math.max(1, Math.min(64, Math.floor(Number(cfg.firstFindDust) || 1)));
        const stack = dustStack(c.id, n);
        if (!stack) return "";
        giveStack(player, stack);
        gift = `${n} ${c.color}${c.name} Dust§a`;
    }
    setPlayerData(player, SHRINE_FINDS_KEY, [...finds(player), c.id]);
    ok(player, `First find! The ${c.color}${c.name}§a shrine gives you ${gift}.`);
    return `§aFirst find! §f${gift.replace(/§a$/, "")}§a - a one-time gift.`;
}

// --- the Shrine Tool (admins) ----------------------------------------------------------------------------

async function openPlaceShrine(player, dimId, pos, blockId) {
    if (!requireAdmin(player)) return undefined;
    const existing = shrineAt(dimId, pos);
    const at = `§f${prettyId(blockId)}§7 at §f${pos.x} ${pos.y} ${pos.z}`;
    return menu(player, {
        title: "Shrine Tool",
        body: existing ? `${at}\n§7is the shrine of ${classById(existing.id)?.name ?? existing.id}. Pick a class to change it.` : `${at}\n§7Pick the class whose Ancient Shrine this block becomes.`,
        buttons: [
            ...CLASSES.map((c) => ({
                text: `${c.color}${c.name}${c.paid ? " §d(paid)" : ""}`,
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    placeShrine(dimId, pos, c.id, blockId);
                    return ok(player, `That block is now the ${c.color}${c.name}§a's Ancient Shrine.`);
                },
            })),
            existing && {
                text: "§cRemove this shrine",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    if (removeShrine(existing)) return ok(player, "Shrine removed (the block stays, as an ordinary block).");
                    return err(player, "That shrine was already removed.");
                },
            },
        ],
        closeText: "Cancel",
    });
}

onInteractBefore(
    PRIORITY.WAND,
    (ev) => {
        if (ev.itemStack?.typeId !== SHRINE_TOOL_ID || !isAdmin(ev.player)) return false;
        ev.cancel = true;
        if (!ev.isFirstEvent) return true;
        const player = ev.player;
        const dimId = ev.block.dimension.id;
        const pos = floorVec(ev.block.location);
        const blockId = ev.block.typeId;
        system.run(() => flow(player, (p) => openPlaceShrine(p, dimId, pos, blockId)));
        return true;
    },
    "classes.shrineTool",
);

// Using a shrine block: its page instead of whatever the block does (a chest shrine stays shut).
onInteractBefore(
    PRIORITY.TOOLS,
    (ev) => {
        const shrine = shrineAt(ev.block.dimension.id, ev.block.location);
        if (!shrine || !classById(shrine.id)) return false;
        ev.cancel = true;
        if (!ev.isFirstEvent) return true;
        const player = ev.player;
        system.run(() => flow(player, (p) => openShrine(p, shrine)));
        return true;
    },
    "classes.shrine",
);

onBreakBefore(
    PRIORITY.TOOLS,
    (ev) => {
        const shrine = shrineAt(ev.block.dimension.id, ev.block.location);
        if (!shrine) return false;
        const player = ev.player;
        if (isAdmin(player)) {
            const dim = ev.block.dimension;
            const pos = floorVec(ev.block.location);
            const was = ev.block.typeId;
            // a later handler (a protected region) may still cancel the break: only a block that really went counts
            system.runTimeout(() => {
                let now;
                try {
                    now = dim.getBlock(pos)?.typeId;
                } catch {
                    now = undefined;
                }
                if (now === undefined || now === was) return;
                const c = classById(shrine.id);
                if (removeShrine(shrine)) info(player, `The ${c?.name ?? shrine.id} Ancient Shrine was removed with its block.`);
            }, 1);
            return false;
        }
        ev.cancel = true;
        system.run(() => err(player, "An Ancient Shrine cannot be broken."));
        return true;
    },
    "classes.shrine.break",
);

// --- particles ------------------------------------------------------------------------------------------

const NEAR = 24;
const DEFAULT_PARTICLE = "minecraft:endrod";

function shrineParticles() {
    if (!classCfg().particles) return;
    const shrines = listShrines();
    if (!shrines.length) return;
    const players = world.getAllPlayers();
    for (const s of shrines) {
        const near = players.some((p) => p.dimension.id === s.dim && (p.location.x - s.x) ** 2 + (p.location.y - s.y) ** 2 + (p.location.z - s.z) ** 2 < NEAR * NEAR);
        if (!near) continue;
        const c = classById(s.id);
        const id = c.cosmetic?.particle || DEFAULT_PARTICLE;
        try {
            const dim = world.getDimension(s.dim);
            for (let i = 0; i < 2; i++) dim.spawnParticle(id, { x: s.x + 0.2 + Math.random() * 0.6, y: s.y + 1.1 + Math.random() * 0.6, z: s.z + 0.2 + Math.random() * 0.6 });
        } catch (e) {
            warnThrottled("classes.shrine.particles", e); // an unloaded chunk or an unknown particle id
        }
    }
}

// --- /classgive -----------------------------------------------------------------------------------------

function onlineByName(name) {
    const want = String(name).toLowerCase();
    return world.getAllPlayers().find((p) => p.name.toLowerCase() === want);
}

/**
 * The unlock itself, for a player who is here (/classgive, and the "classunlock" reward of the store
 * packages - unlock_reward.js): the classes:<id> tag and the line telling them. { ok, already } */
export function unlockPaidClass(player, c) {
    if (player.hasTag(PAID_TAG(c.id))) return { ok: true, already: true };
    if (!player.addTag(PAID_TAG(c.id))) return { ok: false, already: false };
    ok(player, `You unlocked the ${c.color}${c.name}§a! Find its Ancient Shrine and swear the oath.`);
    return { ok: true, already: false };
}

/** Give the paid-class tag. Offline players get it on their next join. { ok, msg } */
export function classGive(name, classArg) {
    const clean = String(name ?? "").replace(/^@/, "").replace(/"/g, "").trim();
    const c = classById(String(classArg ?? "").trim().toLowerCase());
    if (!clean) return { ok: false, msg: "Usage: /classgive <player> <class>" };
    if (!c) return { ok: false, msg: `No class "${classArg}". Classes: ${CLASSES.map((x) => x.id).join(", ")}` };
    const player = onlineByName(clean);
    if (!player) {
        const key = clean.toLowerCase();
        const list = pendingStore.data[key] ?? [];
        if (!list.includes(c.id)) list.push(c.id);
        pendingStore.data[key] = list;
        pendingStore.flush(); // a purchase must not be lost to a crash before the batched save
        return { ok: true, msg: `${clean} is offline: they get the ${c.name} unlock when they next join.` };
    }
    const res = unlockPaidClass(player, c);
    if (res.already) return { ok: true, msg: `${player.name} already has the ${c.name} unlock.` };
    if (!res.ok) return { ok: false, msg: `The ${c.name} unlock tag could not be added to ${player.name}.` };
    return { ok: true, msg: `${player.name} can now join the ${c.name}${c.paid ? "" : " (a free class - no unlock was needed)"}.` };
}

function applyPending(player) {
    const key = player.name.toLowerCase();
    const list = pendingStore.data[key];
    if (!list) return;
    delete pendingStore.data[key];
    pendingStore.flush();
    for (const id of list) {
        if (!classById(id) || player.hasTag(PAID_TAG(id))) continue;
        player.addTag(PAID_TAG(id));
        ok(player, `You unlocked the ${classById(id).color}${classById(id).name}§a! Find its Ancient Shrine and swear the oath.`);
    }
}

command(
    {
        name: "classgive",
        description: "Unlock a paid class for a player (adds the classes:<class> tag)",
        permission: "admin",
        console: true,
        params: [
            { name: "player", type: "string" },
            { name: "class", type: "string" },
        ],
    },
    (ctx, name, classArg) => {
        const res = classGive(name, classArg);
        if (!res.ok) return ctx.fail(res.msg);
        if (ctx.player) return ctx.reply(res.msg);
        console.warn(`[SkyGen] /classgive: ${res.msg}`);
        return undefined;
    },
);

export function initShrines() {
    world.afterEvents.playerSpawn.subscribe(
        safe("classes.pending", (ev) => {
            if (ev.initialSpawn) applyPending(ev.player);
        }),
    );
    every(30, "classes.shrineParticles", shrineParticles);
    // Explosions (creepers, TNT, boss blasts) leave shrine blocks standing, wherever they are. Only the
    // event's block list changes here, which a before-event allows.
    world.beforeEvents.explosion.subscribe(
        safe("classes.shrine.explosion", (ev) => {
            if (!shrineStore.data.list.length) return;
            const dimId = ev.dimension.id;
            const blocks = ev.getImpactedBlocks();
            const kept = blocks.filter((b) => !shrineAt(dimId, b.location));
            if (kept.length !== blocks.length) ev.setImpactedBlocks(kept);
        }),
    );
}

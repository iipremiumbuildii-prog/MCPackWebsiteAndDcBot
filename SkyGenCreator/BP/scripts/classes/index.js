// classes/index.js - Classes: 4 free + 3 paid classes joined at hidden Ancient Shrines (CLASSES_CONTRACT.md).
// Wires the module together: the player menu entry (My Class), the admin section (shrines, class
// zones, switch cost, paid-class text, the Shrine Tool), the {class} / {classlevel} HUD values, the class stats
// (permanent effects, no particles), the class tag and title in chat and over the head, and init() for
// every part (ABILITIES' initAbilities, QUESTS' initClassQuests, ZONES' initClassZones).
import { world } from "@minecraft/server";
import { command } from "../core/cmd.js";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { every, safe, warnThrottled } from "../core/events.js";
import { registerModule } from "../core/modules.js";
import { requireAdmin } from "../core/perm.js";
import { err, flow, menu, modal, ok } from "../core/ui.js";
import { parseAmount } from "../core/util.js";
import { addNameTagPart, applyPrefix } from "../eco/ranks.js";
import { holdsAdminRank } from "../social/chatranks.js";
import { isGod } from "../staff/control.js";
import "./reset.js"; // the /reset parts of this module (core/reset.js)
import { initAbilities } from "./abilities.js";
import { classById } from "./data.js";
import { checkArmor, initGear } from "./gear.js";
import { checkHeld, giveShrineTool, initItems, weaponClassOf } from "./items.js";
import { ICON, openMyClass } from "./menu.js";
import { openPaidPricesAdmin } from "./prices.js";
import { initClassQuests } from "./quests.js";
import { initRelics } from "./relics.js";
import { classCfg, initShrines, listShrines, removeShrine, setClassCfg } from "./shrines.js";
import { forgetPlayer, getClassId, getClassState, onClassChange, onClassEvent } from "./state.js";
import { setTesters } from "./testers.js";
import "./unlock_reward.js"; // registers the "classunlock" reward type (the store's class packages)
import { initClassZones, openClassZonesAdmin } from "./zones.js";

// --- stats: the class's permanent effects ------------------------------------------------------------
// Applied with a very long duration and no particles, and topped up when missing (death, milk) or
// weaker. What this module applied is RECORDED on the player (player data FX_KEY: { effect: amplifier }),
// so an effect the class no longer gives (left, switched, reset while offline, data changed) comes off
// again. Only a recorded effect, at the recorded amplifier and still long-lived, counts as ours: the
// duration alone cannot tell, because staff god mode (staff/control.js) gives Resistance V and Fire
// Resistance for the same 20,000,000 ticks and an admin's /effect can last millions of ticks too.
export const STAT_EFFECTS = ["health_boost", "resistance", "strength", "speed", "haste", "jump_boost", "night_vision", "fire_resistance", "water_breathing"];
const LONG = 20000000; // ticks, the API's maximum
const OURS = 1000000; // a recorded effect with less left than this was replaced by something else
export const FX_KEY = "clsFx";
const LEGACY = 10000000; // see adoptLegacy

function wantedStats(player) {
    const c = classById(getClassId(player));
    const out = new Map();
    for (const s of c?.stats ?? []) {
        const effect = String(s.effect).replace(/^minecraft:/, "");
        if (STAT_EFFECTS.includes(effect)) out.set(effect, Math.max(0, Math.min(1, s.amplifier | 0)));
    }
    return out;
}

// A player with no record yet had their stats put on by the old duration-only rule. Adopt what that
// rule gave (amplifier 0-1, more than LEGACY ticks left - an admin's /effect of 99,999 s is ~2,000,000)
// so it can still come off; never god mode's Resistance / Fire Resistance. Runs once: the record is saved.
function adoptLegacy(player) {
    const god = isGod(player);
    const out = {};
    for (const effect of STAT_EFFECTS) {
        if (god && (effect === "resistance" || effect === "fire_resistance")) continue;
        const have = player.getEffect(effect);
        if (have && have.duration > LEGACY && have.amplifier <= 1) out[effect] = have.amplifier;
    }
    return out;
}

/** Bring the player's effects in line with their class. Exported for tests; runs every 3 seconds. */
export function syncStats(player) {
    const want = wantedStats(player);
    const saved = getPlayerData(player, FX_KEY);
    const known = !!saved && typeof saved === "object";
    const rec = known ? { ...saved } : adoptLegacy(player);
    let dirty = !known;
    for (const effect of STAT_EFFECTS) {
        const have = player.getEffect(effect);
        const amp = want.get(effect);
        const ours = !!have && effect in rec && rec[effect] === have.amplifier && have.duration > OURS;
        if (amp === undefined) {
            if (ours) player.removeEffect(effect);
            if (effect in rec) {
                delete rec[effect];
                dirty = true;
            }
            continue;
        }
        if (ours && have.amplifier === amp) continue;
        if (ours) player.removeEffect(effect); // ours, at a level the class no longer gives
        else if (have && have.amplifier > amp) continue; // stronger (a potion, god mode): it wins while it lasts
        player.addEffect(effect, LONG, { amplifier: amp, showParticles: false });
        if (rec[effect] !== amp) {
            rec[effect] = amp;
            dirty = true;
        }
    }
    if (dirty) setPlayerData(player, FX_KEY, rec);
}

function statsPass() {
    for (const player of world.getAllPlayers()) {
        try {
            syncStats(player);
            checkHeld(player);
            checkArmor(player); // another class's gear armour comes off (gear.js)
        } catch (e) {
            warnThrottled("classes.stats", e);
        }
    }
}

// --- chat and name tag: "[Ironroot]" for every member, plus "[The Unmoved]" once the title is unlocked ---
// ONE name-tag part (eco/ranks.js addNameTagPart) builds both, so they reach chat through chatNameParts
// (social/chat.js: "§c[Admin]§r §6[Ironroot]§r §7[Rookie]§r §fNick§r§7: §fhi") and the name tag through
// applyPrefix - behind the chat rank and prestige tag, in front of the rank prefix, the name or nickname
// and the team; each exactly once. Classless: nothing. applyPrefix runs on every class change (init).

/** "§6[Ironroot]§r " in the class colour for a class member; undefined while classless. */
export function classTag(player) {
    const c = classById(getClassId(player));
    return c ? `${c.color}[${c.name}]§r ` : undefined;
}

export function titleTag(player) {
    const st = getClassState(player);
    if (!st?.unlocked.title) return undefined;
    const c = classById(st.id);
    const t = String(c.title ?? "").trim();
    return t ? `${c.color}[${t.charAt(0).toUpperCase()}${t.slice(1)}]§r ` : undefined;
}

addNameTagPart((player) => {
    const before = `${classTag(player) ?? ""}${titleTag(player) ?? ""}`;
    return before ? { before } : undefined;
});

// --- admin -------------------------------------------------------------------------------------------------

export function openClassAdmin(player, back) {
    const again = () => openClassAdmin(player, back);
    const cfg = classCfg();
    return menu(player, {
        title: "Classes",
        body: `§7Shrines placed: §f${listShrines().length}\n§7Switch cost: §f${cfg.switchCost}\n§7Paid classes need the tag §fclasses:<id>§7 - give it with §f/classgive <player> <class>§7 (works from the console).`,
        buttons: [
            { text: "Shrines\n§8list, teleport, remove", icon: "textures/ui/world_glyph_color", run: () => openShrineList(player, again) },
            { text: "Class Zones\n§8members-only areas", icon: "textures/ui/worldsIcon", run: () => openClassZonesAdmin(player, again) },
            { text: "Settings\n§8cost, paid text", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
            { text: "Paid Class Prices\n§7real-money prices", icon: "textures/items/emerald", run: () => openPaidPricesAdmin(player, again) },
            {
                text: "Get Shrine Tool",
                icon: "textures/ui/icon_recipe_equipment",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    giveShrineTool(player);
                    ok(player, "Tap any block with the Shrine Tool to make it a class's Ancient Shrine.");
                    return again();
                },
            },
        ],
        back,
    });
}

function openShrineList(player, back) {
    const again = () => openShrineList(player, back);
    const list = listShrines();
    return menu(player, {
        title: "Ancient Shrines",
        body: list.length ? "§7Every class shrine in the world." : "§7No shrines yet. Take the Shrine Tool and tap a block.",
        buttons: list.map((s) => {
            const c = classById(s.id);
            return { text: `${c.color}${c.name}\n§8${s.x} ${s.y} ${s.z}`, run: () => openShrineEntry(player, s, again) };
        }),
        back,
    });
}

function openShrineEntry(player, s, back) {
    const c = classById(s.id);
    return menu(player, {
        title: `${c.name} Shrine`,
        body: `§7${s.block || "block"} at §f${s.x} ${s.y} ${s.z}§7 (${s.dim.replace("minecraft:", "")})`,
        buttons: [
            {
                text: "Teleport there",
                run: () => requireAdmin(player) && player.teleport({ x: s.x + 0.5, y: s.y + 1, z: s.z + 0.5 }, { dimension: world.getDimension(s.dim) }),
            },
            {
                text: "§cRemove shrine",
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    if (removeShrine(s)) ok(player, `The ${c.name} shrine was removed (the block stays).`);
                    return back();
                },
            },
        ],
        back,
    });
}

async function openSettings(player, back) {
    const cfg = classCfg();
    const res = await modal(player, {
        title: "Class Settings",
        fields: [
            { key: "cost", type: "text", label: "Cost to switch class (0 = free; joining the first class is always free)", value: String(cfg.switchCost) },
            { key: "paid", type: "text", label: "Text a paid class's shrine shows without the unlock ({class} = its name)", value: cfg.paidText },
            { key: "particles", type: "toggle", label: "Particles at shrines while players are near", value: cfg.particles },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const cost = parseAmount(res.cost);
    if (!Number.isFinite(cost) || cost < 0) return err(player, `"${res.cost}" is not an amount.`);
    setClassCfg("switchCost", cost);
    if (res.paid) setClassCfg("paidText", res.paid);
    setClassCfg("particles", !!res.particles);
    ok(player, "Class settings saved.");
    return back();
}

// --- module ------------------------------------------------------------------------------------------------

command({ name: "class", description: "Your class: level, abilities, quests and bounties" }, (ctx) => flow(ctx.player, (p) => openMyClass(p)));

function init() {
    setTesters(holdsAdminRank, weaponClassOf); // Owner/Admin ranks may wield every class's gear (testers.js)
    initItems();
    initGear();
    initShrines();
    onClassChange((player, oldId, newId) => {
        if (oldId === newId) return;
        syncStats(player);
        applyPrefix(player);
    });
    onClassEvent((player, type, data) => {
        if (type === "unlock" && data?.what === "title") applyPrefix(player);
    });
    world.afterEvents.playerLeave.subscribe((ev) => forgetPlayer(ev.playerId));
    world.afterEvents.playerSpawn.subscribe(safe("classes.spawn", (ev) => syncStats(ev.player)));
    every(60, "classes.stats", statsPass);
    initAbilities();
    initRelics(); // the sorcery weapons' relic powers (relics.js)
    initClassQuests();
    initClassZones(); // the class zones' keep-out sweep (zones.js)
}

registerModule({
    id: "classes",
    init,
    adminMenu: { text: "Classes", icon: ICON, open: openClassAdmin },
    playerMenu: { text: "My Class", icon: ICON, group: "pvp", open: openMyClass },
    // {class}: the class name ("none" while classless, so a {?} line hides); {classlevel}: 1-30.
    hud(player) {
        const st = getClassState(player);
        return { class: st ? classById(st.id).name : "none", classlevel: st ? st.level : "none" };
    },
});

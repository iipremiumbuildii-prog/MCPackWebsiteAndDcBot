// classes/menu.js - "My Class" in the player menu: the class, level and XP bar, lore, the abilities and
// staff spells (gear_pieces.js staffSpellsText), what is unlocked,
// the weapon, the Class Armory (gear.js) and the Oath Sigil, the class's Quests and Bounties (QUESTS' screens), the
// Class Forge (forge.js: spend the class's Upgrade Dust), the Class Zone (zones_menu.js: teleport to the
// members-only zone), for a paid Free Will class the build screen, and Switch Class. A classless player gets "Choose a Class": every
// class, each opening its page (the shrine's page) with a Join confirm. Joining and switching here use
// the shrines' own code and rules (shrines.js oathFlow: paid unlock tag, switch cost, kept progress);
// the hidden shrines stay, as lore spots with a one-time first-find bonus.
import { fmtMoney } from "../core/money.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { CLASSES, classById } from "./data.js";
import { countDust, openForge } from "./forge.js";
import { regiveGear } from "./gear.js";
import { isGearWeapon, pieceName, staffSpellsText } from "./gear_pieces.js";
import { giveSigil, giveWeapon } from "./items.js";
import { openClassBounties, openClassQuests } from "./quests.js";
import { priceOf, priceTag } from "./prices.js";
import { classCfg, classPage, oathFlow, oathStatus, paidLocked, switchCost } from "./shrines.js";
import {
    abilityClass,
    abilityPool,
    activeAbilities,
    getClassId,
    getClassState,
    knownClasses,
    MAX_LEVEL,
    passiveAbility,
    setFreeWill,
    stateOf,
    xpForLevel,
} from "./state.js";
import { isTester } from "./testers.js";
import { classZoneOf } from "./zones.js";
import { openClassZone } from "./zones_menu.js";

export const ICON = "textures/items/nether_star";
const BAR = 20;

/** "[||||||||..........] 250/400 XP" - progress through the current level. */
export function xpBar(xp, level) {
    if (level >= MAX_LEVEL) return `§6${"|".repeat(BAR)} §fMAX`;
    const from = xpForLevel(level);
    const to = xpForLevel(level + 1);
    const filled = Math.max(0, Math.min(BAR, Math.floor(((xp - from) / (to - from)) * BAR)));
    return `§a${"|".repeat(filled)}§7${"|".repeat(BAR - filled)} §f${xp - from}/${to - from} XP`;
}

function abilityText(a, own) {
    const from = own ? "" : ` §7(${abilityClass(a.id)?.name ?? "?"})`;
    const kind = a.kind === "passive" ? "passive" : `${a.cooldown ?? "?"}s cooldown`;
    return `§e${a.name}${from} §7- ${kind}\n§7${a.desc ?? ""}`;
}

/** The Class Zone button's second line: testers visit every zone; members see whether theirs is set up. */
export function zoneButtonLine(player, c) {
    if (isTester(player)) return "testers: every zone";
    return classZoneOf(c.id)?.tp ? "members-only teleport" : "not set up yet";
}

function classlessBody() {
    const later = Math.max(0, Number(classCfg().switchCost) || 0);
    const hints = CLASSES.map((c) => `${c.color}${c.name}${c.paid ? ` §d(supporter${priceOf(c) ? `, §6${priceOf(c)}§d real money` : ""})` : ""}§7: ${c.shrine?.hint ?? "somewhere out there..."}`);
    return (
        `§fPick a class below: read its story, then Join. Your first class is free${later > 0 ? `; switching later costs ${fmtMoney(later)}` : ""}.\n` +
        "§7Supporter classes join once unlocked from the server store.\n\n" +
        "§6Ancient Shrines§r\n§7Find a shrine to choose your class in person: every class has a hidden one. The first time you find a class's shrine it gives a one-time gift - class XP if it is your own class, that class's Upgrade Dust if not.\n\n" +
        `§6Hints§r\n${hints.join("\n\n")}`
    );
}

function classBody(player, st) {
    const c = classById(st.id);
    const actives = activeAbilities(player);
    const passive = passiveAbility(player);
    const own = new Set(c.abilities.map((a) => a.id));
    const locked = [
        !st.unlocked.ability2 && "2nd ability - finish Act I",
        !st.unlocked.weapon && "class weapon - finish Act II",
        !st.unlocked.passive && "passive - finish Act II",
        !st.unlocked.title && `title ${c.title} - finish Act III`,
    ].filter(Boolean);
    const others = knownClasses(player)
        .filter((id) => id !== st.id)
        .map((id) => `${classById(id).color}${classById(id).name}§7 lvl ${stateOf(player, id).level}`);
    return [
        `§l${c.color}${c.name}§r §7${st.unlocked.title ? c.title : c.role ?? ""}`,
        `§7Level §f${st.level}§7/${MAX_LEVEL}\n${xpBar(st.xp, st.level)}`,
        ...(c.lore ?? []).map((p) => `§f${p}`),
        `§6Abilities§r\n${[...actives, passive].filter(Boolean).map((a) => abilityText(a, own.has(a.id))).join("\n")}`,
        staffSpellsText(c, st), // the gear staffs' own spells, noted with their rung until it is reached
        locked.length ? `§6Still locked§r\n§7${locked.join("\n")}` : "§6Every rank is unlocked.§r",
        others.length ? `§7Kept oaths: ${others.join(", ")}` : "",
    ]
        .filter(Boolean)
        .join("\n\n");
}

export function openMyClass(player, back) {
    const st = getClassState(player);
    if (!st) return openChooseClass(player, back);
    const c = classById(st.id);
    const again = () => openMyClass(player, back);
    const cost = switchCost(player);
    return menu(player, {
        title: `${c.color}My Class`,
        body: classBody(player, st),
        buttons: [
            { text: "Class Quests\n§8the story acts", icon: "textures/items/book_writable", run: () => openClassQuests(player, again) },
            { text: "Bounties\n§8short jobs, perks", icon: "textures/items/paper", run: () => openClassBounties(player, again) },
            // A class whose weapon is part of its gear gets it back from the armory instead.
            st.unlocked.weapon && !isGearWeapon(c, c.weapon?.id) && { text: `Class Weapon\n§8get it again`, icon: "textures/items/iron_sword", run: () => report(player, giveWeapon(player), "Your class weapon is in your inventory.", again) },
            c.gear && { text: "Class Armory\n§8get lost gear again", icon: "textures/items/iron_chestplate", run: () => armory(player, again) },
            { text: "Oath Sigil\n§8casts your abilities", icon: "textures/items/echo_shard", run: () => report(player, giveSigil(player), "Your Oath Sigil is in your inventory.", again) },
            { text: `Class Forge\n§8${countDust(player, c.id)} ${c.name} Dust`, icon: "textures/blocks/anvil_top_damaged_0", run: () => openForge(player, again) },
            { text: `Class Zone\n§8${zoneButtonLine(player, c)}`, icon: "textures/ui/worldsIcon", run: () => openClassZone(player, again) },
            c.freeWill && { text: "§dFree Will Build\n§8choose your abilities", icon: ICON, run: () => openFreeWill(player, again) },
            { text: `Switch Class\n§8${cost > 0 ? `costs ${fmtMoney(cost)}` : "free"}`, icon: "textures/ui/refresh", run: () => openSwitchClass(player, again) },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
}

// --- choosing from the menu: Choose a Class (classless), Switch Class (members) -----------------------

/** A class in the lists: "Galeborn (paid)" / "Skirmisher - locked", or the level a kept class is at. */
function classButton(player, c, back, home) {
    const locked = paidLocked(player, c);
    const kept = getClassId(player) && knownClasses(player).includes(c.id) ? ` - lvl ${stateOf(player, c.id).level}` : "";
    return {
        text: `${c.color}${c.name}${c.paid ? ` ${priceTag(c) || "§d(paid)"}` : ""}\n§8${c.role ?? "class"}${locked ? " - locked" : kept}`,
        icon: locked ? "textures/ui/lock" : ICON,
        run: () => openClassChoice(player, c, back, home),
    };
}

/** A classless player's My Class: every class, paid ones marked; each opens its page. */
export function openChooseClass(player, back) {
    if (getClassState(player)) return openSwitchClass(player, back);
    const again = () => openChooseClass(player, back);
    return menu(player, {
        title: "Choose a Class",
        body: classlessBody(),
        buttons: CLASSES.map((c) => classButton(player, c, again, () => openMyClass(player, back))),
        back,
        closeText: back ? undefined : "Close",
    });
}

/** A member's Switch Class: every other class, at the shrines' switch cost. `back` = My Class. */
export function openSwitchClass(player, back) {
    const st = getClassState(player);
    if (!st) return openChooseClass(player, back);
    const cur = classById(st.id);
    const cost = switchCost(player);
    const again = () => openSwitchClass(player, back);
    return menu(player, {
        title: "Switch Class",
        body:
            `§7You are a ${cur.color}${cur.name}§7 (level §f${st.level}§7). Switching costs §f${cost > 0 ? fmtMoney(cost) : "nothing"}§7.\n` +
            `§7Every class keeps its progress: switch back later and you pick up where you left off.`,
        buttons: CLASSES.filter((c) => c.id !== st.id).map((c) => classButton(player, c, again, back ?? (() => openMyClass(player)))),
        back,
        closeText: back ? undefined : "Close",
    });
}

/**
 * One class's page - the shrine's page and status line - with "Join <class>" (classless) or
 * "Switch to <class>" (members) when the player may: never their own class, never a paid class
 * without its classes:<id> unlock. The confirm, cost and join are shrines.js oathFlow's. After
 * joining `home` opens (default My Class); a cancel or refusal comes back to this page.
 */
export function openClassChoice(player, c, back, home) {
    const cur = getClassId(player);
    const can = cur !== c.id && !paidLocked(player, c);
    const again = () => openClassChoice(player, c, back, home);
    return menu(player, {
        title: `${c.color}${c.name}`,
        body: `${classPage(c)}\n\n${oathStatus(player, c)}`,
        buttons: [
            can && {
                text: `§l§a${cur ? "Switch to" : "Join"} ${c.name}`,
                icon: ICON,
                run: async () => ((await oathFlow(player, c, true)) ? (home ?? (() => openMyClass(player)))() : again()),
            },
        ],
        back,
        closeText: back ? undefined : "Close",
    });
}

function armory(player, again) {
    const res = regiveGear(player);
    return report(player, res, `Back in your inventory: §f${(res.given ?? []).map(pieceName).join("§7, §f")}`, again);
}

function report(player, res, text, again) {
    if (res.ok) ok(player, text);
    else err(player, res.error);
    return again();
}

// --- Free Will -----------------------------------------------------------------------------------------

function label(a) {
    return `${a.name} (${abilityClass(a.id)?.name ?? "?"})`;
}

/** Pick 2 actives + 1 passive from every class's pool; slot 2 needs "ability2", the passive "passive". */
export async function openFreeWill(player, back) {
    const st = getClassState(player);
    if (!st || !classById(st.id).freeWill) {
        err(player, "Only Free Will classes choose their own abilities.");
        return back?.();
    }
    const pool = abilityPool();
    const current = activeAbilities(player).map((a) => a.id);
    const passive = passiveAbility(player);
    const at = (list, id) => Math.max(0, list.findIndex((a) => a.id === id));
    const notes = [!st.unlocked.ability2 && "Slot 2 unlocks after Act I.", !st.unlocked.passive && "The passive slot unlocks after Act II."].filter(Boolean);
    const res = await modal(player, {
        title: "Free Will Build",
        submit: "Save build",
        fields: [
            {
                key: "a1",
                type: "dropdown",
                label: `§7Pick from every class's abilities - never more than a free class has.${notes.length ? `\n§7${notes.join(" ")}` : ""}\n\n§fActive slot 1`,
                options: pool.actives.map(label),
                value: at(pool.actives, current[0]),
            },
            st.unlocked.ability2 && { key: "a2", type: "dropdown", label: "§fActive slot 2", options: pool.actives.map(label), value: at(pool.actives, current[1]) },
            st.unlocked.passive && { key: "p", type: "dropdown", label: "§fPassive", options: pool.passives.map(label), value: at(pool.passives, passive?.id) },
        ],
    });
    if (!res) return back?.();
    const actives = [pool.actives[res.a1]?.id];
    if (st.unlocked.ability2) actives.push(pool.actives[res.a2]?.id);
    const out = setFreeWill(player, { actives, passive: st.unlocked.passive ? pool.passives[res.p]?.id : undefined });
    if (!out.ok) err(player, out.error);
    else {
        ok(player, "Free Will build saved.");
        info(player, `Now: ${activeAbilities(player).map((a) => `§f${a.name}`).join("§7, ")}${passiveAbility(player) ? `§7 + §f${passiveAbility(player).name}` : ""}`);
    }
    return back?.();
}

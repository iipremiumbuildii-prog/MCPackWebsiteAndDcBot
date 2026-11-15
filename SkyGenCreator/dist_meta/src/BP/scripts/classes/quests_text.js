// classes/quests_text.js - how class quest and bounty objectives, progress and rewards read, on the
// class menus and in chat. Pure text: nothing here touches the world.
import { fmtMoney } from "../core/money.js";
import { commas, duration, prettyId } from "../core/util.js";
import { classById } from "./data.js";

// The contract's objective types (CLASSES_CONTRACT.md). Anything else in data.js never counts.
export const OBJECTIVE_TYPES = ["kill", "mine", "earn", "sell", "ability", "visit_shrine", "playtime", "place_gen", "bounty"];

// The unlock ladder: what finishing act I, II and III grants, whatever the quest data says.
export const LADDER = [["ability2"], ["weapon", "passive"], ["title"]];
export const UNLOCK_IDS = ["ability2", "weapon", "passive", "title"];
const UNLOCK_NAMES = { ability2: "2nd ability", weapon: "class weapon", passive: "passive", title: "class title" };

// Temporary bounty perks may only be one of the class stat effects (contract), capped at 600 s / II.
export const PERK_EFFECTS = ["health_boost", "resistance", "strength", "speed", "haste", "jump_boost", "night_vision", "fire_resistance", "water_breathing"];
export const PERK_MAX_SECONDS = 600;
export const PERK_MAX_AMPLIFIER = 1;

const ROMAN = ["I", "II", "III", "IV", "V"];

/** The number an objective asks for (a missing or bad count reads as 1). */
export function countOf(obj) {
    const n = Math.floor(Number(obj?.count));
    return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Progress is stored in the objective's raw unit: seconds for playtime, dollars for earn, else a count. */
export function needOf(obj) {
    return obj?.type === "playtime" ? countOf(obj) * 60 : countOf(obj);
}

function shownOf(obj, raw) {
    const v = Math.max(0, Number(raw) || 0);
    if (obj?.type === "playtime") return Math.floor(v / 60);
    return obj?.type === "earn" ? v : Math.floor(v);
}

function amount(obj, n) {
    return obj?.type === "earn" ? fmtMoney(n) : commas(n);
}

const many = (n, one, more) => `${commas(n)} ${n === 1 ? one : more}`;

function shrineName(id) {
    return classById(id)?.shrine?.name ?? `the ${prettyId(id ?? "hidden")} shrine`;
}

// "Kill 10x Zombie", "Slay 5 hostile mobs", "Mine 200 gen blocks", "Earn $5,000", "Visit the Shrine of..."
export function goalText(obj) {
    const n = countOf(obj);
    const target = obj?.target;
    switch (obj?.type) {
        case "kill":
            if (target === "hostile") return `Slay ${many(n, "hostile mob", "hostile mobs")}`;
            if (target === "player") return `Defeat ${many(n, "player", "players")}`;
            return target ? `Kill ${commas(n)}x ${prettyId(target)}` : `Kill ${many(n, "mob", "mobs")}`;
        case "mine":
            if (target === "gen" || !target) return `Mine ${many(n, "gen block", "gen blocks")}`;
            return `Mine ${commas(n)}x ${prettyId(target)}`;
        case "earn":
            return `Earn ${fmtMoney(n)}`;
        case "sell":
            return `Sell ${many(n, "item", "items")}`;
        case "ability":
            return `Use class abilities ${many(n, "time", "times")}`;
        case "visit_shrine": {
            const name = shrineName(target);
            return `Visit ${/^the /i.test(name) ? name : `the ${name}`}`;
        }
        case "playtime":
            return `Play for ${many(n, "minute", "minutes")}`;
        case "place_gen":
            return `Place ${many(n, "gen", "gens")}`;
        case "bounty":
            return `Complete ${many(n, "bounty", "bounties")}`;
        default:
            return "§8(unknown objective)";
    }
}

/** A text progress bar: §a|||||§8||||||||||||||| */
export function bar(cur, target, width = 20) {
    const filled = target > 0 ? Math.max(0, Math.min(width, Math.floor((cur / target) * width))) : width;
    return `§a${"|".repeat(filled)}§8${"|".repeat(width - filled)}`;
}

/** "  ||||||||||||........ 3/10" in the objective's own unit. */
export function progressLine(obj, raw) {
    const need = needOf(obj);
    const cur = Math.min(Math.max(0, Number(raw) || 0), need);
    return `  ${bar(cur, need)} §f${amount(obj, shownOf(obj, cur))}§7/§f${amount(obj, shownOf(obj, need))}`;
}

/** The clean perk of a bounty reward, or undefined when it names no allowed effect. */
export function perkOf(reward) {
    const perk = reward?.perk;
    const effect = String(perk?.effect ?? "").replace(/^minecraft:/, "");
    if (!PERK_EFFECTS.includes(effect)) return undefined;
    const seconds = Math.min(PERK_MAX_SECONDS, Math.max(1, Math.floor(Number(perk.seconds) || 0)));
    const amplifier = Math.min(PERK_MAX_AMPLIFIER, Math.max(0, Math.floor(Number(perk.amplifier) || 0)));
    return { effect, seconds, amplifier };
}

export function perkText(perk) {
    const time = perk.seconds % 60 === 0 ? `${perk.seconds / 60} min` : duration(perk.seconds);
    return `${prettyId(perk.effect)} ${ROMAN[perk.amplifier] ?? perk.amplifier + 1} for ${time}`;
}

export function unlockText(list) {
    return list.map((u) => UNLOCK_NAMES[u] ?? u).join(" + ");
}

/** "§a$500§7, §b+100 class XP§7, §dSpeed I for 5m 0s§7, §6unlocks 2nd ability" */
export function rewardText(reward, unlocks = []) {
    const parts = [];
    const money = Number(reward?.money) || 0;
    const xp = Math.floor(Number(reward?.xp) || 0);
    if (money > 0) parts.push(`§a${fmtMoney(money)}`);
    if (xp > 0) parts.push(`§b+${commas(xp)} class XP`);
    const perk = perkOf(reward);
    if (perk) parts.push(`§d${perkText(perk)}`);
    if (unlocks.length) parts.push(`§6unlocks ${unlockText(unlocks)}`);
    return parts.join("§7, ") || "§7nothing";
}

/** What finishing act `a` grants: the ladder rung plus any unlock the last quest names itself. */
export function unlocksFor(quest, a, lastOfAct) {
    const out = new Set();
    if (UNLOCK_IDS.includes(quest?.reward?.unlock)) out.add(quest.reward.unlock);
    if (lastOfAct) for (const u of LADDER[a] ?? []) out.add(u);
    return [...out];
}

/** "Act I", "Act II"... for an act index. */
export function actLabel(a) {
    return `Act ${ROMAN[a] ?? a + 1}`;
}

// A line of lore for a finished deed. It is picked by position, so the same quest always reads the
// same way, and it names the class's own shrine and title from data.js.
export function flavourLine(def, a, q) {
    const shrine = def?.shrine?.name ?? "the shrine";
    const lines = [
        `Far away, ${shrine} hums as the deed is carved into its stone.`,
        `Another page of the ${def?.name ?? "class"} story is written in your hand.`,
        `The old oath stirs. Those who came before you would nod at this.`,
        `${def?.name ?? "Your class"} ${def?.title ?? ""}... the name fits you a little better now.`,
    ];
    return lines[(a * 7 + q) % lines.length];
}

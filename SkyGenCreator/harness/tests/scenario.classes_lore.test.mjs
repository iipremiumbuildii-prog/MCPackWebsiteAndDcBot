// Classes data (BP/scripts/classes/data.js + data_free.js + data_paid.js, agent LORE): every class is
// held to CLASSES_CONTRACT.md - fields, 2-3 lore paragraphs, only the allowed stats / ability
// primitives / objective types within their limits, exactly 2 actives + 1 passive, 3 acts with the
// unlock ladder on each act's last quest, unique ids - and the paid classes are held to the free
// classes' power budget (Minecraft's EULA: bought classes may not be stronger). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.classes_lore.test.mjs
// Vanilla ids (mobs, blocks, items, effects) are checked against @minecraft/vanilla-data; particle
// and sound ids against lists taken from the vanilla resource pack (scratchpad/vanilla/rp).
// NOT covered: whether the engine reads these fields the same way (the abilities / quests / core
// tests do that with their own fixtures), and the story text beyond its shape and length.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, run } from "./lib.mjs";
import { parseVanillaIds } from "../mock/typings.mjs";

const { CLASSES, classById, FREE_IDS, PAID_IDS } = await import("../../BP/scripts/classes/data.js");

const vanilla = (file) => parseVanillaIds(fileURLToPath(new URL(`../../check/node_modules/@minecraft/vanilla-data/lib/${file}`, import.meta.url)));
const ENTITIES = vanilla("mojang-entity.d.ts");
const BLOCKS = vanilla("mojang-block.d.ts");
const ITEMS = vanilla("mojang-item.d.ts");
const EFFECTS = vanilla("mojang-effect.d.ts");

// --- the contract's lists ------------------------------------------------------------------------
const STAT_EFFECTS = ["health_boost", "resistance", "strength", "speed", "haste", "jump_boost", "night_vision", "fire_resistance", "water_breathing"];
const NEGATIVE = ["slowness", "weakness", "poison", "blindness", "levitation", "wither"];
const PROJECTILES = ["minecraft:arrow", "sg:ember_bolt", "minecraft:snowball", "minecraft:wind_charge_projectile"];
const OBJECTIVE_TYPES = ["kill", "mine", "earn", "sell", "ability", "visit_shrine", "playtime", "place_gen", "bounty"];
const UNLOCK_LADDER = ["ability2", "weapon", "title"];
const DARK_COLOURS = ["§0", "§1", "§4", "§5", "§8"]; // core/ui.js has to swap these on the dark forms
const MAX_XP_LEVEL = 30;
const levelOf = (xp) => Math.min(MAX_XP_LEVEL, 1 + Math.floor(Math.sqrt(xp / 100)));
const XP_FOR_30 = 100 * 29 * 29;
const BOUNTIES_PER_DAY = 3; // classes/quests.js: 3 of the class's bounties per server day, each pays once

// Every field of every primitive, with its range. [lo, hi] = a number in range, an array = one of
// those. Limits the contract names are the contract's; the rest (knockback, pull power, spread, mark
// and wolf seconds, on-hit seconds) are LORE's own sanity bounds, inside abilities_prims.js clamps.
// A key ending in "?" is optional: checked only when the primitive has it.
const STEP_RULES = {
    dash: { power: [0.5, 2.5] },
    leap: { power: [0.5, 2] },
    aoe_damage: { radius: [1, 6], damage: [1, 8], knockback: [0, 1.5], "fire?": [1, 8] },
    projectile: { entity: PROJECTILES, speed: [0.5, 3], count: [1, 5], spread: [0, 15] },
    effect_self: { effect: STAT_EFFECTS, seconds: [1, 20], amplifier: [0, 2] },
    effect_area: { effect: [...STAT_EFFECTS, ...NEGATIVE], seconds: [1, 20], amplifier: [0, 2], radius: [1, 6], target: ["allies", "enemies"] },
    heal: { amount: [1, 10] },
    blink: { distance: [1, 12] },
    pull: { radius: [1, 6], power: [0.5, 1.5] },
    mark: { seconds: [1, 10] },
    summon_wolf: { count: [1, 2], seconds: [5, 30] },
};
const PASSIVE_RULES = {
    on_hit_effect: { effect: NEGATIVE, seconds: [1, 8], amplifier: [0, 1], chance: [0.01, 1] },
    lifesteal: { percent: [1, 15] },
    fall_immunity: {},
    low_hp_effect: { below: [1, 19], effect: STAT_EFFECTS, amplifier: [0, 1] },
    sneak_invis: {},
    gen_bonus: { percent: [1, 10] },
};
// Taken from the vanilla resource pack's particles/ and sounds/sound_definitions.json - ids that
// need no Molang variables to show (a coloured-dust particle without its colour shows nothing).
const PARTICLES = new Set([
    "minecraft:basic_crit_particle", "minecraft:basic_flame_particle", "minecraft:basic_smoke_particle",
    "minecraft:campfire_smoke_particle", "minecraft:critical_hit_emitter", "minecraft:end_chest", "minecraft:endrod",
    "minecraft:heart_particle", "minecraft:knockback_roar_particle", "minecraft:large_explosion",
    "minecraft:obsidian_glow_dust_particle", "minecraft:totem_particle", "minecraft:villager_happy",
    "minecraft:villager_angry", "minecraft:note_particle", "minecraft:enchanting_table_particle",
]);
const SOUNDS = new Set([
    "armor.equip_iron", "mob.irongolem.throw", "mob.blaze.shoot", "mob.evocation_illager.cast_spell", "random.bow",
    "mob.wolf.bark", "mob.shulker.teleport", "random.fizz", "mob.endermen.portal", "mob.elderguardian.curse",
    "item.trident.throw", "item.trident.thunder", "beacon.activate", "firework.large_blast", "random.levelup",
]);
// Plus the pack's ported Ken Maho fx (sg:km_* particles, km.* sounds; tools/check_km.mjs checks their files).
const KM_FX = JSON.parse(readFileSync(new URL("../../tools/km_fx.json", import.meta.url), "utf8"));
for (const id of Object.keys(KM_FX.particles)) PARTICLES.add(id);
for (const id of Object.keys(KM_FX.sounds)) SOUNDS.add(id);
// Bedrock melee damage of the vanilla weapons a class weapon may copy; bows/crossbows are ranged.
const MELEE = {
    "minecraft:wooden_sword": 5, "minecraft:stone_sword": 6, "minecraft:iron_sword": 7, "minecraft:golden_sword": 5,
    "minecraft:diamond_sword": 8, "minecraft:netherite_sword": 9, "minecraft:stone_axe": 5, "minecraft:iron_axe": 6,
    "minecraft:golden_axe": 4, "minecraft:diamond_axe": 7, "minecraft:trident": 9, "minecraft:mace": 7,
};
const RANGED = ["minecraft:bow", "minecraft:crossbow"];

const visible = (s) => String(s).replace(/§./g, "");
const isText = (s, min = 1) => typeof s === "string" && s.trim().length >= min;
const where = (...parts) => parts.filter(Boolean).join(" ");

/** Checks one primitive against its rule table; returns the list of problems. */
function checkPrimitive(p, rules, label) {
    const out = [];
    const rule = rules[p?.type];
    if (!rule) return [`${label}: unknown type ${JSON.stringify(p?.type)}`];
    const allowed = new Set(["type", ...Object.keys(rule).map((k) => k.replace(/\?$/, ""))]);
    for (const key of Object.keys(p)) if (!allowed.has(key)) out.push(`${label}: unexpected field "${key}"`);
    for (const [spec, range] of Object.entries(rule)) {
        const key = spec.replace(/\?$/, "");
        if (spec.endsWith("?") && !(key in p)) continue;
        const v = p[key];
        if (typeof range[0] === "number") {
            if (typeof v !== "number" || !(v >= range[0] && v <= range[1])) out.push(`${label}: ${key}=${v} not in ${range[0]}-${range[1]}`);
        } else if (!range.includes(v)) out.push(`${label}: ${key}=${JSON.stringify(v)} not one of ${range.join(", ")}`);
    }
    if (p.type === "effect_area") {
        if (p.target === "enemies" && !NEGATIVE.includes(p.effect)) out.push(`${label}: ${p.effect} on enemies is not a negative effect`);
        if (p.target === "allies" && NEGATIVE.includes(p.effect)) out.push(`${label}: ${p.effect} on allies`);
    }
    for (const key of ["amplifier", "count"]) if (key in p && !Number.isInteger(p[key])) out.push(`${label}: ${key} must be a whole number`);
    if (typeof p.effect === "string" && !EFFECTS.has(`minecraft:${p.effect}`)) out.push(`${label}: ${p.effect} is not a vanilla effect`);
    return out;
}

// A gear spell's `linger` (CLASSES_CONTRACT.md "Gear"): weaker follow-up pulses of its ring.
const LINGER_RULES = { linger: { pulses: [1, 3], every: [1, 3], damage: [1, 4], radius: [1, 6] } };
const gearSpellsOf = (c) => (c.gear ?? []).flatMap((r) => r.items ?? []).map((it) => (typeof it === "object" ? it?.spell : undefined)).filter(Boolean);
function checkLinger(a, label) {
    if (!("linger" in a)) return [];
    const out = checkPrimitive({ type: "linger", ...a.linger }, LINGER_RULES, `${label} linger`);
    if (!Number.isInteger(a.linger?.pulses)) out.push(`${label} linger: pulses must be a whole number`);
    const hit = Math.max(0, ...(a.steps ?? []).filter((s) => s?.type === "aoe_damage").map((s) => s.damage));
    if (!(a.linger?.damage < hit)) out.push(`${label} linger: damage ${a.linger?.damage} must be below the spell's aoe_damage (${hit})`);
    return out;
}

function checkObjective(obj, label, { main, classId }) {
    const out = [];
    if (!OBJECTIVE_TYPES.includes(obj?.type)) return [`${label}: objective type ${JSON.stringify(obj?.type)}`];
    const keys = obj.type === "visit_shrine" ? ["type", "target"] : ["kill", "mine"].includes(obj.type) ? ["type", "target", "count"] : ["type", "count"];
    for (const key of Object.keys(obj)) if (!keys.includes(key)) out.push(`${label}: unexpected objective field "${key}"`);
    if (keys.includes("count") && !(Number.isInteger(obj.count) && obj.count > 0)) out.push(`${label}: count ${obj.count}`);
    if (obj.type === "kill" && !["hostile", "player"].includes(obj.target) && !ENTITIES.has(obj.target)) out.push(`${label}: kill target ${obj.target}`);
    if (obj.type === "mine" && obj.target !== "gen" && !BLOCKS.has(obj.target)) out.push(`${label}: mine target ${obj.target}`);
    if (obj.type === "visit_shrine" && !classById(obj.target)) out.push(`${label}: no class ${obj.target}`);
    if (main) {
        // The story never forces PvP, and never depends on another class's shrine being placed.
        if (obj.type === "kill" && obj.target === "player") out.push(`${label}: a main quest may not require player kills`);
        if (obj.type === "visit_shrine" && obj.target !== classId) out.push(`${label}: a main quest visits only its own class's shrine`);
    } else if (["visit_shrine", "bounty"].includes(obj.type)) out.push(`${label}: a repeatable bounty cannot be ${obj.type}`);
    return out;
}

const problems = (list) => assert.deepEqual(list, [], list.join("\n"));

test("7 classes: 4 free and 3 paid, unique lowercase ids, classById / FREE_IDS / PAID_IDS agree", () => {
    assert.equal(CLASSES.length, 7);
    const ids = CLASSES.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, "class ids are unique");
    for (const id of ids) assert.match(id, /^[a-z_]+$/);
    assert.deepEqual(FREE_IDS, CLASSES.filter((c) => !c.paid).map((c) => c.id));
    assert.deepEqual(PAID_IDS, CLASSES.filter((c) => c.paid).map((c) => c.id));
    assert.equal(FREE_IDS.length, 4);
    assert.equal(PAID_IDS.length, 3);
    for (const c of CLASSES) assert.equal(classById(c.id), c);
    assert.equal(classById("nope"), undefined);
    assert.equal(classById(undefined), undefined);
});

test("every class has its name, title, colour, role, 2-3 lore paragraphs and a shrine", () => {
    const out = [];
    for (const c of CLASSES) {
        const L = c.id;
        if (!isText(c.name) || !isText(c.title) || !isText(c.role)) out.push(`${L}: name/title/role`);
        if (visible(`${c.name} ${c.title}`).length > 24) out.push(`${L}: "${c.name} ${c.title}" is over a 24-character button line`);
        if (!/^§[0-9a-v]$/.test(c.color ?? "") || DARK_COLOURS.includes(c.color)) out.push(`${L}: colour ${c.color}`);
        if (!Array.isArray(c.lore) || c.lore.length < 2 || c.lore.length > 3) out.push(`${L}: ${c.lore?.length} lore paragraphs`);
        else c.lore.forEach((p, i) => isText(p, 200) || out.push(`${L}: lore paragraph ${i + 1} is thin`));
        const s = c.shrine ?? {};
        if (!isText(s.name) || visible(s.name).length > 24) out.push(`${L}: shrine name ${s.name}`);
        if (!isText(s.vibe, 80) || !isText(s.hint, 60)) out.push(`${L}: shrine vibe/hint`);
    }
    problems(out);
});

test("paid classes carry paid, freeWill and a cosmetic trail; free classes carry none of them", () => {
    const out = [];
    for (const c of CLASSES) {
        if (c.paid === true) {
            if (c.freeWill !== true) out.push(`${c.id}: freeWill`);
            if (!PARTICLES.has(c.cosmetic?.particle) || c.cosmetic?.trail !== true) out.push(`${c.id}: cosmetic ${JSON.stringify(c.cosmetic)}`);
        } else {
            if (c.paid !== false) out.push(`${c.id}: paid must be true or false`);
            if (c.freeWill || c.cosmetic) out.push(`${c.id}: a free class has no Free Will / cosmetic`);
        }
    }
    problems(out);
});

test("stats: at most 2, only the allowed effects, amplifier 0-1, no effect twice", () => {
    const out = [];
    for (const c of CLASSES) {
        if (!Array.isArray(c.stats) || c.stats.length > 2) out.push(`${c.id}: ${c.stats?.length} stats`);
        const seen = new Set();
        for (const s of c.stats ?? []) {
            if (!STAT_EFFECTS.includes(s.effect)) out.push(`${c.id}: stat ${s.effect}`);
            if (![0, 1].includes(s.amplifier)) out.push(`${c.id}: ${s.effect} amplifier ${s.amplifier}`);
            if (seen.has(s.effect)) out.push(`${c.id}: ${s.effect} twice`);
            seen.add(s.effect);
        }
    }
    problems(out);
});

test("abilities: exactly active, active, passive - contract primitives only, within their limits", () => {
    const out = [];
    const ids = [];
    for (const c of CLASSES) {
        const kinds = (c.abilities ?? []).map((a) => a.kind);
        if (kinds.join() !== "active,active,passive") out.push(`${c.id}: abilities are ${kinds.join()}`);
        for (const a of c.abilities ?? []) {
            const L = `${c.id}/${a.id}`;
            ids.push(a.id);
            if (!/^[a-z_]+$/.test(a.id ?? "") || !a.id.startsWith(`${c.id}_`)) out.push(`${L}: id`);
            if (!isText(a.name) || visible(a.name).length > 24) out.push(`${L}: name ${a.name}`);
            if (!isText(a.desc, 20)) out.push(`${L}: desc`);
            if (a.kind === "active") {
                if (!Number.isInteger(a.cooldown) || a.cooldown < 15 || a.cooldown > 60) out.push(`${L}: cooldown ${a.cooldown}`);
                if (!Array.isArray(a.steps) || a.steps.length < 1 || a.steps.length > 3) out.push(`${L}: ${a.steps?.length} steps`);
                (a.steps ?? []).forEach((s, i) => out.push(...checkPrimitive(s, STEP_RULES, `${L} step ${i + 1}`)));
                if (!PARTICLES.has(a.fx?.particle) || !SOUNDS.has(a.fx?.sound)) out.push(`${L}: fx ${JSON.stringify(a.fx)}`);
                if ("passive" in a) out.push(`${L}: an active has no passive`);
                if ("linger" in a) out.push(`${L}: linger is for gear spells only (a Free Will pick never lingers)`);
            } else {
                out.push(...checkPrimitive(a.passive, PASSIVE_RULES, `${L} passive`));
                if ("steps" in a || "cooldown" in a) out.push(`${L}: a passive has no steps/cooldown`);
            }
        }
    }
    assert.equal(new Set(ids).size, ids.length, "ability ids are unique across all classes");
    problems(out);
});

// A gear weapon's own spell (CLASSES_CONTRACT.md "Gear") is held to the same rules as an active.
test("gear spells: on weapons only, unique ids, contract primitives within their limits, pack fx", () => {
    const out = [];
    const ids = new Set(CLASSES.flatMap((c) => (c.abilities ?? []).map((a) => a.id)));
    let spells = 0;
    for (const c of CLASSES) {
        for (const rung of c.gear ?? []) {
            for (const it of rung.items ?? []) {
                if (typeof it !== "object" || !("spell" in it)) continue;
                const a = it.spell ?? {};
                const L = `${c.id}/${it.id}/${a.id}`;
                spells++;
                if (it.kind === "armor" || /_(helm|helmet|chestplate|leggings|boots)$/.test(it.id)) out.push(`${L}: armour cannot cast`);
                if (!/^[a-z_]+$/.test(a.id ?? "") || !a.id.startsWith(`${c.id}_`)) out.push(`${L}: id`);
                if (ids.has(a.id)) out.push(`${L}: id already used (a spell needs its own cooldown)`);
                ids.add(a.id);
                if (!isText(a.name) || visible(a.name).length > 24) out.push(`${L}: name ${a.name}`);
                if (!isText(a.desc, 20)) out.push(`${L}: desc`);
                if (!Number.isInteger(a.cooldown) || a.cooldown < 15 || a.cooldown > 60) out.push(`${L}: cooldown ${a.cooldown}`);
                if (!Array.isArray(a.steps) || a.steps.length < 1 || a.steps.length > 3) out.push(`${L}: ${a.steps?.length} steps`);
                (a.steps ?? []).forEach((s, i) => out.push(...checkPrimitive(s, STEP_RULES, `${L} step ${i + 1}`)));
                // A class stat (~11 days) at the same or a higher level makes an effect_self a no-op for members.
                for (const s of a.steps ?? []) {
                    const stat = s?.type === "effect_self" && (c.stats ?? []).find((t) => t.effect === s.effect);
                    if (stat && stat.amplifier >= s.amplifier) out.push(`${L}: effect_self ${s.effect} does nothing for members (a class stat)`);
                }
                if (!PARTICLES.has(a.fx?.particle) || !SOUNDS.has(a.fx?.sound)) out.push(`${L}: fx ${JSON.stringify(a.fx)}`);
                out.push(...checkLinger(a, L));
                for (const key of Object.keys(a)) if (!["id", "name", "cooldown", "desc", "steps", "linger", "fx"].includes(key)) out.push(`${L}: unexpected field "${key}"`);
            }
        }
    }
    assert.equal(spells, 2, "Cinderscribe's Runeflame Staff and Staff of the Unburnt");
    problems(out);
});

test("signature weapon: sg:class_<id>_weapon copying a vanilla weapon, with a name and lore", () => {
    const out = [];
    for (const c of CLASSES) {
        const w = c.weapon ?? {};
        // or a ported weapon from the class's gear ladder (CLASSES_CONTRACT.md "gear"): budgeted by `base`
        const inGear = (c.gear ?? []).some((r) => (r.items ?? []).some((it) => (it?.id ?? it) === w.id));
        if (w.id !== `sg:class_${c.id}_weapon` && !inGear) out.push(`${c.id}: weapon id ${w.id}`);
        if (!isText(w.name) || visible(w.name).length > 24) out.push(`${c.id}: weapon name ${w.name}`);
        if (!Array.isArray(w.lore) || w.lore.length < 1 || w.lore.length > 4 || !w.lore.every((l) => isText(l))) out.push(`${c.id}: weapon lore`);
        if (!ITEMS.has(w.base) || !(w.base in MELEE || RANGED.includes(w.base))) out.push(`${c.id}: weapon base ${w.base}`);
    }
    problems(out);
});

test("3 acts of 3-5 quests, unique ids, contract objectives only, the unlock ladder on each act's last quest", () => {
    const out = [];
    const ids = [];
    for (const c of CLASSES) {
        if (!Array.isArray(c.acts) || c.acts.length !== 3) {
            out.push(`${c.id}: ${c.acts?.length} acts`);
            continue;
        }
        c.acts.forEach((act, ai) => {
            const L = `${c.id} act ${ai + 1}`;
            if (!isText(act.name) || visible(act.name).length > 24 || !act.name.startsWith(`Act ${"I".repeat(ai + 1)} - `)) out.push(`${L}: name ${act.name}`);
            if (!isText(act.story, 120)) out.push(`${L}: story`);
            const qs = act.quests ?? [];
            if (qs.length < 3 || qs.length > 5) out.push(`${L}: ${qs.length} quests`);
            qs.forEach((q, qi) => {
                const QL = `${L} quest ${q.id}`;
                ids.push(q.id);
                if (q.id !== `${c.id}_${ai + 1}_${qi + 1}`) out.push(`${QL}: id should be ${c.id}_${ai + 1}_${qi + 1}`);
                if (!isText(q.name) || visible(q.name).length > 24) out.push(`${QL}: name ${q.name}`);
                if (!isText(q.story, 90)) out.push(`${QL}: story`);
                out.push(...checkObjective(q.objective, QL, { main: true, classId: c.id }));
                const r = q.reward ?? {};
                if (!Number.isInteger(r.money) || !Number.isInteger(r.xp) || r.xp <= 0) out.push(`${QL}: reward ${JSON.stringify(r)}`);
                const last = qi === qs.length - 1;
                if (last && r.unlock !== UNLOCK_LADDER[ai]) out.push(`${QL}: last quest of act ${ai + 1} must unlock "${UNLOCK_LADDER[ai]}", has ${r.unlock}`);
                if (!last && "unlock" in r) out.push(`${QL}: only an act's last quest unlocks anything`);
                for (const key of Object.keys(r)) if (!["money", "xp", "unlock"].includes(key)) out.push(`${QL}: reward field ${key}`);
            });
        });
    }
    assert.equal(new Set(ids).size, ids.length, "quest ids are unique across all classes");
    problems(out);
});

test("bounties: 4-6 repeatables with money, xp and a temporary perk from the stats list", () => {
    const out = [];
    const ids = [];
    for (const c of CLASSES) {
        const bs = c.bounties ?? [];
        if (bs.length < 4 || bs.length > 6) out.push(`${c.id}: ${bs.length} bounties`);
        bs.forEach((b, i) => {
            const L = `${c.id} bounty ${b.id}`;
            ids.push(b.id);
            if (b.id !== `${c.id}_b${i + 1}`) out.push(`${L}: id should be ${c.id}_b${i + 1}`);
            if (!isText(b.name) || visible(b.name).length > 24) out.push(`${L}: name ${b.name}`);
            out.push(...checkObjective(b.objective, L, { main: false, classId: c.id }));
            const r = b.reward ?? {};
            if (!(Number.isInteger(r.money) && r.money >= 200 && r.money <= 5000)) out.push(`${L}: money ${r.money} outside $200-$5k`);
            if (!(Number.isInteger(r.xp) && r.xp >= 100 && r.xp <= 2500)) out.push(`${L}: xp ${r.xp}`);
            const p = r.perk ?? {};
            if (!STAT_EFFECTS.includes(p.effect) || !(p.seconds > 0 && p.seconds <= 600) || ![0, 1].includes(p.amplifier)) out.push(`${L}: perk ${JSON.stringify(p)}`);
        });
    }
    assert.equal(new Set(ids).size, ids.length, "bounty ids are unique across all classes");
    problems(out);
});

test("economy: story money $500-$50k rising act by act, story XP leaves level 30 to 1-2 weeks of bounties", () => {
    const out = [];
    for (const c of CLASSES) {
        let prevTop = 0;
        let storyXp = 0;
        c.acts.forEach((act, ai) => {
            const money = act.quests.map((q) => q.reward.money);
            storyXp += act.quests.reduce((n, q) => n + q.reward.xp, 0);
            if (Math.min(...money) < 500 || Math.max(...money) > 50000) out.push(`${c.id} act ${ai + 1}: money ${money}`);
            if (Math.min(...money) < prevTop) out.push(`${c.id} act ${ai + 1}: pays less than act ${ai} did`);
            prevTop = Math.max(...money);
        });
        // The story alone must not reach the top: level 30 is earned with bounties. classes/quests.js
        // offers BOUNTIES_PER_DAY of the class's bounties per server day, each paying once, so a
        // dedicated player who does all of them every day (and the story alongside) needs 1-2 weeks.
        const level = levelOf(storyXp);
        if (level < 15 || level > 24) out.push(`${c.id}: the story alone reaches level ${level}`);
        const days = (XP_FOR_30 - storyXp) / (BOUNTIES_PER_DAY * avgBountyXp(c));
        if (days < 7 || days > 14) out.push(`${c.id}: ${days.toFixed(1)} days of bounties to level 30`);
    }
    assert.equal(levelOf(XP_FOR_30), 30);
    assert.equal(levelOf(XP_FOR_30 - 1), 29);
    problems(out);
});

// The highest value every numeric field reaches across the FREE classes, per primitive type.
function freeBudget() {
    const steps = {};
    const passives = {};
    const stats = {};
    let minCooldown = Infinity;
    let maxSteps = 0;
    let melee = 0;
    let ranged = false;
    let perkSeconds = 0;
    let perkAmp = 0;
    const raise = (table, p) => {
        const row = (table[p.type] ??= {});
        for (const [k, v] of Object.entries(p)) if (typeof v === "number") row[k] = Math.max(row[k] ?? -Infinity, v);
    };
    for (const c of CLASSES.filter((x) => !x.paid)) {
        for (const a of c.abilities) {
            if (a.kind === "passive") raise(passives, a.passive);
            else {
                minCooldown = Math.min(minCooldown, a.cooldown);
                maxSteps = Math.max(maxSteps, a.steps.length);
                for (const s of a.steps) raise(steps, s);
            }
        }
        for (const s of c.stats) stats[s.effect] = Math.max(stats[s.effect] ?? -1, s.amplifier);
        if (RANGED.includes(c.weapon.base)) ranged = true;
        else melee = Math.max(melee, MELEE[c.weapon.base]);
        for (const b of c.bounties) {
            perkSeconds = Math.max(perkSeconds, b.reward.perk.seconds);
            perkAmp = Math.max(perkAmp, b.reward.perk.amplifier);
        }
    }
    const free = CLASSES.filter((x) => !x.paid);
    const story = free.map(storyTotals);
    const storyMoney = Math.max(...story.map((t) => t.money));
    const storyXp = Math.max(...story.map((t) => t.xp));
    const bountyXp = Math.max(...free.map(avgBountyXp));
    // A free gear spell's linger (Runeflame Circle): the most pulses, damage and reach, the shortest gap.
    let linger;
    for (const l of free.flatMap(gearSpellsOf).map((a) => a.linger).filter(Boolean)) {
        linger ??= { pulses: 0, damage: 0, radius: 0, every: Infinity };
        for (const k of ["pulses", "damage", "radius"]) linger[k] = Math.max(linger[k], l[k]);
        linger.every = Math.min(linger.every, l.every);
    }
    return { steps, passives, stats, minCooldown, maxSteps, melee, ranged, perkSeconds, perkAmp, storyMoney, storyXp, bountyXp, linger };
}

function storyTotals(c) {
    const quests = c.acts.flatMap((a) => a.quests);
    return { money: quests.reduce((n, q) => n + q.reward.money, 0), xp: quests.reduce((n, q) => n + q.reward.xp, 0) };
}
const avgBountyXp = (c) => c.bounties.reduce((n, b) => n + b.reward.xp, 0) / c.bounties.length;

/** Every way class `c` goes over the free classes' budget `free` (a list of problems). */
function budgetProblems(c, free) {
    const out = [];
    const within = (table, p, label) => {
        const row = table[p.type];
        if (!row) return out.push(`${label}: no free class uses ${p.type}, so it cannot be compared`);
        for (const [k, v] of Object.entries(p)) if (typeof v === "number" && v > row[k]) out.push(`${label}: ${p.type}.${k}=${v} is over the free maximum ${row[k]}`);
    };
    for (const a of c.abilities) {
        const L = `${c.id}/${a.id}`;
        if (a.kind === "passive") within(free.passives, a.passive, L);
        else {
            if (a.cooldown < free.minCooldown) out.push(`${L}: cooldown ${a.cooldown} is shorter than any free active (${free.minCooldown})`);
            if (a.steps.length > free.maxSteps) out.push(`${L}: more steps than any free active`);
            for (const s of a.steps) within(free.steps, s, L);
        }
    }
    for (const s of c.stats) if (!(s.effect in free.stats) || s.amplifier > free.stats[s.effect]) out.push(`${c.id}: stat ${s.effect} ${s.amplifier} is over the free classes'`);
    if (RANGED.includes(c.weapon.base) ? !free.ranged : MELEE[c.weapon.base] > free.melee) out.push(`${c.id}: weapon ${c.weapon.base} hits harder than any free weapon`);
    for (const b of c.bounties) {
        if (b.reward.perk.seconds > free.perkSeconds || b.reward.perk.amplifier > free.perkAmp) out.push(`${c.id}: bounty ${b.id} perk over the free maximum`);
    }
    const t = storyTotals(c);
    if (t.money > free.storyMoney || t.xp > free.storyXp) out.push(`${c.id}: the story pays more than any free class's`);
    if (avgBountyXp(c) > free.bountyXp) out.push(`${c.id}: bounties level faster than any free class's`);
    for (const a of gearSpellsOf(c).filter((s) => s.linger)) {
        const l = a.linger;
        const f = free.linger;
        if (!f) out.push(`${c.id}/${a.id}: no free spell lingers, so its linger cannot be compared`);
        else if (l.pulses > f.pulses || l.damage > f.damage || l.radius > f.radius || l.every < f.every) out.push(`${c.id}/${a.id}: linger over the free maximum`);
    }
    return out;
}

test("paid classes stay inside the free classes' power budget, number by number", () => {
    const free = freeBudget();
    problems(CLASSES.filter((x) => x.paid).flatMap((c) => budgetProblems(c, free)));
});

test("the checks themselves catch a class that breaks the contract or the budget", () => {
    const free = freeBudget();
    const paid = CLASSES.find((x) => x.paid);
    const clone = structuredClone(paid);
    const active = clone.abilities.find((a) => a.kind === "active");
    active.steps = [{ type: "aoe_damage", radius: 4, damage: free.steps.aoe_damage.damage + 1, knockback: 0 }];
    active.cooldown = free.minCooldown - 1;
    clone.stats = [{ effect: "strength", amplifier: 1 }];
    clone.weapon.base = "minecraft:netherite_sword";
    const spell = { id: `${clone.id}_ring`, steps: [{ type: "aoe_damage", radius: 4, damage: 4, knockback: 0 }], linger: { ...free.linger, pulses: free.linger.pulses + 1 } };
    clone.gear = [{ at: "act2", items: [{ id: "sg:x_rod", spell }] }];
    const found = budgetProblems(clone, free).join("\n");
    for (const part of ["aoe_damage.damage", "cooldown", "stat strength", "hits harder", "linger over the free maximum"]) assert.ok(found.includes(part), `caught: ${part}\n${found}`);
    const ring = (linger) => checkLinger({ steps: [{ type: "aoe_damage", radius: 4, damage: 4, knockback: 0 }], linger }, "x");
    assert.deepEqual(ring({ pulses: 2, every: 2, damage: 2, radius: 4 }), [], "a weaker ring that lingers");
    assert.equal(ring({ pulses: 4, every: 0.5, damage: 2, radius: 7 }).length, 3, "4 pulses, 0.5 s apart, radius 7 break the contract");
    assert.equal(ring({ pulses: 2, every: 2, damage: 4, radius: 4 }).length, 1, "a pulse as strong as the cast is not weaker");
    assert.equal(ring({ pulses: 1.5, every: 2, damage: 2, radius: 4, fire: 4 }).length, 2, "whole pulses; a pulse never sets on fire");
    assert.equal(checkPrimitive({ type: "aoe_damage", radius: 7, damage: 9, knockback: 0 }, STEP_RULES, "x").length, 2, "radius 7 and damage 9 break the contract");
    assert.equal(checkPrimitive({ type: "effect_area", effect: "poison", seconds: 5, amplifier: 0, radius: 4, target: "allies" }, STEP_RULES, "x").length, 1);
    assert.equal(checkPrimitive({ type: "teleport_home" }, STEP_RULES, "x").length, 1, "an unknown primitive is refused");
    assert.deepEqual(checkPrimitive({ type: "aoe_damage", radius: 4, damage: 4, knockback: 0.6, fire: 4 }, STEP_RULES, "x"), [], "aoe_damage may set enemies on fire");
    assert.equal(checkPrimitive({ type: "aoe_damage", radius: 4, damage: 4, knockback: 0, fire: 9 }, STEP_RULES, "x").length, 1, "fire over 8 s breaks the contract");
    assert.equal(checkPrimitive({ type: "aoe_damage", radius: 4, damage: 4, knockback: 0, fire: "yes" }, STEP_RULES, "x").length, 1, "fire is seconds");
    assert.equal(checkPrimitive({ type: "projectile", entity: PROJECTILES[0], speed: 1, count: 1, spread: 0, fire: 4 }, STEP_RULES, "x").length, 1, "only aoe_damage has fire");
    assert.equal(checkObjective({ type: "craft", count: 3 }, "x", { main: true, classId: "x" }).length, 1, "an unknown objective is refused");
    assert.equal(checkObjective({ type: "kill", target: "player", count: 3 }, "x", { main: true, classId: "x" }).length, 1, "main quests never force PvP");
});

await run();

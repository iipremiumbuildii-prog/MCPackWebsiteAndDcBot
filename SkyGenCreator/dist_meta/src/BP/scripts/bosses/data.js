// bosses/data.js - the ported "all bosses" add-on's bosses (namespace tnt:, BOSSES_CONTRACT.md) as the
// class drops see them, and the pure maths of the payout. No world access, no imports.
//
// FORM CHAINS, read from the add-on's BP entity files (scratchpad/bosses/be/all bosses BE/entities):
// every boss is several entity types in a row. A fight form dying runs its `minecraft:on_death` event,
// which TRANSFORMS it into the next one (a new entity, a new id); timers move the in-between ones on.
// Fight-form health is 4x the add-on's (the owner's "give each boss 4x health"; the add-on's in brackets).
//   Demon King    lord_demon_selado (sealed; woken with tnt:olho_boss) -> lord_demon (400 hp [100])
//                 -> dies -> lord_demon_trasformar (10 s cutscene) -> lord_demon_v2 (400 hp [100])
//                 -> dies -> lord_demon_morte (death prop, 4 s; summons tnt:drop) -> tnt:despawn
//   Ender Warlord tnt:pedra (the portal stone; sealed) -> pedra_1 .. pedra_6 (timed) -> boss_enderman
//                 (400 [100]) -> dies -> boss_trocar_arma_2 (1.4 s weapon swap)
//                 -> boss_enderman_martelo (400) -> boss_trocar_arma_3 -> boss_enderman_lanca (400)
//                 -> boss_trocar_arma_4 -> boss_enderman_foice (400) -> boss_trocar_arma_5
//                 -> boss_enderman_luva (600 [150]) -> dies -> boss_trocar_arma_6 (3 s) -> tnt:bau (the
//                 chest prop; summons tnt:drop_end) -> tnt:despawn
//   Shadow Golem  golem_shadow_selado (sealed; woken with tnt:cristal_renacimento) -> golem_shadow
//                 (2400 hp [600]) -> dies -> golem_shadow_morte (death prop, 5.8 s) -> tnt:despawn
// SkyGen's own bosses (sg:, BP/entities/bosses_new; no seal - their summon item spawns the fight form):
//   Hollow Wraith      sg:boss_wraith (2400 hp; flies, bolt volleys, blinks, calls sg:hollow_shade
//                      minions - not boss forms: they never pay) -> dies, no next form
//   Seedstone Colossus sg:boss_colossus (3200 hp; slams, throws sg:colossus_shard) -> dies ->
//                      sg:colossus_death (death prop, 4.2 s; bosses/deathprop.js spawns it when the
//                      runtime skips on_death)
// The between / prop / sealed forms have a damage_sensor that deals no damage: only FIGHT forms are hit.
// ONE FIGHT = ONE PAYOUT: damage on any fight form of a chain carries over to the next form (tracker.js
// follows the transformations), and the fight pays once, at the LAST form's death - or when a death
// prop appears, or when a fight form dies and no next form follows within DEATH_GRACE_TICKS (a runtime
// where on_death does not transform: that death was the last one).
// ENTRY forms (each boss's first fight form) are only ever reached from a sealed form / the portal stone
// (or a /summon, a spawn egg or an sg: boss's summon item), never from a running fight: they always start a fight of their own, even
// though the game reports their spawn as Transformed. Every form's `prev` / `next` (the chain below)
// say which form it came out of and turns into.

/** Kinds of a boss form: "fight" (takes damage), "between" (a timed transition), "prop" (the death
 *  animation / loot chest: its appearance means the boss is dead), "sealed" (not woken yet).
 *  The chain runs sealed (in order) -> fight[0] -> between[0] -> fight[1] -> between[1] ... -> props.
 *  `icon`: the boss's summon item picture (the admin Bosses screen). */
export const BOSSES = [
    {
        id: "demon_lord", // the id stays (saved config keys); players see "Demon King" everywhere
        name: "Demon King",
        color: "§c",
        icon: "textures/bosses/items/invocar_boss",
        pool: 12, // weakest: two forms, 800 hp in all, 9 damage a hit
        money: 1200,
        fight: ["tnt:lord_demon", "tnt:lord_demon_v2"],
        between: ["tnt:lord_demon_trasformar"],
        props: ["tnt:lord_demon_morte"],
        sealed: ["tnt:lord_demon_selado"],
    },
    {
        id: "shadow_golem",
        name: "Shadow Golem",
        color: "§9",
        icon: "textures/bosses/items/invocar_boss_golem_shadow",
        pool: 24, // one form, 2400 hp, 10 damage a hit plus its shockwaves
        money: 2400,
        fight: ["tnt:golem_shadow"],
        between: [],
        props: ["tnt:golem_shadow_morte"],
        sealed: ["tnt:golem_shadow_selado"],
    },
    {
        id: "ender_warlord",
        name: "Ender Warlord",
        color: "§d",
        icon: "textures/bosses/items2/portal",
        pool: 40, // five weapon forms, 2200 hp in all, up to 15 damage a hit
        money: 4000,
        fight: ["tnt:boss_enderman", "tnt:boss_enderman_martelo", "tnt:boss_enderman_lanca", "tnt:boss_enderman_foice", "tnt:boss_enderman_luva"],
        between: ["tnt:boss_trocar_arma_2", "tnt:boss_trocar_arma_3", "tnt:boss_trocar_arma_4", "tnt:boss_trocar_arma_5", "tnt:boss_trocar_arma_6"],
        props: ["tnt:bau"],
        sealed: ["tnt:pedra", "tnt:pedra_1", "tnt:pedra_2", "tnt:pedra_3", "tnt:pedra_4", "tnt:pedra_5", "tnt:pedra_6"],
    },
    {
        id: "hollow_wraith",
        name: "Hollow Wraith",
        color: "§5",
        icon: "textures/items/bosses_new/summon_wraith",
        pool: 44, // 2400 hp in the air: blinks away when hit, bolt volleys (blind + slow), 11-damage claws, minions
        money: 4400,
        fight: ["sg:boss_wraith"],
        between: [],
        props: [],
        sealed: [],
    },
    {
        id: "seedstone_colossus",
        name: "Seedstone Colossus",
        color: "§6",
        icon: "textures/items/bosses_new/summon_colossus",
        pool: 50, // strongest: 3200 hp, no knockback, 14-damage fists, 12-damage slams, thrown chunks
        money: 5000,
        fight: ["sg:boss_colossus"],
        between: [],
        props: ["sg:colossus_death"],
        sealed: [],
    },
];

/** The entities whose death pays out: each boss's LAST fight form (BOSSES_CONTRACT.md). */
export const BOSS_IDS = BOSSES.map((b) => b.fight[b.fight.length - 1]);

/** A contributor below this share of the players' damage gets no drops. */
export const MIN_SHARE = 0.03;
/** A boss entity nobody announced (it was there before the scripts started) joins a fight within this. */
export const LINK_RADIUS = 48;
/**
 * A transformation's new form (between, next fight form, death prop) links to a fight of its boss only
 * within this many blocks of fight.pos: the new entity appears exactly where the old one stood, and
 * fight.pos moves with every hit and every spawn. The between forms cannot walk or be pushed (no
 * movement, is_pushable false, knockback_resistance 10.5); the slack covers a short fall and the
 * killing blow's knockback. Radius alone does not tell two side-by-side fights apart: the tracker
 * also checks that the fight holds the form this one came out of (`prev`).
 */
export const TRANSFORM_RADIUS = 6;
/** A fight form other than the last died: wait this long for its next form before calling it the end. */
export const DEATH_GRACE_TICKS = 60;
/** A fight nobody hit for this long is forgotten without a payout (the boss despawned or unloaded). */
export const FIGHT_TTL_TICKS = 20 * 60 * 15;
/** A paid fight is remembered this long, so its death prop or a late death event pays nothing twice. */
export const CLOSED_KEEP_TICKS = 20 * 60 * 2;
/** Admin limits for a boss's dust pool and classless money pool. */
export const POOL_MIN = 1;
export const POOL_MAX = 200;
export const MONEY_MAX = 1000000;
/** The smallest money payout a classless contributor (share >= MIN_SHARE) gets. */
export const MIN_MONEY = 25;
/**
 * A fight pays only when the players dealt at least this share of ALL the damage its boss took (tracker.js
 * counts the rest: lava, golems, the void...). A boss lured into lava or left to other mobs after one hit
 * pays nothing; a real fight where a little fire or a golem helped still pays in full.
 */
export const MIN_PLAYER_DAMAGE = 0.5;

/** A boss's whole transformation chain, in order (see BOSSES). */
export function chainOf(b) {
    const mid = [];
    b.fight.forEach((id, i) => {
        mid.push(id);
        if (b.between[i]) mid.push(b.between[i]);
    });
    return [...b.sealed, ...mid, ...b.props];
}

const FORMS = new Map();
for (const b of BOSSES) {
    const last = b.fight[b.fight.length - 1];
    const put = (id, kind) =>
        FORMS.set(id, { boss: b, kind, final: kind === "fight" && id === last, entry: kind === "fight" && id === b.fight[0] });
    for (const id of b.fight) put(id, "fight");
    for (const id of b.between) put(id, "between");
    for (const id of b.props) put(id, "prop");
    for (const id of b.sealed) put(id, "sealed");
    const chain = chainOf(b);
    chain.forEach((id, i) => Object.assign(FORMS.get(id), { prev: chain[i - 1], next: chain[i + 1] }));
}

/**
 * { boss, kind, final, entry, prev, next } for a boss form's entity type id, or undefined. `final`: the
 * last fight form (its death pays). `entry`: the first fight form (always a fight of its own). `prev` /
 * `next`: the form it came out of / turns into (undefined at the ends of the chain).
 */
export function formOf(typeId) {
    return FORMS.get(typeId);
}

export function bossById(id) {
    return BOSSES.find((b) => b.id === id);
}

/**
 * The players' shares of a fight, biggest first: [{ id, damage, share, rank }] (rank 1-based).
 * `damage`: Map or object playerId -> damage dealt. Players with no damage are left out.
 */
export function sharesOf(damage) {
    const list = [...(damage instanceof Map ? damage : Object.entries(damage ?? {}))]
        .map(([id, d]) => ({ id, damage: Number(d) || 0 }))
        .filter((e) => e.damage > 0);
    const total = list.reduce((s, e) => s + e.damage, 0);
    list.sort((a, b) => b.damage - a.damage || String(a.id).localeCompare(String(b.id)));
    return list.map((e, i) => ({ ...e, share: total > 0 ? e.damage / total : 0, rank: i + 1 }));
}

/** Dust for a share of a pool: 0 below MIN_SHARE, else max(1, round(pool * share)). */
export function dustFor(pool, share) {
    if (!(share >= MIN_SHARE)) return 0;
    return Math.max(1, Math.round((Number(pool) || 0) * share));
}

/** A classless contributor's money: 0 below MIN_SHARE, else max(MIN_MONEY, round(money * share)). */
export function moneyFor(money, share) {
    if (!(share >= MIN_SHARE) || !(money > 0)) return 0;
    return Math.max(MIN_MONEY, Math.round(money * share));
}

/**
 * Why a finished fight pays nothing, or undefined when it pays: "void" (a fight form died in the void -
 * walked or knocked off an island, or summoned over the edge) or "unearned" (players dealt under
 * MIN_PLAYER_DAMAGE of the damage it took). `fight`: { dmg, other, voided } (tracker.js).
 */
export function unpaidReason(fight) {
    if (fight?.voided) return "void";
    const players = sharesOf(fight?.dmg).reduce((n, e) => n + e.damage, 0);
    const other = Math.max(0, Number(fight?.other) || 0);
    if (players + other > 0 && players < MIN_PLAYER_DAMAGE * (players + other)) return "unearned";
    return undefined;
}

/** "42%" (whole percent; "<1%" for a sliver). */
export function pct(share) {
    const n = Math.round(share * 100);
    return n < 1 && share > 0 ? "<1%" : `${n}%`;
}

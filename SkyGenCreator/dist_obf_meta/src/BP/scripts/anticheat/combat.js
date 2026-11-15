// anticheat/combat.js - the COMBAT checks (ANTICHEAT_CONTRACT.md). Owner: "add a bunch of anti cheat
// features and toggles like a cps cap and things like that".
//
//   combat.cps          CPS cap: clicks per second over the cap -> flag; melee hits over it are cancelled
//   combat.autoclicker  a run of clicks in a perfectly even rhythm (a machine, not a hand) -> alert
//   combat.noswing      melee hits with no arm swing at all (a killaura that skips the swing) -> alert
//   combat.reach        hit from further than the reach limit (eyes to the target's box) -> hit cancelled
//   combat.killaura     hit a target far outside the line of sight -> hit cancelled
//   combat.multiaura    several different targets hit within a few ticks -> hit cancelled
//   combat.walls        hit with a full block between the eyes and every part of the target -> cancelled
//   combat.fastbow      a fully drawn bow shot after far less than a full draw of real time -> alert
// Reach / aim / walls live in combat_reach.js, the per-tick clock and position samples in combat_track.js.
//
// A click is an arm swing (world.afterEvents.playerSwingStart, misses included) or a melee hit
// (entityHitEntity), whichever the game reports - a swing and a hit within one tick are ONE click, so
// counting stays right whether or not the engine reports a swing for every click. Clicks per second are
// clicks per REAL second: a lag spike hands over a backlog of clicks in one tick.
//
// What is a melee hit here: cause entityAttack or maceSmash, with no projectile. Class abilities and
// relic powers deal their damage with entity.applyDamage(cause magic, damagingEntity player) - never
// cancelled or counted; arrows, tridents and ability shots are projectiles.
// Reach / aim / walls only judge vanilla targets ("minecraft:" ids, not the dragon): pack bosses have
// custom hit boxes (minecraft:custom_hit_test) far larger than their collision box.
import { EntityDamageCause, system, world } from "@minecraft/server";
import { every, safe } from "../core/events.js";
import { acCfg, checkCfg, flag, isChecked, isExempt, registerCheck } from "./core.js";
import { rhythmSpread } from "./combat_geo.js";
import { AURA, geometry, moveOf, REACH, WALLS } from "./combat_reach.js";
import { forgetTrack, noteClock, realMs, resetTracks, sampleAll } from "./combat_track.js";

export { AURA, REACH, WALLS };
export const CPS = "combat.cps";
export const AUTOCLICK = "combat.autoclicker";
export const NOSWING = "combat.noswing";
export const MULTI = "combat.multiaura";
export const FASTBOW = "combat.fastbow";

// Swing sources that are a click of the attack button (EntitySwingSource values). Build / Mine /
// Interact / DropItem / ThrowItem / Event swings are placing, mining, using - never counted as clicks.
const CLICK_SOURCES = new Set(["Attack", "None", undefined]);
const MELEE = new Set([EntityDamageCause.entityAttack, EntityDamageCause.maceSmash]);
const KEEP_TICKS = 40; // click / swing / hit history kept per player (2 s)
const MAX_KEEP = 400; // hard cap on a history list, whatever a cheat sends
const SAMPLE_GAP = 10; // a pause of 0.5 s starts a new rhythm sample (a burst, not one run)
const LAG_MS = 1200; // the last 20 ticks took longer than this: the server is lagging - no CPS cancel
const BOW_FULL_TICKS = 20; // a bow is fully drawn after 1 s of charge
const BOW_BLOCK_TICKS = 40; // with action block: that player's arrows do no damage for 2 s
const CLICK_BLOCK_TICKS = 60; // with action block: an autoclicker's melee hits are cancelled for 3 s
// classes/abilities_safety.js PROJ_TAG: on every arrow a class ability shot (not imported: that file
// pulls in plots / duels / teams; a test pins the two strings together).
export const CLASS_SHOT_TAG = "sg_cls_proj";

// --- per-player state (memory only) -------------------------------------------------------------------

const players = new Map(); // id -> { clicks, swings, hits, pendS, pendH, sample, targets, lastBreak, flagAt, bow, bowBlockUntil, clickBlockUntil }

function stOf(player) {
    let s = players.get(player.id);
    if (!s) {
        s = { clicks: [], swings: [], hits: [], pendS: [], pendH: [], sample: [], targets: [], lastBreak: -100, flagAt: {}, bow: undefined, bowBlockUntil: -1, clickBlockUntil: -1 };
        players.set(player.id, s);
    }
    return s;
}

/** Forget every player's combat history and position samples (tests). */
export function resetCombat() {
    players.clear();
    resetTracks();
}

function keep(list, now, ticks = KEEP_TICKS) {
    let i = 0;
    while (i < list.length && list[i] <= now - ticks) i++;
    if (i) list.splice(0, i);
    if (list.length > MAX_KEEP) list.splice(0, list.length - MAX_KEEP);
}

function countSince(list, now, ticks) {
    let n = 0;
    for (let i = list.length - 1; i >= 0 && list[i] > now - ticks; i--) n++;
    return n;
}

// Clicks in the last 20 ticks per real second those ticks took (never less than one second), and
// whether the server was lagging behind the clock then.
function cpsNow(s, now) {
    const ms = realMs(now, 20);
    return { cps: (countSince(s.clicks, now, 20) * 1000) / Math.max(1000, ms), lag: ms > LAG_MS };
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Clicks per second (a swing and a hit within a tick of each other count once). */
export function cpsOf(player) {
    const s = players.get(player.id);
    return s ? cpsNow(s, system.currentTick).cps : 0;
}

// Flag at most once per `gap` ticks per check (a 30 CPS clicker would otherwise add 30 VL a second);
// in between, the answer is the check's current action, so hits keep being cancelled.
function flagEvery(player, s, id, detail, gap) {
    const now = system.currentTick;
    if (now - (s.flagAt[id] ?? -1e9) < gap) return checkCfg(id).action === "block";
    s.flagAt[id] = now;
    return flag(player, id, detail);
}

// --- clicks ---------------------------------------------------------------------------------------------

// One more click at `now` (kind "s" swing / "h" hit): matched against an unmatched one of the other kind
// from this tick or the last, so the swing and the hit of the same click are never counted twice.
function noteClick(player, s, now, kind) {
    const mine = kind === "s" ? s.pendS : s.pendH;
    const other = kind === "s" ? s.pendH : s.pendS;
    while (other.length && other[0] < now - 1) other.shift();
    while (mine.length && mine[0] < now - 1) mine.shift();
    if (other.length) {
        other.shift();
        return;
    }
    mine.push(now);
    s.clicks.push(now);
    keep(s.clicks, now);
    if (isChecked(player, CPS)) {
        const { cps } = cpsNow(s, now);
        const cap = checkCfg(CPS).cap;
        if (cps > cap) flagEvery(player, s, CPS, `${fmt(cps)} cps > ${cap}`, 20);
    }
    rhythm(player, s, now);
}

function rhythm(player, s, now) {
    if (!isChecked(player, AUTOCLICK)) {
        s.sample.length = 0;
        return;
    }
    const cfg = checkCfg(AUTOCLICK);
    const last = s.sample[s.sample.length - 1];
    if (last !== undefined && now - last > SAMPLE_GAP) s.sample.length = 0;
    s.sample.push(now);
    if (s.sample.length < cfg.samples) return;
    const run = s.sample.splice(0, s.sample.length);
    const span = run[run.length - 1] - run[0];
    const cps = span > 0 ? ((run.length - 1) * 20) / span : Infinity;
    if (cps < cfg.minCps) return;
    if (rhythmSpread(run) > 1 + (2 * cfg.toleranceMs) / 50) return;
    if (flag(player, AUTOCLICK, `${Number.isFinite(cps) ? Math.round(cps) : "max"} cps, even rhythm`)) s.clickBlockUntil = now + CLICK_BLOCK_TICKS;
}

function onSwing(ev) {
    const player = ev.player;
    if (!player?.isValid || !isChecked(player)) return;
    const now = system.currentTick;
    const s = stOf(player);
    s.swings.push(now);
    keep(s.swings, now);
    // Mining swings are not clicks; a gen player breaking a block every tick must never read as CPS.
    if (!CLICK_SOURCES.has(ev.swingSource) || now - s.lastBreak <= 1) return;
    noteClick(player, s, now, "s");
}

function onHitEntity(ev) {
    const player = ev.damagingEntity;
    if (player?.typeId !== "minecraft:player" || !player.isValid || !isChecked(player)) return;
    const m = moveOf(player);
    // A spear charge, or a riptide / elytra / mace-dive pass, hits on contact - no click, maybe no swing.
    if (m.fast || m.spearCharge) return;
    const now = system.currentTick;
    const s = stOf(player);
    s.hits.push(now);
    keep(s.hits, now);
    noteClick(player, s, now, "h");
    noSwing(player, s, now);
}

// A killaura that never swings: `minHits` melee hits in 2 s and not one arm swing of any kind (or,
// when an admin raises "Min swings per hit", fewer swings than that share of the hits).
function noSwing(player, s, now) {
    if (!isChecked(player, NOSWING)) return false;
    const cfg = checkCfg(NOSWING);
    keep(s.swings, now);
    const hits = countSince(s.hits, now, KEEP_TICKS);
    const swings = s.swings.length;
    if (hits < cfg.minHits || (swings && swings * 100 >= hits * cfg.swingPct)) return false;
    return flagEvery(player, s, NOSWING, swings ? `${hits} hits, ${swings} swings` : `${hits} hits, no swing`, 20);
}

// --- melee hits (cancellable) ---------------------------------------------------------------------------

// Will this blow kill the target? (A read - allowed in the before-event.)
function lethal(target, damage) {
    try {
        const hp = target.getComponent("minecraft:health")?.currentValue;
        return Number.isFinite(hp) && Number(damage) >= hp;
    } catch {
        return false;
    }
}

function multiTarget(player, s, target, now, damage) {
    if (!isChecked(player, MULTI)) return false;
    const cfg = checkCfg(MULTI);
    const isPlayer = target.typeId === "minecraft:player";
    if (cfg.pvpOnly && !isPlayer) return false;
    const list = s.targets.filter((t) => t.tick > now - cfg.window && t.id !== target.id);
    s.targets = list;
    // A blow that kills a mob is never counted: one-hit mobs in a farm, or a stack the mob stacker
    // refills with a new entity (a new id) after every kill. Kills also leave the list (onDie).
    if (!isPlayer && lethal(target, damage)) return false;
    list.push({ id: target.id, tick: now });
    if (list.length > MAX_KEEP) list.splice(0, list.length - MAX_KEEP);
    if (list.length <= cfg.maxTargets) return false;
    // One flag per burst (an aura hitting 8 mobs in a tick is one offence); every extra hit is judged.
    return flagEvery(player, s, MULTI, `${list.length} targets in ${cfg.window}t`, 10);
}

function onDie(ev) {
    const killer = ev.damageSource?.damagingEntity;
    if (killer?.typeId !== "minecraft:player") return;
    const s = players.get(killer.id);
    if (!s?.targets.length) return;
    const id = ev.deadEntity?.id;
    s.targets = s.targets.filter((t) => t.id !== id);
}

function classShot(projectile) {
    try {
        return projectile.hasTag(CLASS_SHOT_TAG);
    } catch {
        return false;
    }
}

function onHurtBefore(ev) {
    const src = ev.damageSource;
    const player = src?.damagingEntity;
    if (player?.typeId !== "minecraft:player") return;
    const now = system.currentTick;
    const proj = src.damagingProjectile;
    if (proj || src.cause === EntityDamageCause.projectile) {
        // Arrows that land in the 2 s after a fast-bow flag with action block do no damage (a class
        // ability's arrows still do).
        const s = players.get(player.id);
        if (s && s.bowBlockUntil > now && proj?.typeId === "minecraft:arrow" && !classShot(proj)) ev.cancel = true;
        return;
    }
    if (!MELEE.has(src.cause)) return; // abilities / relics: magic, never judged
    const target = ev.hurtEntity;
    if (!target || target.id === player.id || !player.isValid || !isChecked(player) || isExempt(player, "combat")) return;
    const s = stOf(player);
    const m = moveOf(player);
    let cancel = false;
    // Hits above the cap: the clicks already counted this second (this hit's own swing / hit event
    // arrives after this before-event, so the count is never one too high). While the server lags the
    // count is only flagged: clicks queued during a stall arrive together.
    if (isChecked(player, CPS)) {
        const { cps, lag } = cpsNow(s, now);
        const cap = checkCfg(CPS).cap;
        if (cps > cap && flagEvery(player, s, CPS, `${fmt(cps)} cps > ${cap}`, 20) && !lag) cancel = true;
    }
    if (s.clickBlockUntil > now && isChecked(player, AUTOCLICK) && checkCfg(AUTOCLICK).action === "block") cancel = true;
    const contact = m.fast || m.spearCharge; // a charge / riptide pass: no click, several targets at once
    if (!contact && noSwing(player, s, now)) cancel = true;
    if (!contact && multiTarget(player, s, target, now, ev.damage)) cancel = true;
    if (geometry(player, target, m, now)) cancel = true;
    if (cancel) ev.cancel = true;
}

// --- bows -----------------------------------------------------------------------------------------------

const isBow = (stack) => stack?.typeId === "minecraft:bow";

function onUseStart(ev) {
    const player = ev.source;
    if (!isBow(ev.itemStack) || !player?.isValid || !isChecked(player, FASTBOW)) return;
    stOf(player).bow = { tick: system.currentTick, ms: Date.now(), dur: Number(ev.useDuration) };
}

// The game counts the draw itself (useDuration = ticks left); the server's clock says how long it really
// took. A full draw (20+ counted ticks) in far fewer real ticks - and far less real time, so a lag
// spike that stalls the server's tick count is never one - is a sped-up client or a fast-bow cheat.
function onUseRelease(ev) {
    const player = ev.source;
    if (!isBow(ev.itemStack) || !player?.isValid) return;
    const s = players.get(player.id);
    const start = s?.bow;
    if (!start) return;
    s.bow = undefined;
    if (!isChecked(player, FASTBOW)) return;
    const now = system.currentTick;
    const real = now - start.tick;
    const drawn = start.dur - Number(ev.useDuration);
    const min = checkCfg(FASTBOW).minTicks;
    if (!Number.isFinite(drawn) || drawn < BOW_FULL_TICKS || real >= min || Date.now() - start.ms >= min * 50) return;
    if (flag(player, FASTBOW, `full draw in ${real}t`)) s.bowBlockUntil = now + BOW_BLOCK_TICKS;
}

// --- wiring ---------------------------------------------------------------------------------------------

// Once a tick: the wall clock (for CPS), and where every player is (for reach / aim / walls).
function trackTick() {
    const now = system.currentTick;
    noteClock(now);
    if (!acCfg().enabled) return;
    if (checkCfg(REACH).on || checkCfg(AURA).on || checkCfg(WALLS).on) sampleAll(now);
}

let wired = false;
function wire() {
    if (wired) return;
    wired = true;
    every(1, "ac.combat.track", trackTick);
    world.afterEvents.playerSwingStart.subscribe(safe("ac.combat.swing", onSwing));
    world.afterEvents.entityHitEntity.subscribe(safe("ac.combat.hit", onHitEntity));
    // Only melee and projectile damage reach the handler (fall, fire, magic ... never do).
    const causes = { allowedDamageCauses: [EntityDamageCause.entityAttack, EntityDamageCause.maceSmash, EntityDamageCause.projectile] };
    world.beforeEvents.entityHurt?.subscribe(safe("ac.combat.hurt", onHurtBefore), causes);
    world.afterEvents.entityDie.subscribe(safe("ac.combat.die", onDie));
    world.afterEvents.playerBreakBlock.subscribe(
        safe("ac.combat.break", (ev) => {
            const s = ev.player && players.get(ev.player.id);
            if (s) s.lastBreak = system.currentTick;
        }),
    );
    world.afterEvents.itemStartUse.subscribe(safe("ac.combat.bowStart", onUseStart));
    world.afterEvents.itemReleaseUse.subscribe(safe("ac.combat.bowRelease", onUseRelease));
    world.afterEvents.playerLeave.subscribe((ev) => {
        players.delete(ev.playerId);
        forgetTrack(ev.playerId);
    });
}

// --- the checks -----------------------------------------------------------------------------------------

registerCheck({
    id: CPS,
    name: "CPS Cap",
    group: "combat",
    about: "Caps clicks per second: hits above the cap are cancelled.",
    // 20: jitter clicking tops out around 12-14 CPS and butterfly clicking around 20; above that is a
    // macro or an autoclicker. Admins who want slower PvP slide it down (8 = casual clicking). Counted
    // per real second; while the server lags (20 ticks took over 1.2 s) hits are flagged, not cancelled.
    defaults: { action: "block", cap: 20 },
    settings: [{ key: "cap", label: "Max clicks per second", type: "slider", min: 8, max: 40, step: 1 }],
    init: wire,
});

registerCheck({
    id: AUTOCLICK,
    name: "Autoclicker",
    group: "combat",
    about: "Clicks in a perfectly even rhythm, like a machine.",
    // 60 clicks in a row at 9+ CPS (6+ s of clicking, no 0.5 s pause) that all fit one exact rhythm, to
    // the tick. Simulated with tick-rounded click times: a fixed-rate clicker is caught every time; a very
    // steady hand (10 ms jitter, no tempo drift at all) under 0.5% of runs, any real tempo drift 0%.
    // Shorter samples or a tolerance catch more clickers but flag steady hands (25 clicks: ~18%).
    // The slider never goes under 9: the game's own swing repeat while the button is held (every 6
    // ticks, every 3 with Haste III = 6.7 a second) is just as even. Alert by default; with block, that
    // player's melee hits are cancelled for 3 s after a flag.
    defaults: { action: "alert", minCps: 9, samples: 60, toleranceMs: 0 },
    settings: [
        { key: "minCps", label: "Only judge from CPS", type: "slider", min: 9, max: 20, step: 1 },
        { key: "samples", label: "Clicks per sample", type: "slider", min: 40, max: 120, step: 10 },
        { key: "toleranceMs", label: "Rhythm tolerance (ms)", type: "slider", min: 0, max: 25, step: 1 },
    ],
    init: wire,
});

registerCheck({
    id: NOSWING,
    name: "No Swing",
    group: "combat",
    about: "Melee hits with no arm swing at all (a killaura).",
    // 4 hits in 2 s without one swing of any kind: every real attack swings the arm. Spear charges and
    // riptide / elytra / mace-dive passes hit on contact and are not counted. "Min swings per hit" (0 =
    // off) also flags fewer swings than that share of the hits. Alert by default.
    defaults: { action: "alert", minHits: 4, swingPct: 0 },
    settings: [
        { key: "minHits", label: "Hits with no swing (2 s)", type: "slider", min: 2, max: 10, step: 1 },
        { key: "swingPct", label: "Min swings per hit (%)", type: "slider", min: 0, max: 100, step: 10 },
    ],
    init: wire,
});

registerCheck({
    id: REACH,
    name: "Reach",
    group: "combat",
    about: "Hits from further than the reach limit are cancelled.",
    // Survival reach is 3 blocks (eyes to the target's box). 4.5 leaves 1.5 for lag; on top, every place
    // either side was in the last 5 ticks counts (knockback, launches), and speed adds up to 3 more
    // (horizontal; vertical only beyond a jump): a mob's speed x 4 ticks, a player's x 1. Spears +1.5.
    defaults: { action: "block", maxReach: 4.5, pvpOnly: false },
    settings: [
        { key: "maxReach", label: "Max reach (blocks)", type: "slider", min: 3, max: 8, step: 0.5 },
        { key: "pvpOnly", label: "Only hits on players", type: "toggle" },
    ],
    init: wire,
});

registerCheck({
    id: AURA,
    name: "Killaura (aim)",
    group: "combat",
    about: "Hits on targets far outside the line of sight are cancelled.",
    // 90 degrees off the crosshair, after allowing for the target's own size: a touch player can tap a
    // mob at the edge of a wide screen (up to ~70 degrees); hitting what is beside or behind you is not
    // possible by hand. Touch / motion controllers get 150 (a tap picks along the camera's ray, and in
    // third person the camera is 4 blocks behind). Skipped on elytra, a mount, riptide, a mace dive or
    // a launch, and during a spear charge.
    defaults: { action: "block", maxAngle: 90, pvpOnly: false },
    settings: [
        { key: "maxAngle", label: "Max degrees off aim", type: "slider", min: 45, max: 180, step: 5 },
        { key: "pvpOnly", label: "Only hits on players", type: "toggle" },
    ],
    init: wire,
});

registerCheck({
    id: MULTI,
    name: "Multi-Aura",
    group: "combat",
    about: "Several different targets hit within a few ticks.",
    // A 4th different target inside 4 ticks (0.2 s): a multi-aura hits several in one tick; by hand that
    // needs 20 CPS with every click on a new mob. Blows that kill a mob never count (one-hit farm mobs,
    // the mob stacker's new entity after each kill), nor spear charges or riptide passes. Only the extra
    // hit is cancelled.
    defaults: { action: "block", maxTargets: 3, window: 4, pvpOnly: false },
    settings: [
        { key: "maxTargets", label: "Different targets allowed", type: "slider", min: 2, max: 10, step: 1 },
        { key: "window", label: "In this many ticks", type: "slider", min: 2, max: 40, step: 1 },
        { key: "pvpOnly", label: "Only hits on players", type: "toggle" },
    ],
    init: wire,
});

registerCheck({
    id: WALLS,
    name: "Hit Through Walls",
    group: "combat",
    about: "Hits with a solid block in the way are cancelled.",
    // Every line from the eyes (along the view, nearest point, centre, top, bottom, eight corners of a
    // slightly wider box) must be blocked by a full block - now and where each side was a few ticks ago;
    // slabs, stairs, fences, panes, doors, leaves, plants and pack blocks never count, and neither does a
    // block the attacker's eyes or the sampled point are inside. Waits out knockback / launches and
    // skips elytra, riptide and mace dives.
    defaults: { action: "block", pvpOnly: false },
    settings: [{ key: "pvpOnly", label: "Only hits on players", type: "toggle" }],
    init: wire,
});

registerCheck({
    id: FASTBOW,
    name: "Fast Bow",
    group: "combat",
    about: "Fully drawn bow shots fired far too quickly.",
    // A full draw takes 20 ticks. Under 12 real ticks (and under 0.6 s of real time) for one the game
    // counted as full is a sped-up client; a lag spike can delay the draw start by a few ticks, so 12
    // leaves 8 for that. Alert by default; with block, that player's arrows do no damage for 2 s.
    defaults: { action: "alert", minTicks: 12 },
    settings: [{ key: "minTicks", label: "Min ticks for a full draw", type: "slider", min: 4, max: 19, step: 1 }],
    init: wire,
});

// world/combat.js — kills/deaths/streaks, the PvP combat tag, and the two rules that hang off it:
// anti combat-log (world/combatlog.js) and the teleport block. World owns every combat stat
// (kills, deaths, streak, bestStreak, kill reward); no other module should touch them.
import { system, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { Store } from "../core/db.js";
import { every, onItemUseBefore, PRIORITY, safe } from "../core/events.js";
import { addMoney, getMoney, takeMoney } from "../core/money.js";
import { setSetting, settings } from "../core/settings.js";
import { addStat, getStat, setStat } from "../core/stats.js";
import { err, info, menu, modal, ok } from "../core/ui.js";
import { floorMoney, parseAmount, parseCount } from "../core/util.js";
import { regionFlag } from "./regions.js";
// The scoreboard owns the TITLE channel, so the combat timer lives on the ACTION BAR and asks the
// HUD to stand aside while it is up. suspendHud only affects hudMode "actionbar" (see hud.js), so
// the default title scoreboard is untouched.
import { suspendHud } from "../hud/hud.js";
// pvp/duels.js imports inCombat() from this file, so the two modules form a cycle. Both sides only
// call across it at runtime (never while modules are loading), which ESM handles fine.
import { inDuel } from "../pvp/duels.js";

// ---------------------------------------------------------------------------------------------
// PvP extras (money steal, XP transfer, pearl/gapple cooldowns, no gliding while tagged). Their own small Store
// rather than core/settings.js's DEFAULTS: that file is shared and finished, same reason
// pvp/config.js keeps its own settings instead of adding keys there.
// ---------------------------------------------------------------------------------------------
const pvpxStore = new Store("combat_pvpx", () => ({
    // % of the VICTIM's remaining balance stolen and given to the killer, PvP kills only. This is
    // ADDITIVE to deathLossPercent above: deathLossPercent already hands its cut to the killer on a
    // PvP death (see applyDeathLoss's call site below), so the two stack - a deathLossPercent of 10
    // and a killMoneyStealPercent of 5 together move 10% then another 5% of what is left, both to
    // the killer. Set killMoneyStealPercent to 0 (the default) to keep deathLossPercent's transfer
    // as the only money that changes hands on a kill.
    killMoneyStealPercent: 0,
    killXpTransferEnabled: false, // the victim's XP levels move to the killer instead of vanishing
    pearlCooldownSeconds: 0, // 0 = off
    gappleCooldownSeconds: 0, // 0 = off (minecraft:golden_apple only, not the enchanted one)
    noGlideInCombat: false,
}));

export function pvpExtras() {
    return pvpxStore.data;
}

export function setPvpExtra(key, value) {
    pvpxStore.data[key] = value;
    pvpxStore.save();
}

// Night on the day clock: sunset (13000) through to just before sunrise (23000).
const NIGHT_START = 13000;
const NIGHT_END = 23000;
const TIMER_TICKS = 10; // how often the action-bar countdown refreshes

// player.id -> { until, byId, byName, warned }. `by*` is whoever last put them in combat, which
// world/combatlog.js needs to score a combat log as that player's kill.
const tagged = new Map();
const showing = new Set(); // player ids currently being shown the countdown

function tagTicks() {
    return Math.max(20, Math.round(settings().combatTagSeconds * 20));
}

export function inCombat(player) {
    const entry = tagged.get(player.id);
    return entry !== undefined && system.currentTick < entry.until;
}

// Whole seconds left on the tag; 0 when it is not running.
export function combatSecondsLeft(player) {
    const entry = tagged.get(player.id);
    if (!entry) return 0;
    const left = entry.until - system.currentTick;
    return left > 0 ? Math.ceil(left / 20) : 0;
}

// Who put this player in combat last, while the tag is still live: { id, name } or undefined.
export function combatTagger(playerId) {
    const entry = tagged.get(playerId);
    if (!entry || system.currentTick >= entry.until || !entry.byId) return undefined;
    return { id: entry.byId, name: entry.byName };
}

export function isNight() {
    const time = world.getTimeOfDay();
    return time >= NIGHT_START && time < NIGHT_END;
}

// The one "does this rule apply right now" test behind both "night" | "always" | "off" settings.
export function ruleActive(mode) {
    if (mode === "always") return true;
    if (mode === "night") return isNight();
    return false;
}

// Seconds left on the tag when the teleport rule is live for this player, otherwise 0. Every
// teleport entry point asks this instead of inCombat(), so "night only" means what it says.
export function teleportBlocked(player) {
    if (!ruleActive(settings().combatTeleportBlock)) return 0;
    return combatSecondsLeft(player);
}

// One wording for every refusal (err() adds the §c, so the tail restores it after the §f number).
export function teleportBlockedMessage(seconds) {
    return `You are in combat — you can teleport in §f${seconds}s§c.`;
}

// `by` is the other player in the exchange; a refreshed tag keeps its existing attacker if the new
// hit came from somewhere else (mobs, fall damage) and keeps "already warned" so the anti-clog
// warning is once per tag, not once per hit.
function tag(entity, by) {
    if (entity?.typeId !== "minecraft:player") return;
    const prev = tagged.get(entity.id);
    const live = prev !== undefined && system.currentTick < prev.until;
    const entry = {
        until: system.currentTick + tagTicks(),
        byId: by?.id ?? (live ? prev.byId : undefined),
        byName: by?.name ?? (live ? prev.byName : undefined),
        warned: live && prev.warned,
    };
    tagged.set(entity.id, entry);
    if (!entry.warned && ruleActive(settings().antiClog)) {
        entry.warned = true;
        entity.sendMessage("§cYou are in combat — logging out now drops your inventory.");
    }
}

// A hit where either player stands somewhere PvP is off (a closed plot, spawn, an AFK zone) does no
// damage there, and it must not combat-tag anyone either: otherwise a griefer outside a plot could
// keep its owner tagged - no teleporting at night - just by poking them.
function pvpOff(player) {
    try {
        return regionFlag(player.dimension, player.location, "pvp") === false;
    } catch {
        return false;
    }
}

world.afterEvents.entityHurt.subscribe(
    safe("combat.tag", (ev) => {
        const victim = ev.hurtEntity;
        const attacker = ev.damageSource.damagingEntity;
        if (victim.typeId !== "minecraft:player" || attacker?.typeId !== "minecraft:player") return;
        if (pvpOff(victim) || pvpOff(attacker)) return;
        tag(victim, attacker);
        tag(attacker, victim);
    }),
);

// The tag is per session; an offline id would keep the map growing forever.
world.afterEvents.playerLeave.subscribe((ev) => {
    tagged.delete(ev.playerId);
    showing.delete(ev.playerId);
});

// Countdown on the action bar, plus one "out of combat" line when it lapses.
every(TIMER_TICKS, "combat.timer", () => {
    for (const player of world.getAllPlayers()) {
        const left = combatSecondsLeft(player);
        if (left > 0) {
            showing.add(player.id);
            suspendHud(player, TIMER_TICKS + 10);
            player.onScreenDisplay.setActionBar(`§cIn combat §f${left}s`);
        } else if (showing.delete(player.id)) {
            tagged.delete(player.id);
            player.onScreenDisplay.setActionBar("§aYou are out of combat.");
        }
    }
});

// No elytra gliding while combat-tagged. There is no "stop gliding" call in the stable API and
// isGliding is read-only, so the best a script can do is knock the player out of the glide state -
// a small, deliberate side effect (a real add-on's actual technique for this) rather than the
// alternative of ripping their chestplate off. This cannot forbid TAKING OFF mid-fight, only
// interrupt gliding already in progress, every TIMER_TICKS.
every(TIMER_TICKS, "combat.noglide", () => {
    if (!pvpExtras().noGlideInCombat) return;
    for (const player of world.getAllPlayers()) {
        if (!inCombat(player) || !player.isGliding) continue;
        acExempt(player, "move", 40); // knocked out of the glide: the fall after it is not a cheat
        player.applyKnockback({ x: 0, z: 0 }, 0.01);
    }
});

// Ender pearl / golden apple cooldowns (seconds, 0 = off). Cancels the use and tells the player how
// long is left. sendMessage() is not NO-READONLY, but the err() helper also plays a sound through
// Player.playSound(), which IS - so the message is deferred one tick like every other UI call from
// a before-event, while ev.cancel itself is set here, synchronously, as the rule requires.
const itemUseCooldowns = new Map(); // "playerId>itemId" -> tick the cooldown ends
const COOLDOWN_ITEMS = { "minecraft:ender_pearl": "pearlCooldownSeconds", "minecraft:golden_apple": "gappleCooldownSeconds" };

onItemUseBefore(
    PRIORITY.LATE,
    (ev) => {
        const itemId = ev.itemStack?.typeId;
        const settingKey = COOLDOWN_ITEMS[itemId];
        if (!settingKey) return false;
        const seconds = pvpExtras()[settingKey];
        if (seconds <= 0) return false;
        const player = ev.source;
        const key = `${player.id}>${itemId}`;
        const until = itemUseCooldowns.get(key) ?? 0;
        const left = until - system.currentTick;
        if (left > 0) {
            ev.cancel = true;
            const secondsLeft = Math.ceil(left / 20);
            system.run(() => err(player, `That is on cooldown for ${secondsLeft}s.`));
            return true;
        }
        itemUseCooldowns.set(key, system.currentTick + seconds * 20);
        // Best effort only: our own map above is what actually blocks the next use and reports the
        // time left, so a mismatch here (or the mock's startItemCooldown, which is a no-op) cannot
        // break the feature - this just asks the hotbar to grey the icon out to match.
        system.run(() => player.startItemCooldown(itemId, seconds * 20));
        return false;
    },
    "combat.itemCooldown",
);

world.afterEvents.playerLeave.subscribe((ev) => {
    for (const key of itemUseCooldowns.keys()) if (key.startsWith(`${ev.playerId}>`)) itemUseCooldowns.delete(key);
});

// ---------------------------------------------------------------------------------------------
// Scoring. Split out of the entityDie handler so world/combatlog.js can score a combat log
// exactly the same way instead of re-implementing the reward.
// ---------------------------------------------------------------------------------------------

// Killing the same player over and over - an alt account, a friend standing still in a corner -
// would otherwise print money and inflate the streak leaderboard forever. The kill itself is still
// counted (it did happen), but the reward, the streak and the streak broadcast are not until the
// cooldown has run out. pvp/bounties.js is deliberately NOT gated on this: a bounty is real money
// someone else put up, and the tax setting is how a server prices that.
const REPEAT_KILL_TICKS = 120 * 20;
const lastKill = new Map(); // "killerId>victimId" -> tick of that kill

function isRepeatKill(killerId, victimId) {
    if (lastKill.size > 500) {
        const cutoff = system.currentTick - REPEAT_KILL_TICKS;
        for (const [key, at] of lastKill) if (at < cutoff) lastKill.delete(key);
    }
    const key = `${killerId}>${victimId}`;
    const previous = lastKill.get(key);
    lastKill.set(key, system.currentTick);
    return previous !== undefined && system.currentTick - previous < REPEAT_KILL_TICKS;
}

export function scoreKill(killer, victimId) {
    addStat(killer, "kills", 1);
    const repeat = victimId !== undefined && isRepeatKill(killer.id, victimId);
    if (repeat) {
        info(killer, "No reward: you already killed them a moment ago.");
        return getStat(killer, "streak");
    }
    const streak = addStat(killer, "streak", 1);
    if (streak > getStat(killer, "bestStreak")) setStat(killer, "bestStreak", streak);
    addMoney(killer, settings().killReward);
    if (streak > 0 && streak % 5 === 0) {
        world.sendMessage(`§8[§c⚔§8] §e${killer.name} §7is on a §c${streak}§7 kill streak!`);
    }
    return streak;
}

export function scoreDeath(victim) {
    addStat(victim, "deaths", 1);
    setStat(victim, "streak", 0);
}

// The deathLossPercent wallet penalty. Returns what was actually taken (0 when it is off or the
// player is broke). combatlog.js applies it on the leaver's next join, when they exist again.
export function applyDeathLoss(victim) {
    const percent = settings().deathLossPercent;
    if (percent <= 0) return 0;
    const loss = floorMoney(getMoney(victim) * (percent / 100)); // down to the cent
    if (loss <= 0 || !takeMoney(victim, loss)) return 0;
    return loss;
}

// killMoneyStealPercent - see the pvpxStore comment above for exactly how this stacks with
// deathLossPercent. PvP kills only (there is no "killer" to give a non-PvP death's loss to).
function applyKillSteal(victim, killer) {
    const percent = pvpExtras().killMoneyStealPercent;
    if (percent <= 0) return 0;
    const stolen = floorMoney(getMoney(victim) * (percent / 100));
    if (stolen <= 0 || !takeMoney(victim, stolen)) return 0;
    addMoney(killer, stolen, false);
    return stolen;
}

// killXpTransferEnabled: the victim's XP levels move to the killer instead of vanishing. resetLevel()
// is used rather than subtracting, so a settings change mid-fight cannot leave the victim negative.
function applyKillXpTransfer(victim, killer) {
    if (!pvpExtras().killXpTransferEnabled) return;
    const levels = victim.level;
    if (levels <= 0) return;
    victim.resetLevel();
    killer.addLevels(levels);
}

world.afterEvents.entityDie.subscribe(
    safe("combat.die", (ev) => {
        const victim = ev.deadEntity;
        if (victim.typeId !== "minecraft:player") return;
        // Dying ends the fight. Without this the tag outlives the death, and quitting from the
        // respawn screen is scored a SECOND time by world/combatlog.js - another kill for the
        // tagger, and (with keepInventory on) a second copy of the inventory on the ground.
        tagged.delete(victim.id);
        // A duel death is scored by pvp/duels.js (duelWins/duelLosses and the wager). It must not
        // touch kills/deaths/streak, pay the kill reward, or take the death money penalty.
        if (inDuel(victim)) return;
        const killer = ev.damageSource.damagingEntity;
        // Your own arrow coming back down names YOU as the damaging entity: that is a death, not a
        // kill, and it must not pay a kill reward or extend a streak.
        const isPvp = killer?.typeId === "minecraft:player" && killer.id !== victim.id;

        if (isPvp) {
            scoreKill(killer, victim.id);
            applyKillSteal(victim, killer); // additive on top of the deathLossPercent transfer below
            applyKillXpTransfer(victim, killer);
        }

        // Non-PvP deaths (fall, lava, mobs, void...) still count a death and reset the streak.
        scoreDeath(victim);

        const loss = applyDeathLoss(victim);
        if (loss > 0 && isPvp) addMoney(killer, loss, false);
    }),
);

// ---------------------------------------------------------------------------------------------
// Admin form
// ---------------------------------------------------------------------------------------------

const RULE_MODES = ["night", "always", "off"];
const RULE_LABELS = ["Night only", "Always", "Off"];

function modeIndex(value) {
    const i = RULE_MODES.indexOf(value);
    return i < 0 ? 0 : i;
}

// The one home of the kill reward and % lost on death (Economy Settings no longer repeats them).
export async function openCombatBasic(player, back) {
    const s = settings();
    const res = await modal(player, {
        title: "Combat Rules",
        fields: [
            { key: "killReward", type: "text", label: "Money per kill", value: String(s.killReward) },
            { key: "deathLossPercent", type: "slider", label: "% balance lost on death", min: 0, max: 100, value: s.deathLossPercent },
            { key: "combatTagSeconds", type: "slider", label: "Combat tag length (seconds)", min: 5, max: 60, value: s.combatTagSeconds },
            { key: "antiClog", type: "dropdown", label: "Logging out in combat drops items", options: RULE_LABELS, value: modeIndex(s.antiClog) },
            { key: "combatTeleportBlock", type: "dropdown", label: "No teleporting while in combat", options: RULE_LABELS, value: modeIndex(s.combatTeleportBlock) },
        ],
    });
    if (!res) return back();
    const reward = parseAmount(res.killReward);
    if (!Number.isFinite(reward) || reward < 0) {
        err(player, "Kill reward must be a number.");
        return openCombatBasic(player, back);
    }
    setSetting("killReward", reward);
    setSetting("deathLossPercent", res.deathLossPercent);
    setSetting("combatTagSeconds", res.combatTagSeconds);
    setSetting("antiClog", RULE_MODES[res.antiClog] ?? "night");
    setSetting("combatTeleportBlock", RULE_MODES[res.combatTeleportBlock] ?? "night");
    ok(player, "Combat settings saved.");
    return back();
}

// PvP extras - its own screen (and its own tiny Store, see pvpxStore above) so this additive
// feature set never had to touch core/settings.js's shared, finished DEFAULTS.
export async function openPvpExtrasAdmin(player, back) {
    const x = pvpExtras();
    const res = await modal(player, {
        title: "PvP Extras",
        fields: [
            {
                key: "killMoneyStealPercent",
                type: "slider",
                label: "% of the victim's balance stolen on a PvP kill\n§7Adds to \"% balance lost on death\" in Combat Rules.",
                min: 0,
                max: 100,
                value: x.killMoneyStealPercent,
            },
            { key: "killXpTransferEnabled", type: "toggle", label: "Victim's XP levels move to the killer", value: x.killXpTransferEnabled },
            { key: "pearlCooldownSeconds", type: "text", label: "Ender pearl cooldown, seconds (0 = off)", value: String(x.pearlCooldownSeconds) },
            { key: "gappleCooldownSeconds", type: "text", label: "Golden apple cooldown, seconds (0 = off)", value: String(x.gappleCooldownSeconds) },
            {
                key: "noGlideInCombat",
                type: "toggle",
                label: "No elytra gliding while combat-tagged\n§7Best effort: a small knockback breaks a glide in progress; taking off mid-fight cannot be blocked.",
                value: x.noGlideInCombat,
            },
        ],
    });
    if (!res) return back();
    const pearl = parseCount(res.pearlCooldownSeconds); // seconds, not money
    const gapple = parseCount(res.gappleCooldownSeconds);
    if (!Number.isFinite(pearl) || pearl < 0 || !Number.isFinite(gapple) || gapple < 0) {
        err(player, "Cooldowns must be numbers.");
        return openPvpExtrasAdmin(player, back);
    }
    setPvpExtra("killMoneyStealPercent", res.killMoneyStealPercent);
    setPvpExtra("killXpTransferEnabled", !!res.killXpTransferEnabled);
    setPvpExtra("pearlCooldownSeconds", pearl);
    setPvpExtra("gappleCooldownSeconds", gapple);
    setPvpExtra("noGlideInCombat", !!res.noGlideInCombat);
    ok(player, "PvP extras saved.");
    return back();
}

export function openCombatAdmin(player, back) {
    const again = () => openCombatAdmin(player, back);
    return menu(player, {
        title: "Combat",
        buttons: [
            { text: "Combat Rules", run: () => openCombatBasic(player, again) },
            { text: "PvP Extras", run: () => openPvpExtrasAdmin(player, again) },
        ],
        back,
    });
}

export const combatAdminMenu = { text: "Combat", icon: "textures/items/iron_sword", open: openCombatAdmin };

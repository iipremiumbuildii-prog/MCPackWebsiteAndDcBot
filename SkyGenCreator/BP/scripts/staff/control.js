// staff/control.js - freeze, vanish, god mode, spectate, heal/feed and game mode. Every state that
// outlives the tap that set it keeps a flag (the frozen store, or a player dynamic property), so it
// survives a relog or a respawn - and so it can always be undone, even after the staff member who
// set it has left. Nobody is ever left frozen or stuck in spectator without staff around.
import { GameMode, InputPermissionCategory, world } from "@minecraft/server";
import { acExempt } from "../anticheat/movement_exempt.js";
import { getPlayerData, setPlayerData, Store } from "../core/db.js";
import { warnThrottled } from "../core/events.js";
import { applyPrefix } from "../eco/ranks.js";
import { isStaff, onlineById, STAFF_PREFIX, VANISH_FLAG } from "./config.js";
import { addLog } from "./logs.js";

const LONG = 20000000; // ticks - the longest effect the engine accepts (about 11.5 days)
const TOP_UP_BELOW = 12000; // re-add an effect once less than 10 minutes of it are left
const LOCK_FLAG = "sg:frz_lock"; // on the player: "this pack switched your movement off"
const VANISH_TAG = "sg:vanish_tag"; // the name tag to give back on un-vanish (then rebuilt, see setVanish)
const GOD_FLAG = "sg:god";
const SPEC_KEY = "spec"; // getPlayerData: where and in which game mode spectating started

// target id -> { n, by, byName, at, d: dimension id, x, y, z }
const frozen = new Store("staff_frozen", () => ({}));

// ---------------------------------------------------------------------------------------------
// Freeze - the Movement and Camera input permission categories
// ---------------------------------------------------------------------------------------------

function setLocked(player, locked) {
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, !locked);
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, !locked);
    player.setDynamicProperty(LOCK_FLAG, locked ? true : undefined);
}

export function isFrozen(id) {
    return !!frozen.data[id];
}

export function freezePlayer(target, by) {
    const l = target.location;
    frozen.data[target.id] = { n: target.name, by: by.id, byName: by.name, at: Date.now(), d: target.dimension.id, x: l.x, y: l.y, z: l.z };
    frozen.save();
    setLocked(target, true);
    target.sendMessage(`${STAFF_PREFIX}§b§lYou have been frozen§r§7 by §f${by.name}§7. Please wait for staff.`);
    addLog("mod", by.name, `froze ${target.name}`);
}

// Works for an offline target too: the record goes now, and their movement comes back on join.
export function unfreezePlayer(targetId, byName, why) {
    const rec = frozen.data[targetId];
    if (!rec) return false;
    delete frozen.data[targetId];
    frozen.save();
    const p = onlineById(targetId);
    if (p) {
        setLocked(p, false);
        p.sendMessage(`${STAFF_PREFIX}§aYou are no longer frozen.${why ? ` §7(${why})` : ""}`);
    }
    addLog("mod", byName, `unfroze ${rec.n}${why ? ` (${why})` : ""}`);
    return true;
}

// Frozen players are pinned where they were frozen: knockback, falling or a /spawn from chat would
// otherwise carry them off even with movement input switched off.
function pin(player, rec) {
    const l = player.location;
    const far = player.dimension.id !== rec.d || Math.abs(l.x - rec.x) + Math.abs(l.y - rec.y) + Math.abs(l.z - rec.z) > 1.5;
    if (far) acExempt(player, "move", 20); // pinned back where frozen: not a movement cheat
    if (far) player.teleport({ x: rec.x, y: rec.y, z: rec.z }, { dimension: world.getDimension(rec.d) });
}

// ---------------------------------------------------------------------------------------------
// Vanish and god mode
// ---------------------------------------------------------------------------------------------

function topUp(player, effect, amplifier) {
    const e = player.getEffect(effect);
    if (!e || e.duration < TOP_UP_BELOW) player.addEffect(effect, LONG, { amplifier, showParticles: false });
}

function applyVanish(player) {
    topUp(player, "invisibility", 0);
    if (player.nameTag !== "") player.nameTag = "";
}

export function setVanish(player, on) {
    const was = player.getDynamicProperty(VANISH_FLAG) === true;
    if (on) {
        if (!was) player.setDynamicProperty(VANISH_TAG, player.nameTag || player.name);
        player.setDynamicProperty(VANISH_FLAG, true);
        applyVanish(player);
    } else {
        player.setDynamicProperty(VANISH_FLAG, undefined);
        player.removeEffect("invisibility");
        player.nameTag = String(player.getDynamicProperty(VANISH_TAG) ?? "") || player.name;
        player.setDynamicProperty(VANISH_TAG, undefined);
        // Then rebuilt from today's rank, nickname and team: the saved tag can be stale (a change made
        // while hidden, or an old "~Nick" from before nicknames were shown bare).
        try {
            applyPrefix(player);
        } catch (e) {
            warnThrottled("staff.unvanishTag", e);
        }
    }
    if (was !== !!on) addLog("mod", player.name, on ? "vanished" : "stopped vanish");
}

export function isGod(player) {
    return player.getDynamicProperty(GOD_FLAG) === true;
}

// Resistance V stops all ordinary damage; fire resistance covers lava. The void and /kill still kill.
function applyGod(player) {
    topUp(player, "resistance", 4);
    topUp(player, "fire_resistance", 0);
}

export function setGod(player, on, byName) {
    player.setDynamicProperty(GOD_FLAG, on ? true : undefined);
    if (on) applyGod(player);
    else {
        player.removeEffect("resistance");
        player.removeEffect("fire_resistance");
    }
    addLog("mod", byName, `god mode ${on ? "on" : "off"} for ${player.name}`);
}

// ---------------------------------------------------------------------------------------------
// Spectate
// ---------------------------------------------------------------------------------------------

export function isSpectating(player) {
    return !!getPlayerData(player, SPEC_KEY, undefined);
}

export function startSpectate(staff, target) {
    if (!isSpectating(staff)) {
        const l = staff.location;
        const r = staff.getRotation();
        setPlayerData(staff, SPEC_KEY, { m: staff.getGameMode(), d: staff.dimension.id, x: l.x, y: l.y, z: l.z, rx: r.x, ry: r.y });
    }
    staff.setGameMode(GameMode.Spectator);
    staff.teleport(target.location, { dimension: target.dimension });
    addLog("mod", staff.name, `spectated ${target.name}`);
}

// Back to the game mode and the spot spectating started from.
export function endSpectate(staff) {
    const s = getPlayerData(staff, SPEC_KEY, undefined);
    if (!s) return false;
    setPlayerData(staff, SPEC_KEY, undefined);
    const mode = Object.values(GameMode).includes(s.m) ? s.m : GameMode.Survival;
    staff.setGameMode(mode);
    acExempt(staff, "move", 40); // back from spectating: not a movement cheat
    staff.teleport({ x: s.x, y: s.y, z: s.z }, { dimension: world.getDimension(s.d), rotation: { x: s.rx, y: s.ry } });
    return true;
}

// ---------------------------------------------------------------------------------------------
// Heal / feed / game mode
// ---------------------------------------------------------------------------------------------

const BAD_EFFECTS = ["poison", "fatal_poison", "wither", "hunger", "nausea", "blindness", "darkness", "weakness", "slowness", "mining_fatigue", "levitation"];

export function healPlayer(player) {
    player.getComponent("minecraft:health")?.resetToMaxValue();
    for (const id of BAD_EFFECTS) {
        try {
            player.removeEffect(id);
        } catch (e) {
            warnThrottled(`staff.heal.${id}`, e);
        }
    }
}

export function feedPlayer(player) {
    const hunger = player.getComponent("minecraft:player.hunger");
    const saturation = player.getComponent("minecraft:player.saturation");
    hunger?.resetToMaxValue();
    saturation?.resetToMaxValue();
    // no hunger attribute to set: one tick of Saturation XXI refills the bar just the same
    if (!hunger) player.addEffect("saturation", 1, { amplifier: 20, showParticles: false });
}

export const MODES = [
    { mode: GameMode.Survival, label: "Survival" },
    { mode: GameMode.Creative, label: "Creative" },
    { mode: GameMode.Adventure, label: "Adventure" },
    { mode: GameMode.Spectator, label: "Spectator" },
];

// ---------------------------------------------------------------------------------------------
// Lifecycle hooks (wired in staff/index.js)
// ---------------------------------------------------------------------------------------------

// Initial spawn. Re-freezes a player who relogged while frozen - but only while the staff member
// who froze them is here to deal with it; otherwise they are released. Movement switched off by
// an earlier session is always switched back on.
export function controlOnJoin(player) {
    const rec = frozen.data[player.id];
    const freezer = rec ? onlineById(rec.by) : undefined;
    if (rec && freezer && isStaff(freezer)) {
        setLocked(player, true);
        pin(player, rec);
        player.sendMessage(`${STAFF_PREFIX}§bYou are still frozen§7 (by §f${rec.byName}§7).`);
        freezer.sendMessage(`${STAFF_PREFIX}§f${player.name}§7 rejoined and is still frozen.`);
    } else if (rec) {
        unfreezePlayer(player.id, "system", "the staff member who froze you is not online");
    } else if (player.getDynamicProperty(LOCK_FLAG)) {
        setLocked(player, false);
        player.sendMessage(`${STAFF_PREFIX}§aYou are no longer frozen.`);
    }
    if (isSpectating(player)) {
        endSpectate(player);
        player.sendMessage(`${STAFF_PREFIX}§7You were spectating when you left - put back where you started.`);
    }
}

// Every spawn, one tick later so it lands after the rank module has rewritten the name tag.
export function reapplyStates(player) {
    if (player.getDynamicProperty(VANISH_FLAG) === true) {
        if (isStaff(player)) applyVanish(player);
        else setVanish(player, false);
    }
    if (isGod(player)) applyGod(player);
}

export function controlOnLeave(playerId, playerName) {
    for (const [id, rec] of Object.entries(frozen.data)) {
        if (rec.by === playerId) unfreezePlayer(id, "system", `${playerName} left`);
    }
}

// Every two seconds.
export function controlTick() {
    const online = world.getAllPlayers();
    const byId = new Map(online.map((p) => [p.id, p]));
    for (const [id, rec] of Object.entries(frozen.data)) {
        const freezer = byId.get(rec.by);
        if (!freezer) unfreezePlayer(id, "system", `${rec.byName} is not online`);
        else if (!isStaff(freezer)) unfreezePlayer(id, "system", `${rec.byName} is no longer staff`);
        else if (byId.has(id)) pin(byId.get(id), rec);
    }
    for (const p of online) {
        reapplyStates(p);
        if (isSpectating(p) && !isStaff(p)) {
            endSpectate(p);
            p.sendMessage(`${STAFF_PREFIX}§7You are no longer staff, so spectating has ended.`);
        }
    }
}

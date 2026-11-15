// world/menu_gesture.js - double-tap sneak opens the SkyGen player menu for every player who does
// NOT carry the menu item (sg:menu). Carrying it is each player's own off switch; the item still
// opens the menu when used (menus.js). The item is optional: craftable from 1 dirt
// (BP/recipes/menu.json), only handed out on join when Server Settings says so, and never locked.
//
// Detection uses events only. playerButtonInput reports every Sneak press and release: Shift on a
// keyboard, B on a controller, and the touch sneak button (pressed and released within one tick,
// even while the finger stays down). Polling isSneaking or inputInfo.getButtonState would miss fast
// taps, and with toggle-crouch isSneaking shows the toggle, not the presses.
//
// A double tap is two short presses (each held at most TAP_MAX ticks) that start at most WINDOW
// ticks apart. The menu opens on the second release. What keeps it from opening by accident:
//  - a held sneak (edge-sneaking) is never a tap, and a block placed between the taps (crouch-tap
//    bridging) starts the count again;
//  - never while flying, gliding, swimming, in water, climbing, sleeping, riding, in the air or
//    dead; never in combat or a duel (crouch-spam in PvP); never during a cutscene or QUIET ticks
//    after one (sneak skips cutscenes);
//  - never while a form is open or QUIET ticks after one closed (a controller's B backs out of
//    forms and is also sneak), nor COOLDOWN ticks after the gesture opened the menu;
//  - the menu is tried once: if another screen is up it is dropped, not shown seconds later.
import { ButtonState, InputButton, ItemLockMode, system, world } from "@minecraft/server";
import { getPlayerData, setPlayerData } from "../core/db.js";
import { safe } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { flow, forgetForms, formBusy, info, tryOnce } from "../core/ui.js";
import { afterJoinCutscene, isWatching, onCutsceneEnd } from "../cinema/play.js";
import { openPlayerMenu } from "../menus.js";
import { inDuel } from "../pvp/duels.js";
import { inCombat } from "./combat.js";

const TAP_MAX = 6; // ticks a press may be held and still be a tap (0.3 s)
const WINDOW = 8; // ticks from the first press to the second (0.4 s)
const QUIET = 20; // ticks after a form closed or a cutscene ended
const COOLDOWN = 20; // ticks after the gesture opened the menu
const MENU_ITEM = "sg:menu";
const HINT = "Double-tap sneak to open the SkyGen menu (or craft the menu item from 1 dirt)";
const HINT_KEY = "menuHint"; // player data: the hint was shown
const UNLOCK_KEY = "menuUnlocked"; // player data: the one-time unlock sweep ran

const taps = new Map(); // player id -> { n: short taps so far, first: tick of the first press, down?: tick of the press held now }
const quietUntil = new Map(); // player id -> tick before which a press never counts

function carriesMenuItem(player) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
        if (inv.getItem(i)?.typeId === MENU_ITEM) return true;
    }
    return false;
}

function quiet(player, now) {
    return formBusy(player, QUIET) || isWatching(player) || now < (quietUntil.get(player.id) ?? 0);
}

// Everything that rules the menu out right now, checked when the second tap ends.
function mayOpen(player, now) {
    if (!player.isValid || quiet(player, now)) return false;
    if (player.isFlying || player.isGliding || player.isSwimming || player.isInWater) return false;
    if (player.isClimbing || player.isSleeping || !player.isOnGround) return false;
    if (player.getComponent("minecraft:riding")) return false;
    const health = player.getComponent("minecraft:health");
    if (health && health.currentValue <= 0) return false;
    if (inCombat(player) || inDuel(player)) return false;
    return !carriesMenuItem(player);
}

function onSneak(ev) {
    if (ev.button !== InputButton.Sneak) return;
    const player = ev.player;
    const now = system.currentTick;
    let s = taps.get(player.id);
    if (ev.newButtonState === ButtonState.Pressed) {
        if (quiet(player, now)) return void taps.delete(player.id);
        if (!s || now - s.first > WINDOW) taps.set(player.id, (s = { n: 0, first: now }));
        s.down = now;
        return;
    }
    if (s?.down === undefined) return; // the release of a press that did not count
    const held = now - s.down;
    s.down = undefined;
    if (held > TAP_MAX) return void taps.delete(player.id);
    if (++s.n < 2) return;
    taps.delete(player.id);
    if (!mayOpen(player, now)) return;
    quietUntil.set(player.id, now + COOLDOWN);
    flow(player, (p) => tryOnce(p, openPlayerMenu));
}

// Locked stacks can only have come from outside the pack (a /give with item_lock, another add-on);
// the menu item is an ordinary item now, so each player's are unlocked once.
function unlockOnce(player) {
    if (getPlayerData(player, UNLOCK_KEY, false)) return;
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return;
    for (let i = 0; i < inv.size; i++) {
        const slot = inv.getSlot(i);
        if (!slot.hasItem() || slot.typeId !== MENU_ITEM) continue;
        if (slot.lockMode !== ItemLockMode.none) slot.lockMode = ItemLockMode.none;
    }
    setPlayerData(player, UNLOCK_KEY, true);
}

function showHint(player) {
    if (!player.isValid || getPlayerData(player, HINT_KEY, false)) return;
    setPlayerData(player, HINT_KEY, true);
    const off = carriesMenuItem(player) ? " You carry the menu item, so double-tap is off until you store or drop it." : "";
    // No chat lines for admins on join (the owner's rule, menus.js): the action bar instead.
    if (isAdmin(player)) player.onScreenDisplay.setActionBar(`§f${HINT}.${off}`);
    else info(player, `§f${HINT}.§7${off}`);
}

world.afterEvents.playerButtonInput.subscribe(safe("menu.gesture", onSneak), { buttons: [InputButton.Sneak] });

world.afterEvents.playerPlaceBlock.subscribe(safe("menu.gesture.place", (ev) => void taps.delete(ev.player.id)));

onCutsceneEnd((e) => quietUntil.set(e.playerId, Math.max(quietUntil.get(e.playerId) ?? 0, system.currentTick + QUIET)));

world.afterEvents.playerSpawn.subscribe(
    safe("menu.gesture.join", (ev) => {
        if (!ev.initialSpawn) return;
        unlockOnce(ev.player);
        if (!getPlayerData(ev.player, HINT_KEY, false)) afterJoinCutscene(ev.player, showHint);
    }),
);

world.afterEvents.playerLeave.subscribe(
    safe("menu.gesture.leave", (ev) => {
        taps.delete(ev.playerId);
        quietUntil.delete(ev.playerId);
        forgetForms(ev.playerId);
    }),
);

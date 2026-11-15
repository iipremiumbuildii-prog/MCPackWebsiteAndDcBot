// world/floating_item.js - the Floating Text item (sg:floating_text): an enchanted-looking name tag
// that opens the Floating Text & Leaderboards screen, the same one /floating opens. Admins only.
import { system, world } from "@minecraft/server";
import { safe } from "../core/events.js";
import { isAdmin } from "../core/perm.js";
import { err, flow } from "../core/ui.js";
import { openFloating } from "./floating_menu.js";

export const FLOATING_TEXT_ITEM = "sg:floating_text";

const lastUse = new Map(); // player id -> tick: using it on a block can fire both events below

function use(player) {
    if (!player?.isValid) return;
    const now = system.currentTick;
    if (now - (lastUse.get(player.id) ?? -100) < 10) return;
    lastUse.set(player.id, now);
    if (!isAdmin(player)) return err(player, "Only admins can use the Floating Text item.");
    flow(player, (p) => openFloating(p));
}

export function initFloatingItem() {
    world.afterEvents.itemUse.subscribe(
        safe("floating.item", (ev) => {
            if (ev.itemStack?.typeId === FLOATING_TEXT_ITEM) use(ev.source);
        }),
    );
    world.afterEvents.playerInteractWithBlock.subscribe(
        safe("floating.item.block", (ev) => {
            const stack = ev.beforeItemStack ?? ev.itemStack;
            if (stack?.typeId === FLOATING_TEXT_ITEM) use(ev.player);
        }),
    );
    world.afterEvents.playerLeave.subscribe((ev) => lastUse.delete(ev.playerId));
}

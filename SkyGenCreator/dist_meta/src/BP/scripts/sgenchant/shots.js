// sgenchant/shots.js - SG enchants on things a player shoots or throws:
//   multishot     every arrow the player shoots brings 2 extra per level (max 24), fanned out 5 degrees
//                 apart; the extras cannot be picked up (removed when they land, like vanilla's)
//   infinity      a bow shot gives its arrow back; the arrow shot cannot be picked up (no arrow dupe).
//                 Not when the bow has real Infinity (the game kept the arrow) or in creative.
//   quick_charge  the script API cannot change a crossbow's charge time, so the pack fires the bolt: a
//                 crossbow let go after 1.25 s - 0.25 s per level (instant from level 5), but before
//                 the game would have loaded it, shoots an arrow straight away (one arrow used)
//   loyalty       a thrown trident comes back into the inventory after it hits (2 s - 0.2 s per level)
//   riptide       throwing a trident launches the player along their view, anywhere (not only in rain)
// A release and the projectile it made arrive as two events in either order; both orders are matched.
import { EnchantmentTypes, EquipmentSlot, ItemStack, system, world } from "@minecraft/server";
import { warnThrottled } from "../core/events.js";
import { acExempt } from "../anticheat/movement_exempt.js";
import { F } from "./data.js";
import { activeLevels } from "./active.js";

const SHOT_TICKS = 3; // a release and the projectile it made are this close together
const LOYAL_TIMEOUT = 200;
const STEP = (5 * Math.PI) / 180;
const CROSSBOW_TICKS = 25; // the game's own charge time without real Quick Charge
const BOLT_SPEED = 3.15;
const KEEP = 1200;

const lastBow = new Map(); // player id -> { tick, realInfinity }: a bow release waiting for its arrow
const lastArrow = new Map(); // player id -> { tick, entity }: an arrow waiting for its release
const lastTrident = new Map(); // player id -> { tick, stack, level }
const lastThrown = new Map(); // player id -> { tick, entity }
const charging = new Map(); // player id -> tick a crossbow started charging
const noPickup = new Map(); // projectile id -> tick: removed when it lands
const ours = new Map(); // projectile id -> tick: spawned here (never fanned out again)
const loyal = new Map(); // projectile id -> { player, stack, level, entity }

const now = () => system.currentTick;
const fresh = (rec) => !!rec && now() - rec.tick <= SHOT_TICKS;
const isPlayer = (e) => e?.typeId === "minecraft:player";

function prune() {
    const t = now();
    for (const map of [noPickup, ours]) if (map.size > 256) for (const [id, at] of map) if (t - at > KEEP) map.delete(id);
}

function ownerOf(entity) {
    try {
        return entity.getComponent("minecraft:projectile")?.owner;
    } catch {
        return undefined;
    }
}

function isCreative(player) {
    try {
        return String(player.getGameMode()).toLowerCase() === "creative";
    } catch {
        return false;
    }
}

function realLevel(stack, id) {
    try {
        const t = EnchantmentTypes.get(`minecraft:${id}`);
        return (t && stack?.getComponent("minecraft:enchantable")?.getEnchantment(t)?.level) || 0;
    } catch {
        return 0;
    }
}

function give(player, stack) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    const left = inv ? inv.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function launch(dimension, loc, owner, velocity, pickup) {
    const e = dimension.spawnEntity("minecraft:arrow", loc);
    ours.set(e.id, now());
    if (!pickup) noPickup.set(e.id, now());
    const proj = e.getComponent("minecraft:projectile");
    if (proj) {
        proj.owner = owner;
        proj.shoot(velocity);
    }
    return e;
}

/** Extra arrows around a flight path (exported for tests). Returns how many were shot. */
export function fan(dimension, loc, velocity, owner, count) {
    if (!(count > 0) || Math.hypot(velocity.x, velocity.y, velocity.z) < 1e-3) return 0;
    prune();
    let n = 0;
    for (let i = 1; i <= count; i++) {
        const a = Math.ceil(i / 2) * STEP * (i % 2 ? 1 : -1);
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        try {
            launch(dimension, loc, owner, { x: velocity.x * cos - velocity.z * sin, y: velocity.y, z: velocity.x * sin + velocity.z * cos }, false);
            n++;
        } catch (err) {
            warnThrottled("sgenchant.multishot", err);
            break;
        }
    }
    return n;
}

function fanLater(arrow, owner, count) {
    system.run(() => {
        try {
            if (arrow.isValid) fan(arrow.dimension, arrow.location, arrow.getVelocity(), owner, count);
        } catch (e) {
            warnThrottled("sgenchant.multishot", e);
        }
    });
}

function refundArrow(player, arrow) {
    noPickup.set(arrow.id, now());
    give(player, new ItemStack("minecraft:arrow", 1));
}

function track(trident, player, rec) {
    loyal.set(trident.id, { player, stack: rec.stack, level: rec.level, entity: trident });
    system.runTimeout(() => bringBack(trident.id), LOYAL_TIMEOUT);
}

/** entitySpawn after-event for projectiles (exported for tests). */
export function onProjectileSpawn(entity) {
    const id = entity?.typeId;
    if (id !== "minecraft:arrow" && id !== "minecraft:thrown_trident") return;
    if (ours.has(entity.id)) return;
    const owner = ownerOf(entity);
    if (!isPlayer(owner)) return;
    const lv = activeLevels(owner);
    if (id === "minecraft:arrow") {
        if (lv.infinity && !isCreative(owner)) {
            const shot = lastBow.get(owner.id);
            if (fresh(shot)) {
                lastBow.delete(owner.id);
                if (!shot.realInfinity) refundArrow(owner, entity);
            } else lastArrow.set(owner.id, { tick: now(), entity });
        }
        if (lv.multishot) fanLater(entity, owner, F.multishot(lv.multishot));
        return;
    }
    const thrown = lastTrident.get(owner.id);
    if (fresh(thrown)) {
        lastTrident.delete(owner.id);
        track(entity, owner, thrown);
    } else if (lv.loyalty) lastThrown.set(owner.id, { tick: now(), entity });
}

/** The trident goes away and its item goes back to the thrower (only if the entity is still there). */
export function bringBack(projectileId) {
    const rec = loyal.get(projectileId);
    if (!rec) return false;
    loyal.delete(projectileId);
    if (!rec.entity.isValid || !rec.player.isValid) return false; // picked up, despawned or owner left
    rec.entity.remove();
    give(rec.player, rec.stack);
    return true;
}

/** projectileHitBlock / projectileHitEntity after-events (exported for tests). */
export function onProjectileHit(projectile) {
    if (!projectile) return;
    const pid = projectile.id;
    if (noPickup.delete(pid)) {
        ours.delete(pid);
        system.run(() => {
            try {
                if (projectile.isValid) projectile.remove();
            } catch {
                // already gone
            }
        });
    }
    const rec = loyal.get(pid);
    if (rec) system.runTimeout(() => bringBack(pid), Math.max(1, F.loyaltyTicks(rec.level)));
}

// --- quick charge ------------------------------------------------------------------------------------------

function takeArrow(player) {
    const eq = player.getComponent("minecraft:equippable");
    const off = eq?.getEquipment(EquipmentSlot.Offhand);
    if (off?.typeId === "minecraft:arrow") {
        if (off.amount > 1) {
            off.amount -= 1;
            eq.setEquipment(EquipmentSlot.Offhand, off);
        } else eq.setEquipment(EquipmentSlot.Offhand, undefined);
        return true;
    }
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
        const s = inv.getItem(i);
        if (s?.typeId !== "minecraft:arrow") continue;
        if (s.amount > 1) {
            s.amount -= 1;
            inv.setItem(i, s);
        } else inv.setItem(i, undefined);
        return true;
    }
    return false;
}

/** Fire one bolt from the player's crossbow (exported for tests). Returns the arrow, if any. */
export function fireBolt(player, lv) {
    const free = isCreative(player) || !!lv.infinity;
    if (!free && !takeArrow(player)) return undefined;
    const d = player.getViewDirection();
    const head = player.getHeadLocation();
    const loc = { x: head.x + d.x * 0.6, y: head.y + d.y * 0.6 - 0.1, z: head.z + d.z * 0.6 };
    const v = { x: d.x * BOLT_SPEED, y: d.y * BOLT_SPEED, z: d.z * BOLT_SPEED };
    const arrow = launch(player.dimension, loc, player, v, !free);
    if (lv.multishot) fan(player.dimension, loc, v, player, F.multishot(lv.multishot));
    return arrow;
}

/** itemStartUse after-event (exported for tests). */
export function onStartUse(ev) {
    if (isPlayer(ev.source) && ev.itemStack?.typeId === "minecraft:crossbow") charging.set(ev.source.id, now());
}

/** itemReleaseUse after-event (exported for tests). */
export function onRelease(ev) {
    const player = ev.source;
    const stack = ev.itemStack;
    if (!isPlayer(player) || !stack) return;
    if (stack.typeId === "minecraft:crossbow") {
        const start = charging.get(player.id);
        charging.delete(player.id);
        const lv = activeLevels(player);
        if (!lv.quick_charge || start === undefined) return;
        const held = now() - start;
        const vanilla = CROSSBOW_TICKS - 5 * realLevel(stack, "quick_charge"); // from here the game loads it
        if (held >= F.chargeTicks(lv.quick_charge) && held < vanilla) fireBolt(player, lv);
        return;
    }
    if (stack.typeId === "minecraft:bow") {
        const realInfinity = realLevel(stack, "infinity") > 0;
        const arrow = lastArrow.get(player.id);
        if (fresh(arrow)) {
            lastArrow.delete(player.id);
            if (!realInfinity) refundArrow(player, arrow.entity);
        } else lastBow.set(player.id, { tick: now(), realInfinity });
        return;
    }
    if (stack.typeId !== "minecraft:trident") return;
    const lv = activeLevels(player);
    if (lv.loyalty) {
        const rec = { tick: now(), stack: stack.clone(), level: lv.loyalty };
        const thrown = lastThrown.get(player.id);
        if (fresh(thrown)) {
            lastThrown.delete(player.id);
            track(thrown.entity, player, rec);
        } else lastTrident.set(player.id, rec);
    }
    if (lv.riptide) {
        const d = player.getViewDirection();
        const s = F.riptide(lv.riptide);
        acExempt(player, "move", 80);
        player.applyKnockback({ x: d.x * s, z: d.z * s }, Math.max(0.3, d.y * s));
    }
}

let wired = false;

export function wireShots() {
    if (wired) return;
    wired = true;
    const safe = (label, fn) => (ev) => {
        try {
            fn(ev);
        } catch (e) {
            warnThrottled(label, e);
        }
    };
    world.afterEvents.entitySpawn.subscribe(safe("sgenchant.shots", (ev) => onProjectileSpawn(ev.entity)));
    world.afterEvents.itemStartUse.subscribe(safe("sgenchant.charge", onStartUse));
    world.afterEvents.itemReleaseUse.subscribe(safe("sgenchant.release", onRelease));
    world.afterEvents.projectileHitBlock.subscribe(safe("sgenchant.hitBlock", (ev) => onProjectileHit(ev.projectile)));
    world.afterEvents.projectileHitEntity.subscribe(safe("sgenchant.hitEntity", (ev) => onProjectileHit(ev.projectile)));
    world.afterEvents.playerLeave.subscribe((ev) => {
        for (const map of [lastBow, lastArrow, lastTrident, lastThrown, charging]) map.delete(ev.playerId);
    });
}

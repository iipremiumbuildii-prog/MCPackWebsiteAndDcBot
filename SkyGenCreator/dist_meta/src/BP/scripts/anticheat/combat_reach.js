// anticheat/combat_reach.js - where a melee hit came from: reach, aim (killaura) and hit through walls.
// anticheat/combat.js calls geometry() from its entityHurt before-event; pure reads plus flag().
//
// Lag: the attacker saw the target where it was a few ticks ago (ping + the game's smoothing of other
// players), and the server may have the attacker a little ahead of their own screen after a knockback.
// So every check is made against every recent position of both sides (combat_track.js samples each
// online player once a tick) - a knocked-back, launched or pushed player is judged where they really
// were, and a reach cheat in the middle of a combo is still a reach cheat. Mobs have no history: their
// velocity says where they were. A teleport of either side (warp, blink, pearl, respawn) stops all
// three for a second.
import { EquipmentSlot } from "@minecraft/server";
import { checkCfg, flag, isChecked, isExempt } from "./core.js";
import { add, distToBox, growBox, hitbox, len, offAimDegrees, shiftBox, velOf, wallBetween } from "./combat_geo.js";
import { pastOffsets, stepOf, teleportedRecently } from "./combat_track.js";

export const REACH = "combat.reach";
export const AURA = "combat.killaura";
export const WALLS = "combat.walls";

const LAG_TICKS = 5; // recent positions judged (the attacker sees others 2-5 ticks late)
const LAG_TICKS_TARGET = 4; // no position history (mobs): how far its velocity may have carried it
const LAG_TICKS_SELF = 1; // the server has the attacker's own position: one tick of slack
const JUMP_SPEED = 0.5; // blocks/tick up or down a jump or a crit jump reaches: only speed beyond counts
const MAX_LAG_BONUS = 3; // blocks of speed slack, whatever the speeds say
const SPEAR_REACH = 1.5; // spears reach further than swords (jab and charge)
const TOUCH_ANGLE = 150; // touch / motion controller: a tap picks along the camera's ray (see AURA)
const WALL_SLACK = 0.25; // the target's box is this much wider for the walls check
const TOUCH_MODES = new Set(["Touch", "MotionController"]);
const FAST_SPEED = 0.9; // blocks/tick: riptide, elytra, a launch, a mace dive - aim / walls / multi skip
const SPEAR_CHARGE_SPEED = 0.25; // blocks/tick with a spear: a charge (walking is 0.22, sprinting 0.28)
const FAST_ITEMS = /^minecraft:(trident|mace)$/; // riptide, a mace dive
const SPEAR = /spear$/;
// The dragon (a multi-part hit box), and mobs that teleport themselves: the hit lands where the client
// still shows an enderman or a shulker while the server has it blocks away already.
const NO_GEOMETRY = new Set(["minecraft:ender_dragon", "minecraft:enderman", "minecraft:shulker"]);

function ridingOn(entity) {
    try {
        return entity.getComponent("minecraft:riding")?.entityRidingOn;
    } catch {
        return undefined; // not riding, or the mount is gone
    }
}

function heldId(player) {
    try {
        return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId ?? "";
    } catch {
        return "";
    }
}

// How the attacker is moving. Speed alone excuses nothing (a speed hack would switch aim off with it):
// elytra, a mount, riptide, a mace dive or a launch the game / pack explained (move exemption) do.
// Speed is the larger of the velocity and what the per-tick samples saw the player really cover.
export function moveOf(player) {
    const held = heldId(player);
    const mount = ridingOn(player);
    const v = velOf(player);
    const mv = mount ? velOf(mount) : { x: 0, y: 0, z: 0 };
    const step = stepOf(player);
    const h = Math.max(Math.hypot(v.x, v.z), Math.hypot(mv.x, mv.z), step.h);
    const vy = Math.abs(v.y) >= Math.abs(step.v) ? v.y : step.v;
    const speed = Math.max(Math.hypot(h, vy), len(mv));
    const reason = player.isGliding === true || !!mount || FAST_ITEMS.test(held) || isExempt(player, "move");
    const spear = SPEAR.test(held);
    return { held, spear, h, vy, fast: speed > FAST_SPEED && reason, spearCharge: spear && (!!mount || h > SPEAR_CHARGE_SPEED) };
}

// The speed that may stretch reach: horizontal, plus vertical only beyond a jump (sprint-jumping or a
// crit jump must not add two blocks of reach).
const lagSpeed = (v) => Math.hypot(v.x, v.z) + Math.max(0, Math.abs(v.y) - JUMP_SPEED);

function targetSpeed(target) {
    const mount = ridingOn(target);
    const own = lagSpeed(velOf(target));
    return mount ? Math.max(own, lagSpeed(velOf(mount))) : own;
}

function touchInput(player) {
    try {
        return TOUCH_MODES.has(player.inputInfo?.lastInputModeUsed);
    } catch {
        return false;
    }
}

// Is this check on for this player and this target ("Players only" leaves mobs alone)?
function judges(player, id, isPlayer) {
    return isChecked(player, id) && (isPlayer || !checkCfg(id).pvpOnly);
}

// The candidate whose centre (or point) lies farthest from the first one.
function farthest(list, at) {
    const q = at(list[0]);
    let best = list[0];
    let d = 0;
    for (const c of list) {
        const p = at(c);
        const dd = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
        if (dd > d) [best, d] = [c, dd];
    }
    return best;
}

// A full block between the eyes and every part of the target, now AND where each side was a few ticks
// ago (the target sprinting around a pillar was still in sight on the attacker's screen).
function wallFor(dim, view, eyes, boxes) {
    const wall = wallBetween(dim, eyes[0], view, growBox(boxes[0], WALL_SLACK));
    if (!wall) return undefined;
    const e1 = farthest(eyes, (e) => e);
    const b1 = farthest(boxes, (b) => b.center);
    const pairs = [];
    if (b1 !== boxes[0]) pairs.push([eyes[0], b1]);
    if (e1 !== eyes[0]) pairs.push([e1, boxes[0]]);
    if (e1 !== eyes[0] && b1 !== boxes[0]) pairs.push([e1, b1]);
    for (const [e, b] of pairs) if (!wallBetween(dim, e, view, growBox(b, WALL_SLACK))) return undefined;
    return wall;
}

/**
 * Reach, aim and walls for one melee hit. m = the attacker's motion (combat.js moveOf: fast,
 * spearCharge, spear, h, vy). Returns true when a check whose action is block says cancel.
 */
export function geometry(player, target, m, now) {
    const type = String(target.typeId ?? "");
    const isPlayer = type === "minecraft:player";
    const wantReach = judges(player, REACH, isPlayer);
    const wantAim = !m.fast && !m.spearCharge && judges(player, AURA, isPlayer);
    // Knockback, a launch or a push of either side (move exemption): walls waits until it settles.
    const settled = !isExempt(player, "move") && !(isPlayer && isExempt(target, "move"));
    const wantWalls = !m.fast && settled && judges(player, WALLS, isPlayer);
    if (!wantReach && !wantAim && !wantWalls) return false;
    if (!type.startsWith("minecraft:") || NO_GEOMETRY.has(type)) return false;
    if (target.dimension?.id !== player.dimension?.id) return false;
    if (teleportedRecently(player, now) || (isPlayer && teleportedRecently(target, now))) return false;
    const box = hitbox(target);
    if (!box) return false;
    const eye = player.getHeadLocation();
    const view = player.getViewDirection();
    const self = pastOffsets(player, now, LAG_TICKS);
    const eyes = [eye, ...self.offsets.map((o) => add(eye, o))];
    const tgt = isPlayer ? pastOffsets(target, now, LAG_TICKS) : { offsets: [], covered: false };
    const boxes = [box, ...tgt.offsets.map((o) => shiftBox(box, o))];
    // Aim and walls also try where the velocity says a target with no history was.
    const tv = velOf(target);
    const seen = tgt.covered || !(tv.x || tv.y || tv.z) ? boxes : [...boxes, shiftBox(box, { x: -tv.x * LAG_TICKS_TARGET, y: -tv.y * LAG_TICKS_TARGET, z: -tv.z * LAG_TICKS_TARGET })];
    let cancel = false;
    if (wantReach) {
        const tTerm = targetSpeed(target) * (tgt.covered ? 1 : LAG_TICKS_TARGET);
        const sTerm = (m.h + Math.max(0, Math.abs(m.vy) - JUMP_SPEED)) * LAG_TICKS_SELF;
        const allowed = checkCfg(REACH).maxReach + Math.min(MAX_LAG_BONUS, tTerm + sTerm) + (m.spear ? SPEAR_REACH : 0);
        let dist = Infinity;
        for (const e of eyes) for (const b of boxes) dist = Math.min(dist, distToBox(e, b));
        if (dist > allowed) cancel = flag(player, REACH, `reach ${dist.toFixed(1)} > ${allowed.toFixed(1)}`) || cancel;
    }
    if (wantAim) {
        const cfgMax = checkCfg(AURA).maxAngle;
        const max = touchInput(player) ? Math.max(TOUCH_ANGLE, cfgMax) : cfgMax;
        let off = Infinity;
        for (const e of eyes) {
            for (const b of seen) {
                const o = offAimDegrees(e, view, b);
                if (o !== undefined) off = Math.min(off, o);
            }
        }
        if (Number.isFinite(off) && off > max) cancel = flag(player, AURA, `${Math.round(off)} deg off aim`) || cancel;
    }
    if (wantWalls && !cancel) {
        const wall = wallFor(player.dimension, view, eyes, seen);
        if (wall) cancel = flag(player, WALLS, `through ${wall.replace("minecraft:", "")}`) || cancel;
    }
    return cancel;
}

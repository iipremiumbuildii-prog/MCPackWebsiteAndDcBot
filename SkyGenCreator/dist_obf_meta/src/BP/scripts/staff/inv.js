// staff/inv.js - look inside an online player's inventory, armour and offhand, and take, copy or
// clear a stack. Ender chests are NOT readable from scripts on the stable API, so the only thing
// offered for them is a blind wipe through the vanilla /replaceitem command.
import { EquipmentSlot, world } from "@minecraft/server";
import { isAdmin } from "../core/perm.js";
import { confirm, err, menu, ok } from "../core/ui.js";
import { prettyId } from "../core/util.js";
import { snapshotItem } from "../world/kits.js";
import { adminAct, onlineById, requireStaff, staffAct } from "./config.js";
import { addLog } from "./logs.js";
import { protectionError } from "./players.js";

const EQUIP = [
    { slot: EquipmentSlot.Head, where: "Helmet slot" },
    { slot: EquipmentSlot.Chest, where: "Chestplate slot" },
    { slot: EquipmentSlot.Legs, where: "Leggings slot" },
    { slot: EquipmentSlot.Feet, where: "Boots slot" },
    { slot: EquipmentSlot.Offhand, where: "Offhand" },
];

// A "ref" names one place: { kind: "slot", key: index } or { kind: "equip", key: EquipmentSlot }.
function readStacks(target) {
    const out = [];
    const c = target.getComponent("minecraft:inventory")?.container;
    if (c) {
        for (let i = 0; i < c.size; i++) {
            const stack = c.getItem(i);
            if (stack) out.push({ ref: { kind: "slot", key: i }, where: i < 9 ? `Hotbar ${i + 1}` : `Inventory slot ${i + 1}`, stack });
        }
    }
    const eq = target.getComponent("minecraft:equippable");
    if (eq) {
        for (const { slot, where } of EQUIP) {
            const stack = eq.getEquipment(slot);
            if (stack) out.push({ ref: { kind: "equip", key: slot }, where, stack });
        }
    }
    return out;
}

function getStack(target, ref) {
    if (ref.kind === "slot") return target.getComponent("minecraft:inventory")?.container?.getItem(ref.key);
    return target.getComponent("minecraft:equippable")?.getEquipment(ref.key);
}

function setStack(target, ref, stack) {
    if (ref.kind === "slot") target.getComponent("minecraft:inventory")?.container?.setItem(ref.key, stack);
    else target.getComponent("minecraft:equippable")?.setEquipment(ref.key, stack);
}

function giveTo(player, stack) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const left = container ? container.addItem(stack) : stack;
    if (left) player.dimension.spawnItem(left, player.location);
}

function label(stack) {
    const snap = snapshotItem(stack);
    const name = snap.nameTag ? `${snap.nameTag}§r` : prettyId(snap.typeId);
    const ench = snap.enchants.map((e) => `${prettyId(e.id)} ${e.level}`).join(", ");
    return { name, ench, snap };
}

// What the list was drawn from. The form can sit open while the player moves things around, so
// every action checks the slot still holds this before touching it.
function sameAs(stack, expect) {
    return !!stack && stack.typeId === expect.typeId && stack.amount === expect.amount && (stack.nameTag ?? "") === (expect.nameTag ?? "");
}

// Moderators may look at a staff member's inventory but not take from or clear it.
function refused(staff, t) {
    const why = protectionError(staff, t);
    if (why) err(staff, why);
    return !!why;
}

function liveTarget(staff, t) {
    const target = onlineById(t.id);
    if (!target) err(staff, `${t.name} is offline. Inventories can only be read while the player is online.`);
    return target;
}

export function openInventory(staff, t, back) {
    if (!requireStaff(staff)) return undefined;
    const target = liveTarget(staff, t);
    if (!target) return back?.();
    const again = () => openInventory(staff, t, back);
    const stacks = readStacks(target);
    return menu(staff, {
        title: `${target.name}'s Inventory`,
        body:
            `§7${stacks.length} stack(s): inventory, armour and offhand. Tap one to take, copy or clear it.\n` +
            "§8Ender chests cannot be read by add-on scripts (stable API), so their contents are not shown.",
        buttons: [
            ...stacks.map((e) => {
                const { name, ench } = label(e.stack);
                const expect = { typeId: e.stack.typeId, amount: e.stack.amount, nameTag: e.stack.nameTag };
                return {
                    text: `${name} §8x${e.stack.amount}\n§8${e.where}${ench ? " - enchanted" : ""}`,
                    run: staffAct(staff, () => openStack(staff, t, e.ref, e.where, expect, again)),
                };
            }),
            stacks.length > 0 && { text: "§cClear whole inventory", run: staffAct(staff, () => clearAllFlow(staff, t, again)) },
            isAdmin(staff) && { text: "§cWipe ender chest\n§8blind wipe, admins only", run: adminAct(staff, () => wipeEnderFlow(staff, t, again)) },
        ],
        back,
    });
}

function openStack(staff, t, ref, where, expect, back) {
    const target = liveTarget(staff, t);
    if (!target) return back();
    const stack = getStack(target, ref);
    if (!sameAs(stack, expect)) {
        err(staff, "That slot changed since the list was drawn - here is the fresh list.");
        return back();
    }
    const { name, ench, snap } = label(stack);
    const lines = [
        `§7Item: §f${prettyId(snap.typeId)} §8(${snap.typeId})`,
        `§7Amount: §f${snap.amount}`,
        `§7Where: §f${where}`,
        snap.nameTag && `§7Name: §f${snap.nameTag}`,
        ench && `§7Enchantments: §f${ench}`,
        snap.lore.length > 0 && `§7Lore:\n§f${snap.lore.join("\n")}`,
    ].filter(Boolean);
    // Stale-form safe: each action re-reads the slot at the moment it is tapped.
    const still = () => {
        const now = liveTarget(staff, t);
        const s = now && getStack(now, ref);
        if (now && !sameAs(s, expect)) err(staff, "That slot changed before you tapped - nothing was done.");
        return now && sameAs(s, expect) ? { now, s } : undefined;
    };
    return menu(staff, {
        title: name,
        body: lines.join("\n"),
        buttons: [
            {
                text: "§aTake this stack\n§8into your inventory",
                run: staffAct(staff, () => {
                    if (refused(staff, t)) return back();
                    const hit = still();
                    if (!hit) return back();
                    setStack(hit.now, ref, undefined);
                    giveTo(staff, hit.s);
                    addLog("mod", staff.name, `took ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
                    ok(staff, `Took ${hit.s.amount}x ${prettyId(hit.s.typeId)} from ${hit.now.name}.`);
                    return back();
                }),
            },
            isAdmin(staff) && {
                text: "§bCopy to me\n§8they keep it (admins)",
                run: adminAct(staff, () => {
                    const hit = still();
                    if (!hit) return back();
                    giveTo(staff, hit.s.clone());
                    addLog("mod", staff.name, `copied ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
                    ok(staff, `Copied ${hit.s.amount}x ${prettyId(hit.s.typeId)} into your inventory.`);
                    return back();
                }),
            },
            { text: "§cClear it", run: staffAct(staff, () => clearFlow(staff, t, ref, expect, still, back)) },
        ],
        back,
    });
}

async function clearFlow(staff, t, ref, expect, still, back) {
    const yes = await confirm(staff, "Clear this stack?", `§7Delete §f${expect.amount}x ${prettyId(expect.typeId)}§7 from ${t.name}? This cannot be undone.`, "Delete it");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    if (refused(staff, t)) return back();
    const hit = still();
    if (!hit) return back();
    setStack(hit.now, ref, undefined);
    addLog("mod", staff.name, `cleared ${hit.s.amount}x ${hit.s.typeId} from ${hit.now.name}`);
    ok(staff, "Stack deleted.");
    return back();
}

async function clearAllFlow(staff, t, back) {
    const yes = await confirm(staff, "Clear everything?", `§7Delete §cevery§7 item ${t.name} carries, armour and offhand included? This cannot be undone.`, "Delete all");
    if (!yes) return back();
    if (!requireStaff(staff)) return undefined;
    if (refused(staff, t)) return back();
    const target = liveTarget(staff, t);
    if (!target) return back();
    target.getComponent("minecraft:inventory")?.container?.clearAll();
    const eq = target.getComponent("minecraft:equippable");
    for (const { slot } of EQUIP) eq?.setEquipment(slot, undefined);
    addLog("mod", staff.name, `cleared the whole inventory of ${target.name}`);
    ok(staff, `${target.name}'s inventory, armour and offhand are empty.`);
    return back();
}

// The script API cannot see an ender chest at all; /replaceitem can still overwrite its 27 slots.
async function wipeEnderFlow(staff, t, back) {
    const yes = await confirm(
        staff,
        "Wipe ender chest?",
        `§7Overwrite all 27 ender chest slots of ${t.name} with air using the vanilla /replaceitem command. Scripts cannot read an ender chest, so you cannot see what is deleted. This cannot be undone.`,
        "Wipe it",
    );
    if (!yes) return back();
    const target = liveTarget(staff, t);
    if (!target) return back();
    const name = target.name.replace(/"/g, "");
    const dim = world.getDimension("minecraft:overworld");
    let done = 0;
    for (let i = 0; i < 27; i++) {
        try {
            done += dim.runCommand(`replaceitem entity "${name}" slot.enderchest ${i} air`).successCount > 0 ? 1 : 0;
        } catch (e) {
            err(staff, `The game rejected /replaceitem: ${e?.message ?? e}`);
            break;
        }
    }
    addLog("mod", staff.name, `wiped the ender chest of ${target.name} (${done}/27 slots accepted)`);
    if (done) ok(staff, `Ender chest wiped (${done}/27 slots accepted by the game).`);
    else err(staff, "The game did not accept the wipe - nothing was changed.");
    return back();
}
